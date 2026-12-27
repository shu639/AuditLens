"""Synthetic workbooks. Precision and fingerprint cases adapted under MIT (see workbook/NOTICE)."""

import hashlib
import json
from datetime import date
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import openpyxl
import pytest
from fastapi import HTTPException, UploadFile

from backend.shared.spreadsheets import read_xlsx
from backend.workbook import analysis, reader
from backend.workbook.analysis import inspect
from backend.workbook.api import evaluate, export


def source(rows, extra=None):
    b = openpyxl.Workbook()
    s = b.active
    s.title = "明细"
    for row in rows:
        s.append(row)
    if extra:
        extra(b)
    stream = BytesIO()
    b.save(stream)
    return stream.getvalue()


def edit(data, path, transform):
    out = BytesIO()
    with ZipFile(BytesIO(data)) as original, ZipFile(out, "w", ZIP_DEFLATED) as alt:
        for k in original.namelist():
            val = original.read(k)
            alt.writestr(k, transform(val) if k == path else val)
    return out.getvalue()


def submitted(data):
    return evaluate(UploadFile(BytesIO(data), filename="原件.xlsx"))


def codes(rows):
    return [(r["code"], r["address"]) for r in submitted(source(rows))["items"]]


def test_omitted_detail_but_not_remote_total():
    rows = [[f"项目{i}", v] for i, v in enumerate((10, 20, 30, 40))]
    rows.append(["合计", "=SUM(B1:B3)", None, "=SUM(B1:B3)"])
    assert codes(rows) == [("RANGE_EXCLUSION", "B5")]
    assert codes([[7, 11, 13, "=SUM(A1:B1)"]]) == [("RANGE_EXCLUSION", "D1")]
    assert codes([[7, 11, 13, "=SUM(A1:C1)"]]) == []
    assert codes([["=SUM(A3:A4)"], [0], [11], [13]]) == [("RANGE_EXCLUSION", "A1")]


@pytest.mark.parametrize("value", [date(2025, 1, 1), False, "100", "=100", None])
def test_avoid_nonnumeric_gap(value):
    assert codes([[2], [3], [value], ["=SUM(A1:A2)"]]) == []


def test_labeled_and_running_total_are_deliberate():
    assert codes([["甲", 10], ["乙", 20], ["小计", 30], ["总计", "=SUM(B1:B2)"]]) == []
    assert codes([[10], [20], [30], ["=SUM($A$1:A2)"]]) == []


@pytest.mark.parametrize(
    ("formula", "expect"),
    [
        ("=SUM(B2:B5)+B5", True),
        ("=B3+SUM(B2:B5)", True),
        ("=SUM(B2:B5,B3)", True),
        ("=SUM(B2:B5,B4:B7)", True),
        ("=SUM(B2:B5)-B3", False),
        ("=SUM(B2:B5)+B7", False),
        ("=AVERAGE(B2:B5)", False),
        ("=SUM(B2:B5)/1000", False),
        ("=SUM(B2:B5,$B$2)", True),
        ("=SUM(B2:B5,'明细'!B3)", True),
        ("=B2+B2", True),
        ("=SUM(B2:B5,B6:B7)", False),
    ],
)
def test_only_additive_overlap(formula, expect):
    assert (("OVERLAP", "A1") in codes([[formula]])) == expect


