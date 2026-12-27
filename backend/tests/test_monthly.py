"""Synthetic monthly audit cases, including adaptations noted in carbon/NOTICE.md."""

from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from zipfile import ZipFile

import openpyxl
import pytest
from docx import Document
from fastapi.testclient import TestClient

from backend.carbon.data import D, demo, extract, headers, ledger, make_xlsx, pdf
from backend.carbon.monthly import out_of_tolerance, plan_references, with_emissions
from backend.carbon.rules import audit
from backend.main import app
from backend.tests.test_carbon import fixture


@pytest.fixture(scope="module")
def example():
    return fixture()


@pytest.fixture
def case(example):
    return deepcopy(example)


def codes(month):
    return [x["code"] for x in month["issues"]]


# Adapted from Impact Framework Multiply (MIT). Values must be present, even
# when another operand is zero. Keep input keys and never overwrite evidence.
def test_multiply_with_units():
    row = {"power": "99999999999.888899991111", "factor": "0.123456789012", "row": 17}
    out = with_emissions(row)
    assert out["calc"] == "12345678.901186283949643359402472332"
    assert "calc" not in row and out["row"] == 17
    assert D(with_emissions({**row, "power": "0"})["calc"]) == 0
    for invalid in [
        {},
        {"power": "0"},
        {"factor": None},
        {"factor": "0", "power": "2"},
        {"power": "-1", "factor": "1"},
        {"power": "NaN", "factor": "1"},
    ]:
        with pytest.raises(ValueError):
            with_emissions(invalid)


def test_complete_months_and_exact_source_anchors(case):
    c, p = case
    r = audit(c, p)
    coverage = r["coverage"]
    assert [
        coverage[k]
        for k in ("supplied", "aligned", "eligible", "calculated", "compared")
    ] == [12] * 5
    assert coverage["pending"] == coverage["excluded"] == 0
    assert [m["row"] for m in coverage["months"]] == list(range(2, 14))
    assert all(m["status"] == "可复算" and not m["issues"] for m in coverage["months"])
    assert len(coverage["sources"]) == 1
    s = coverage["sources"][0]
    assert (s["id"], s["origin"], s["yearOrigin"]) == ("EF1", "台账", "计划")
    assert all("因子" in c["chunks"][idx]["text"] for idx in s["refs"])
    assert len(s["refs"]) == 2 and r["rows"][0]["calc"] == "440.0120"
    assert "calc" not in c["ledger"][0]
    altered = [
        {"text": x}
        for x in [
            "其他因子来源：模拟因子库 A",
            "旧因子适用年度：2025",
            "因子来源:模拟因子库 A.",
        ]
    ]
    assert not any(plan_references(altered, p["meta"]).values())
    # Only the year matches the document. It does not certify an edited title.
    p["meta"]["source"] = "经人工更新"
    c["ledger"][0]["source"] = ""
    assert audit(c, p)["coverage"]["sources"][0]["refs"] == []


@pytest.mark.parametrize("value", ["", "2024", "2025-2026", "未知"])
def test_plan_year_gates_ca09_and_ca10_together_without_report_factor(case, value):
    c, p = case
    p["metrics"] = [v for v in p["metrics"] if v["key"] != "factor"]
    p["meta"]["factorYear"] = value
    for entry in c["ledger"]:
        entry["source"] = ""
    r = audit(c, p)
    assert r["coverage"]["calculated"] == 0
    assert r["procedures"][8]["status"] == "发现异常"
    assert next(x for x in r["items"] if x["program"] == 9)["rows"] == list(
        range(2, 14)
    )
    assert not r["breakdown"]
    assert not any(x["label"] == "台账电力排放" for x in r["comparisons"])


def test_independent_sources_and_explicit_periods(case):
    c, p = case
    rows = c["ledger"]
    rows[0].update(source="其他库")
    rows[1].update(source="其他库", factorYear="2025年")
    rows[2].update(source="其他库", factorYear="2024")
    rows[3].update(source=" N/A ")
    rows[4].update(source="", factorYear="２０２５")
    rows[5].update(source="其他库", factorYear="2025", factor="0.491")
    r = audit(c, p)
    assert [codes(m) for m in r["coverage"]["months"][:6]] == [
        ["year"],
        [],
        ["period"],
        ["source"],
        [],
        ["different", "difference"],
    ]
    assert r["rows"][1]["sourceId"] == r["rows"][5]["sourceId"]
    assert r["rows"][1]["sourceId"] != r["rows"][2]["sourceId"]
    assert r["coverage"]["sources"][1]["refs"] == []
    assert r["coverage"]["calculated"] == 9
    p["meta"]["factorYear"] = "2024"
    assert codes(audit(c, p)["coverage"]["months"][4]) == ["conflict"]


