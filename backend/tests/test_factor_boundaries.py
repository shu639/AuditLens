"""Synthetic evidence. See carbon/NOTICE.md for upstream and table references."""

from copy import deepcopy
from decimal import Decimal as D

import pymupdf
import pytest

from backend.carbon.api import build, execute
from backend.carbon.data import extract, ledger, make_xlsx, scale
from backend.carbon.electricity import electricity_unit, source_issues
from backend.carbon.grounding import verify
from backend.carbon.rules import audit

JIANGSU = "2023年省级电力平均二氧化碳排放因子 表3 江苏"
PRODUCT = "2024年全国电力平均碳足迹因子"
TEST = "独立模拟依据"


def report(
    source=JIANGSU, year=2023, factor="0.5827", gas="CO2", amount="58.27", power=100000
):
    with pymupdf.open() as book:
        page = book.new_page()
        for j, label in enumerate(
            [
                "模拟资料 · 不作真实申报",
                "企业名称：模拟校园",
                f"报告期间：{year}年",
                "组织边界：教学楼",
                "核算方法：地点法",
                f"电力因子来源：{source}",
                f"因子适用年度：{year}年",
                f"电力排放因子 {factor} kg{gas}/kWh",
                f"外购电量 {power} kWh",
                f"外购电力排放量 {amount} t{gas}",
                "附注：另有产品碳足迹报告，不在本次范围内。",
            ]
        ):
            page.insert_text((44, 45 + 36 * j), label, fontname="china-s", fontsize=12)
        return book.tobytes(no_new_id=True)


def book(source="", year=2023):
    return make_xlsx(
        [
            [
                f"{year}-{i:02d}",
                10000,
                2,
                0.5,
                5,
                source,
                "地点法",
                "教学楼",
                "",
                str(year),
            ]
            for i in range(1, 13)
        ]
    )


def scenario(**kwargs):
    c = build(report(**kwargs), b"", "模拟报告.pdf")
    plan = c["plan"]
    plan["confirmed"] = True
    plan["meta"]["comparable"] = True
    return c, plan


def cases():
    return {
        "js": report(),
        "product": report(PRODUCT, 2024, "0.5777", "CO2e", "50"),
        "control": report(TEST, 2024, "0.5000", "CO2e", "60", 120000),
        "mismatch": report(amount="50"),
    }


# OpenSCM Units tests/unit/test_units.py: compound quantities and explicit
# dimensionality errors. Adapted to fixed pairs, no GWP conversion context.
@pytest.mark.parametrize(
    "key,raw,standard,factor",
    [
        ("factor", "kg CO₂ / kWh", "kgCO2/kWh", 1),
        ("factor", "公斤二氧化碳/千瓦时", "kgCO2/kWh", 1),
        ("factor", "吨二氧化碳/兆瓦时", "kgCO2/kWh", 1),
        ("factor", "tCO2e / MWh", "kgCO2e/kWh", 1),
        ("electric", "千克二氧化碳", "tCO2", D("0.001")),
        ("electric", "吨二氧化碳当量", "tCO2e", 1),
        ("electric", "万 tCO₂", "tCO2", 10000),
    ],
)
def test_joint_units(key, raw, standard, factor):
    assert electricity_unit(key, raw) == (standard, D(factor))
    assert not scale("tCO2", "tCO2e")


@pytest.mark.parametrize(
    "key,raw",
    [
        ("factor", "tCO2"),
        ("factor", "kgCO2/kW"),
        ("electric", "kgCO2/kWh"),
        ("total", "tCO2"),
        ("s2", "tCO2"),
        ("factor", "kgCH4/kWh"),
        ("electric", "tCO2eq"),
    ],
)
def test_no_implicit_context(key, raw):
    assert electricity_unit(key, raw) is None


def test_javascript_and_cell_like_text_never_evaluated():
    assert electricity_unit("factor", "kgCO2/kWh+2") is None
    assert electricity_unit("factor", "=1+1") is None


def test_extract_labels_and_own_unit():
    c, p = scenario()
    assert p["meta"]["source"] == JIANGSU.replace(" ", "")
    assert [m["raw"] for m in p["metrics"]] == ["0.5827", "100000", "58.27"]
    r = audit(c, p)
    assert r["electricity"]["gas"] == "CO2"
    assert r["electricity"]["sourceRefs"] == [5, 6]
    assert not r["items"] and r["total"] is None
    (comp,) = r["comparisons"]
    assert comp["unit"] == "tCO2" and D(comp["calc"]) == D("58.27")
    assert set(comp["refs"]) == set(range(5, 10))
    assert not r["breakdown"] and not r["electricity"]["reportMatchesTemplate"]


