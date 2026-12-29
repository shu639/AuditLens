import io, json, pyzipper, xlsxwriter, textwrap
from .greenwashing import DEFAULTS
from .collaboration import review_sections
from backend.carbon.data import pdf, fmt, labels, D, dec


def package(c, password):
    if not 8 <= len(password) <= 128:
        raise ValueError("复核包密码需 8–128 个字符")
    payload = {
        k: c[k] for k in ("hashes", "plan", "history", "version", "reviews", "log")
    }
    payload["format"] = 3
    payload.update(
        rules=c.get("_rules", DEFAULTS),
        versions=list(c.get("_versions", {}).values()),
        decisions=c.get("_decisions", []),
    )
    payload.update(
        items=c["result"]["items"],
        comparisons=c["result"]["comparisons"],
        index=c.get("index", {}),
    )
    data = json.dumps(payload, ensure_ascii=False).encode()
    if len(data) > 12_000_000:
        raise ValueError("历史记录超过复核包限制，请导出底稿并另建项目")
    out = io.BytesIO()
    with pyzipper.AESZipFile(
        out, "w", compression=pyzipper.ZIP_DEFLATED, encryption=pyzipper.WZ_AES
    ) as z:
        z.setpassword(password.encode())
        z.writestr("case.json", data)
    return out.getvalue()


def unpack(raw, password):
    try:
        with pyzipper.AESZipFile(io.BytesIO(raw)) as z:
            if (
                z.namelist() != ["case.json"]
                or z.infolist()[0].file_size > 12_000_000
                or not z.infolist()[0].flag_bits & 1
            ):
                raise ValueError
            z.setpassword(password.encode())
            data = json.loads(z.read("case.json"))
            if data["format"] not in (2, 3):
                raise ValueError
            return data
    except Exception:
        raise ValueError("复核包密码错误、版本不支持或文件损坏")


def refs(x, c):
    return "、".join(
        [f"P{c['chunks'][i]['page']} / E{i + 1}" for i in x["refs"]]
        + [f"行{i}" for i in x.get("rows", [])]
    )


def monthly_summary(coverage):
    if 10 in coverage["disabled"]:
        calc = "已排除 CA-10，未执行排放复算"
    else:
        calc = f"已复算 {coverage['calculated']}/12 个月，逐月对比 {coverage['compared']} 个月"
    return (
        f"{coverage['year']} 年台账覆盖 {coverage['supplied']}/12 个月，边界与方法一致 {coverage['aligned']} 个月。"
        f"{calc}。另有 {coverage['excluded']} 行不在本年。"
    )


def reasons(month):
    return "、".join(item["label"] for item in month["issues"])


def supplement(month):
    return " ".join(item["action"] for item in month["issues"])


