"""Calendar-year purchased electricity coverage. See NOTICE.md for adaptations."""

import re
from dataclasses import dataclass, field
from decimal import localcontext
from math import prod

from .data import D, dec, factor_labels, tidy
from . import electricity


# Modified from OfinTech Desk SourceBook (Apache-2.0, Copyright 2026 OFIN INC).
# Stable within a result, independent of input row order. A name alone never
# unifies different years or an explicit entry with a plan-level fallback.
@dataclass
class SourceBook:
    items: list[dict] = field(default_factory=list)
    _by_key: dict[tuple, str] = field(default_factory=dict)

    def add(self, title, year, origin, year_origin, refs):
        if not title:
            return None
        key = (tidy(title), year, origin, year_origin)
        if key not in self._by_key:
            sid = f"EF{len(self.items) + 1}"
            self._by_key[key] = sid
            self.items.append(
                {
                    "id": sid,
                    "title": title,
                    "year": year,
                    "origin": origin,
                    "yearOrigin": year_origin,
                    "refs": refs,
                }
            )
        return self._by_key[key]


# Python adaptation of Impact Framework Multiply (MIT, Green Software
# Foundation). Restrict both the selected keys and destination; never mutate
# the raw row or treat an empty field as a zero. kg CO2e -> t CO2e.
def with_emissions(row):
    values = [dec(row.get(key)) for key in ("power", "factor")]
    if values[0] < 0 or values[1] <= 0:
        raise ValueError("请先核实活动量和排放因子")
    with localcontext() as ctx:
        ctx.prec = 60
        return {**row, "calc": str(prod(values, start=D(1)) / 1000)}


def text(value):
    return value.strip() if isinstance(value, str) else ""


def source_name(value):
    name = text(value)
    if tidy(name).casefold() in {
        "",
        "-",
        "—",
        "/",
        "无",
        "未知",
        "待补",
        "待确认",
        "未提供",
        "n/a",
        "na",
    }:
        return ""
    return name


def applicable_year(value):
    year = tidy(text(value))
    match = re.fullmatch(r"(20\d\d)年?", year)
    return match[1] if match else year


def valid_plan_factor(meta):
    return bool(
        source_name(meta.get("source"))
        and applicable_year(meta.get("factorYear")) == meta.get("year")
    )


def out_of_tolerance(row):
    if "diff" not in row:
        return False
    precision = D(1).scaleb(D(row["electric"]).as_tuple().exponent) / 2
    return abs(D(row["diff"])) > max(D(".005"), precision)


# Labels are distinct from follow-up procedures. A warning does not invalidate
# a multiplication, e.g. a missing monthly disclosure prevents only comparison.
CHECKS = {
    **electricity.CHECKS,
    "month": ("缺少月份", "补该月用电台账和结算单。停产或零用电也需说明。"),
    "scope": ("未确认可比口径", "在审计计划核实组织边界、期间和核算方法并确认可比。"),
    "boundary": ("组织边界不一致", "核实纳入主体和计量点，按相同边界补充台账。"),
    "method": ("核算方法不一致", "区分地点法和市场法，取得与计划同方法的用电明细。"),
    "power": ("缺电量", "取得本月结算单和电表记录，核对电量及 kWh 换算。"),
    "factor": ("缺因子", "补充外购电力排放因子数值及 kgCO₂e/kWh 单位依据。"),
    "zero": (
        "零因子待核实",
        "核对零排放依据、适用电量和剩余电量。涉及绿电时检查合同、结算与属性凭证，排查重复主张。",
    ),
    "source": ("缺因子来源", "补充因子文件名称、发布主体及版本，核对核算边界。"),
    "year": ("缺适用年度", "补充该来源的因子适用年度。不得用发布日期代替。"),
    "period": ("适用年度不符", "对照因子文件核实使用期间和版本，说明跨期采用的依据。"),
    "conflict": (
        "继承来源与年度冲突",
        "核对计划因子适用年度，或在台账同时注明独立来源和年度。",
    ),
    "different": (
        "与报告因子不同",
        "核对分月因子和报告因子是否采用相同方法、单位及适用范围。",
    ),
    "reported": ("缺月度披露值", "如需逐月对比，请补企业披露的本月排放量。"),
    "difference": ("月度排放差异", "对照结算电量、适用因子和披露精度，核实本月差异。"),
}
FACTOR_BLOCKS = {
    *electricity.CHECKS,
    "factor",
    "zero",
    "source",
    "year",
    "period",
    "conflict",
}


def plan_references(chunks, meta):
    """Link only explicit, matching labels. An edited plan may have no PDF match."""
    sources, years = factor_labels(chunks)
    source = tidy(source_name(meta.get("source")))
    year = applicable_year(meta.get("factorYear"))
    return {
        "source": sources.get(source, [])[:3],
        "year": years.get(year, [])[:3]
        if len(sources) == len(years) == 1 and source in sources
        else [],
    }


