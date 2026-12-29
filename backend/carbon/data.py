import re, io, unicodedata
from decimal import Decimal as D, InvalidOperation
import pymupdf as pdf
import xlsxwriter
from backend.shared.spreadsheets import read_xlsx
from backend.shared.retrieval import rank
from .scopes import scope_text

# Code, label, canonical unit, accepted disclosure terminology
spec = [
    (
        "total",
        "排放总量",
        "tCO2e",
        r"(?:温室气体|碳|二氧化碳当量)?排放总量|温室气体排放量|总排放量",
    ),
    ("s1", "范围一", "tCO2e", r"范围一"),
    ("s2", "范围二", "tCO2e", r"范围二"),
    ("s3", "范围三", "tCO2e", r"范围三"),
    (
        "electric",
        "外购电力排放",
        "tCO2e",
        r"(?:外购电力|购电|外购电)(?:二氧化碳(?:当量)?|co2e?)?排放(?!因子)量?",
    ),
    (
        "power",
        "外购电量",
        "kWh",
        r"外购电量|购入电量|外购电力(?!(?:平均)?(?:(?:二氧化碳(?:当量)?|co2e?)?排放|因子|碳足迹))|购电量",
    ),
    ("output", "产品产量", "t", r"产品产量|产量"),
    ("intensity", "单位产品排放", "tCO2e/t", r"单位产品(?:碳)?排放(?:量|强度)?"),
    ("revenue", "单位营收排放", "tCO2e/万元", r"单位营收(?:碳)?排放(?:量|强度)?"),
    ("energy", "综合能耗", "tce", r"综合能耗|综合能源消费量"),
    ("renew", "可再生能源用电", "kWh", r"可再生能源(?:使用量|用电量)|绿电使用量"),
    (
        "factor",
        "电力排放因子",
        "kgCO2e/kWh",
        r"(?:排放|电力(?:平均)?(?:碳足迹)?)因子(?!来源|年度|适用)",
    ),
    ("rate", "排放同比变化", "%", r"(?:碳)?排放(?:总量)?(?:变化率|同比|增幅)"),
    ("base", "基准年", "年", "基准年"),
    ("target", "目标年", "年", "目标年"),
    ("goal", "目标比例", "%", "目标比例|减排目标"),
    ("progress", "实际进展", "%", "实际进展|减排进展"),
]
labels = {k: n for k, n, u, a in spec}
units = {k: u for k, n, u, a in spec}


def tidy(t):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", t)).replace("，", ",")


def dec(x):
    try:
        v = D(str(x).replace(",", ""))
        if not v.is_finite() or abs(v) > D("1e15") or v.as_tuple().exponent < -12:
            raise ValueError
        return v
    except (InvalidOperation, ValueError):
        raise ValueError("请核实指标数字及小数位数")


def fmt(x):
    return f"{x:,.4f}".rstrip("0").rstrip(".") if x != None else "—"


def scale(u, canonical):
    u = (
        tidy(u)
        .lower()
        .replace("二氧化碳当量", "co2e")
        .replace("千瓦时", "kwh")
        .replace("兆瓦时", "mwh")
        .replace("千克", "kg")
        .replace("吨标准煤", "tce")
        .replace("吨", "t")
        .replace("度", "kwh")
    )
    if u == canonical.lower():
        return D(1)
    return D(
        {
            "tCO2e": {"t": "1", "万t": "10000", "万tco2e": "10000", "kgco2e": "0.001"},
            "t": {"万t": "10000", "kg": "0.001"},
            "kWh": {"万kwh": "10000", "mwh": "1000", "gwh": "1000000"},
            "kgCO2e/kWh": {"tco2e/mwh": "1"},
            "tCO2e/t": {"kgco2e/t": "0.001", "t/t": "1"},
            "tce": {"万tce": "10000"},
        }.get(canonical, {}).get(u, "0")
    )