# Adapted from OfinTech Desk files/xlsx.py (_note / _write_cell), Apache-2.0.
# See NOTICE.md. Use XlsxWriter and fixed targets within the same workbook.
def comment(sheet, row, col, lines):
    note = "\n".join(lines)[:1500]
    height = min(68 + 18 * note.count("\n") + len(note) // 2, 320)
    sheet.write_comment(
        row, col, note, {"author": "审迹", "width": 340, "height": height}
    )


def link(sheet, row, col, tab, destination, label):
    sheet.write_url(row, col, f"internal:'{tab}'!A{destination}", string=label)


def excel(c):
    out = io.BytesIO()
    w = xlsxwriter.Workbook(
        out, {"strings_to_urls": False, "strings_to_formulas": False}
    )

    def style(**kw):
        return w.add_format(
            dict(font_name="Microsoft YaHei", font_size=10, valign="vcenter", **kw)
        )

    top = style(bg_color="#123843", font_color="white", bold=True)
    header = style(bg_color="#13796C", font_color="white", bold=True)
    body = style(text_wrap=True, bottom=1, bottom_color="#DBE6EA", font_color="#183441")
    num = style(
        num_format="#,##0.0000########;[Red](#,##0.0000########);0.0000",
        font_color="#006555",
    )
    r = c["result"]
    p = c["plan"]
    m = p["meta"]
    coverage = r["coverage"]
    months = {month["month"]: month for month in coverage["months"]}
    sources = {source["id"]: source for source in coverage["sources"]}

    def sheet(name, h, data):
        s = w.add_worksheet(name)
        s.hide_gridlines(2)
        s.freeze_panes(2, 1)
        s.set_landscape()
        s.fit_to_pages(1, 0)
        s.repeat_rows(0, 1)
        s.merge_range(
            0,
            0,
            0,
            len(h) - 1,
            "审迹    /    "
            + name
            + "    ·    "
            + m["company"]
            + "    V"
            + str(c["version"]),
            top,
        )
        s.set_row(0, 32)
        s.set_row(1, 28)
        s.write_row(1, 0, h, header)
        for i, label in enumerate(h):
            s.set_column(
                i,
                i,
                50
                if label
                in (
                    "内容",
                    "审计事实",
                    "证据",
                    "原文",
                    "追加程序",
                    "说明",
                    "记录",
                    "具体行动",
                    "触发依据",
                )
                else 22,
            )
        for i, row in enumerate(data, 2):
            s.set_row(i, max(40, min(360, 20 + max(len(str(x)) for x in row) * 0.96)))
            for j, x in enumerate(row):
                if isinstance(x, tuple):
                    s.write_formula(i, j, x[0], num, x[1])
                elif isinstance(x, D):
                    s.write_number(i, j, float(x), num)
                else:
                    # Explicit strings also keep array-like "{=...}" opinions inert.
                    if x is None or x == "":
                        s.write_blank(i, j, None, body)
                    else:
                        s.write_string(i, j, str(x), body)
        if data:
            s.autofilter(1, 0, len(data) + 1, len(h) - 1)
        return s

    sheet(
        "01 审计说明",
        ["事项", "内容"],
        [
            ["企业", m["company"]],
            ["报告期间", m["year"]],
            ["行业", m.get("industry")],
            ["边界", m.get("boundary")],
            ["方法", m["method"]],
            ["资料摘要 SHA256", str(c["hashes"])],
            [
                "限制",
                "辅助核查，不构成鉴证意见。多项发现可能涉及同一差异，不得直接相加。",
            ],
            ["页数", c["pages"]],
            ["覆盖提示", "；".join(c["skipped"]) or "文本解析未报告缺页"],
            ["因子来源", m.get("source")],
            ["核查版本", c["version"]],
            ["外购电力月度证据", monthly_summary(coverage)],
            [
                "复核提示",
                "表 05 查月度状态与原行，表 07 查待办，表 09 查因子来源。覆盖按月份计数，不能代表排放量覆盖率。",
            ],
            ["计划因子适用年度", m.get("factorYear")],
            *(
                [["电力排放口径", r["electricity"]["note"]]]
                if r.get("electricity", {}).get("note")
                else []
            ),
            *([["资料性质", "模拟练习，仅供体验"]] if c.get("practice") else []),
        ],
    )
    sheet(
        "02 风险评估",
        ["维度", "程序数", "完成或异常", "发现数", "高风险数"],
        [
            [
                dim,
                len(g),
                sum(x["status"] in ["发现异常", "已完成"] for x in g),
                len(i),
                sum(x["level"] == "高" for x in i),
            ]
            for dim in ["物理真实性", "数据一致性", "文本逻辑性"]
            for g in [[x for x in r["procedures"] if x["dim"] == dim]]
            for i in [[x for x in r["items"] if x["dim"] == dim]]
        ],
    )
    sheet(
        "03 审计程序",
        ["索引", "目标", "方式", "状态", "说明", "追加程序"],
        [
            [a[k] for k in ("code", "goal", "test", "status", "note", "extra")]
            for a in r["procedures"]
        ],
    )
    sheet(
        "04 碳排放指标",
        [
            "指标",
            "年份",
            "原始提取",
            "确认数值",
            "输入单位",
            "标准值",
            "标准单位",
            "索引",
            "提取方式",
            "状态",
        ],
        [
            [
                labels[x["key"]],
                x["year"],
                x["original"],
                dec(x["raw"]) if x["raw"].strip() else "",
                x["unit"],
                D(x["value"]) if x["value"] else "",
                x["standard"],
                f"E{x['ref'] + 1}",
                x["method"],
                "确认" if x["enabled"] else "排除",
            ]
            for x in r["metrics"]
        ],
    )
    records = []
    positions = {}
    for i, x in enumerate(r["rows"], 3):
        positions[x["month"]] = i
        month = months.get(x["month"])
        source = sources.get(x.get("sourceId"))

        def f(k, formula):
            return ("=" + formula, float(x[k])) if k in x else ""

        records.append(
            [
                x["month"],
                x["row"],
                *[
                    D(x[k]) if x[k] else ""
                    for k in ("power", "output", "factor", "electric")
                ],
                f("calc", f"C{i}*E{i}/1000"),
                f("diff", f"G{i}-F{i}"),
                f("usage", f'IFERROR(C{i}/D{i},"")'),
                f("intensity", f'IFERROR(G{i}/D{i},"")'),
                " · ".join(filter(None, [x.get("skip"), x["note"]])),
                source["title"] if source else x["source"],
                x.get("sourceId", ""),
                source["year"] if source else x.get("factorYear", ""),
                month["status"] if month else "非本年度",
                reasons(month) if month else "",
                f"L{x['row']}",
            ]
        )
    for month in months.values():
        if month["row"] is None:
            positions[month["month"]] = len(records) + 3
            records.append(
                [month["month"]] + [""] * 13 + [month["status"], reasons(month)]
            )
    for x in r["comparisons"]:
        i = len(records) + 3
        records.append(
            [
                x["label"],
                x["unit"],
                "",
                "",
                "",
                D(x["reported"]),
                D(x["calc"]),
                (f"=G{i}-F{i}", float(x["difference"])),
                "",
                "",
                refs(x, c),
            ]
        )
    for part in r.get("breakdown", []):
        records.append(
            [
                "差异分解 · " + part["label"],
                "tCO2e",
                "",
                "",
                "",
                "",
                "",
                D(part["value"]),
                "",
                "",
                refs(part, c),
            ]
        )
    calculation = sheet(
        "05 排放复算",
        [
            "月份或汇总",
            "行或单位",
            "电量 kWh",
            "产量 t",
            "因子 kgCO2e/kWh",
            "披露值",
            "复算值",
            "差异",
            "单位电耗",
            "电力排放强度",
            "说明",
            "因子来源",
            "因子索引",
            "适用年度",
            "月度覆盖",
            "待核事项",
            "台账索引",
        ],
        records,
    )
    sheet(
        "06 洗绿风险发现",
        [
            "索引",
            "等级",
            "事项",
            "审计事实",
            "触发依据",
            "证据",
            "可能解释",
            "追加程序",
        ],
        [
            [
                x["id"],
                x["level"],
                x["title"],
                x["fact"],
                x["reason"],
                refs(x, c),
                x["explain"],
                x["action"],
            ]
            for x in r["items"]
        ],
    )
    existing = [
        [
            x["id"],
            x["level"],
            x["need"],
            x["action"],
            c["reviews"].get(x["id"], {}).get("status", "待补证"),
        ]
        for x in r["items"]
    ] + [
        [a["code"], "待定", a["need"], a["action"], "证据不足"]
        for a in r["procedures"]
        if a["status"] == "证据不足"
    ]
    pending = [month for month in months.values() if month["issues"]]
    needs = sheet(
        "07 补充资料清单",
        ["关联事项", "优先级", "资料", "具体行动", "状态", "复算定位"],
        existing
        + [
            [
                month["month"],
                "月度复核",
                reasons(month),
                supplement(month),
                "待核对" if month["status"] == "可复算" else "待补证",
            ]
            for month in pending
        ],
    )
    for i, month in enumerate(pending, len(existing) + 2):
        link(
            needs,
            i,
            5,
            "05 排放复算",
            positions[month["month"]],
            "查看 " + month["month"],
        )
    sheet(
        "08 整改复核",
        ["版本", "编号", "状态", "记录", "责任人", "计划日", "整改措施", "复核意见"],
        [
            [h["version"], x["id"], "原发现", x["fact"]]
            for h in c["history"]
            for x in h["items"]
        ]
        + [
            [
                x.get(k, "")
                for k in (
                    "version",
                    "id",
                    "status",
                    "reply",
                    "owner",
                    "due",
                    "action",
                    "opinion",
                )
            ]
            for x in c["log"]
        ],
    )
    ids = sorted(
        set(
            [x["ref"] for x in r["metrics"]]
            + c["claims"]
            + [i for s in c.get("_statements", {}).values() for i in s["refs"]]
            + [i for part in r.get("breakdown", []) for i in part["refs"]]
            + [i for x in r["items"] for i in x["refs"]]
            + [i for source in sources.values() for i in source["refs"]]
        )
    )
    source_start = 3 + len(ids) + len(r["rows"])
    source_positions = {key: i for i, key in enumerate(sources, source_start)}
    evidence = sheet(
        "09 证据索引",
        ["编号", "资料", "位置", "原文", "坐标或来源说明", "关联位置"],
        [
            [f"E{i + 1}", c["name"], f"P{v['page']}", v["text"], str(v["box"])]
            for i in ids
            for v in [c["chunks"][i]]
        ]
        + [
            [
                f"L{x['row']}",
                x["sheet"],
                x["row"],
                x["month"] + " " + x["note"],
                "原表因子来源 "
                + (x["source"] or "未填")
                + "，适用年度 "
                + (x.get("factorYear") or "未填"),
            ]
            for x in r["rows"]
        ]
        + [
            [
                source["id"],
                source["title"],
                "适用年度 " + (source["year"] or "未填"),
                "、".join(
                    f"P{c['chunks'][i]['page']} · E{i + 1}" for i in source["refs"]
                )
                or "未匹配报告原文",
                f"来源取自{source['origin']}，年度取自{source['yearOrigin']}。需核实因子原始文件。",
            ]
            for source in sources.values()
        ],
    )
    for i, x in enumerate(r["rows"], 2):
        raw_position = len(ids) + i + 1
        link(calculation, i, 16, "09 证据索引", raw_position, f"L{x['row']}")
        link(evidence, raw_position - 1, 5, "05 排放复算", i + 1, x["month"])
        if x["month"] not in months:
            continue
        source = sources.get(x.get("sourceId"))
        lines = [f"{x['sheet']} · 原行 {x['row']} · {x['month']}"]
        if source:
            key = source["id"]
            link(calculation, i, 12, "09 证据索引", source_positions[key], key)
            lines.append(f"{key}  {source['title']}（{source['origin']}）")
            lines.append(
                f"适用年度 {source['year'] or '未填'}（{source['yearOrigin']}）"
            )
        else:
            lines.append("未提供有效的因子来源，请先补证。")
        if pending_note := supplement(months[x["month"]]):
            lines.append(pending_note)
        comment(calculation, i, 4, lines)
    for key, source in sources.items():
        if source["refs"]:
            ref = source["refs"][0]
            link(
                evidence,
                source_positions[key] - 1,
                5,
                "09 证据索引",
                ids.index(ref) + 3,
                f"E{ref + 1}",
            )
    sheet(
        "10 声明核验",
        ["编号", "章节", "页", "原文", "结论", "评分", "规则版本", "证据"],
        [
            [
                s["id"],
                s["heading"],
                s["page"],
                s["raw"],
                s["outcome"],
                s["score"],
                s["ruleVersion"],
                refs(s, c),
            ]
            for s in c.get("_statements", {}).values()
        ],
    )
    sheet(
        "11 判断记录",
        ["版本", "规则版本", "编号", "原文", "判断", "意见", "发现", "时间戳"],
        [
            [
                d[k]
                for k in (
                    "version",
                    "ruleVersion",
                    "id",
                    "text",
                    "decision",
                    "opinion",
                    "finding",
                    "at",
                )
            ]
            for d in c.get("_decisions", [])
        ],
    )
    versions = {
        **c.get("_versions", {}),
        c.get("ruleVersion", ""): c.get("_rules", DEFAULTS),
    }
    sheet(
        "12 识别规则",
        ["版本", "编号", "名称", "权重", "词项"],
        [
            [v, r["code"], r["name"], r["weight"], "、".join(r["terms"])]
            for v, rules in versions.items()
            for r in rules
        ],
    )
    changes, appendix = review_sections(c["log"])
    if changes:
        sheet(
            "13 协作追溯",
            ["记录号", "版本", "编号", "事项", "操作", "建议来源", "意图", "改前", "改后", "时间戳（秒）"],
            changes,
        )
        sheet(
            "14 协作依据",
            ["记录号", "版本", "编号", "审计事实", "证据", "报告 SHA-256", "台账 SHA-256"],
            appendix,
        )
    w.close()
    return out.getvalue()


def report(c, word=False):
    if word:
        from docx import Document

        document = Document()
        document.add_heading("审迹 / 碳排放报告风险核查报告", 0)
        document.add_paragraph(f"辅助核查成果，不构成正式鉴证意见 / V{c['version']}")
    else:
        doc = pdf.open()
    r = c["result"]
    m = c["plan"]["meta"]

    def new():
        nonlocal page, y
        page = doc.new_page()
        page.draw_rect((0, 0, 595, 75), color=None, fill=(0.03, 0.25, 0.24))
        page.insert_text(
            (42, 47),
            "审迹    /    碳排放报告风险核查报告",
            fontname="china-s",
            fontsize=18,
            color=(1, 1, 1),
        )
        page.insert_text(
            (42, 805),
            f"辅助核查成果，不构成正式鉴证意见     /     V{c['version']}     /     {len(doc)}",
            fontname="china-s",
            fontsize=9,
            color=(0.33, 0.43, 0.44),
        )
        y = 112

    page = None
    y = 0
    if not word:
        new()

    def line(t, bold=False):
        nonlocal y
        import re

        if word:
            if bold:
                document.add_heading(t, 1)
            else:
                document.add_paragraph(t)
            return
        size = 14 if bold else 11
        for part in textwrap.wrap(str(t), 35 if bold else 46, break_on_hyphens=False):
            if y > 763:
                new()
            offset = 42
            for run in re.findall(r"[ -~]+|[^ -~]+", part):
                font = ("hebo" if bold else "helv") if run.isascii() else "china-s"
                page.insert_text(
                    (offset, y),
                    run,
                    fontname=font,
                    fontsize=size,
                    color=(0.02, 0.43, 0.36) if bold else (0.12, 0.23, 0.27),
                )
                offset += pdf.get_text_length(run, fontname=font, fontsize=size)
            y += 23 if bold else 18
        y += 6

    if c.get("practice"):
        line("模拟练习，仅供体验", True)
    line(m["company"] + "  /  " + m["year"] + "年度", True)
    line(f"组织边界  {m['boundary']}    核算方法  {m['method']}")
    line(
        f"报告共 {c['pages']} 页，台账 {len(r['rows'])} 行。发现 {len(r['items'])} 项，证据不足程序 {sum(a['status'] == '证据不足' for a in r['procedures'])} 项。各发现可能重叠，不得直接累加。"
    )
    line(
        "覆盖提示  "
        + (
            "；".join(c["skipped"])
            or "文本解析未报告缺页，图像与漏识别内容仍需人工核对。"
        )
    )
    line(f"声明核验 {c.get('statementCount', 0)} 条 · 规则 {c.get('ruleVersion', '')}")
    coverage = r["coverage"]
    if r.get("electricity", {}).get("note"):
        line("电力排放口径　" + r["electricity"]["note"])
        line(
            "因子来源　"
            + str(m.get("source") or "待核")
            + "　适用年度　"
            + str(m.get("factorYear") or "待核")
        )
    line("外购电力月度证据", True)
    line(monthly_summary(coverage))
    if not coverage["supplied"]:
        line(
            "未提供本年台账。请补充月度用电明细、结算单和因子文件，不能据此判断排放为零。"
        )
    else:
        for month in coverage["months"]:
            if month["issues"]:
                at = f" · 原行 {month['row']}" if month["row"] else ""
                line(f"{month['month']}{at}　{reasons(month)}。{supplement(month)}")
        for source in coverage["sources"]:
            line(
                f"{source['id']}　{source['title'][:120]}（{source['origin']}）　适用年度 {source['year'][:16] or '待补'}"
            )
        line("按月计数。因子文件和实际用电范围仍需人工核证，详见底稿表 05、07 和 09。")
    for part in r.get("breakdown", []):
        line(part["label"] + "  " + fmt(D(part["value"])) + " tCO2e  " + refs(part, c))
    for x in r["comparisons"]:
        line(
            f"{x['label']}  复算 {fmt(D(x['calc']))}  披露 {fmt(D(x['reported']))}  差异 {fmt(D(x['difference']))} {x['unit']}"
        )
    for x in r["items"]:
        if y > 610:
            new()
        line(x["id"] + "   " + x["title"] + "   /   " + x["level"], True)
        line(x["fact"])
        line("证据  " + refs(x, c))
        line("可能解释  " + x["explain"])
        line("追加程序  " + x["action"])
        a = c["reviews"].get(x["id"], {})
        line("复核  " + a.get("status", "待补证") + "  " + a.get("opinion", ""))
    line("需追加资料的程序", True)
    for a in r["procedures"]:
        if a["status"] == "证据不足":
            line(a["code"] + "  " + a["need"])
    if c["history"]:
        line("整改前后记录", True)
    for h in c["history"]:
        for x in h["items"]:
            line(
                f"V{h['version']}  {x['id']}  "
                + x["fact"]
                + "  "
                + c["reviews"].get(x["id"], {}).get("status", "待复核")
            )
    if word:
        out = io.BytesIO()
        document.save(out)
        return out.getvalue()
    data = doc.tobytes(deflate=True)
    doc.close()
    return data
