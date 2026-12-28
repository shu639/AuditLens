"""Check electricity source boundaries before comparing amounts.

Only the report's purchased-electricity pair may use CO2 directly. The
monthly template and entity/scope disclosures keep their existing CO2e units.
"""

import re
from decimal import Decimal as D

from .data import tidy


# Adapted from OpenSCM Units _add_mass_emissions_joint_version and _add_gases
# (BSD-3-Clause, see NOTICE.md). Use a closed list, keep CO2 separate from
# CO2e, and never load a conversion context or evaluate text as an expression.
def _units():
    joint = {}
    for gas in ("CO2", "CO2e"):
        for mass, factor in (("kg", D("0.001")), ("t", D(1)), ("万t", D(10000))):
            symbol = (mass + gas).lower()
            joint["electric", symbol] = ("t" + gas, factor)
        for mass, energy in (("kg", "kWh"), ("t", "MWh")):
            symbol = f"{mass}{gas}/{energy}".lower()
            joint["factor", symbol] = (f"kg{gas}/kWh", D(1))
    return joint


_UNITS = _units()


def electricity_unit(key, unit):
    if key not in ("electric", "factor"):
        return None
    symbol = (
        tidy(unit)
        .lower()
        .replace("二氧化碳当量", "co2e")
        .replace("二氧化碳", "co2")
        .replace("千瓦时", "kwh")
        .replace("兆瓦时", "mwh")
        .replace("千克", "kg")
        .replace("公斤", "kg")
        .replace("吨", "t")
    )
    return _UNITS.get((key, symbol))


# Audit cues, not an accreditation of a source by its title or its number.
CHECKS = {
    "footprint": (
        "产品碳足迹口径",
        "电力碳足迹含生命周期环节。请另取电力消费间接排放的因子及依据。",
    ),
    "gas": (
        "CO2 与 CO2e 口径待核",
        "分清二氧化碳与二氧化碳当量，不得改写单位或跨口径合计。",
    ),
    "approach": ("因子方法不匹配", "核实地点法或市场法、适用地域及绿电交易边界。"),
    "vintage": (
        "因子数据年度待核",
        "核实不同数据年度的使用依据，区分发布日期和适用年度。",
    ),
}
_FOOTPRINT = re.compile(
    "碳足迹|生命周期|carbonfootprint|lifecycle|(?:^|[^a-z])(?:pcf|lca)(?![a-z])"
)
_LOCATION = re.compile(
    r"电力平均(?:二氧化碳|co2)排放因子|地点法|位置法|location[-‐]?based"
)
_MARKET = re.compile(r"市场法|市场化交易|market[-‐]?based")
_CO2_ONLY = re.compile(r"(?:二氧化碳(?!当量)|co2(?!e))排放因子")
_YEAR = re.compile(
    r"(20[0-9]{2})年(?:全国|区域|省级)?电力(?:平均)?(?:二氧化碳|co2)排放因子"
)


def source_issues(source, method, year, gas):
    label = tidy(source).casefold()
    if _FOOTPRINT.search(label):
        return ["footprint"]
    codes = []
    if (gas and gas != "CO2" and _CO2_ONLY.search(label)) or (
        gas == "CO2" and re.search("二氧化碳当量|co2e(?![a-z])", label)
    ):
        codes.append("gas")
    # The residual national factor also contains "average" in its title.
    market = bool(_MARKET.search(label))
    if (method == "地点法" and market) or (
        method == "市场法" and not market and _LOCATION.search(label)
    ):
        codes.append("approach")
    if any(y != year for y in _YEAR.findall(label)):
        codes.append("vintage")
    return codes


def basis(meta, metrics, chunks, source_refs):
    """Return the units and conflicts of active, current-year disclosures."""
    fields = [
        x
        for x in metrics
        if x["enabled"]
        and x["year"] == meta["year"]
        and x["key"] in ("electric", "factor")
    ]
    gases = {"CO2e" if "CO2e" in x["standard"] else "CO2" for x in fields}
    gas = next(iter(gases)) if len(gases) == 1 else ""
    source = meta.get("source")
    codes = source_issues(
        source if isinstance(source, str) else "", meta.get("method"), meta["year"], gas
    )
    if len(gases) > 1:
        codes.append("gas")
    # A product label tied to the actual reading must not be lost if a
    # separate plan label is generic. Do not search unrelated narrative.
    for index in [x["ref"] for x in fields] + source_refs:
        label = tidy(chunks[index]["text"]).casefold()
        if _FOOTPRINT.search(label):
            codes.append("footprint")
        if gas == "CO2e" and _CO2_ONLY.search(label):
            codes.append("gas")
    return {
        "gas": gas,
        "codes": list(dict.fromkeys(codes)),
        "refs": list(dict.fromkeys(x["ref"] for x in fields)),
    }
