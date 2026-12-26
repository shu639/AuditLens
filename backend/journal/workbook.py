"""Synthetic source material and self-contained review workpapers."""

from datetime import datetime
from functools import lru_cache
from io import BytesIO

import xlsxwriter

from .rules import RULES, VERSION

HEADERS = [
    "账簿",
    "记账日期",
    "凭证字",
    "凭证号",
    "科目编码",
    "科目名称",
    "摘要",
    "借方金额",
    "贷方金额",
    "制单人",
    "审核人",
]
SAMPLES = [
    ("总额平衡但单张不平", "两张凭证分别相差正负 200 元"),
    ("相同分录与制审同人", "三行凭证顺序不同，核对是否重复"),
    ("跨月同号与红字", "保留冲销方向，区分不同会计月份"),
]


def sample_rows(n):
    def voucher(day, number, memo, lines, maker="经办甲", checker="复核乙"):
        return [
            [
                "模拟账簿",
                day,
                "记",
                number,
                code,
                name,
                memo,
                debit,
                credit,
                maker,
                checker,
            ]
            for code, name, debit, credit in lines
        ]

    if n == 0:
        return voucher(
            "2026-03-02",
            "001",
            "维修费",
            [("6602", "管理费用", 1200, None), ("1002", "银行存款", None, 1000)],
        ) + voucher(
            "2026-03-02",
            "002",
            "运输费",
            [("6601", "销售费用", 800, None), ("1002", "银行存款", None, 1000)],
        )
    if n == 1:
        purchase = [
            ("1403", "原材料", 800, None),
            ("2221", "应交税费", 104, None),
            ("2202", "应付账款", None, 904),
        ]
        return (
            voucher("2026-03-07", "003", "购料 A", purchase)
            + voucher(
                "2026-03-07", "004", "购料 B", reversed(purchase), checker="经办甲"
            )
            + voucher(
                "2026-03-09",
                "005",
                "结清货款",
                [("2202", "应付账款", 904, None), ("1002", "银行存款", None, 904)],
                checker=None,
            )
        )
    if n == 2:
        return voucher(
            "2026-03-31",
            "001",
            "计提费用",
            [
                ("6602", "管理费用", 1600.25, None),
                ("2241", "其他应付款", None, 1600.25),
            ],
        ) + voucher(
            "2026-04-01",
            "001",
            "红字冲回",
            [
                ("6602", "管理费用", -1600.25, None),
                ("2241", "其他应付款", None, -1600.25),
            ],
        )
    raise ValueError("请选用内置模拟案例")


def create():
    out = BytesIO()
    book = xlsxwriter.Workbook(
        out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False}
    )
    header = book.add_format(
        {
            "bold": True,
            "font_color": "white",
            "bg_color": "#292C32",
            "valign": "vcenter",
        }
    )
    money = book.add_format({"num_format": "#,##0.00;[Red]-#,##0.00;0.00"})
    text = book.add_format({"num_format": "@", "valign": "vcenter", "text_wrap": True})
    return out, book, header, money, text


def table(book, name, labels, widths, header):
    sheet = book.add_worksheet(name)
    sheet.write_row(0, 0, labels, header)
    sheet.set_row(0, 26)
    sheet.freeze_panes(1, 1)
    sheet.repeat_rows(0)
    sheet.set_landscape()
    sheet.fit_to_pages(1, 0)
    for i, width in enumerate(widths):
        sheet.set_column(i, i, width)
    return sheet


@lru_cache(maxsize=3)
def template(n):
    rows = sample_rows(n)
    out, book, header, money, text = create()
    # The same example must have the same file digest at check and export time.
    book.set_properties({"created": datetime(2026, 1, 1)})
    sheet = table(
        book, "序时账", HEADERS, [18, 16, 12, 16, 16, 24, 36, 18, 18, 16, 16], header
    )
    for i, row in enumerate(rows, 1):
        for j, val in enumerate(row):
            sheet.write(i, j, val, money if j in (7, 8) else text)
    for j in (0, 2, 3, 4, 9, 10):
        sheet.set_column(j, j, 18, text)
    sheet.write_comment(
        "A1",
        "模拟资料。请替换全部示例行，逐行填全账簿、日期、凭证字、凭证号、科目和借方或贷方。仅支持人民币元，红字按原方向填写负数。",
    )
    book.close()
    return out.getvalue()


