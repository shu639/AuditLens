from io import BytesIO
from datetime import date
import re
import pymupdf as pdf
import xlsxwriter
from backend.shared.retrieval import rank
from .rules import D, fields, detect


def sample(n):
    doc = pdf.open()
    page = doc.new_page(width=595, height=842)
    title = ["智能设备采购合同", "办公家具采购合同", "检测仪器采购合同"][n]
    seller = ["启明精密设备有限公司", "林川家居有限公司", "景和仪器有限公司"][n]
    no = f"CG-2025-00{n + 1}"
    total = [1000000, 480000, 650000][n]

    def line(y, t, size=13):
        page.insert_text(
            (56, y), t, fontname="china-s", fontsize=size, color=(0.09, 0.16, 0.25)
        )

    line(75, title, 23)
    line(115, "合同编号：" + no)
    line(150, "甲方：星海科技有限公司")
    line(180, "乙方：" + seller)
    line(220, "第一条　采购价款", 16)
    line(254, f"合同总金额：人民币 {total:,} 元（含税）。")
    line(305, "第二条　付款方式", 16)
    line(345, "2.1　预付款：合同签订后支付合同总金额的30%。")
    line(387, "2.2　验收款：设备验收合格后支付合同总金额的60%。")
    line(429, "2.3　质保金：验收满一年后支付合同总金额的10%。")
    line(490, "第三条　结算约定", 16)
    line(530, "所有款项应汇入乙方指定的对公账户。")
    line(570, "合同变更须经双方书面确认。")
    line(660, "签订日期：2025年01月10日")
    line(790, "审迹  /  模拟资料，仅供演示                                      01", 10)
    data = doc.tobytes(deflate=True)
    doc.close()
    output = BytesIO()
    book = xlsxwriter.Workbook(output)
    ws = book.add_worksheet("付款明细")
    ws.set_column(0, 6, 23)
    ws.set_column(2, 2, 32)
    ws.write_row(
        0,
        0,
        [a.split("|")[0] for a in fields.values()],
        book.add_format({"bg_color": "#123752", "font_color": "white", "bold": True}),
    )
    ws.freeze_panes(1, 0)
    vals = [
        [
            ("01-15", 300000, "预付款"),
            ("04-12", 400000, "验收款"),
            ("05-21", 280000, "验收款"),
            ("09-10", 100000, "质保金"),
        ],
        [
            ("01-17", 144000, "预付款"),
            ("05-01", 144000, "验收款"),
            ("05-01", 144000, "验收款"),
        ],
        [("01-22", 195000, "预付款"), ("04-03", 390000, "验收款")],
    ][n]
    for i, (day, amt, stage) in enumerate(vals, 1):
        ws.write_row(
            i,
            0,
            [
                "2025-" + day,
                amt,
                seller if n != 1 or i > 1 else "林川商贸有限公司",
                f"PAY-{i:03}",
                no,
                stage,
                "成功",
            ],
        )
    book.close()
    return data, output.getvalue()


def read_pdf(data):
    chunks = []
    with pdf.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass or not 1 <= len(doc) <= 100:
            raise ValueError("请上传未加密且不超过 100 页的 PDF")
        for page in doc:
            heading = ""
            for b in page.get_text("blocks", sort=True):
                if b[6] != 0:
                    continue
                t = b[4].strip()
                if not t:
                    continue
                if re.match(r"第.{1,6}[条章]", t):
                    heading = t.splitlines()[0][:50]
                for start in range(0, len(t), 500):
                    chunks.append(
                        dict(
                            page=page.number + 1,
                            box=list(b[:4]),
                            text=t[start : start + 500],
                            heading=heading,
                        )
                    )
                if len(chunks) > 2500:
                    raise ValueError("合同文本过长，请截取相关章节")
    if sum(len(c["text"]) for c in chunks) < 15:
        raise ValueError("未找到文字，请使用文本型 PDF")
    return chunks


def draft(chunks, headers, demo=None):
    alltext = "\n".join(re.sub(r"\s", "", c["text"]) for c in chunks)

    def grab(p):
        m = re.search(p, alltext)
        return m[1] if m else ""

    total = grab(
        r"(?:合同总金?额|合同总价|含税总价)[：:为]?(?:人民币)?[￥¥]?([\d,.]+)(?=元|圆|\n|$)"
    )
    total = D(total.replace(",", "") or 0)
    stages = []
    for i, c in enumerate(chunks):
        text = re.sub(r"\s", "", c["text"])
        for clause in re.split("[。；]", text):
            m = re.search(
                r"(预付款|首付款|验收款|进度款|质保金|尾款|到货款|保证金)", clause
            )
            pct = re.search(r"(\d+(?:\.\d+)?)%|(\d+(?:\.\d+)?)％", clause)
            val = re.search(r"([\d,]+(?:\.\d+)?)元", clause)
            if not m or not (pct or val):
                continue
            ratio = D((pct[1] or pct[2]) if pct else 0)
            stages.append(
                dict(
                    name=m[1],
                    pct=ratio,
                    cap=D(val[1].replace(",", ""))
                    if val
                    else round(total * ratio / 100, 2),
                    condition=clause[:500],
                    evidence=i,
                    earliest=None,
                    source="",
                    retention="质保" in m[1],
                )
            )
    if demo != None:
        for s, day, source in zip(
            stages,
            ["2025-01-10", "2025-04-02", None],
            ["合同签订日期", "模拟验收单 YS-01", ""],
        ):
            s.update(earliest=day, source=source)
    return dict(
        total=total,
        number=grab(r"合同编号[：:]?([A-Za-z0-9/-]+)"),
        seller=grab(r"(?:乙方|收款方|卖方)[：:]([^\n，。]+)"),
        stages=stages,
        cutoff="2025-12-31" if demo != None else str(date.today()),
        mapping=detect(headers),
        assignments={},
    )


def preview(chunks):
    out = []
    for i in rank(chunks)[:30]:
        t = chunks[i]["text"]
        if not re.search(
            "付款|支付|预付|质保|验收|结算|金额|价款|尾款|保证金|到货款|进度款|应付|首款",
            t,
        ):
            continue
        t = re.sub(
            r"[\u4e00-\u9fffA-Za-z0-9（）]{2,}(?:公司|银行|集团|事务所)|\d{7,}|\S+@\S+",
            "[已隐藏]",
            t,
        )
        t = re.sub(
            r"(?:甲方|乙方|账号|地址|联系人|开户行|电话|代表|签名)[：:].*",
            "[已隐藏]",
            t,
        )
        out.append(dict(index=i, text=t))
        if len(out) >= 12:
            break
    return out