def provenance(row, meta, refs, book, blocked, report):
    raw = text(row["source"])
    plan_source = source_name(meta.get("source"))
    source = source_name(raw) if raw else plan_source
    explicit_year = applicable_year(row.get("factorYear"))
    plan_year = applicable_year(meta.get("factorYear"))
    same_source = source and tidy(source) == tidy(plan_source)
    year = explicit_year or (plan_year if same_source else "")
    if not source:
        blocked.append("source")
    elif not year:
        blocked.append("year")
    elif year != meta["year"]:
        blocked.append("period")
    elif not raw and explicit_year and plan_year != year:
        blocked.append("conflict")

    # This template explicitly declares CO2e. A CO2 report cannot
    # silently supply its units or factor to an unlabelled ledger.
    codes = electricity.source_issues(source, meta.get("method"), meta["year"], "CO2e")
    if same_source:
        codes.extend(report["codes"])
        if report["gas"] == "CO2":
            codes.append("gas")
    if codes:
        row["factorConflict"] = list(dict.fromkeys(codes))
        blocked.extend(row["factorConflict"])
    origin = "台账" if raw else "计划"
    year_origin = "台账" if explicit_year else "计划" if year else "未提供"
    ids = list(refs["source"]) if same_source else []
    if ids and year == plan_year:
        ids.extend(refs["year"])
    row["sourceId"] = book.add(
        source, year, origin, year_origin, list(dict.fromkeys(ids))
    )


def describe(month, row, blocked, warnings):
    if not row:
        status = "缺月"
    elif "scope" in blocked or "method" in blocked or "boundary" in blocked:
        status = "口径待核"
    else:
        status = "待补证" if blocked else "可复算"
    return {
        "month": month,
        "row": row["row"] if row else None,
        "status": status,
        "issues": [
            {
                "code": code,
                "label": CHECKS[code][0],
                "action": CHECKS[code][1],
                "blocking": code in blocked,
            }
            for code in blocked + warnings
        ],
    }


@dataclass
class Review:
    rows: list[dict] = field(default_factory=list)
    comparable: list[dict] = field(default_factory=list)
    calculated: list[dict] = field(default_factory=list)
    scope_exclusions: list[int] = field(default_factory=list)
    factor_issues: list[int] = field(default_factory=list)
    coverage: dict = field(default_factory=dict)


def assess(case, plan, agreed, report_factor, report):
    meta = plan.meta
    year = meta["year"]
    review = Review()
    book = SourceBook()
    refs = plan_references(case["chunks"], meta)
    calendar = {}
    excluded = 0
    for raw in sorted(case["ledger"], key=lambda r: r["month"]):
        month = raw["month"]
        row = dict(raw)
        if not month.startswith(year + "-"):
            excluded += 1
            row["skip"] = "非本年度"
            review.rows.append(row)
            continue
        if month in calendar:
            raise ValueError("同月不能重复计入年度复算")
        blocked, warnings = [], []
        if not agreed:
            blocked.append("scope")
        if row["method"] and row["method"] != meta.get("method"):
            blocked.append("method")
        if row["boundary"] and tidy(row["boundary"]) != tidy(
            text(meta.get("boundary"))
        ):
            blocked.append("boundary")
        aligned = not blocked
        if not aligned:
            review.scope_exclusions.append(row["row"])
        if not row["power"]:
            blocked.append("power")
        if not row["factor"]:
            blocked.append("factor")
        elif dec(row["factor"]) == 0:
            blocked.append("zero")
        provenance(row, meta, refs, book, blocked, report)
        if (
            aligned
            and not row.get("factorConflict")
            and report_factor
            and row["factor"]
            and dec(row["factor"])
            and abs(dec(row["factor"]) - report_factor[0]) > report_factor[2]
        ):
            warnings.append("different")
        if aligned and (FACTOR_BLOCKS.intersection(blocked) or "different" in warnings):
            review.factor_issues.append(row["row"])
        if aligned and row["power"] and row["output"] and dec(row["output"]):
            row["usage"] = str(round(dec(row["power"]) / dec(row["output"]), 9))
        if blocked:
            row["skip"] = "、".join(CHECKS[k][0] for k in blocked)
        elif 10 not in plan.disabled:
            row = with_emissions(row)
            review.calculated.append(row)
            value = D(row["calc"])
            if "usage" in row:
                row["intensity"] = str(value / dec(row["output"]))
            if row["electric"]:
                row["diff"] = str(value - dec(row["electric"]))
                if out_of_tolerance(row):
                    warnings.append("difference")
            else:
                warnings.append("reported")
        if aligned:
            review.comparable.append(row)
        review.rows.append(row)
        calendar[month] = describe(month, row, blocked, warnings)

    months = []
    for i in range(1, 13):
        month = f"{year}-{i:02}"
        months.append(calendar.get(month) or describe(month, None, ["month"], []))
    review.coverage = {
        "year": year,
        "supplied": len(calendar),
        "excluded": excluded,
        "aligned": len(review.comparable),
        "calculated": len(review.calculated),
        "eligible": sum(m["status"] == "可复算" for m in months),
        "compared": sum("diff" in row for row in review.calculated),
        "pending": sum(bool(m["issues"]) for m in months),
        "months": months,
        "sources": book.items,
        "disabled": [i for i in (8, 9, 10) if i in plan.disabled],
        "factorRef": report_factor[1] if report_factor else None,
    }
    return review