def workbook(result, reviews):
    out, book, header, money, text = create()
    totals = result["totals"]
    overview = table(
        book,
        "核查概览",
        ["核对项目", "结果", "来源控制数", "导入减来源"],
        [28, 78, 22, 22],
        header,
    )
    rows = [
        ("来源文件", result["name"]),
        ("首表", result["sheet"]),
        ("原件 SHA-256", result["digest"]),
        ("规则版本", VERSION),
        ("分录行数", totals["rows"]),
        ("借方合计", totals["debit"]),
        ("贷方合计", totals["credit"]),
        ("凭证数", totals["vouchers"]),
        ("命中凭证数", totals["flagged"]),
        ("疑似重复组数", len(result["groups"])),
        ("已填复核意见", len(reviews)),
        (
            "大额门槛",
            result["threshold"] if result["threshold"] is not None else "未启用",
        ),
        ("范围", "人民币元。账簿、记账年月、凭证字和凭证号共同识别一张凭证。"),
        ("控制数", "空白表示未提供独立控制数。核对一致不保证原始资料完整。"),
        ("提示", "同一凭证可命中多项。线索不能直接认定违规，金额不得叠加为损失。"),
        ("来源列", "、".join(result["columns"].values())),
    ]
    for i, (label, value) in enumerate(rows, 1):
        overview.write(i, 0, label)
        if label in ("借方合计", "贷方合计", "大额门槛") and isinstance(value, int):
            overview.write_number(i, 1, value / 100, money)
        else:
            overview.write(i, 1, value, text)
        if label in ("范围", "控制数", "提示", "来源列", "来源文件"):
            overview.set_row(i, 55)
    for i, key in enumerate(("rows", "debit", "credit"), 5):
        source = result["controls"].get(key)
        if source is not None:
            scale = 1 if key == "rows" else 100
            fmt = None if key == "rows" else money
            overview.write_number(i, 2, source / scale, fmt)
            overview.write_formula(
                i,
                3,
                f"=ROUND(B{i + 1}-C{i + 1},2)",
                fmt,
                (totals[key] - source) / scale,
            )

    register = table(
        book,
        "凭证清单",
        [
            "索引",
            "账簿",
            "记账日期",
            "凭证字",
            "凭证号",
            "借方",
            "贷方",
            "借减贷",
            "大额比较值",
            "行数",
            "命中规则",
            "重复组",
            "复核状态",
            "复核依据",
        ],
        [12, 20, 16, 14, 18, 21, 21, 21, 21, 10, 46, 14, 16, 66],
        header,
    )
    evidence = table(
        book,
        "原表分录",
        ["索引", "首表行号", *HEADERS, "制审比对"],
        [12, 13, 18, 16, 12, 16, 18, 26, 48, 21, 21, 18, 18, 18],
        header,
    )
    last_row = totals["rows"] + 1
    line_no = 0
    for i, v in enumerate(result["entries"], 1):
        register.write_row(
            i, 0, [v["id"], v["book"], v["date"], v["kind"], v["number"]]
        )
        for x in v["lines"]:
            line_no += 1
            evidence.write_row(
                line_no,
                0,
                [
                    v["id"],
                    x["row"],
                    v["book"],
                    v["date"],
                    v["kind"],
                    v["number"],
                    x["account"] if "account" in result["columns"] else "",
                    x["accountName"]
                    if "account" in result["columns"]
                    else x["account"],
                    x["memo"],
                ],
            )
            evidence.write_number(line_no, 9, x["debit"] / 100, money)
            evidence.write_number(line_no, 10, x["credit"] / 100, money)
            state = (
                "缺标识"
                if not (x["maker"] and x["checker"])
                else ("同人" if x["maker"] == x["checker"] else "不同")
            )
            evidence.write_row(line_no, 11, [x["maker"], x["checker"], state])
        for j, (key, letter) in enumerate((("debit", "J"), ("credit", "K")), 5):
            register.write_formula(
                i,
                j,
                # Use the stable voucher ID even if the evidence sheet is sorted.
                f"=ROUND(SUMIF('原表分录'!$A$2:$A${last_row},$A{i + 1},"
                f"'原表分录'!${letter}$2:${letter}${last_row}),2)",
                money,
                v[key] / 100,
            )
        register.write_formula(
            i, 7, f"=ROUND(F{i + 1}-G{i + 1},2)", money, v["difference"] / 100
        )
        register.write_number(i, 8, v["size"] / 100, money)
        review = reviews.get(v["id"])
        register.write_row(
            i,
            9,
            [
                len(v["lines"]),
                "、".join(RULES[k]["name"] for k in v["flags"]) or "未命中",
                v.get("group", ""),
                review.status if review else "待复核",
            ],
        )
        register.write(i, 13, review.note if review else "", text)
        if review:
            register.set_row(
                i,
                min(
                    400,
                    max(
                        32, 16 * (1 + len(review.note) // 28 + review.note.count("\n"))
                    ),
                ),
            )
    register.autofilter(0, 0, totals["vouchers"], 13)
    evidence.autofilter(0, 0, line_no, 13)
    rules = table(
        book,
        "规则与覆盖",
        ["规则", "可检查范围", "命中凭证数", "判断方法", "后续程序"],
        [18, 25, 16, 60, 60],
        header,
    )
    for i, (code, rule) in enumerate(RULES.items(), 1):
        scope = f"{totals['vouchers']} 张凭证"
        if code == "sameUser":
            scope = f"{totals['compared']} / {totals['rows']} 行"
        if code == "large" and result["threshold"] is None:
            scope = "未启用"
        rules.write_row(
            i,
            0,
            [
                rule["name"],
                scope,
                result["counts"][code]
                if scope != "未启用"
                and not (code == "sameUser" and totals["compared"] == 0)
                else "—",
            ],
        )
        rules.write_row(i, 3, [rule["test"], rule["next"]], text)
        rules.set_row(i, 62)
    book.close()
    return out.getvalue()