def test_sheet_names_external_files_and_literals():
    def add(b):
        other = b.create_sheet("O'Brien!")
        other.sheet_state = "hidden"
        other["B1"] = "=A1+B1"

    report = submitted(
        source(
            [
                ["='O''Brien!'!A1"],
                ["='O''Brien! old'!B1"],
                ['="A1 and #REF! and [7]X!B2"'],
                ["=SUM(#ref!)"],
                ["='[1]备份'!A1"],
                ['=INDIRECT("C1")'],
                ["=SUM(A1:A6)"],
                ['=WEBSERVICE("https://example.invalid")'],
                ["=A9"],
                ["#DIV/0!"],
                ["=SUM(专项[数量])"],
                ["=SUM(A2:C3"],
                ["=IFERROR(#N/A,1)"],
            ],
            add,
        )
    )
    assert report["sheets"][1]["hidden"]
    assert [(i["code"], i["address"]) for i in report["items"]] == [
        ("SHEET", "A2"),
        ("REFERENCE", "A4"),
        ("EXTERNAL", "A5"),
        ("MANUAL", "A6"),
        ("EXTERNAL", "A8"),
        ("SELF", "A9"),
        ("ERROR", "A10"),
        ("MANUAL", "A11"),
        ("MANUAL", "A12"),
        ("ERROR", "A13"),
        ("SELF", "B1"),
    ]
    assert "O'Brien! old" in report["items"][0]["reason"]


def test_subtotal_with_overlapping_detail_only():
    rows = [
        ["甲", 1],
        ["乙", 2],
        ["小计", "=SUM(B1:B2)"],
        ["丙", 3],
        ["总计", "=SUM(B1:B4)"],
    ]
    assert codes(rows) == [("SUBTOTAL", "B5")]
    rows[-1][1] = "=SUM(B3:B4)"
    assert codes(rows) == []
    rows[-1][1] = "=SUBTOTAL(109,B1:B4)"
    assert codes(rows) == [("SUBTOTAL", "B5")]
    rows[2][1] = "=SUBTOTAL(9,B1:B2)"
    assert codes(rows) == []
    rows[-1][1] = "=SUM(B1:B4)"
    assert codes(rows) == [("SUBTOTAL", "B5")]


def test_source_immutable_bound_revision_and_literal_working_paper():
    data = source([["记录", 5], ["记录", 8], ["记录", 12], ["合计", "=SUM(B1:B2)"]])
    report = submitted(data)
    assert report == submitted(data)
    assert report["digest"] == hashlib.sha256(data).hexdigest()
    (row,) = report["items"]
    assert row["related"] == "明细!B3"
    fixed = submitted(
        source([["记录", 5], ["记录", 8], ["记录", 12], ["合计", "=SUM(B1:B3)"]])
    )
    assert not fixed["items"]
    with pytest.raises(HTTPException) as err:
        export(fixed, report["revision"])
    assert err.value.status_code == 409
    changed = submitted(
        source([["记录", 5], ["记录", 8], ["记录", 14], ["合计", "=SUM(B1:B2)"]])
    )
    assert changed["items"][0]["id"] != row["id"]
    with pytest.raises(ValueError, match="含公式"):
        read_xlsx(data, strict=True)

    def reviews(key, note):
        doc = {
            key: {"status": "需补证", "note": note, "owner": "https://example.invalid"}
        }
        return UploadFile(BytesIO(json.dumps(doc).encode()))

    with pytest.raises(ValueError, match="复核依据"):
        export(report, report["revision"], reviews(row["id"], "  "))
    with pytest.raises(ValueError, match="不一致"):
        export(report, report["revision"], reviews("alien", "说明"))
    response = export(report, report["revision"], reviews(row["id"], "{=1+2}"))
    b = openpyxl.load_workbook(BytesIO(response.body))
    assert b.worksheets[0]["B3"].value == report["digest"]
    s = b.worksheets[2]
    assert [s[c].value for c in ("B2", "D2", "I2", "K2")] == [
        "B4",
        "=SUM(B1:B2)",
        "{=1+2}",
        row["id"],
    ]
    assert s.auto_filter.ref == "A1:N2"
    assert not any(
        c.data_type == "f" or c.hyperlink for sh in b for rr in sh for c in rr
    )


