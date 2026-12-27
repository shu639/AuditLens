"""Deterministic bank and ledger templates. All parties and accounts are fictional."""

from datetime import datetime
from functools import lru_cache

from backend.shared.workbooks import create, table

from .rules import DATE_LABEL, HEADERS, SIDE

# Day, signed amount from company perspective, reference, counterparty, memo, account.
SAMPLES = [
    {
        "title": "同号差额与双向未达",
        "detail": "找出 30 元差异、银行手续费和在途支出",
        "bank": [
            ("2026-06-02", 12800.50, "HK-001", "模拟商贸甲", "回款"),
            ("2026-06-03", -3160, "HK-002", "模拟物流乙", "运费"),
            ("2026-06-04", -25, "HK-003", "模拟银行", "手续费"),
            ("2026-06-04", 600, "", "模拟科技丙", "保证金"),
            ("2026-06-05", -1200, "HK-004", "模拟文具丁", "采购"),
        ],
        "book": [
            ("2026-06-03", 12800.50, "HK-001", "模拟商贸甲", "回款"),
            ("2026-06-03", -3190, "HK-002", "模拟物流乙", "运费"),
            ("2026-06-04", -880, "", "模拟设备戊", "在途支出"),
            ("2026-06-05", 600, "", "模拟科技丙", "保证金"),
            ("2026-06-05", -1200, "HK-004", "模拟文具丁", "采购"),
        ],
    },
    {
        "title": "同额多选与重复流水号",
        "detail": "辨别同额同日的不同往来，核对重复编号",
        "bank": [
            ("2026-05-07", 500, "", "模拟文具甲", "回款 A"),
            ("2026-05-07", 500, "", "模拟文具乙", "回款 B"),
            ("2026-05-08", -200, "ZF-18", "模拟服装丙", "付款 C"),
            ("2026-05-08", -200, "ZF-18", "模拟服装丙", "付款 D"),
        ],
        "book": [
            ("2026-05-07", 500, "", "模拟文具乙", "合同 B"),
            ("2026-05-07", 500, "", "模拟文具甲", "合同 A"),
            ("2026-05-08", -200, "ZF-18", "模拟服装丙", "采购 C"),
            ("2026-05-07", 500, "", "模拟文具甲", "另一账户", "模拟账户02"),
        ],
    },
    {
        "title": "跨月、反向与分币差异",
        "detail": "核对三天边界、收付方向及一分之差",
        "bank": [
            ("2026-05-31", 350.10, "Z-001", "模拟建材甲", "月末来款"),
            ("2026-06-01", -400, "Z-002", "模拟印刷乙", "付款"),
            ("2026-06-02", 0.10, "Z-003", "模拟电子丙", "尾款"),
            ("2026-06-03", 240, "Z-004", "模拟仪器丁", "迟记"),
        ],
        "book": [
            ("2026-06-03", 350.10, "Z-001", "模拟建材甲", "跨月入账"),
            ("2026-06-01", 400, "Z-002", "模拟印刷乙", "方向待核"),
            ("2026-06-02", 0.11, "Z-003", "模拟电子丙", "尾款"),
            ("2026-06-07", 240, "Z-004", "模拟仪器丁", "迟记"),
        ],
    },
    {
        "title": "合并付款与分笔到账",
        "detail": "核对 600 + 400、反向收款和两组同额解",
        "bank": [
            ("2026-06-02", -1000, "P-100", "模拟设备甲", "合付两张发票"),
            ("2026-06-04", 500, "S-120", "模拟贸易乙", "分次到账 A"),
            ("2026-06-06", 700, "S-120", "模拟贸易乙", "分次到账 B"),
            ("2026-06-08", -700, "", "模拟材料丙", "待查批次", "模拟账户02"),
            ("2026-06-09", -640.01, "", "模拟印务丁", "请核实分币差", "模拟账户03"),
        ],
        "book": [
            ("2026-06-02", -600, "P-100", "模拟设备甲", "设备 A"),
            ("2026-06-03", -400, "P-100", "模拟设备甲", "设备 B"),
            ("2026-06-07", 1200, "S-120", "模拟贸易乙", "合并入账"),
            ("2026-06-08", -500, "", "模拟材料丙", "材料", "模拟账户02"),
            ("2026-06-08", -200, "", "模拟材料丙", "附件 A", "模拟账户02"),
            ("2026-06-08", -200, "", "模拟材料丙", "附件 B", "模拟账户02"),
            ("2026-06-09", -400, "", "模拟印务丁", "印刷", "模拟账户03"),
            ("2026-06-09", -240, "", "模拟印务丁", "装订", "模拟账户03"),
        ],
    },
]


@lru_cache(maxsize=2 * len(SAMPLES))
def template(side, example):
    if side not in SIDE or not 0 <= example < len(SAMPLES):
        raise ValueError("请选择银行或账面模板及有效示例")
    buf, book, header, money, text = create()
    book.set_properties({"created": datetime(2026, 1, 1)})
    fields = [DATE_LABEL[side], *HEADERS]
    if side == "book":
        fields.append("凭证号")
    widths = [17, 22, 12, 24, 30, 20, 20, 36, 18]
    sheet = table(book, SIDE[side], fields, widths[: len(fields)], header)
    for j in (1, 3, 8):
        if j < len(fields):
            sheet.set_column(j, j, widths[j], text)
    for i, (day, value, ref, party, memo, *account) in enumerate(
        SAMPLES[example][side], 1
    ):
        sheet.write_row(
            i,
            0,
            [day, account[0] if account else "模拟账户01", "CNY", ref, party],
            text,
        )
        sheet.write_number(i, 5 if value > 0 else 6, abs(value), money)
        sheet.write(i, 7, memo, text)
        if side == "book":
            sheet.write(i, 8, f"记-{i:03}", text)
    sheet.write_comment(
        "A1",
        "模拟数据。请替换全部示例行，保留首行。收入和支出均按企业视角填写正数，每行只填一侧。银行账号、流水号和凭证号请用文本。",
    )
    book.close()
    return buf.getvalue()
