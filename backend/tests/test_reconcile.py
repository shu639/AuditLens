"""Synthetic reconciliation cases and desktop HTTP boundaries.

Name-order and company tests adapted from Open Reconcile ScorerTest,
Copyright 2024 Pravin Khandke (Apache-2.0). Ported to Python, using synthetic
names and local score units. See backend/reconcile/NOTICE.md and licenses/.
"""

import json
from datetime import date
from hashlib import sha256
from io import BytesIO

import openpyxl
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.reconcile.examples import template
from backend.reconcile.names import name_forms, similarity
from backend.reconcile.rules import DATE_LABEL, HEADERS, MAX_PREVIEW, analyze, parse

BASE = "/api/reconcile/"
# Each workspace suite represents an independent desktop. Keep the real
# per-client request budget, without sharing it with unrelated test modules.
client = TestClient(app, headers={"X-Audit": "1"}, client=("bank-desktop", 51000))


def make(side, rows, headers=None):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "模拟来源"
    ws.append(headers or [DATE_LABEL[side], *HEADERS])
    for r in rows:
        ws.append(r)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def line(
    day=1, account="001", ref="T-001", party="模拟商贸", income="11.23", expense=None
):
    return [date(2026, 5, day), account, "CNY", ref, party, income, expense, "测试"]


def upload(bank=None, book=None, fields=None, decisions=None):
    files = {}
    if bank is not None:
        files["bank"] = ("模拟银行.xlsx", bank)
    if book is not None:
        files["book"] = ("模拟明细.xlsx", book)
    if decisions is not None:
        files["decisions"] = (
            "decisions.json",
            json.dumps(decisions, ensure_ascii=False).encode(),
        )
    return client.post(
        BASE + ("export" if decisions is not None else "check"),
        data=fields or {},
        files=files,
    )


def pair(b="B0002", l="L0002"):
    return {"bank": b, "book": l, "note": "模拟核对依据"}


def test_ported_name_order_and_company_suffixes():
    def score(x, y):
        return similarity(name_forms(x), name_forms(y))

    assert score("North, Aurora", "Aurora North") == 100
    assert score("ACME TRADERS PRIVATE LIMITED", "Acme Traders Pvt Ltd") == 100
    assert score("Globex Corp.", "GLOBEX INC") == 100
    assert score("ＡＢＣ商行", "abc商行") == 100
    assert score("甲有限公司", "甲分公司") < 100
    assert score("", "") is None and score("...", "公司") is None
    assert score("INC", "LTD") != 100


def test_upload_and_template_match_the_same_population():
    assert TestClient(app).post(BASE + "check", data={"example": 0}).status_code == 403
    bank = client.get(BASE + "template?side=bank").content
    book = client.get(BASE + "template?side=book").content
    raw = upload(bank, book)
    assert not raw.cookies and raw.headers["cache-control"] == "no-store"
    result = raw.json()
    assert result["sources"]["bank"]["digest"] == sha256(bank).hexdigest()
    assert result["sources"]["book"]["sheet"] == "账面收付"
    assert result["revision"] == upload(fields={"example": 0}).json()["revision"]
    for side in ["bank", "book"]:
        assert [r["kind"] for r in result[side]] == [
            "exact",
            "conflict",
            "unmatched",
            "amount",
            "exact",
        ]
    assert result["bank"][1]["amount"] == -316000
    assert result["book"][1]["amount"] == -319000
    assert result["bank"][1]["preview"][0]["id"] == "L0003"
    assert result["book"][1]["voucher"] == "记-002"


def test_ambiguous_references_similarity_ranking_and_no_account_leakage():
    r = upload(fields={"example": 1}).json()
    b = r["bank"]
    assert b[0]["count"] == 2 and b[0]["kind"] == "multiple"
    assert b[0]["preview"][0] == {"id": "L0003", "score": 100}
    assert b[1]["preview"][0]["id"] == "L0002"
    assert b[2]["kind"] == b[3]["kind"] == "conflict"
    assert r["book"][2]["sameRef"] == 2
    assert r["book"][3]["kind"] == "unmatched"
    assert not r["book"][3]["preview"]


def test_days_direction_difference_and_missing_identity():
    b = upload(fields={"example": 2}).json()["bank"]
    assert b[0]["kind"] == "exact"
    assert "方向相反" in b[1]["reason"] and "金额不符" in b[2]["reason"]
    assert "日期超窗" in b[3]["reason"]
    assert (
        upload(fields={"example": 2, "days": 2}).json()["book"][0]["kind"] == "conflict"
    )
    assert upload(fields={"example": 2, "days": 4}).json()["bank"][3]["kind"] == "exact"
    # Two empty names and references are never an identity match.
    x = make("bank", [line(ref="", party="")])
    y = make("book", [line(ref="", party="")])
    a = upload(x, y).json()["bank"][0]
    assert a["kind"] == "amount" and a["preview"][0]["score"] is None
    # A normalized name score must not override different actual names.
    x = make("bank", [line(party="ABC Trading Ltd")])
    y = make("book", [line(party="ABC Trading Corp")])
    a = upload(x, y).json()["bank"][0]
    assert a["kind"] == "conflict" and a["preview"][0]["score"] == 100


@pytest.mark.parametrize(
    ("column", "bad", "why"),
    [
        (0, "2026-02-29", "日期"),
        (1, 123456789, "文本"),
        (1, None, "银行账号"),
        (2, "USD", "币种"),
        (3, 0, "文本"),
        (4, "x" * 101, "过长"),
        (5, -1, "收支"),
        (5, "0.001", "两位小数"),
        (5, "1,09", "千分位"),
        (5, "=1+1", "公式"),
        (5, "#REF!", "错误"),
        (5, 0, "收支"),
        (6, 12, "收支"),
    ],
)
def test_invalid_source_is_rejected_with_side_and_row(column, bad, why):
    row = line()
    row[column] = bad
    r = upload(template("bank", 0), make("book", [[None] * 8, row]))
    assert r.status_code == 422
    error = r.json()["detail"]
    assert "账面收付" in error and "第 3 行" in error and why in error