def test_bad_files_and_bounds(monkeypatch):
    with pytest.raises(ValueError, match="无法读取"):
        submitted(b"not an XLSX")
    with pytest.raises(ValueError, match="XLSX"):
        evaluate(UploadFile(BytesIO(b""), filename="sheet.xlsm"))
    data = source([["=A2"], [12], ["=A2"]])
    with pytest.raises(ValueError, match="宏"):
        submitted(
            edit(
                data,
                "[Content_Types].xml",
                lambda x: x.replace(b"sheet.main", b"sheet.macroEnabled.main"),
            )
        )
    sheet = "xl/worksheets/sheet1.xml"
    with pytest.raises(ValueError, match="无法读取"):
        submitted(
            edit(data, sheet, lambda x: b'<!DOCTYPE bad [<!ENTITY test "X">]>' + x)
        )
    with pytest.raises(ValueError, match="重复单元格"):
        submitted(edit(data, sheet, lambda x: x.replace(b'r="A2"', b'r="A1"')))
    report = submitted(edit(data, sheet, lambda x: x.replace(b"<f>", b'<f t="array">')))
    assert report["sheets"][0]["manual"] == 2
    monkeypatch.setattr(reader, "MAX_CELLS", 2)
    with pytest.raises(ValueError, match="单元格"):
        submitted(data)
    monkeypatch.setattr(reader, "MAX_CELLS", 10)
    monkeypatch.setattr(reader, "MAX_FORMULAS", 1)
    with pytest.raises(ValueError, match="3 万"):
        submitted(data)
    monkeypatch.setattr(reader, "MAX_FORMULAS", 10)
    monkeypatch.setattr(analysis, "MAX_ITEMS", 1)
    with pytest.raises(ValueError, match="2,000"):
        submitted(source([["=A1"], ["=A2"]]))


def test_hidden_extent_without_range_expansion():
    raw = source([["=SUM(A2:A1048576)"]], lambda b: b.active.cell(1048576, 16384, 7))
    short = edit(
        raw, "xl/worksheets/sheet1.xml", lambda x: x.replace(b"A1:XFD1048576", b"A1")
    )
    report = inspect(short, "sparse.xlsx")
    assert report["sheets"][0]["cells"] == 2 and report["items"] == []


def test_qualified_ref_error_and_corrupt_sheet_data():
    assert codes([["=明细!#REF!"]]) == [("REFERENCE", "A1")]
    assert codes([["=C1+"]]) == [("MANUAL", "A1")]
    raw = source([["=A2"]])
    part = "xl/worksheets/sheet1.xml"
    for token in (b"worksheet", b"sheetData"):
        with pytest.raises(ValueError, match="工作表|单元格"):
            submitted(edit(raw, part, lambda x, t=token: x.replace(t, b"unknown")))


def test_campus_originals_and_handoff_reconcile():
    from backend.benchmarks.campus import generate
    from backend.carbon.data import ledger

    files = generate()
    handoff = files["campus-handoff.xlsx"]
    _, detail, review, attachments, initial, supplement = openpyxl.load_workbook(
        BytesIO(handoff), data_only=True
    ).worksheets
    assert detail["C13"].value == "缺证 · 未知"
    assert all(detail[k + "13"].value is None for k in "DEFGH")
    assert review["B3"].value is None
    for filename, digest in list(attachments.values)[1:]:
        assert hashlib.sha256(files[filename]).hexdigest() == digest
    formulas = openpyxl.load_workbook(BytesIO(handoff)).worksheets[1]
    assert formulas["E26"].value == "='06 补件抄表单'!F2"
    for index in (1, 2):
        count = 10 + index
        raw = files[f"campus-v{index}.xlsx"]
        original = openpyxl.load_workbook(BytesIO(raw), data_only=True).active
        assert original[f"D{count + 2}"].value == (500 if index == 1 else 600)
        rows = ledger(files[f"campus-values-v{index}.xlsx"])
        assert len(rows) == count
        bills = list(initial.values)[1:] + (
            list(supplement.values)[1:] if index == 2 else []
        )
        assert len(bills) == len(rows)
        total = 0
        for row, (_, _, month, begin, end, quantity) in zip(rows, bills, strict=True):
            assert row["month"] == month
            assert end - begin == quantity == int(row["power"]) == 100000
            total += quantity * float(row["factor"]) / 1000
        assert total == detail["G14" if index == 1 else "G27"].value == count * 50
        assert len(submitted(raw)["items"]) == 2 - index