def read_report(raw):
    chunks = []
    skipped = []
    heading = ""
    header = []
    prev = 0
    with pdf.open(stream=raw, filetype="pdf") as doc:
        if doc.needs_pass or not 1 <= len(doc) <= 300:
            raise ValueError("请提供 1–300 页无密码文本 PDF")
        pages = len(doc)
        for page in doc:
            n = page.number + 1

            def add(text, box, kind):
                text = text.strip()
                if text:
                    chunks.append(
                        dict(
                            text=text[:800],
                            page=n,
                            box=list(box),
                            heading=heading,
                            kind=kind,
                            height=page.rect.height,
                            block=block_map.get(tuple(box)) if kind == "文本" else None,
                        )
                    )

            try:
                blocks = page.get_text(
                    "dict",
                    flags=pdf.TEXTFLAGS_DICT & ~pdf.TEXT_PRESERVE_IMAGES,
                    sort=True,
                )["blocks"]
                block_map = {
                    tuple(l["bbox"]): i
                    for i, b in enumerate(blocks)
                    for l in b.get("lines", [])
                }
                lines = [
                    ("".join(s["text"] for s in l["spans"]), l["bbox"])
                    for b in blocks
                    for l in b.get("lines", [])
                ]
            except Exception:
                skipped.append(f"P{n} 解析失败")
                continue
            if sum(len(t.strip()) for t, _ in lines) < 10:
                skipped.append(f"P{n} 文字不足或扫描页")
                continue
            tables = []
            if len(lines) > 2 and re.search(
                "排放|用电|电量|能耗|产量|范围|因子", "".join(t for t, b in lines)
            ):
                try:
                    for tb in page.find_tables().tables:
                        grid = tb.extract()
                        if not grid or len(grid[0]) < 2:
                            continue
                        # Columns containing years can continue across adjacent pages.
                        first = [tidy(x or "") for x in grid[0]]
                        if any(re.fullmatch(r"20\d\d年?", x) for x in first):
                            header = first
                            start = 1
                        elif first[0] in ("年度", "年份", "报告期", "期间"):
                            # A separate row per reporting year, with units in column headers.
                            tables.append(pdf.Rect(tb.bbox))
                            for k, row in enumerate(grid[1:], 1):
                                year = tidy(row[0] or "")[:4]
                                for x, h in zip(row[1:], first[1:]):
                                    if x and h:
                                        add(
                                            year + "年 " + h + " " + x,
                                            tb.rows[k].bbox,
                                            "表格",
                                        )
                            continue
                        elif n == prev + 1 and len(header) == len(first):
                            start = 0
                        else:
                            continue
                        prev = n
                        tables.append(pdf.Rect(tb.bbox))
                        for k, row in enumerate(grid[start:], start):
                            row = [tidy(x or "") for x in row]
                            common = " ".join(
                                x
                                for x, h in zip(row, header)
                                if not re.match(r"20\d\d", h)
                            )
                            for x, h in zip(row, header):
                                if x and re.match(r"20\d\d", h):
                                    add(
                                        h[:4] + "年 " + common + " " + x,
                                        tb.rows[k].bbox,
                                        "表格",
                                    )
                except Exception:
                    skipped.append(f"P{n} 表格回退文本，请复核")
            # Unruled tables often arrive as separate spans on a shared baseline.
            grouped = []
            for t, box in lines:
                if any(pdf.Rect(box) in a for a in tables):
                    continue
                if (
                    grouped
                    and abs(grouped[-1][1][1] - box[1]) < 1.8
                    and box[0] >= grouped[-1][1][2]
                    and box[0] - grouped[-1][1][2] < 80
                ):
                    last, rect = grouped.pop()
                    grouped.append(
                        (last + " " + t, list(pdf.Rect(rect) | pdf.Rect(box)))
                    )
                else:
                    grouped.append((t, box))
            for t, box in grouped:
                if len(t) < 50 and re.match(
                    r"第.{1,7}[章节]|[0-9]+\.\d+\s|[一二三四五六七八]、", t
                ):
                    heading = t
                for j in range(0, len(t), 800):
                    add(t[j : j + 800], box, "文本")
            if len(chunks) > 30000:
                raise ValueError("超过 30000 行，请分拆报告")
    if not chunks:
        raise ValueError("未检测到可用文字，请先对扫描文件执行 OCR")
    return chunks, pages, skipped


unit_pattern = r"(?:万?(?:吨标准煤|tce|千瓦时|兆瓦时|[kmg]wh|度)|(?:万?(?:吨|t)|千克|公斤|kg)(?:二氧化碳(?:当量)?|co2e?)?(?:/(?:吨|t|万元|千瓦时|兆瓦时|[km]wh))?|%|年)"


_FACTOR_LABEL = (
    r"(?:(?:外购)?电力(?:平均)?(?:二氧化碳(?:当量)?|CO2e?|碳足迹)?)?(?:排放)?因子"
)
_FACTOR_SOURCE = re.compile(_FACTOR_LABEL + r"来源:(.+)", re.I)


