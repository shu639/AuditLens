"""Synthetic source material and self-contained review workpapers."""

from datetime import datetime
from functools import lru_cache

from backend.shared.workbooks import create, table

from .rules import RULES, VERSION
from .trace import Mapping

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


def plain_text(sheet, row, col, value, style=None):
    # Even array-looking strings such as "{=...}" remain literal text.
    if value:
        return sheet.write_string(row, col, value, style)
    return sheet.write_blank(row, col, None, style)


def trace_sheets(book, result, trace, header, text):
    def add_rows(name, labels, widths, rows):
        sheet = table(book, name, labels, widths, header)
        for i, values in enumerate(rows, 1):
            height = 1
            for j, value in enumerate(values):
                if isinstance(value, int):
                    sheet.write_number(i, j, value)
                else:
                    plain_text(sheet, i, j, value, text)
                    height = max(
                        height,
                        len(value) // max(5, widths[j] // 2) + value.count("\n") + 1,
                    )
            sheet.set_row(i, min(400, max(35, 16 * height)))
        if rows:
            sheet.autofilter(0, 0, len(rows), len(labels) - 1)

    add_rows(
        "补证清单",
        [
            "凭证索引",
            "凭证号",
            "当前补证事项（不改变复核状态）",
            "线索",
            "来源摘要",
            "核查版本",
        ],
        [15, 18, 68, 36, 35, 35],
        [
            [
                v["id"],
                v["number"],
                trace.active[v["id"]],
                "、".join(RULES[c]["name"] for c in v["flags"]) or "未命中",
                result["digest"],
                result["revision"],
            ]
            for v in result["entries"]
            if v["id"] in trace.active
        ],
    )
    add_rows(
        "协作追溯",
        [
            "记录号",
            "凭证索引",
            "操作",
            "来源",
            "建议类型",
            "原行索引",
            "改前",
            "改后",
            "客户端时间戳（毫秒）",
            "核查版本",
        ],
        [12, 16, 16, 23, 16, 30, 55, 55, 27, 36],
        [
            [
                i,
                e.voucher,
                f"撤销 #{e.undo}" if e.undo else "人工确认",
                e.source,
                RULES[e.intent]["name"]
                if e.intent in RULES
                else {"brief": "精简", "note": "复核", "proof": "补证"}[e.intent],
                "、".join(e.refs),
                e.before,
                e.after,
                e.at,
                result["revision"],
            ]
            for i, e in enumerate(trace.events, 1)
        ],
    )
    relations = []
    for number, role, key in trace.links:
        obj = trace.objects[key]
        relations.append(
            [
                number,
                trace.events[number - 1].voucher,
                role,
                obj.kind,
                obj.location,
                obj.key,
                obj.parent,
            ]
        )
    add_rows(
        "证据关系",
        ["记录号", "凭证索引", "关系", "对象类型", "位置", "对象标识", "所属对象"],
        [12, 15, 16, 20, 32, 42, 42],
        relations,
    )


def workbook(result, reviews, trace: Mapping | None = None):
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
    overview.add_write_handler(str, plain_text)
    if trace:
        rows.extend(
            [
                (
                    "补证清单",
                    f"当前有 {len(trace.active)} 张凭证待补件。补证和撤销均不计入已填复核意见。",
                ),
                (
                    "追溯",
                    "按记录号核对协作追溯和证据关系。reads 对应窗口引用，writes 仅指补证清单。凭证金额按全部原行计算。",
                ),
            ]
        )
    for i, (label, value) in enumerate(rows, 1):
        overview.write(i, 0, label)
        if label in ("借方合计", "贷方合计", "大额门槛") and isinstance(value, int):
            overview.write_number(i, 1, value / 100, money)
        else:
            overview.write(i, 1, value, text)
        if label in (
            "范围",
            "控制数",
            "提示",
            "来源列",
            "来源文件",
            "补证清单",
            "追溯",
        ):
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
    register.add_write_handler(str, plain_text)
    evidence.add_write_handler(str, plain_text)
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
    if trace:
        trace_sheets(book, result, trace, header, text)
    book.close()
    return out.getvalue()