def test_incomplete_after_filtering_preserves_independent_comparisons(case):
    c, p = case
    rows = c["ledger"]
    rows[0].update(power="0", electric="0")
    rows[1].update(factor="0")
    rows[2].update(power="", factor="")
    rows[3].update(electric="")
    rows[4].update(boundary="另一个厂区", method="市场法")
    rows[5].update(month="2024-06")
    rows.reverse()
    r = audit(c, p)
    cov = r["coverage"]
    assert (
        cov["supplied"],
        cov["excluded"],
        cov["aligned"],
        cov["calculated"],
        cov["compared"],
        cov["pending"],
    ) == (11, 1, 10, 8, 7, 5)
    assert [codes(m) for m in cov["months"][:6]] == [
        [],
        ["zero"],
        ["power", "factor"],
        ["reported"],
        ["method", "boundary"],
        ["month"],
    ]
    assert cov["months"][5]["row"] is None
    assert r["rows"][0]["skip"] == "非本年度" and "calc" not in r["rows"][0]
    assert D(r["rows"][1]["calc"]) == D(r["rows"][1]["diff"]) == 0
    assert [x["label"] for x in r["comparisons"]] == ["报告电力排放"]
    assert not r["breakdown"]
    assert next(x for x in r["items"] if x["program"] == 8)["rows"] == [6]
    c["ledger"].append(dict(rows[0]))
    with pytest.raises(ValueError, match="重复"):
        audit(c, p)


def test_programs_and_no_ledger(case):
    c, p = case
    p["disabled"] = [10, 9, 8]
    r = audit(c, p)
    assert r["coverage"]["eligible"] == 12 and r["coverage"]["calculated"] == 0
    assert not r["comparisons"] and not r["breakdown"] and not r["items"]
    assert not any("calc" in row or "diff" in row for row in r["rows"])
    assert all(a["status"] == "不适用" for a in r["procedures"][7:10])
    p["disabled"] = [8, 9]
    c["ledger"][0]["factor"] = ""
    c["ledger"][1]["boundary"] = "其他"
    r = audit(c, p)
    assert r["coverage"]["calculated"] == 10
    assert all(x["program"] not in (8, 9) for x in r["items"])
    p["meta"]["comparable"] = False
    r = audit(c, p)
    assert r["coverage"]["aligned"] == 0 and not r["comparisons"]
    assert all("scope" in codes(m) for m in r["coverage"]["months"])
    c["ledger"] = []
    p["disabled"] = []
    p["meta"]["comparable"] = True
    r = audit(c, p)
    assert r["coverage"]["supplied"] == 0 and r["coverage"]["pending"] == 12
    assert all(m["row"] is None for m in r["coverage"]["months"])
    assert len(r["items"]) == 1 and r["items"][0]["id"] == "CAR-10-R"


def test_precision_boundary():
    for electric, diff, expected in [
        ("2", "0.5", False),
        ("2", "-0.5001", True),
        ("2.000", "0.005", False),
        ("2.000", "-0.0051", True),
    ]:
        assert out_of_tolerance({"electric": electric, "diff": diff}) is expected


def manual_book(labels, values):
    book = openpyxl.Workbook()
    book.active.append(labels)
    book.active.append(values)
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


def test_old_headers_sparse_physical_rows_and_limits(case):
    c, p = case
    row = ["2025-01", 1000, 5, 0.5, 0.5, "模拟因子库 A", "地点法", "生产基地", ""]
    for count in (5, 9):
        data = ledger(manual_book(headers[:count], row[:count]))
        assert data[0]["factorYear"] == ""
        assert audit({**c, "ledger": data}, p)["coverage"]["calculated"] == 1
    with pytest.raises(ValueError, match="重复"):
        ledger(manual_book([*headers, "因子适用年度"], row))
    with pytest.raises(ValueError, match="公式"):
        ledger(manual_book(headers, [*row, "=2000+25"]))
    with pytest.raises(ValueError, match="每月"):
        ledger(make_xlsx([row, ["2025年1月", *row[1:]]]))
    data = [
        [f"{y}-{month:02d}", *row[1:]]
        for y in range(2029, 1999, -1)
        for month in range(12, 0, -1)
    ]
    c["ledger"] = ledger(make_xlsx([[], *data]))
    r = audit(c, p)
    assert r["coverage"]["excluded"] == 348 and r["coverage"]["calculated"] == 12
    assert r["coverage"]["months"][0]["row"] == 62
    with pytest.raises(ValueError, match="360"):
        ledger(make_xlsx([*data, ["2030-01", *row[1:]]]))


