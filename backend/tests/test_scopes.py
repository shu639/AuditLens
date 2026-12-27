"""Synthetic evidence with numeric scope labels, ambiguous periods and source pages."""

from copy import deepcopy
from decimal import Decimal as D
from io import BytesIO

import openpyxl
import pytest

from backend.benchmarks.scope_eval import compare_scope
from backend.carbon.api import build, execute
from backend.carbon.data import demo, extract, read_report
from backend.carbon.output import excel
from backend.carbon.rules import audit
from backend.carbon.verification import Evidence, check_clause


def parse(line, kind="文本"):
    chunk = {"text": line, "page": 2, "kind": kind, "box": [1, 2, 3, 4]}
    source = deepcopy(chunk)
    candidates = extract([chunk])[1]
    assert chunk == source
    return candidates


@pytest.mark.parametrize(
    ("label", "key", "value", "unit"),
    [
        ("范围1", "s1", "7,418.495", "tCO2e"),
        ("范 围 ２", "s2", "7418.495", "tCO₂e"),
        ("范围三", "s3", "0", "吨二氧化碳当量"),
        ("Scope 2", "s2", "12", "tCO2e"),
        ("Scope2 emissions", "s2", "12.5", "kgCO2e"),
        ("SCOPE 1", "s1", "4", "万吨"),
        ("范围2 温室气体排放量", "s2", "3.45", "tCO2e"),
        ("范围 3", "s3", "−2.3", "tCO2e"),
    ],
)
def test_number_is_not_concatenated(label, key, value, unit):
    (row,) = parse(f"2025年 {label} {value} {unit}")
    assert (row["key"], row["year"], row["raw"], row["unit"]) == (
        key,
        "2025",
        value.replace("−", "-"),
        unit.replace("₂", "2"),
    )


def test_clean_unit_before_number_and_unsupported_units():
    (row,) = parse("2025年 Scope 2 (tCO₂e) 25", "表格")
    assert row["raw"] == "25" and row["unit"] == "tCO2e"
    assert not parse("2025年 Scope 2 kgCO2e")
    assert not parse("2025年 范围20 3200 tCO2e")
    assert not parse("2025年 范围2123 tCO2e")
    assert not parse("2025年 范围2.5 300 tCO2e")
    assert not parse("2025年 microscope2 20 tCO2e")
    for line in ["Scope 2 location 123", "范围2 123 tonnes"]:
        assert parse(line)[0]["unit"] == ""
    assert parse("2025年 范围2 150 tCO₂")[0]["unit"] == "tCO2"


@pytest.mark.parametrize(
    "line",
    [
        "2024年 2025年 范围2 121 134 tCO2e",
        "2024年 2025年 范围二 100 tCO2e",
        "范围2 345 678 tCO2e",
        "Scope 2 12.345 67.89 tCO₂e",
        "Scope 2 1,23 tCO2e",
        "范围二 12 tCO2e，范围一 21 tCO2e",
        "范围2 地点法 120 市场法 116 tCO2e",
        "2025年 范围2 .5 tCO2e",
        "2025年 范围二强度 24 tCO2e",
    ],
)
def test_multi_value_or_ambiguous_not_a_zero(line):
    rows = parse(line)
    assert rows
    for r in rows:
        assert r["original"] == "多值待核"
        assert r["raw"] == r["unit"] == r["year"] == ""
    c = {"chunks": [{"text": line}], "ledger": [], "claims": []}
    p = {
        "meta": {"year": "2025", "comparable": False},
        "metrics": rows,
        "confirmed": True,
    }
    with pytest.raises(ValueError, match="核实原文"):
        audit(c, p)
    for r in rows:
        r["enabled"] = False
    assert all(m["value"] is None for m in audit(c, p)["metrics"])


def test_scope_claim_keeps_identifier_outside_value():
    meta = {"year": "2025", "boundary": "全公司", "method": "地点法"}
    idx = {("2025", "s2"): [Evidence(D("123.45"), D(".005"), [1], [])]}
    for label in ["范围2", "Scope 2", "范围二"]:
        r = check_clause(f"2025年 {label} 123.45 tCO2e", meta, idx, set())
        assert r["outcome"] == "支持" and r["claimed"] == "123.45" and r["refs"] == [1]
    assert check_clause("范围2 123 456 tCO2e", meta, idx, set())["outcome"] == "缺证"
    assert check_clause("范围2 123.45 tCO2e", meta, idx, {1})["outcome"] == "缺证"


@pytest.mark.parametrize(
    "claim",
    [
        "2024 Scope 2 123.45 tCO2e",
        "2025年 单位产品范围二排放 123.45 tCO2e",
        "2025年 范围二排放强度 123.45 tCO2e",
        "2025年 范围二 123.45 tCO2",
    ],
)
def test_no_cross_period_or_cross_unit_support(claim):
    meta = {"year": "2025", "boundary": "全公司", "method": "地点法"}
    idx = {("2025", "s2"): [Evidence(D("123.45"), D(".005"), [1], [])]}
    assert check_clause(claim, meta, idx, set())["outcome"] == "缺证"


def test_original_seed31_parse_check_and_export():
    report, book = demo(0, False, 31, True)
    chunks = read_report(report)[0]
    rows = extract(chunks)[1]
    assert all(compare_scope(rows, chunks, D("7418.495")).values())
    s2 = next(row for row in rows if row["key"] == "s2")
    assert compare_scope([s2, s2], chunks, D("7418.495")) == {}
    wrong = {**s2, "unit": "tCO2", "raw": "27418.495", "ref": 0}
    trial = compare_scope([wrong], chunks, D("7418.495"))
    assert not any(trial[k] for k in ("value", "unit", "page", "source"))
    # The two desktop runs in frontend/tests/scopes.mjs cover HTTP and case cleanup.
    case = build(report, book, "source.pdf")
    p = case["plan"]
    p["meta"]["comparable"] = p["confirmed"] = True
    p["metrics"].append({**parse("范围2 70 120 tCO₂e")[0], "enabled": False})
    active = next(row for row in p["metrics"] if row["key"] == "s2")
    active["raw"] = "7,418.495"
    checked = execute(case, p)
    assert checked["result"]["coverage"]["calculated"] == 12
    sheets = openpyxl.load_workbook(BytesIO(excel(case))).worksheets
    first, second = [r for r in sheets[3].values if r[0] == "范围二"]
    assert first[3] == first[5] == 7418.495
    assert first[4] == "tCO2e" and first[7] == f"E{s2['ref'] + 1}"
    assert second[3] is None and second[5] is None and second[9] == "排除"
