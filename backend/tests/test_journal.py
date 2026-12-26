"""Synthetic ledgers only. Verify the same HTTP boundaries as the desktop."""

import hashlib
import io
import json
from datetime import date

import openpyxl
import pytest
from fastapi.testclient import TestClient

from backend.journal.rules import amount, analyze
from backend.journal.workbook import HEADERS, sample_rows, template
from backend.main import app

ROOT = "/api/journal/"
client = TestClient(app, headers={"x-audit": "1"})
BASIC = ["凭证日期", "凭证号", "科目名称", "借方金额（元）", "贷方金额（元）"]


def book(rows, headers=BASIC):
    wb = openpyxl.Workbook()
    wb.active.append(headers)
    for row in rows:
        wb.active.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def post(data, form=None, decisions=None):
    files = {"ledger": ("test.xlsx", data)}
    if decisions is not None:
        files["reviews"] = (
            "review.json",
            json.dumps(decisions, ensure_ascii=False).encode(),
        )
    return client.post(
        ROOT + ("export" if decisions is not None else "check"),
        files=files,
        data=form or {},
    )


def test_example_population_and_direction():
    assert TestClient(app).post(ROOT + "check", data={"example": 0}).status_code == 403
    assert client.get(ROOT + "info").json()["version"] == "JET-1"
    r = client.post(ROOT + "check", data={"example": 0, "threshold": "1,200.00"})
    assert not r.cookies and r.headers["cache-control"] == "no-store"
    obj = r.json()
    assert obj["totals"]["credit"] == obj["totals"]["debit"] == 200000
    assert [v["difference"] for v in obj["entries"]] == [20000, -20000]
    assert obj["counts"]["balance"] == 2 and obj["counts"]["large"] == 1
    assert client.post(
        ROOT + "export",
        data={"example": 0, "threshold": "1200", "revision": obj["revision"]},
    ).is_success


def test_compound_duplicates_same_user_and_incomplete_coverage():
    data = client.get(ROOT + "template?example=1").content
    r = post(data).json()
    assert r["counts"] == {
        "balance": 0,
        "large": 0,
        "duplicate": 2,
        "sameUser": 1,
        "weekend": 2,
    }
    assert r["totals"]["flagged"] == 2 and r["totals"]["compared"] == 6
    assert r["groups"] == {"D001": ["J0002", "J0005"]}
    assert r["entries"][1]["sameRows"] == [5, 6, 7]
    assert r["entries"][2]["compared"] == 0
    assert r["entries"][0]["size"] == 90400
    assert r["digest"] == hashlib.sha256(data).hexdigest()
    rows = sample_rows(1)
    rows[4][4] = "9001"
    assert analyze(HEADERS, list(enumerate(rows, 2)))["groups"] == {}
    rows = sample_rows(1)
    rows.append(rows[1])
    assert analyze(HEADERS, list(enumerate(rows, 2)))["groups"] == {}


def test_number_scope_reds_and_interleaved_rows():
    rows = sample_rows(2)
    rows.extend([["乙", *x[1:]] for x in rows[:2]])
    rows.extend([[x[0], x[1], "收", *x[3:]] for x in rows[:2]])
    interleaved = rows[0::2] + rows[1::2]
    r = post(book(interleaved, HEADERS), {"threshold": "1600.25"}).json()
    assert r["totals"]["vouchers"] == r["counts"]["large"] == 4
    assert r["counts"]["balance"] == 0 and r["counts"]["duplicate"] == 2
    assert [x["row"] for x in r["entries"][0]["lines"]] == [2, 6]
    assert r["entries"][1]["debit"] == -160025
    rows[0][1] = "2026-03-01"
    assert "同月同号" in post(book(rows, HEADERS)).json()["detail"]


def test_decimal_weekend_and_row_gaps():
    rows = [[date(2026, 3, d), str(d), "成本", "0.10", None] for d in (6, 7, 8)]
    rows += [
        [None] * 5,
        ["2026/03/06", "6", "税额", "0.2", None],
        ["2026-03-06", "6", "结算", 0, 0.3],
    ]
    data = post(book(rows)).json()
    assert data["counts"]["weekend"] == 2
    assert data["totals"]["compared"] == 0 and not data["counts"]["sameUser"]
    v = data["entries"][0]
    assert v["flags"] == [] and v["debit"] == v["credit"] == 30
    assert [x["row"] for x in v["lines"]] == [2, 6, 7]


