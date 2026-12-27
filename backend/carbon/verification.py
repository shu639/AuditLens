"""Evidence from enabled, comparable metrics or a complete monthly ledger only."""

import re
from collections import defaultdict
from decimal import Decimal as D
from typing import NamedTuple

from .data import dec, fmt, labels, scale, spec, tidy, unit_pattern, units
from .scopes import scope_text
from .greenwashing import DEFAULTS, candidates, score, version

DOWN = r"下降|减少|降低|下降了|削减"
UP = r"增长|增加|上升|提高"
FUTURE = r"目标|预计|计划|未来|争取|力争|拟于|承诺|有望|将于|将实现|到20\d\d年"
VALUE = re.compile(
    r"(?<![a-zA-Z\d])([+-]?\d[\d,]*(?:\.\d+)?)(" + unit_pattern + ")", re.IGNORECASE
)
PATTERNS = [
    (k, p)
    for k, _, _, p in spec
    if k not in ("base", "target", "progress", "rate", "goal", "factor")
]


class Evidence(NamedTuple):
    value: D
    error: D
    refs: list
    rows: list


def metric_key(t):
    for key, label in (("s1", "范围一"), ("s2", "范围二"), ("s3", "范围三")):
        if label in t:
            if re.search("强度|单位产品|营收", t):
                return None
            return key
    if "营收" in t and "排放" in t:
        return "revenue"
    if "强度" in t or "单位产品" in t:
        return (
            "intensity" if "排放" in t and not re.search("电力|范围|营收", t) else None
        )
    for k, p in PATTERNS:
        if re.search(p, t, re.IGNORECASE):
            return k
    if re.search("碳排放|温室气体排放|排放量", t):
        return "total"
    return None


def evidence_index(case, result, meta):
    index = defaultdict(list)
    for m in result["metrics"]:
        if not m["enabled"]:
            continue
        text = tidy(case["chunks"][m["ref"]]["text"])
        if any(k in text and k != meta["method"] for k in ("地点法", "市场法")):
            continue
        if re.search(FUTURE, text) and m["key"] != "base":
            continue
        factor = scale(m["unit"], m["standard"])
        error = D(1).scaleb(dec(m["raw"]).as_tuple().exponent) * factor / 2
        index[m["year"], m["key"]].append(
            Evidence(D(m["value"]), error, [m["ref"]], [])
        )
    rows = [x for x in result["rows"] if not x.get("skip")]
    if len(rows) == 12 and len({x["month"] for x in rows}) == 12:
        for key, column in (
            ("electric", "calc"),
            ("power", "power"),
            ("output", "output"),
        ):
            if all(x.get(column) is not None and x[column] != "" for x in rows):
                index[meta["year"], key] = [
                    Evidence(
                        sum(D(x[column]) for x in rows),
                        D(".06"),
                        [],
                        [x["row"] for x in rows],
                    )
                ]
    return index


def lookup(index, year, key, exclude):
    vals = [x for x in index.get((year, key), []) if not exclude.intersection(x.refs)]
    if vals and any(
        abs(v.value - vals[0].value) > v.error + vals[0].error for v in vals
    ):
        return None
    if key == "intensity":
        total = lookup(index, year, "total", exclude)
        output = lookup(index, year, "output", exclude)
        if total and output and output.value > output.error:
            ratio = total.value / output.value
            tolerance = (total.error + ratio * output.error) / (
                output.value - output.error
            )
            return Evidence(
                ratio, tolerance, total.refs + output.refs, total.rows + output.rows
            )
    return vals[0] if vals else None


def missing(reason):
    return {"outcome": "缺证", "formula": reason, "refs": [], "rows": []}