def test_two_inputs_and_parameters():
    b, l = template("bank", 0), template("book", 0)
    for r in [
        upload(b),
        upload(l, b),
        upload(b, b),
        upload(b, l, {"example": 1}),
        upload(b"bad", l),
        upload(b, l, {"days": 32}),
        upload(fields={"example": -1}),
        upload(fields={"example": 0, "days": -1}),
        upload(fields={"example": 0, "days": "x"}),
        upload(make("bank", [line()], ["交易日期", *HEADERS, "交易日期"]), l),
        upload(make("bank", [line()], ["交易日期", *HEADERS, "记账日期"]), l),
    ]:
        assert r.status_code == 422
    assert client.get(BASE + "template?side=bank&example=-1").status_code == 422


def test_export_checks_file_version_links_occupation_and_notes():
    bank = template("bank", 1)
    book = template("book", 1)
    result = upload(bank, book).json()
    fields = {"revision": result["revision"]}
    assert upload(bank, book, dict(fields, days=1), {}).status_code == 409
    assert upload(template("bank", 0), book, fields, {}).status_code == 409
    for invalid in [
        {"pairs": [pair(), pair("B0003")]},
        {"pairs": [pair(), pair(l="L0003")]},
        {"pairs": [pair("B0004", "L0004"), pair("B0005", "L0004")]},
        {"pairs": [pair(l="L0005")]},
        {"pairs": [pair(l="L0004")]},
        {"pairs": [pair(b="B0999")]},
        {"pairs": [dict(pair(), note="  ")]},
        {"notes": {"L3232": "待核"}},
        {"notes": {"B0002": "测" * 241}},
        {"status": "已核对"},
    ]:
        assert upload(bank, book, fields, invalid).status_code == 422
    state = upload(fields={"example": 2}).json()
    for n in range(3, 6):
        assert (
            upload(
                fields={"revision": state["revision"], "example": 2},
                decisions={"pairs": [pair(f"B000{n}", f"L000{n}")]},
            ).status_code
            == 422
        )


def test_excel_preserves_identifiers_source_rows_control_totals_and_text():
    bank = make(
        "bank",
        [
            [None] * 8,
            line(party="https://invalid.test", income="1,000.01"),
            line(2, ref="", income=0, expense="0.01"),
        ],
    )
    book = make("book", [line(party="https://invalid.test", income="1,000.01")])
    result = upload(bank, book).json()
    assert result["bank"][0]["row"] == 3
    d = {"pairs": [dict(pair("B0003"), note="=不执行")], "notes": {"B0004": "{=1+1}"}}
    res = upload(bank, book, {"revision": result["revision"]}, d)
    assert res.status_code == 200
    wb = openpyxl.load_workbook(BytesIO(res.content))
    assert wb.sheetnames == [
        "核对概览",
        "分户核对",
        "配对明细",
        "分配明细",
        "银行流水",
        "账面收付",
    ]
    overview, accounts, pairs, detail, b, l = wb.worksheets
    assert detail["C2"].value == "B0003" and detail["L2"].value == 1000.01
    assert overview["B4"].value == sha256(bank).hexdigest()
    assert overview["B5"].value == 2 and overview["C5"].value == 1
    assert overview["B7"].value == 1000.01 and overview["B10"].value == 0.01
    assert pairs["B2"].value == "B0003" and pairs["E2"].value == 2
    assert pairs["K2"].data_type == "s" and pairs["K2"].value == "=不执行"
    assert b["B2"].value == 3 and b["D2"].value == "001" and not b["G2"].hyperlink
    assert b["Q3"].data_type == "s" and b["Q3"].value == "{=1+1}"
    assert b["O2"].value == l["O2"].value == "P0001"
    assert accounts["H2"].data_type == "f" and pairs["J2"].data_type == "f"
    cached = openpyxl.load_workbook(BytesIO(res.content), data_only=True)
    assert (
        cached.worksheets[1]["H2"].value == -0.01
        and cached.worksheets[2]["J2"].value == 0
    )


def test_dense_candidates_do_not_expand_to_all_pairs():
    rows = [(i, line(ref=f"精确-{i}")) for i in range(2, 5002)]
    data = {s: parse(s, [DATE_LABEL[s], *HEADERS], rows) for s in ["bank", "book"]}
    state = analyze(**data, days=0)
    for r in state["bank"] + state["book"]:
        assert r["kind"] == "exact" and r["count"] == 5000 and r["limited"]
        assert len(r["preview"]) == MAX_PREVIEW
        assert r["preview"][0]["id"][1:] == r["id"][1:]


def test_streamed_xlsx_cannot_hide_column_81_or_truncate_sparse_rows():
    def streamed(extra):
        wb = openpyxl.Workbook(write_only=True)
        ws = wb.create_sheet("模拟无维度流式表")
        ws.append(["交易日期", *HEADERS])
        ws.append(line()[:6] + extra)
        buf = BytesIO()
        wb.save(buf)
        return buf.getvalue()

    book = make("book", [line()])
    good = upload(streamed([]), book)
    assert good.status_code == 200
    assert good.json()["bank"][0]["kind"] == "exact"
    wide = upload(streamed([None] * 74 + ["列外金额"]), book)
    assert wide.status_code == 422 and "80 列" in wide.json()["detail"]