def factor_labels(chunks):
    """Index explicit labels only. A fuel factor must not supply the electricity plan."""
    sources, years = {}, {}
    for i, chunk in enumerate(chunks):
        line = tidy(chunk["text"])
        if match := _FACTOR_SOURCE.fullmatch(line):
            sources.setdefault(match[1], []).append(i)
        if match := re.fullmatch(
            _FACTOR_LABEL + r"(?:适用)?年度:(20[0-9]{2})年?", line, re.I
        ):
            years.setdefault(match[1], []).append(i)
    return sources, years


def extract(chunks):
    text = "\n".join(tidy(c["text"]) for c in chunks)

    def grab(pattern):
        m = re.search(pattern, text)
        return m[1][:100] if m else ""

    year = grab(r"(?:报告期间?|报告年度)[:为]*(20\d\d)") or grab(r"(20\d\d)年")
    sources, years = factor_labels(chunks)
    meta = dict(
        company=grab(r"(?:企业名称|公司名称):([^\n]+)")
        or grab(r"([^\n]{2,40}有限公司)"),
        industry=grab(r"(?:所属)?行业:([^\n]+)"),
        year=year,
        boundary=grab(r"(?:组织边界|核算边界):([^\n]+)"),
        entities=grab(r"纳入主体:([^\n]+)"),
        method=grab(r"(地点法|市场法)"),
        source=next(iter(sources)) if len(sources) == 1 else "",
        factorYear=next(iter(years)) if len(years) == 1 and len(sources) <= 1 else "",
        components="123"
        if "合计范围:一二三" in text
        else "12"
        if "合计范围:一二" in text
        else "",
        comparable=False,
    )
    metrics = []
    claims = []
    for i, c in enumerate(chunks):
        reading, split_scope = scope_text(c["text"])
        t = tidy(reading)
        if re.search(
            "绿色|低碳|减排|碳中和|零碳|净零|排放.{0,12}(下降|减少|降低|增长)|边界.{0,6}(变化|调整)",
            t,
        ):
            claims.append(i)
        # A citation such as “排放因子 表3 江苏” supplies a source, not
        # a measurement. Preserve its original text and page for provenance.
        if _FACTOR_SOURCE.fullmatch(t):
            continue
        for key, _, unit, pattern in spec:
            m = re.search(pattern, t, re.I)
            if not m:
                continue
            tail = t[m.end() :]
            scope = key in ("s1", "s2", "s3")
            if key == "total" and re.search("范围[一二三]", t):
                # A scoped GHG amount cannot also supply the entity total.
                continue
            if key == "total" and re.match("同比|变化率|增幅", tail):
                continue
            number_pattern = r"[-+]?\d[\d,]*(?:\.\d+)?"
            if not scope:
                number_pattern = r"(?<![a-zA-Z])" + number_pattern
            num = re.search(number_pattern, re.sub("CO2", "CO₂", tail, flags=re.I))
            if not num or num.start() > 20:
                continue
            prefix = tail[: num.start()]
            if key == "factor" and re.search(
                r"(?:表格?|附录|附件|第)(?:第)?[:(【\[、.-]*$|公告|来源|见表", prefix
            ):
                continue
            if re.search(r"[。;]|范围[一二三]|(?:目标|基准)年", prefix):
                continue
            if (
                key not in ("base", "target")
                and re.fullmatch("20[0-9]{2}", num[0])
                and tail[num.end() :].startswith("年")
            ):
                continue
            if scope or key in ("factor", "electric"):
                # Do not infer tonnes from the t in "location" or "total".
                unit_rx = rf"(?:{unit_pattern})(?![a-zA-Z/])"
                um = re.match(unit_rx, tail[num.end() :], re.I) or re.search(
                    rf"(?<![a-zA-Z]){unit_rx}", prefix, re.I
                )
            else:
                um = re.match(unit_pattern, tail[num.end() :], re.I) or re.search(
                    unit_pattern, prefix, re.I
                )
            u = um[0] if um else ("年" if unit == "年" else "")
            if unit == "年" and not re.fullmatch("20[0-9]{2}", num[0]):
                continue
            yrs = re.findall(r"20\d{2}", t[: m.start()])
            val = num[0].rstrip(",")
            if (
                not scope
                and len(re.findall(r"\d+[.,]?\d*", c["text"])) > 2
                and re.search(r"\d\s+\d", c["text"])
                and c["kind"] != "表格"
            ):
                # Multiple unaligned year columns require manual association.
                u = ""
            if key == "rate" and re.search("降|减少", prefix):
                val = "-" + val.lstrip("+-")
            if key == "total" and u == "%":
                continue
            try:
                dec(val)
            except ValueError:
                continue
            unresolved = scope and (
                split_scope or bool(re.search("强度|单位产品|营收", t))
            )
            metrics.append(
                dict(
                    key=key,
                    raw="" if unresolved else val,
                    unit="" if unresolved else u,
                    year="" if unresolved else yrs[-1] if yrs else year,
                    ref=i,
                    enabled=True,
                    method=c["kind"],
                    original="多值待核" if unresolved else val + u,
                )
            )
    if len(metrics) > 2000:
        raise ValueError("指标过多，请分拆报告")
    return meta, metrics, claims


