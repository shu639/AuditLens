"""Create synthetic workbooks and check the desktop download in test:reconcile:large."""

from pathlib import Path
from sys import argv

from openpyxl import Workbook, load_workbook

COUNT = 5_000


def generate():
    # Keep a separate fixture contract so a generator change cannot mask a regression.
    for side, date in (("bank", "交易日期"), ("book", "记账日期")):
        wb = Workbook(write_only=True)
        sheet = wb.create_sheet(f"模拟明细-{side}")
        sheet.append(
            [
                date,
                "银行账号",
                "币种",
                "流水号",
                "对方户名",
                "收入金额",
                "支出金额",
                "摘要",
            ]
        )
        for i in range(1, COUNT + 1):
            sheet.append(
                [
                    "2026-06-30",
                    "000011",
                    "CNY",
                    f"TEST-{i:04}" if i > 1 else None,
                    "模拟往来",
                    500,
                    None,
                    f"模拟交易{i}",
                ]
            )
        wb.save(f"dense-{side}.xlsx")


def check():
    wb = load_workbook(Path("dense-report.xlsx"), read_only=True, data_only=True)
    summary = wb["核对概览"]
    for col in ("B", "C"):
        assert summary[col + "5"].value == COUNT
        assert summary[col + "6"].value == COUNT - 1
        assert summary[col + "7"].value == COUNT * 500
        assert summary[col + "9"].value == 500
    for sheet, prefix in (("银行流水", "B"), ("账面收付", "L")):
        assert wb[sheet].max_row == COUNT + 1
        for i, row in enumerate(wb[sheet].iter_rows(min_row=2, values_only=True), 2):
            assert row[:2] == (f"{prefix}{i:04}", i)
            assert row[3] == "000011" and row[7] == 500 and row[12] == COUNT
            assert row[14] == (None if i == 2 else f"P{i - 2:04}")
            assert row[16] == (
                "无流水号，留待查验" if prefix == "B" and i == 2 else None
            )
    matches = wb["配对明细"]
    assert matches.max_row == COUNT
    for i, row in enumerate(matches.iter_rows(min_row=2, values_only=True), 3):
        assert row[1:5] == (f"B{i:04}", i, f"L{i:04}", i)
        assert row[7:11] == (500, 500, 0, "模拟清单逐号核验")
    wb.close()
    print("Verified 10,000 source rows, 4,999 matches and both outstanding amounts.")


if __name__ == "__main__":
    {"generate": generate, "check": check}[argv[1]]()
