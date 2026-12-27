"""Export literal source snippets. Never let the XLSX writer reinterpret input."""

from backend.shared.workbooks import create, table

from .analysis import RULES


def write_row(sheet, row, values, fmt):
    for column, value in enumerate(values):
        if isinstance(value, int):
            sheet.write_number(row, column, value)
        else:
            sheet.write_string(row, column, value, fmt)
    sheet.set_row(row, 68)


def paper(result, reviews):
    out, book, header, _, text = create()
    summary = table(book, "01 原件与范围", ["核查项目", "内容"], [24, 100], header)
    details = [
        ("原件名称", result["name"]),
        ("原件 SHA-256", result["digest"]),
        ("复核版本", result["revision"]),
        ("规则版本", result["version"]),
        ("覆盖边界", result["boundary"]),
        (
            "外部连接部件",
            "有，未读取或刷新"
            if result["links"]
            else "未检出常见部件，仍请核对数据来源",
        ),
        (
            "复核进度",
            f"共 {len(result['items'])} 条线索，{len(reviews)} 条有人工记录。导出含全部工作表，未按页面筛选裁剪。",
        ),
        (
            "复查方法",
            "在已核实 SHA-256 的同一原表中按工作表和单元格定位。公式为纯文本，人工向制表人追查。指纹只标识线索，不能代替原件核对。",
        ),
        (
            "已查范围",
            "普通 A1 引用及错误标记。简单 SUM、SUBTOTAL(9/109) 和直接相加检查重叠。单段汇总检查相邻数字和同轴嵌套小计。",
        ),
        (
            "需另核实",
            "隐藏与筛选影响、跨表链路、间接循环、复杂函数、数组、名称及 Power Query 逻辑均需人工判断。",
        ),
    ]
    for row, pair in enumerate(details, 1):
        write_row(summary, row, pair, text)
    overview = table(
        book,
        "02 工作表",
        ["表名", "可见性", "单元格", "公式", "简单加总", "需人工解析", "线索"],
        [32, 16, 15, 15, 15, 16, 12],
        header,
    )
    for row, s in enumerate(result["sheets"], 1):
        write_row(
            overview,
            row,
            [
                s["name"],
                "隐藏" if s["hidden"] else "可见",
                s["cells"],
                s["formulas"],
                s["sums"],
                s["manual"],
                s["issues"],
            ],
            text,
        )
    overview.autofilter(0, 0, len(result["sheets"]), 6)
    records = table(
        book,
        "03 核查线索",
        [
            "工作表",
            "定位",
            "线索",
            "原公式或错误标记（文本）",
            "相关位置",
            "依据",
            "建议程序",
            "人工状态",
            "复核依据",
            "跟进人",
            "指纹",
            "规则",
            "行",
            "列",
        ],
        [23, 12, 27, 39, 24, 46, 42, 15, 40, 18, 22, 24, 9, 9],
        header,
    )
    for row, f in enumerate(result["items"], 1):
        note = reviews.get(f["id"])
        write_row(
            records,
            row,
            [
                f["sheet"],
                f["address"],
                f["title"],
                f["formula"],
                f["related"],
                f["reason"],
                f["step"],
                note.status if note else "待复核",
                note.note if note else "",
                note.owner if note else "",
                f["id"],
                f["code"],
                f["row"],
                f["column"],
            ],
            text,
        )
    if result["items"]:
        records.autofilter(0, 0, len(result["items"]), 13)
    rules = table(
        book, "04 程序说明", ["规则", "线索类型", "建议核查程序"], [24, 32, 76], header
    )
    for row, (code, (title, step)) in enumerate(RULES.items(), 1):
        write_row(rules, row, [code, title, step], text)
    book.close()
    return out.getvalue()