# OfinTech Desk test_files.py (Apache-2.0), adapted to monthly records,
# internal links, missing evidence and the case snapshot used by AuditLens.
def test_exports_backlink_to_physical_evidence_and_restore():
    client = TestClient(app)
    url = "/api/carbon/"
    h = {"x-audit": "1"}
    doc = demo(1)[0]
    ledger_file = make_xlsx(
        [
            ["2025-04", 1000, 5, 0.5, 0.5, "=人工来源", "", "", "=文本", 2025],
            [],
            ["2025-03", 0, 5, 0.5366, 0, "模拟因子库 A"],
            ["2024-12", 700, 5, 0.6, 0.42, "其他年份"],
            ["2025-01", 1000, 5, 0, "", "模拟因子库 A"],
        ]
    )
    files = {"report": ("sample.pdf", doc), "ledger": ("ledger.xlsx", ledger_file)}
    case = client.post(url + "upload", files=files, headers=h).json()
    h["x-case"] = case["id"]

    def check():
        res = client.post(url + "check", json=case["plan"], headers=h)
        assert res.status_code == 200
        return res.json()["result"]["coverage"]

    def export(kind):
        res = client.post(
            url + "export", json={"kind": kind, "password": "synthetic-only"}, headers=h
        )
        assert res.status_code == 200
        return res.content

    try:
        case["plan"]["meta"]["comparable"] = True
        case["plan"]["confirmed"] = True
        coverage = check()
        assert coverage["calculated"] == 2
        raw = export("xlsx")
        book = openpyxl.load_workbook(BytesIO(raw))
        assert len(book.sheetnames) == 12
        calc, needs, evidence = [book.worksheets[i] for i in (4, 6, 8)]

        def follow(cell):
            assert cell.hyperlink.target is None
            tab, to = cell.hyperlink.location.split("!")
            return book[tab.strip("'")][to]

        for i in range(3, 7):
            back = follow(calc[f"Q{i}"])
            assert back.value == f"L{calc[f'B{i}'].value}"
            assert follow(evidence[f"F{back.row}"]) == calc[f"A{i}"]
        assert calc["G3"].value is None and calc["G4"].value is None
        assert calc["G5"].value == "=C5*E5/1000"
        assert (
            openpyxl.load_workbook(BytesIO(raw), data_only=True)
            .worksheets[4]["G5"]
            .value
            == 0
        )
        assert (
            "零排放依据" in calc["E4"].comment.text
            and "原行 6" in calc["E4"].comment.text
        )
        ef = follow(calc["M5"])
        assert (
            ef.value == "EF1"
            and "因子来源" in evidence[f"D{follow(evidence[f'F{ef.row}']).row}"].value
        )
        other = follow(calc["M6"])
        assert (
            evidence[f"B{other.row}"].data_type == "s"
            and evidence[f"F{other.row}"].hyperlink is None
        )
        assert calc["L6"].data_type == "s" and calc["K6"].data_type == "s"
        assert all(
            'TargetMode="External"' not in z.decode()
            for z in (
                ZipFile(BytesIO(raw)).read(name)
                for name in ZipFile(BytesIO(raw)).namelist()
                if name.endswith(".rels")
            )
        )
        for i in range(3, needs.max_row + 1):
            if needs[f"B{i}"].value == "月度复核":
                assert follow(needs[f"F{i}"]).value == needs[f"A{i}"].value
        assert sha256(ledger_file).hexdigest() in str(list(book.worksheets[0].values))
        word = "".join(p.text for p in Document(BytesIO(export("docx"))).paragraphs)
        with pdf.open(stream=export("pdf"), filetype="pdf") as report:
            pdf_text = "".join(page.get_text() for page in report)
        for body in (word, pdf_text):
            for phrase in [
                "外购电力月度证据",
                "台账覆盖3/12",
                "2025-01",
                "原行6",
                "零因子待核实",
                "2025-02",
                "缺少月份",
                "EF1",
            ]:
                assert phrase in "".join(body.split())
        backup = export("zip")
        case["plan"]["disabled"] = [10]
        assert check()["calculated"] == 0
        restored = client.post(
            url + "restore",
            files={**files, "bundle": ("review.zip", backup)},
            data={"password": "synthetic-only"},
            headers=h,
        )
        assert restored.json()["result"]["coverage"] == coverage
    finally:
        client.delete(url + "current", headers=h)


def test_do_not_mix_factor_subjects_or_versions(case):
    c, p = case

    def parse(*labels):
        return extract([{"text": title, "kind": "段落"} for title in labels])[0]

    only_fuel = parse("煤炭排放因子来源：煤炭文件", "煤炭因子适用年度：2025年")
    assert not only_fuel["source"] and not only_fuel["factorYear"]
    mixed = parse(
        "煤炭因子来源：煤炭文件", "电力排放因子来源：电力报告", "因子适用年度：2025"
    )
    assert mixed["source"] == "电力报告" and mixed["factorYear"] == "2025"
    extra = {"text": "外购电力因子来源：第二个版本", "kind": "段落"}
    c["chunks"].append(extra)
    m = extract(c["chunks"])[0]
    assert not m["source"] and not m["factorYear"]
    assert not plan_references(c["chunks"], p["meta"])["year"]
    assert not parse("因子适用年度：2025年", "因子适用年度：2024")["factorYear"]
    assert not parse("因子适用年度：2025年4月发布")["factorYear"]
