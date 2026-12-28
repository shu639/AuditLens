from io import BytesIO
from datetime import date
import xlsxwriter


def workbook(case, p, r, reviews):
    out = BytesIO()
    b = xlsxwriter.Workbook(
        out, {"strings_to_formulas": False, "strings_to_urls": False}
    )

    def fmt(**kw):
        return b.add_format(
            {"font_name": "Microsoft YaHei", "font_size": 10, "valign": "vcenter", **kw}
        )

    title = fmt(bg_color="#14364B", font_color="white", bold=True, font_size=14)
    head = fmt(bg_color="#087F77", font_color="white", bold=True)
    cell = fmt(text_wrap=True, font_color="#243D55", bottom=1, bottom_color="#DDE8EF")
    num = fmt(num_format='#,##0.00;[Red](#,##0.00);"-"', font_color="#075F61")
    alert = fmt(bg_color="#FFEACE", font_color="#A14200")

    def sheet(name, h, w, data):
        s = b.add_worksheet(name)
        s.hide_gridlines(2)
        s.merge_range(
            0,
            0,
            0,
            len(h) - 1,
            "AuditLens    /    " + name + "     ·     " + p.number,
            title,
        )
        s.set_row(0, 36)
        s.write_row(1, 0, h, head)
        s.set_row(1, 27)
        for j, width in enumerate(w):
            s.set_column(j, j, width)
        for i, row in enumerate(data, 2):
            s.set_row(i, 60)
            for j, v in enumerate(row):
                if isinstance(v, tuple):
                    s.write_formula(i, j, v[0], num, float(v[1]))
                elif isinstance(v, (int, float)) or hasattr(v, "quantize"):
                    s.write_number(i, j, float(v), num)
                else:
                    s.write(i, j, str(v or ""), cell)
        s.freeze_panes(2, 1)
        if data:
            s.autofilter(1, 0, len(data) + 1, len(h) - 1)
        s.set_landscape()
        s.fit_to_pages(1, 0)
        s.repeat_rows(0, 1)
        return s

    sheet(
        "01 核查说明",
        ["项目", "内容"],
        [24, 98],
        [
            ["底稿索引", "AP-01 / " + p.number],
            ["核查目标", "检查所提供单份合同的付款金额、收款方、阶段和支付条件。"],
            ["截止日", p.cutoff],
            ["资料来源", case["name"] + " / " + case["file"] + " / " + case["sheet"]],
            ["编制人", p.preparer],
            ["复核人", p.reviewer],
            ["编制日期", date.today()],
            [
                "限制",
                "仅覆盖已提供的记录，合同外变更及履约事实须另行核实。文字结论为导出快照，修改数据后请重新核查。",
            ],
            [
                "流水口径",
                "退款和冲销以负数计入，未生效、截止日后及其他合同记录剔除。疑似重复项保留。",
            ],
            ["人工改动", "、".join(case["changes"]) or "无"],
            ["收款主体", p.seller],
            ["合同 PDF SHA-256", case["hashes"][0]],
            ["付款明细 XLSX SHA-256", case["hashes"][1]],
            *([["资料性质", "模拟练习，仅供体验"]] if case.get("practice") else []),
        ],
    )
    n = len(r["rows"]) + 2
    sheet(
        "02 核查汇总",
        ["指标", "数值或说明"],
        [26, 75],
        [
            ["合同总金额（元）", p.total],
            ["有效净付款（元）", (f"=SUM('04 付款核对'!G3:G{n})", r["paid"])],
            ["累计超付（元）", ("=MAX(0,B4-B3)", r["excess"])],
            ["有效记录", str(r["count"]) + " 笔"],
            ["付款比例（%）", ("=B4/B3*100", 100 * r["paid"] / p.total)],
            [
                "初步结论",
                f"{len(r['items'])} 项例外或待核实事项，涉及金额可能重叠。"
                if r["items"]
                else "已核查范围内未发现异常。",
            ],
        ],
    )
    data = []
    for i, (s, a) in enumerate(zip(p.stages, r["summary"]), 3):
        c = case["chunks"][s.evidence]
        data.append(
            [
                s.name,
                s.pct,
                s.cap,
                (
                    f"""=SUMPRODUCT(--('04 付款核对'!D3:D{n}=A{i}),'04 付款核对'!G3:G{n})""",
                    a["paid"],
                ),
                (f"=D{i}-C{i}", a["diff"]),
                s.condition,
                s.earliest,
                s.source,
                f"第{c['page']}页 · {c['text']}",
            ]
        )
    ws = sheet(
        "03 合同条款",
        [
            "阶段",
            "比例 %",
            "上限",
            "实际",
            "差异",
            "触发条件",
            "最早支付日",
            "证据来源",
            "原文",
        ],
        [16, 12, 18, 18, 18, 36, 18, 22, 56],
        data,
    )
    ws.conditional_format(
        "E3:E32", {"type": "cell", "criteria": ">", "value": 0, "format": alert}
    )
    sheet(
        "04 付款核对",
        [
            "原表行",
            "流水号",
            "付款日",
            "阶段",
            "有符号金额",
            "排除原因",
            "有效净额",
            "收款方",
            "摘要",
            "状态",
            "合同编号",
        ],
        [12, 19, 16, 17, 19, 18, 19, 28, 25, 15, 18],
        [
            [
                str(x["row"]),
                x["id"],
                x["day"],
                x["stage"],
                x["amount"],
                x["why"],
                (f'=IF(F{i}="",E{i},0)', x["net"]),
                x["name"],
                x["memo"],
                x["state"],
                x["no"],
            ]
            for i, x in enumerate(r["rows"], 3)
        ],
    )
    sheet(
        "05 审计发现",
        [
            "索引",
            "事项",
            "判断",
            "事实及计算",
            "原表行号",
            "依据",
            "影响",
            "追加程序",
            "复核意见",
        ],
        [12, 23, 15, 48, 24, 36, 38, 45, 36],
        [
            [
                x["id"],
                x["title"],
                x["status"],
                x["fact"],
                ", ".join(map(str, x["rows"])),
                x["stage"] or "合同总额、主体或付款记录",
                x["impact"],
                x["need"],
                reviews.get(x["id"], "待复核"),
            ]
            for x in r["items"]
        ],
    )
    sheet(
        "06 补充资料",
        ["编号", "关联发现", "优先级", "资料及程序", "获取目的", "跟进状态"],
        [16, 15, 14, 52, 42, 18],
        [
            [
                f"PBC-{i:02}",
                x["id"],
                "高" if x["status"] == "发现异常" else "中",
                x["need"],
                x["title"],
                "待获取",
            ]
            for i, x in enumerate(r["items"], 1)
        ],
    )
    b.close()
    return out.getvalue()