@pytest.mark.parametrize(
    "bad",
    [
        "12,34",
        "0.001",
        "NaN",
        "1e9",
        "Infinity",
        "--1",
        "1 2",
        "1,000.2.1",
        "10000000000000",
    ],
)
def test_invalid_money(bad):
    with pytest.raises(ValueError):
        amount(bad, "借方")


@pytest.mark.parametrize(
    ("header", "row", "reason"),
    [
        (BASIC[:-1], ["2026-03-01", "001", "成本", 100], "缺少贷方"),
        (BASIC + ["日期"], ["2026-03-01", "001", "成本", 100, 0, "2026-03-01"], "多列"),
        (BASIC + ["币种"], ["2026-03-01", "001", "成本", 100, 0, "USD"], "币种"),
        (BASIC, ["2026-02-30", "001", "成本", 100, 0], "日期"),
        (BASIC, ["2026-03-01", None, "成本", 100, 0], "缺少凭证号"),
        (BASIC, ["2026-03-01", "001", "成本", 100, 100], "非零"),
        (BASIC, ["2026-03-01", "001", "成本", None, 0], "非零"),
        (BASIC, ["2026-03-01", "001", "成本", "=1+1", 0], "公式"),
        (BASIC, ["2026-03-01", "001", "#REF!", 100, 0], "错误值"),
    ],
)
def test_bad_import_rejects_whole_sheet(header, row, reason):
    r = post(book([row], header))
    assert r.status_code == 422 and reason in r.json()["detail"]


def test_invalid_options_and_multiple_sources():
    for form in [
        {},
        {"example": -1},
        {"example": 3},
        {"example": 0, "threshold": 0},
        {"example": 0, "sourceRows": "1.2"},
    ]:
        assert client.post(ROOT + "check", data=form).status_code == 422
    assert post(template(0), {"example": 0}).status_code == 422
    assert post(b"").status_code == 422
    assert post(book([])).status_code == 422


def test_export_recomputes_and_checks_revision_and_review_ids():
    params = {
        "threshold": "904.00",
        "sourceDebit": "2712.01",
        "sourceCredit": "2712",
        "sourceRows": "9",
    }
    raw = template(1)
    obj = post(raw, params).json()
    form = dict(params, revision=obj["revision"])
    for alt in (dict(form, threshold="905"), dict(form, sourceRows="8")):
        assert post(raw, alt, {}).status_code == 409
    assert post(template(2), form, {}).status_code == 409
    note = {"status": "需补证", "note": "=核对原件"}
    for invalid in (
        {"J9999": note},
        {"J0002": dict(note, note=" ")},
        {"J0002": dict(note, status="完成")},
        {"J0002": dict(note, note="字" * 301)},
    ):
        assert post(raw, form, invalid).status_code == 422
    response = post(raw, form, {"J0002": note})
    assert response.is_success
    wb = openpyxl.load_workbook(io.BytesIO(response.content))
    assert wb.sheetnames == ["核查概览", "凭证清单", "原表分录", "规则与覆盖"]
    overview, entries, lines, rules = wb.worksheets
    assert overview["B4"].value == obj["digest"] and overview["C6"].value == 9
    assert entries["F2"].data_type == "f"
    assert (
        entries["F2"].value
        == "=ROUND(SUMIF('原表分录'!$A$2:$A$9,$A2,'原表分录'!$J$2:$J$9),2)"
    )
    assert (
        entries["G3"].value
        == "=ROUND(SUMIF('原表分录'!$A$2:$A$9,$A3,'原表分录'!$K$2:$K$9),2)"
    )
    assert entries["N2"].data_type == "s" and entries["N2"].value == note["note"]
    assert entries["M2"].value == "需补证" and entries["M3"].value == "待复核"
    assert lines["B5"].value == 5 and lines["N5"].value == "同人"
    assert rules["B4"].value == "6 / 8 行"
    cached = openpyxl.load_workbook(io.BytesIO(response.content), data_only=True)
    assert (
        cached.worksheets[0]["D6"].value == -1
        and cached.worksheets[0]["D7"].value == -0.01
    )
    assert (
        cached.worksheets[1]["F2"].value == 904
        and cached.worksheets[1]["H2"].value == 0
    )


def test_max_population_is_linear():
    lines = [(i, ["2026-01-01", str(i), "成本", 1, 0]) for i in range(2, 5002)]
    result = analyze(BASIC, lines)
    assert len(result["groups"]) == 1 and len(result["groups"]["D001"]) == 5000
    assert result["counts"]["duplicate"] == 5000