query = "温室气体排放总量 范围二 碳排放下降 碳中和 减排目标 外购电量 排放因子 能耗 产量"


def retrieve(chunks):
    ids = [
        i
        for i, c in enumerate(chunks)
        if re.search("排放|绿|电量|产量|能耗|范围|碳|减排", c["text"])
    ]
    if not ids:
        return []
    ids = sorted(
        ids,
        key=lambda i: bool(
            re.search("下降|零碳|中和|目标|总量|核算边界", chunks[i]["text"])
        ),
        reverse=True,
    )[:160]
    order = rank([chunks[i] for i in ids], query, "carbon")
    parts = []
    for j in order[:12]:
        i = ids[j]
        t = chunks[i]["text"][:360]
        t = re.sub(
            r"[\w（）]{2,}(公司|集团|银行)|[\w.-]+@[\w.-]+|\d{7,}|(?:联系人|地址|电话|账号)[：:].*",
            "█",
            t,
        )
        parts.append(dict(index=i, text=t))
    return parts


headers = [
    "月份",
    "外购电量 kWh",
    "产品产量 t",
    "排放因子 kgCO2e/kWh",
    "企业披露排放量 tCO2e",
    "因子来源",
    "核算方法",
    "组织边界",
    "备注",
    "因子适用年度",
]


def ledger(raw):
    if not raw:
        return []
    sheet, h, table = read_xlsx(raw, strict=True)
    where = []
    for label in headers:
        matches = [j for j, v in enumerate(h) if tidy(v).lower() == tidy(label).lower()]
        if len(matches) > 1:
            raise ValueError("台账列名重复，请核实 " + label)
        j = matches[0] if matches else None
        if j is None and len(where) < 5:
            raise ValueError("台账请按模板填写，缺少 " + label)
        where.append(j)
    if len(table) > 360:
        raise ValueError("月度汇总台账最多 360 行")
    rows = []
    seen = set()
    for i, cells in table:
        row = [
            str(cells[j]).strip() if j != None and cells[j] != None else ""
            for j in where
        ]
        m = re.fullmatch(r"(20\d\d)[-/年](\d{1,2})(?:月|-\d\d(?: .*)?)?", row[0])
        if not m or not 1 <= int(m[2]) <= 12:
            raise ValueError(f"台账第{i}行月份无效")
        row[0] = f"{m[1]}-{int(m[2]):02}"
        if row[0] in seen:
            raise ValueError("月度台账应每月汇总为一条记录")
        seen.add(row[0])
        for j in range(1, 5):
            if row[j]:
                if dec(row[j]) < 0:
                    raise ValueError(f"台账第{i}行请核实负数")
                row[j] = str(dec(row[j]))
        rows.append(
            dict(
                zip(
                    [
                        "month",
                        "power",
                        "output",
                        "factor",
                        "electric",
                        "source",
                        "method",
                        "boundary",
                        "note",
                        "factorYear",
                    ],
                    row,
                ),
                row=i,
                sheet=sheet,
            )
        )
    return sorted(rows, key=lambda r: r["month"])