@pytest.mark.parametrize(
    "title",
    [
        JIANGSU,
        "排放因子见表3",
        "电力排放因子来源：表 3 江苏",
        "2023年电力二氧化碳排放因子（公告2025年第47号）",
    ],
)
def test_title_numbers_do_not_become_metrics(title):
    assert not extract([{"text": title, "kind": "文本"}])[1]


def test_explicit_chinese_labels_and_no_duplicate_kwh():
    _, found, _ = extract(
        [
            {"text": t, "kind": "文本"}
            for t in [
                "2023年电力二氧化碳排放因子 0.5827 千克二氧化碳/千瓦时",
                "2023年外购电力二氧化碳排放量 58.27 吨二氧化碳",
            ]
        ]
    )
    assert [(x["key"], x["unit"]) for x in found] == [
        ("factor", "千克二氧化碳/千瓦时"),
        ("electric", "吨二氧化碳"),
    ]


def test_product_does_not_create_a_false_difference():
    c, p = scenario(source=PRODUCT, year=2024, gas="CO2e", factor="0.5777", amount="50")
    r = audit(c, p)
    assert not r["comparisons"] and not r["breakdown"]
    (issue,) = r["items"]
    assert issue["id"] == "CAR-09-A" and "碳足迹" in issue["fact"]
    assert 5 in issue["refs"] and not issue["rows"]
    assert r["procedures"][9]["status"] == "证据不足"
    p["disabled"] = [9]
    r = audit(c, p)
    assert not r["comparisons"] and not r["items"] and r["electricity"]["note"]
    # A numeric coincidence cannot identify a product factor.
    p["meta"]["source"] = TEST
    r = audit(c, p)
    assert D(r["comparisons"][0]["difference"]) == D("7.77")
    assert not r["electricity"]["sourceRefs"]


def test_duplicate_or_mixed_readings_must_not_be_combined():
    c, p = scenario()
    p["metrics"][-1]["unit"] = "tCO2e"
    r = audit(c, p)
    assert "gas" in r["electricity"]["codes"] and not r["comparisons"]
    p["metrics"].append(dict(p["metrics"][-1], unit="tCO2"))
    assert not audit(c, p)["comparisons"]
    p["metrics"][-2]["enabled"] = False
    assert audit(c, p)["comparisons"][0]["unit"] == "tCO2"


def test_product_source_in_one_month_stops_only_affected_comparisons():
    c, p = scenario(
        source=TEST, year=2024, gas="CO2e", factor="0.5000", amount="60", power=120000
    )
    c["ledger"] = ledger(book(TEST, 2024))
    c["ledger"][5].update(source=PRODUCT, factor="0.5777")
    source = deepcopy(c["ledger"])
    r = audit(c, p)
    assert r["coverage"]["calculated"] == 11
    assert r["coverage"]["months"][5]["row"] == 7
    assert r["rows"][5]["factorConflict"] == ["footprint"]
    assert "calc" not in r["rows"][5] and not r["breakdown"]
    assert [x["label"] for x in r["comparisons"]] == [
        "报告电力排放",
        "月度汇总外购电量",
    ]
    assert next(x for x in r["items"] if x["id"] == "CAR-09-A")["rows"] == [7]
    assert c["ledger"] == source


def test_inherited_vs_explicit_ledger_source():
    c, p = scenario()
    c["ledger"] = ledger(book())
    assert audit(c, p)["coverage"]["calculated"] == 0
    c["ledger"] = ledger(book(TEST))
    r = audit(c, p)
    assert r["coverage"]["calculated"] == 12
    assert "different" not in str(r["coverage"]) and not r["breakdown"]
    assert {x["unit"] for x in r["comparisons"]} == {"tCO2", "kWh"}
    p["disabled"] = [10]
    r = audit(c, p)
    assert not r["comparisons"] and r["coverage"]["calculated"] == 0


@pytest.mark.parametrize(
    "src,method,code",
    [
        ("产品生命周期因子", "地点法", "footprint"),
        ("Life Cycle Assessment", "地点法", "footprint"),
        ("PCF", "地点法", "footprint"),
        ("全生命周期排放因子", "市场法", "footprint"),
        (JIANGSU, "市场法", "approach"),
        ("不包括市场化交易的非化石能源电量", "地点法", "approach"),
        ("2022年省级电力平均二氧化碳排放因子", "地点法", "vintage"),
    ],
)
def test_method_and_source(src, method, code):
    assert code in source_issues(src, method, "2023", "CO2")


