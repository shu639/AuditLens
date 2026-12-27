"""Generate only synthetic electricity records. Never open or execute originals."""

import argparse
import hashlib
from datetime import datetime
from pathlib import Path

import pymupdf

from backend.carbon.data import headers
from backend.shared.workbooks import create, table

BUILDING = "云榆楼"
SOURCE = "虚构电力因子表"
FACTOR = 0.5


def start():
    out, book, head, _, text = create()
    book.set_properties(
        {"created": datetime(2026, 1, 1), "title": "审迹 · 纯模拟校园电力练习"}
    )
    return out, book, head, text


def electricity(count):
    out, book, head, _ = start()
    sheet = table(
        book,
        "云榆楼电力",
        ["月份", "电量 kWh", "虚构因子 kgCO2e/kWh", "排放 tCO2e", "模拟凭单号"],
        [20, 23, 30, 22, 30],
        head,
    )
    integer = book.add_format({"num_format": "#,##0"})
    factor = book.add_format({"num_format": "0.0000"})
    for i in range(1, count + 1):
        sheet.write(i, 0, f"2025-{i:02}")
        sheet.write(i, 1, 100000, integer)
        sheet.write(i, 2, FACTOR, factor)
        sheet.write_formula(i, 3, f"=B{i + 1}*C{i + 1}/1000", integer, 50)
        sheet.write(i, 4, f"模拟电单-{i:02}")
    row = count + 1
    # Intentional V1 defect. Cached totals are specified, never evaluated.
    end, amount = (11, 1000000) if count == 11 else (13, 1200000)
    sheet.write(row, 0, "报送合计", head)
    sheet.write_formula(row, 1, f"=SUM(B2:B{end})", integer, amount)
    sheet.write(row, 2, FACTOR, factor)
    sheet.write_formula(row, 3, f"=B{row + 1}*C{row + 1}/1000", integer, amount // 2000)
    sheet.merge_range(
        row + 2,
        0,
        row + 2,
        4,
        "模拟练习 · 所有数据、楼名、凭单及因子均属虚构，不作真实报告。",
    )
    book.close()
    return out.getvalue()


def ledger(count):
    """Independent, approved training values, not cached results from electricity()."""
    out, book, head, _ = start()
    sh = table(
        book, "月度台账", headers, [18, 25, 18, 30, 32, 24, 16, 18, 34, 18], head
    )
    for month in range(1, count + 1):
        sh.write_row(
            month,
            0,
            [
                f"2025-{month:02}",
                100000,
                None,
                FACTOR,
                50,
                SOURCE,
                "地点法",
                BUILDING,
                f"模拟电单-{month:02} · 原表 B{month + 1}",
                2025,
            ],
        )
    book.close()
    return out.getvalue()


def report(n):
    amount = 500 if n == 1 else 600
    with pymupdf.open() as doc:
        page = doc.new_page()
        lines = [
            "模拟校园电力核查练习",
            "企业名称：虚构青槐学院",
            "所属行业：教育",
            "报告期间：2025年",
            f"组织边界：{BUILDING}",
            f"纳入主体：{BUILDING}",
            "核算方法：地点法",
            f"电力因子来源：{SOURCE}",
            "因子适用年度：2025年",
            "电力排放因子 0.5000 kgCO2e/kWh",
            f"外购电量 {amount * 2000} kWh",
            f"外购电力排放量 {amount} tCO2e",
            f"2025年 范围2 {amount} tCO2e",
            "本页仅展示受查方报送数，未经核实。",
            "地点、参数、报表及凭据均为教学模拟。",
        ]
        for i, line in enumerate(lines):
            page.insert_text(
                (52, 64 + 44 * i),
                line,
                fontname="china-s",
                fontsize=18 if i == 0 else 12,
            )
        return doc.tobytes(no_new_id=True)


def handoff(files):
    out, book, head, text = start()
    readme = table(book, "01 练习说明", ["环节", "审计目的与操作"], [21, 94], head)
    for i, (k, v) in enumerate(
        [
            (
                "材料范围",
                "全部虚构。练习单位为青槐学院云榆楼，模拟 2025 年地点法。0.5000 kgCO2e/kWh 仅为教学参数。",
            ),
            (
                "一 · 查原件",
                "在碳排放审计选择原表 campus-v1.xlsx，点击核查原表公式。找出漏行并导出底稿。保留原件，切勿将其直接作为值表。",
            ),
            (
                "二 · 对证据",
                "另选 campus-v1.pdf 和 campus-values-v1.xlsx，核实期间和口径再执行核查。值表是独立提供的教学明细。产品产量不适用。",
            ),
            (
                "三 · 分开追查",
                "首版 B13 的公式遗漏 B12，D13 报送 500 t。11 个支持月独立复算为 550 t。12 月资料未到，没有原行，不能推定全年总量。",
            ),
            (
                "四 · 复核补件",
                "用 v2 同名系列文件重做两项核查。核对 B14 覆盖 B13、12 月凭单和更新披露。12 个支持月为 600 t。模拟审核意见只作填写示例。",
            ),
            (
                "五 · 留痕",
                "第 2 表按月展示凭据及可复算公式。第 3 表把问题、跟进与复核分开。第 4 表列出附件摘要。第 5、6 表按批次提供虚构电表读数。",
            ),
            (
                "边界",
                "本练习不证明排放完整、因子合规或鉴证结论。各月相同是刻意设计的反例，工作台若提示异常重复，仍需核查独立凭证。",
            ),
        ],
        1,
    ):
        readme.write(i, 0, k, text)
        readme.write(i, 1, v, text)
        readme.set_row(i, 54)
    detail = table(
        book,
        "02 独立复算",
        [
            "版本",
            "月份",
            "模拟凭单",
            "原行",
            "独立电量 kWh",
            "因子 kgCO2e/kWh",
            "排放 tCO2e",
            "值表行",
        ],
        [11, 17, 21, 26, 22, 25, 19, 18],
        head,
    )
    fmt = book.add_format({"num_format": "#,##0.0000", "align": "right", "indent": 1})
    power = book.add_format({"num_format": "#,##0", "align": "right", "indent": 1})
    emissions = book.add_format(
        {"num_format": "#,##0.00", "align": "right", "indent": 1}
    )
    total = book.add_format(
        {
            "num_format": "#,##0.00",
            "bold": True,
            "bg_color": "#292C32",
            "font_color": "#FFFFFF",
            "valign": "vcenter",
            "indent": 1,
            "align": "right",
        }
    )
    for version in (1, 2):
        first = 2 + (version - 1) * 13
        count = 10 + version
        for month in range(1, 13):
            r = first + month - 1
            detail.write_row(r - 1, 0, [f"v{version}", f"2025-{month:02}"])
            if month > count:
                detail.write(r - 1, 2, "缺证 · 未知")
                continue
            detail.write_row(
                r - 1, 2, [f"模拟电单-{month:02}", f"云榆楼电力!B{month + 1}"]
            )
            meter = (
                f"='05 首批抄表单'!F{month + 1}"
                if month <= 11
                else "='06 补件抄表单'!F2"
            )
            detail.write_formula(r - 1, 4, meter, power, 100000)
            detail.write(r - 1, 5, FACTOR, fmt)
            detail.write_formula(r - 1, 6, f"=E{r}*F{r}/1000", emissions, 50)
            detail.write(r - 1, 7, f"月度台账!B{month + 1}")
        row = first + 11
        detail.write(row, 0, f"v{version}", head)
        detail.merge_range(row, 1, row, 3, f"有证据的 {count} 个月合计", head)
        detail.set_row(row, 24)
        for empty in (5, 7):
            detail.write_blank(row, empty, None, head)
        for c, letter, unit in [(4, "E", 100000), (6, "G", 50)]:
            detail.write_formula(
                row,
                c,
                f"=SUM({letter}{first}:{letter}{first + count - 1})",
                total,
                count * unit,
            )
    issues = table(
        book,
        "03 追查与复核示例",
        [
            "问题",
            "首版原表位置",
            "模拟跟进岗位",
            "补件与整改",
            "复核检查",
            "模拟复核结果",
        ],
        [18, 27, 22, 38, 46, 26],
        head,
    )
    for r, row in enumerate(
        [
            [
                "A · 公式漏行",
                "B13、B12、D13",
                "虚构制表岗甲",
                "重报合计并修正范围。",
                "虚构复核岗丙核对 v2 B14 覆盖 B2:B13，D14 等于独立合计。",
                "示例 · 人工复核关闭",
            ],
            [
                "B · 十二月缺证",
                "",
                "虚构能源岗乙",
                "v1 无原行。v2 补交模拟电单-12，原表 B13、E13。",
                "虚构复核岗丁核对新增凭单、月份、读数及台账第 13 行，12 个支持月为 600 t。",
                "示例 · 人工复核关闭",
            ],
        ],
        1,
    ):
        issues.write_row(r, 0, row, text)
        issues.set_row(r, 84)
    issues.autofilter(0, 0, 2, 5)
    filesheet = table(book, "04 附件清单", ["文件名", "SHA-256"], [36, 83], head)
    for i, (k, v) in enumerate(sorted(files.items()), 1):
        filesheet.write_row(i, 0, [k, hashlib.sha256(v).hexdigest()])
    for title, months in [("05 首批抄表单", range(1, 12)), ("06 补件抄表单", [12])]:
        readings = table(
            book,
            title,
            ["凭单（虚构）", "地点", "月份", "起始 kWh", "截止 kWh", "电量 kWh"],
            [26, 17, 18, 22, 22, 22],
            head,
        )
        for i, month in enumerate(months, 1):
            before = 25000 + (month - 1) * 100000
            readings.write_row(
                i,
                0,
                [
                    f"模拟电单-{month:02}",
                    BUILDING,
                    f"2025-{month:02}",
                    before,
                    before + 100000,
                ],
            )
            readings.write_formula(i, 5, f"=E{i + 1}-D{i + 1}", power, 100000)
        readings.autofilter(0, 0, len(months), 5)
    book.close()
    return out.getvalue()


def generate():
    files = {}
    for version in (1, 2):
        files[f"campus-v{version}.xlsx"] = electricity(10 + version)
        files[f"campus-values-v{version}.xlsx"] = ledger(10 + version)
        files[f"campus-v{version}.pdf"] = report(version)
    files["campus-handoff.xlsx"] = handoff(files)
    return files


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成两版虚构电力资料及可重算交接底稿")
    parser.add_argument("folder", type=Path, help="新的练习文件夹")
    path = parser.parse_args().folder
    path.mkdir(parents=True, exist_ok=False)
    for filename, content in generate().items():
        (path / filename).write_bytes(content)