def check_clause(text, meta, index, excluded):
    reading, split_scope = scope_text(text)
    if split_scope:
        return missing("范围编号、期间或多重数值待人工拆分")
    t = tidy(reading)
    key = metric_key(t)
    year = str(meta["year"])
    if not key or re.search(
        FUTURE
        + r"|并未|没有|尚未|未能|未下降|不降|不低于|至少|至多|不超过|超过|近三年|累计|季度|上半年|下半年|抵消|抵销",
        t,
    ):
        return missing("目标、非全年口径或定性陈述，需另取证明")
    if any(method in t and meta["method"] != method for method in ("地点法", "市场法")):
        return missing("核算方法不一致")
    if (
        re.search("子公司|分公司|分厂|单厂|部分工厂|供应商|项目|基地", t)
        and tidy(meta["boundary"]) not in t
    ):
        return missing("声明涉及特定主体，需核实组织边界")
    other_years = re.findall(r"(?<![比较])(?<!相比)(20\d\d)(?:年|(?=范围[一二三]))", t)
    if any(y != year for y in other_years):
        return missing("期间与报告年度不一致")
    current = lookup(index, year, key, excluded)
    if not current:
        return missing("缺少独立的同口径指标或重复披露冲突")
    down, up = bool(re.search(DOWN, t)), bool(re.search(UP, t))
    numbers = [m for m in VALUE.finditer(t) if m[2] != "年"]
    if len(numbers) > 1 or (up and down):
        return missing("多重数值或变化方向待人工拆分")
    num = numbers[0] if numbers else None
    refs, rows = current.refs, current.rows
    actual, tol = current.value, current.error
    unit = units[key]
    formula = f"{year} 年{labels[key]} {fmt(actual)} {unit}"
    opposite = False
    if up or down or "同比" in t:
        base_year = re.search(r"[较比](20\d\d)年", t)
        prior = str(int(year) - 1)
        if base_year:
            prior = base_year[1]
        elif "基准" in t or "基期" in t:
            base = lookup(index, year, "base", excluded)
            if not base:
                return missing("基准年不明确")
            prior = str(int(base.value))
            refs = refs + base.refs
        if prior >= year:
            return missing("基期不早于报告期")
        old = lookup(index, prior, key, excluded)
        if not old:
            return missing("缺少可比的基期记录")
        refs = refs + old.refs
        rows = rows + old.rows
        formula = f"{prior} 至 {year} 年{labels[key]}从 {fmt(old.value)} 变为 {fmt(actual)} {unit}"
        opposite = bool(
            down
            and actual - old.value > tol + old.error
            or up
            and old.value - actual > tol + old.error
        )
        if num and num[2] != "%" and "至" not in t:
            actual -= old.value
            tol += old.error
            formula += f"，差额 {fmt(actual)} {unit}"
        elif not num or num[2] == "%":
            if old.value <= old.error:
                return missing("基期为零或精度不足，无法计算变化率")
            tol = (tol + actual / old.value * old.error) * 100 / (old.value - old.error)
            actual = (actual / old.value - 1) * 100
            unit = "%"
            formula += f"，变化率 ({fmt(current.value)} ÷ {fmt(old.value)} − 1) × 100% = {fmt(actual)}%"
        if not num:
            state = (
                "缺证"
                if abs(actual) <= tol
                else "支持"
                if (actual < 0) == down
                else "矛盾"
            )
            if not (down or up):
                state = "缺证"
            return {
                "outcome": state,
                "formula": formula,
                "refs": refs,
                "rows": rows,
                "claimed": "下降" if down else "上升" if up else "未注明",
                "value": fmt(actual),
                "unit": unit,
            }
    elif not num:
        return missing("未给出可核验数值或方向")
    factor = scale(num[2], unit)
    if not factor:
        return missing("计量单位不匹配")
    try:
        raw = dec(num[1])
    except ValueError:
        return missing("声明数字格式需复核")
    claim = raw * factor
    if down and (unit == "%" or "至" not in t):
        claim = -abs(claim)
    delta = abs(claim - actual)
    tol += D(1).scaleb(raw.as_tuple().exponent) * factor / 2
    return {
        "outcome": "支持" if delta <= tol and not opposite else "矛盾",
        "formula": formula,
        "refs": refs,
        "rows": rows,
        "claimed": fmt(claim),
        "value": fmt(actual),
        "unit": unit,
        "difference": fmt(delta),
        "relative": fmt(delta / abs(actual) * 100) + "%" if actual else None,
        "tolerance": fmt(tol),
    }


def analyze(case, plan, result):
    rules = case.get("_rules", DEFAULTS)
    stamp = version(rules)
    meta = plan["meta"]
    index = evidence_index(case, result, meta) if result["comparable"] else {}
    output = {}
    for s in candidates(case["chunks"], rules):
        excluded = set(s["refs"])
        clauses = re.split(r"(?<!\d),|,(?!\d)|以及|同时|且", s["text"])
        comparable = index and not any(
            method in s["text"] and meta["method"] != method
            for method in ("地点法", "市场法")
        )
        checks = (
            [
                check_clause(t, meta, index, excluded)
                for t in clauses
                if t.strip(" 。!？")
            ]
            if comparable
            else [missing("边界、核算方法或可比指标未确认")]
        )
        states = {c["outcome"] for c in checks}
        outcome = (
            "矛盾"
            if "矛盾" in states
            else "支持"
            if states == {"支持"}
            else "部分支持"
            if "支持" in states
            else "缺证"
        )
        if (
            outcome == "矛盾"
            and not any(h["code"] == "GW-08" for h in s["hits"])
            and re.search(DOWN, s["text"])
        ):
            s["hits"].append(
                {
                    "code": "GW-08",
                    "weight": rules[7]["weight"],
                    "terms": [],
                    "pattern": "减排表述与复算结果相反",
                }
            )
        # Hybrid retrieval suggests additional reading only. It cannot prove a claim.
        statement_key = metric_key(tidy(scope_text(s["text"])[0]))
        related = [
            int(p["index"])
            for p in case.get("parts", [])
            if p["index"] not in excluded
            and metric_key(tidy(scope_text(p["text"])[0])) == statement_key
        ][:3]
        s.update(
            checks=checks,
            outcome=outcome,
            related=related,
            ruleVersion=stamp,
            **score(s, outcome),
        )
        output[s["id"]] = s
    return output