def test_adjusted_opinion_keeps_co2_and_can_not_relabel_it():
    c, p = scenario(amount="50")
    data = execute(c, p)
    target = data["reviewTargets"]["CAR-10-R"]
    assert "8.27 tCO2" in target["fact"] and "kgCO₂/kWh" in target["reason"]
    verify(target["fact"], "", target)
    with pytest.raises(ValueError, match="单位"):
        verify(target["fact"].replace("tCO2", "tCO2e"), "", target)


@pytest.mark.parametrize(
    "name",
    [
        "外购电力排放因子",
        "外购电力二氧化碳排放因子",
        "外购电力因子",
        "外购电力碳足迹因子",
        "外购电力平均二氧化碳排放因子",
        "2024年全国电力平均碳足迹因子",
    ],
)
def test_factor_heading_does_not_create_a_power_or_emission_amount(name):
    text = name + " 0.5777 kgCO2e/kWh"
    _, metrics, _ = extract([{"text": text, "kind": "文本"}])
    assert [(m["key"], m["raw"]) for m in metrics] == [("factor", "0.5777")]


def test_footprint_disclosed_in_metric_overrides_a_generic_source():
    c, p = scenario(source=TEST, year=2024, gas="CO2e", factor="0.5777", amount="50")
    c["chunks"][7]["text"] = "外购电力碳足迹因子 0.5777 kgCO2e/kWh"
    p["metrics"] = extract(c["chunks"])[1]
    r = audit(c, p)
    assert r["electricity"]["codes"] == ["footprint"] and not r["comparisons"]


@pytest.mark.parametrize(
    "prefix,code",
    [("外购电力二氧化碳排放因子", "gas"), ("电力碳足迹因子", "footprint")],
)
def test_electricity_source_label_can_carry_the_only_boundary(prefix, code):
    c, p = scenario(source=TEST, year=2024, gas="CO2e", factor="0.5777", amount="50")
    c["chunks"][5]["text"] = prefix + "来源：模拟表3"
    c["chunks"][6]["text"] = prefix + "适用年度：2024年"
    meta, p["metrics"], _ = extract(c["chunks"])
    assert meta["source"] == "模拟表3" and meta["factorYear"] == "2024"
    assert len(p["metrics"]) == 3
    p["meta"].update(meta, comparable=True)
    r = audit(c, p)
    assert code in r["electricity"]["codes"] and not r["comparisons"]
    assert r["electricity"]["sourceRefs"] == [5, 6]


@pytest.mark.parametrize(
    "suffix",
    ["（kgCO2/kWh） 表：3", "见附表（3）", "见附件3", "附录第【3】页", "（见表 3）"],
)
def test_citation_markers_do_not_supply_a_factor(suffix):
    assert not extract([{"text": "电力排放因子" + suffix, "kind": "文本"}])[1]


@pytest.mark.parametrize("unit", ["kgCO₂/kWh", "tCO2/MWh", "千克二氧化碳/千瓦时"])
def test_ledger_source_unit_conflicts_with_template(unit):
    c, p = scenario(source=TEST, gas="CO2e", factor="0.5000", amount="60", power=120000)
    c["ledger"] = ledger(book(f"江苏省 表3（{unit}）"))
    r = audit(c, p)
    assert r["coverage"]["calculated"] == 0
    assert all(row["factorConflict"] == ["gas"] for row in r["rows"])
    assert {x["label"] for x in r["comparisons"]} == {
        "报告电力排放",
        "月度汇总外购电量",
    }


@pytest.mark.parametrize("heading", ["二氧化碳当量", "CO2e"])
def test_co2e_label_cannot_be_reinterpreted_as_co2(heading):
    c, p = scenario(source=TEST, gas="CO2", amount="50")
    c["chunks"][5]["text"] = f"电力{heading}排放因子来源：模拟表3"
    meta, p["metrics"], _ = extract(c["chunks"])
    p["meta"].update(meta, comparable=True)
    r = audit(c, p)
    assert not r["comparisons"] and "gas" in r["electricity"]["codes"]
    assert 5 in r["items"][0]["refs"]


def test_method_on_reading_overrides_generic_title():
    c, p = scenario(source=TEST, gas="CO2e", factor="0.5000", amount="50")
    c["chunks"][7]["text"] = "电力排放因子（市场法） 0.5000 kgCO2e/kWh"
    p["metrics"] = extract(c["chunks"])[1]
    r = audit(c, p)
    assert r["electricity"]["codes"] == ["approach"]
    assert not r["comparisons"]