def make_xlsx(rows):
    out = io.BytesIO()
    w = xlsxwriter.Workbook(
        out, {"strings_to_formulas": False, "strings_to_urls": False}
    )
    s = w.add_worksheet("月度台账")
    s.set_column(0, len(headers) - 1, 27)
    s.set_column(3, 4, 34)
    s.freeze_panes(1, 1)
    s.write_row(
        0,
        0,
        headers,
        w.add_format({"bg_color": "#086859", "font_color": "white", "bold": True}),
    )
    s.write_comment(
        "J1",
        "选填 YYYY。独立来源请注明因子适用年度，不能用发布日期代替。同来源可按已确认计划的适用年度核对。",
    )
    s.write_comment(
        "F1", "填写因子文件名称和版本。留空时仅可采用本项目计划中适用于报告年度的来源。"
    )
    for i, row in enumerate(rows, 1):
        s.write_row(i, 0, row)
    w.close()
    return out.getvalue()


def demo(n, fixed=False, seed=0, variant=False):
    doc = pdf.open()
    name = (
        ["澄川精密制造", "远洲新材料", "栖湖纺织"][n]
        + (str(seed) if seed else "")
        + "有限公司"
    )
    loads = [820, 780, 830, 840, 850, 810, 890, 900, 860, 840, 790, 790]
    loads[-1] += 10000 - sum(loads)
    if seed:
        loads = [
            int((x + (seed * i % 13) - 6) * (0.8 + seed % 8 / 12))
            for i, x in enumerate(loads)
        ]
    if n == 2 and not fixed:
        loads[2:6] = [loads[4]] * 4
        loads[8] = int(loads[8] * (1.25 + (seed % 5) * 0.12)) if seed else 1680
    power = sum(loads) * 1000
    total = 115000 + seed * 100
    electric = round(power * 0.5366 / 1000, 3)
    if n == 1 and not fixed:
        electric -= 516 if not seed else 20 + seed * 7
    claim = (
        "公司本年度碳排放显著下降，绿色转型成效突出。"
        if n == 0 and not fixed
        else "排放总量有所增长，单位产品排放强度下降。"
    )
    if variant and n == 0 and not fixed:
        claim = "本期温室气体排放总量明显减少。"
    sections = [
        [
            "企业名称：" + name,
            "所属行业：制造业",
            "报告期间：2025年",
            "组织边界：生产基地",
            "纳入主体：生产基地",
            "核算方法：地点法",
            "合计范围：一二",
            "一、管理层声明",
            claim,
            "电力因子来源：模拟因子库 A",
            "因子适用年度：2025年",
        ],
        [
            "二、年度指标",
            f"2024年 排放总量 {100000 + seed * 100} tCO2e",
            "2024年 产品产量 50000 t",
            f"2025年 排放总量 {total} tCO2e",
            "2025年 产品产量 65000 t",
            f"2025年 单位产品排放 {total / 65000:.2f} tCO2e/t",
            f"2025年 范围一 {total - electric:.3f} tCO2e",
            f"2025年 范围二 {electric:.3f} tCO2e",
            f"外购电量 {power} kWh",
            f"外购电力排放量 {electric:.3f} tCO2e",
            "电力排放因子 0.5366 kgCO2e/kWh",
            "基准年 2024年",
            "目标年 2030年",
            "减排目标 20%",
        ],
    ]
    if variant:
        sections[1] = [
            s.replace("排放总量", "温室气体排放量")
            .replace("外购电量", "购电量")
            .replace("范围二", "范围2")
            for s in sections[1][::-1]
        ]
    for j, section in enumerate(sections):
        p = doc.new_page()
        p.draw_rect((0, 0, 595, 110), fill=(0.03, 0.28, 0.25), color=None)
        p.insert_text(
            (45, 67),
            "2025 年度环境绩效报告",
            fontname="china-s",
            fontsize=22,
            color=(1, 1, 1),
        )
        for i, t in enumerate(section):
            p.insert_text(
                (45, 161 + i * 40),
                t,
                fontname="china-s",
                fontsize=13,
                color=(0.06, 0.22, 0.24),
            )
        p.insert_text(
            (45, 798),
            f"审迹  /  虚拟企业教学资料      0{j + 1}",
            fontname="china-s",
            fontsize=10,
        )
    raw = doc.tobytes(no_new_id=True, deflate=True)
    doc.close()
    rows = [
        [
            f"2025-{i:02}",
            x * 1000,
            5400 if i < 12 else 5600,
            0.5366,
            round(x * 0.5366, 3),
            "模拟因子库 A",
            "地点法",
            "生产基地",
            "夏季制冷负荷" if i == 8 else "",
        ]
        for i, x in enumerate(loads, 1)
    ]
    return raw, make_xlsx(rows)
