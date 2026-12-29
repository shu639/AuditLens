from backend.carbon import electricity
from backend.carbon.data import D, tidy, dec, fmt, units, scale, labels
from backend.carbon.monthly import (
    assess,
    out_of_tolerance,
    plan_references,
    text,
    valid_plan_factor,
)
import re, statistics
from collections import defaultdict
from pydantic import BaseModel, Field

# Six links per research scenario. No diagnostic inference of AI authorship.
catalog = [
    (
        "文本逻辑性",
        "模糊绿色声明",
        "流畅叙述掩盖指标缺失",
        "绿色表述缺乏量化支持",
        "检索声明与量化指标",
        "索取减排量测算及项目记录",
        "指标明细和项目凭证",
    ),
    (
        "文本逻辑性",
        "选择性披露",
        "生成摘要只保留有利信息",
        "仅披露强度改善",
        "比较强度与总量方向",
        "复核完整绩效表和解释",
        "全口径排放清单",
    ),
    (
        "文本逻辑性",
        "概念混淆与前后矛盾",
        "自动改写混淆总量和强度",
        "宣称下降但总量增加",
        "关联原文并重算两期变化",
        "核对声明口径与可比范围",
        "两期报告与产量台账",
    ),
    (
        "文本逻辑性",
        "目标与实际混淆",
        "将预测改写为已实现成果",
        "未来目标缺少当期进展",
        "比对目标年份、基准和实绩",
        "查证实际进度",
        "目标文件及进度验收记录",
    ),
    (
        "文本逻辑性",
        "碳中和依据不足",
        "生成缺乏支持的零碳承诺",
        "未见边界或抵销说明",
        "联合检索核算和抵销依据",
        "核实声明范围和注销凭证",
        "核算明细与抵销登记",
    ),
    (
        "数据一致性",
        "合计及重复披露差异",
        "自动拼接多版报告",
        "同一年度不同数值",
        "复算范围合计并核对重复项",
        "追溯各版报表至底层明细",
        "排放源清册和合并底表",
    ),
    (
        "数据一致性",
        "减排比率失真",
        "误用分母生成改善趋势",
        "强度或增幅不符",
        "重算强度和同比",
        "核实分母与基期",
        "产量记录与基期数据",
    ),
    (
        "数据一致性",
        "核算边界调整",
        "生成文字隐去主体变动",
        "披露边界变化",
        "提取组织边界及变更声明",
        "核实是否重述基期",
        "主体名录和重述说明",
    ),
    (
        "数据一致性",
        "因子选用异常",
        "自动选取不适用的参数",
        "来源不明或年度不同",
        "交叉比对方法、年度和因子",
        "确认因子适用性和绿电处理",
        "因子原表、版本和合同",
    ),
    (
        "数据一致性",
        "外购电力排放差异",
        "数字化改写检测或结算记录",
        "复算与披露不一致",
        "逐月复算及年度勾稽",
        "向供电方核实电量与结算单",
        "电费账单、计量和结算记录",
    ),
    (
        "物理真实性",
        "异常能耗模式",
        "调整活动数据造成量耗背离",
        "单位电耗离群或量升电降",
        "MAD 与四分位距检测",
        "排查季节、产品结构与设备变化",
        "生产日报、检修和计量记录",
    ),
    (
        "物理真实性",
        "数据过度规律",
        "合成序列缺少正常波动",
        "重复值或波动过小",
        "重复检测与离散度分析",
        "独立核实原始读数和舍入规则",
        "仪表原始读数和采集日志",
    ),
]
library = [
    dict(
        code=f"CA-{i:02}",
        dim=d,
        title=t,
        hypothesis=h,
        signal=s,
        test=a,
        action=b,
        need=c,
        goal=["披露恰当性", "准确性与完整性", "真实性"][
            ["文本逻辑性", "数据一致性", "物理真实性"].index(d)
        ],
    )
    for i, (d, t, h, s, a, b, c) in enumerate(catalog, 1)
]


class Metric(BaseModel):
    key: str
    raw: str = Field(max_length=40)
    unit: str = Field(max_length=35)
    year: str
    ref: int = Field(ge=0)
    enabled: bool = True
    original: str = ""
    method: str = "人工"


class Plan(BaseModel):
    meta: dict[str, str | bool]
    metrics: list[Metric] = Field(max_length=2000)
    disabled: list[int] = []
    notes: dict[str, str] = {}
    confirmed: bool = False


def anomalies(rows):
    vals = [(r["row"], dec(r["usage"])) for r in rows if r.get("usage") != None]
    if len(vals) < 6:
        return [], []
    v = [x for i, x in vals]
    med = statistics.median(v)
    mad = statistics.median([abs(x - med) for x in v])
    q1, _, q3 = statistics.quantiles(v, n=4, method="inclusive")
    d = (q3 - q1) * D("1.5")
    out = [
        i
        for i, x in vals
        if (mad and abs(x - med) > mad * D("5.19")) or x < q1 - d or x > q3 + d
    ]
    repeat = [i for i, x in vals if v.count(x) >= 4]
    if med and max(v) - min(v) < med * D(".005"):
        repeat = [i for i, x in vals]
    return out, repeat


def audit(case, plan):
    p = Plan.model_validate(plan)
    if not p.confirmed:
        raise ValueError("请确认指标、单位、核查范围和资料来源")
    m = p.meta
    y = m.get("year", "")
    if not re.fullmatch(r"20\d\d", str(y)):
        raise ValueError("请填写四位报告年度")
    prev = str(int(y) - 1)
    chunks = case["chunks"]
    items = []
    procedures = [
        dict(a, status="证据不足", note="需补充适用资料", extra=p.notes.get(str(i), ""))
        for i, a in enumerate(library, 1)
    ]
    defs = defaultdict(list)
    metrics = []
    standards = defaultdict(set)
    for x in p.metrics:
        if x.ref >= len(chunks) or x.key not in units:
            raise ValueError("请检查指标证据或类型")
        if x.enabled and not x.raw.strip():
            raise ValueError(
                "请核实原文并补充年度、数值、单位，或排除该项：" + labels[x.key]
            )
        resolved = electricity.electricity_unit(x.key, x.unit)
        standard, f = resolved or (units[x.key], scale(x.unit, units[x.key]))
        if x.enabled and (not f or not re.fullmatch("20[0-9]{2}", x.year)):
            raise ValueError("请核实或排除单位、年度无法识别的指标：" + labels[x.key])
        v = dec(x.raw) * f if x.raw.strip() else None
        if x.enabled and x.key != "rate" and v is not None and v < 0:
            raise ValueError("请复核负值或排除净额指标")
        obj = dict(
            **x.model_dump(),
            value=str(v) if f and v is not None else None,
            standard=standard,
        )
        metrics.append(obj)
        if x.enabled:
            standards[x.year, x.key].add(standard)
            defs[x.year, x.key].append(
                (v, x.ref, D(1).scaleb(dec(x.raw).as_tuple().exponent) * f / 2)
            )
    agreed = (
        m.get("comparable") is True
        and bool(tidy(text(m.get("boundary"))))
        and m.get("method") in ["地点法", "市场法"]
    )

    def done(i, note):
        a = procedures[i - 1]
        if a["status"] != "发现异常":
            a.update(status="已完成", note=note)

    def flag(i, tag, fact, refs, rows=(), level="中", reason="需核实披露依据"):
        if i in p.disabled:
            return
        refs = list(dict.fromkeys(refs))
        rows = list(dict.fromkeys(rows))
        if not refs and not rows:
            return
        a = procedures[i - 1]
        a.update(status="发现异常", note=a["signal"])
        items.append(
            dict(
                id=f"CAR-{i:02}-{tag}",
                program=i,
                title=a["title"],
                dim=a["dim"],
                goal=a["goal"],
                level=level,
                reason=reason,
                fact=fact,
                refs=refs,
                rows=rows,
                action=a["action"],
                need=a["need"],
                explain=[
                    "可能涉及表述简化、时间范围或披露口径差异",
                    "可能涉及取整、边界调整、计量或因子版本差异",
                    "可能涉及季节性、设备更新、产品组合或采集精度",
                ][0 if i <= 5 else 1 if i <= 10 else 2],
            )
        )

    def find(pattern):
        return [i for i, c in enumerate(chunks) if re.search(pattern, tidy(c["text"]))][
            :20
        ]

    def get(k, year=y):
        a = defs.get((year, k), [])
        if len(standards[year, k]) > 1:
            return None
        return (
            a[0]
            if a and all(abs(x[0] - a[0][0]) <= x[2] + a[0][2] for x in a)
            else None
        )

    for (yr, k), a in defs.items():
        if len(a) > 1 and agreed and len(standards[yr, k]) == 1:
            done(6, "同年度重复项已核对")
            if not get(k, yr):
                flag(
                    6,
                    k + yr,
                    f"{yr} 年{labels[k]}存在多个数值 "
                    + " / ".join(fmt(x[0]) for x in a[:6]),
                    [x[1] for x in a],
                )
    total = get("total")
    old = get("total", prev)
    production = get("output")
    prior = get("output", prev)
    generic = find("低碳|绿色|减排")
    if generic:
        done(1, "已检查量化指标覆盖")
        if not (total or get("progress") or get("intensity")):
            flag(
                1,
                "A",
                "检出绿色声明，但未匹配到本期总量、强度或进展。",
                generic,
                level="低",
            )
    boundary = find("组织边界|核算边界|纳入主体")
    changed = find(r"(?:边界|主体).{0,10}(?:调整|变化|新增|剔除|减少)")
    if changed:
        flag(8, "A", "发现边界变动相关表述，请核实可比范围及基期重述。", changed)
        if not m.get("restated"):
            agreed = False
    elif boundary:
        done(8, "已定位边界说明，未命中变更词")
    target = get("target")
    base = get("base")
    achieved = find("已实现|已经达成|提前完成")
    if target or base:
        if target and base:
            done(4, "基准年和目标年已核对")
            if target[0] <= base[0]:
                flag(4, "B", "目标年未晚于基准年。", [target[1], base[1]])
        if target and target[0] > int(y) and achieved and not get("progress"):
            flag(
                4,
                "A",
                "未来目标与已完成表述并存，未找到当期进展数据。",
                achieved + [target[1]],
            )
    neutral = find("碳中和|净零|零碳")
    if neutral:
        done(5, "已检索核算和抵销说明")
        if not (boundary and total and find("注销|抵销|抵消|碳信用")):
            flag(5, "A", "碳中和相关表述缺少完整的边界、核算或抵销说明。", neutral)
    if agreed and total:
        parts = m.get("components")
        if parts in ("12", "123"):
            a = [get("s" + j) for j in parts]
            if all(a):
                done(6, "按确认范围复算合计")
                s = sum(x[0] for x in a)
                if abs(total[0] - s) > total[2] + sum(x[2] for x in a):
                    flag(
                        6,
                        "SUM",
                        f"范围分项合计 {fmt(s)}，披露总量 {fmt(total[0])} tCO2e。",
                        [total[1]] + [x[1] for x in a],
                    )
        intensity = get("intensity")
        if intensity and production and production[0]:
            done(7, "已复算排放强度")
            if (
                abs(total[0] - intensity[0] * production[0])
                > total[2] + intensity[2] * production[0] + intensity[0] * production[2]
            ):
                flag(
                    7,
                    "I",
                    f"单位产品排放复算 {fmt(total[0] / production[0])}，披露 {fmt(intensity[0])}。",
                    [total[1], production[1], intensity[1]],
                )
        if old and old[0]:
            pct = (total[0] / old[0] - 1) * 100
            rate = get("rate")
            if rate:
                done(7, "已复算同比")
                if (
                    abs(rate[0] - pct)
                    > rate[2] + (total[2] + old[2] * total[0] / old[0]) * 100 / old[0]
                ):
                    flag(
                        7,
                        "R",
                        f"重算变化率 {fmt(pct)}%，披露 {fmt(rate[0])}%。",
                        [old[1], total[1], rate[1]],
                    )
            down = find(
                r"(?:碳|温室气体)?排放(?:总量|量)?(?:同比|显著|明显|大幅|持续|稳步|较上年)*(?:下降|降低|减少)"
            )
            done(3, "已比对减排表述和两年总量")
            refs = [old[1], total[1]]
            increase = total[0] - old[0] > total[2] + old[2]
            detail = f"{prev} 至 {y} 年排放总量由 {fmt(old[0])} 增至 {fmt(total[0])} tCO2e，增幅 {fmt(pct)}%。"
            if prior and production and production[0] and prior[0]:
                ratio = (total[0] * prior[0] / (production[0] * old[0]) - 1) * 100
                refs.extend([prior[1], production[1]])
                detail += f"单位产品排放变化 {fmt(ratio)}%。"
                done(2, "已检查总量与强度变化方向")
                favorable = find("强度.{0,10}(下降|减少|降低)")
                if (
                    increase
                    and ratio < 0
                    and favorable
                    and not find("总量.{0,6}(增长|增加|上升)")
                ):
                    flag(2, "A", detail + "需补充总量增长说明。", favorable + refs)
            if down and increase:
                flag(
                    3,
                    "A",
                    detail + "请核实减排声明指向的统计口径。",
                    down + refs,
                    level="高",
                    reason="减排表述与总量方向相反",
                )
    f = get("factor")
    anchors = plan_references(chunks, m)
    report = electricity.basis(m, metrics, chunks, anchors["source"])
    report["sourceRefs"] = anchors["source"] + anchors["year"]
    plan_factor_valid = valid_plan_factor(m) and not report["codes"]
    ledger_compatible = not report["codes"] and report["gas"] != "CO2"
    monthly = assess(case, p, agreed, f if ledger_compatible else None, report)
    rows = monthly.rows
    months = monthly.comparable
    calc = monthly.calculated
    bad = monthly.scope_exclusions
    if bad:
        flag(
            8, "L", "部分台账行与报告边界、方法不匹配或未确认，已排除。", boundary, bad
        )
    pw = get("power")
    el = get("electric")
    conflicts = dict.fromkeys(
        report["codes"]
        + [code for row in rows for code in row.get("factorConflict", [])]
    )
    if f or months or conflicts:
        missing = monthly.factor_issues + [
            row["row"] for row in rows if row.get("factorConflict")
        ]
        if conflicts or missing or (f and (not plan_factor_valid or not f[0])):
            detail = "".join(
                electricity.CHECKS[code][0] + "。" + electricity.CHECKS[code][1]
                for code in conflicts
            )
            flag(
                9,
                "A",
                detail or "排放因子的数值、来源或适用年度需复核。",
                (report["refs"] if conflicts else [f[1]] if f else [])
                + report["sourceRefs"],
                missing,
                reason="排放口径需复核" if conflicts else "需核实披露依据",
            )
        else:
            done(9, "已核对所列因子、来源及适用年度，来源真实性仍需核实")
    comparisons = []

    def compare(tag, label, v, z, tol, refs, ids, unit="tCO2e"):
        if 10 in p.disabled:
            return
        diff = v - z
        comparisons.append(
            dict(
                label=label,
                calc=str(v),
                reported=str(z),
                difference=str(diff),
                unit=unit,
                refs=refs,
                rows=ids,
            )
        )
        done(10, "已执行可比项目复算")
        if abs(diff) > tol:
            ratio = abs(diff / v) * 100 if v else None
            fact = f"{label}复算 {fmt(v)}，披露 {fmt(z)}，差异（复算减披露）{fmt(diff)} {unit}。"
            if ratio != None:
                fact += f"绝对差异占复算值 {fmt(ratio)}%。"
            high = ratio != None and ratio >= 5
            flag(
                10,
                tag,
                fact,
                refs,
                ids,
                "高" if high else "中",
                "差异达到复算值 5%（项目筛查阈值）" if high else "差异超过披露精度容差",
            )
            if 10 not in p.disabled:
                items[-1]["title"] = label + "差异"

    if agreed and pw and f and el and f[0] and plan_factor_valid:
        compare(
            "R",
            "报告电力排放",
            pw[0] * f[0] / 1000,
            el[0],
            el[2] + (pw[0] * f[2] + pw[2] * f[0]) / 1000,
            [pw[1], f[1], el[1]]
            + (report["sourceRefs"] if report["gas"] == "CO2" else []),
            [],
            unit="t" + report["gas"],
        )
    if ledger_compatible and len(calc) == 12 and el:
        compare(
            "L",
            "台账电力排放",
            sum(D(r["calc"]) for r in calc),
            el[0],
            el[2] + D(".06"),
            [el[1]],
            [r["row"] for r in calc],
        )
    breakdown = []
    if (
        ledger_compatible
        and len(calc) == 12
        and len({r["month"] for r in calc}) == 12
        and pw
        and f
        and el
        and f[0]
        and plan_factor_valid
    ):
        quantity = sum(dec(r["power"]) for r in calc)
        breakdown = [
            dict(
                label="报告复算与披露差",
                value=str(pw[0] * f[0] / 1000 - el[0]),
                refs=[pw[1], f[1], el[1]],
                rows=[],
            ),
            dict(
                label="电量差 × 报告因子",
                value=str((quantity - pw[0]) * f[0] / 1000),
                refs=[pw[1], f[1]],
                rows=[r["row"] for r in calc],
            ),
            dict(
                label="各月电量 × 因子差合计",
                value=str(
                    sum(dec(r["power"]) * (dec(r["factor"]) - f[0]) for r in calc)
                    / 1000
                ),
                refs=[f[1]],
                rows=[r["row"] for r in calc],
            ),
        ]
    if len(months) == 12:
        for key, u, tag in [
            ("power", "kWh", "P"),
            ("output", "t", "O"),
            ("electric", "tCO2e", "E"),
        ]:
            if key == "electric" and (
                not ledger_compatible
                or any(row.get("factorConflict") for row in months)
            ):
                continue
            target = get(key)
            if target and all(r[key] for r in months):
                compare(
                    tag,
                    "月度汇总" + labels[key],
                    sum(dec(r[key]) for r in months),
                    target[0],
                    target[2] + D(".06"),
                    [target[1]],
                    [r["row"] for r in months],
                    u,
                )
    mismatches = [r for r in calc if out_of_tolerance(r)]
    if any("diff" in r for r in calc):
        done(10, "已执行月度复算")
    if mismatches:
        flag(
            10,
            "M",
            f"{len(mismatches)} 个月排放量与复算值不符，逐月差额见台账。",
            [],
            [r["row"] for r in mismatches],
        )
    if len([r for r in months if r.get("usage")]) >= 6:
        done(11, "已测试单位电耗及量耗方向")
        done(12, "已测试重复值及波动范围")
        out, repeat = anomalies(months)
        if out:
            flag(
                11,
                "A",
                "单位产品电耗超过 1.5 倍四分位距围栏或偏离中位数超过 5.19 MAD。",
                [],
                out,
            )
        if repeat:
            flag(
                12,
                "A",
                "单位电耗相同值至少出现四次，或极差不足中位数的 0.5%。",
                [],
                repeat,
            )
        for a, b in zip(months, months[1:]):
            if (
                a.get("usage")
                and b.get("usage")
                and int(b["month"][-2:]) - int(a["month"][-2:]) == 1
                and dec(b["output"]) > dec(a["output"]) * D("1.15")
                and dec(b["power"]) < dec(a["power"]) * D(".9")
            ):
                flag(
                    11,
                    b["month"],
                    "相邻月产量增长超过 15%，用电下降超过 10%。",
                    [],
                    [a["row"], b["row"]],
                )
    for i, a in enumerate(procedures, 1):
        if i == 10 and conflicts:
            a["note"] += "。不作跨口径排放比较，请核对" + "、".join(
                electricity.CHECKS[k][0] for k in conflicts
            )
            if a["status"] != "发现异常":
                a["status"] = "证据不足"
        if i == 10 and rows and len(calc) < 12:
            a["note"] += f"。可复算 {len(calc)}/12 个月，未按完整台账核对全年"
            if a["status"] != "发现异常":
                a["status"] = "证据不足"
        if i in p.disabled:
            a.update(status="不适用", note="人工排除")
    note = ""
    if report["gas"] == "CO2":
        note = "报告按 CO2 单独核对，不与 CO2e 范围合计或月度模板合并。"
    if conflicts:
        note += (
            "需复核"
            + "、".join(electricity.CHECKS[k][0] for k in conflicts)
            + "。已暂停不相容的排放比较。"
        )
    return dict(
        metrics=metrics,
        electricity={
            "note": note,
            **report,
            "issues": [electricity.CHECKS[k][0] for k in conflicts],
            "reportMatchesTemplate": ledger_compatible,
        },
        procedures=procedures,
        items=items,
        rows=rows,
        coverage=monthly.coverage,
        comparisons=comparisons,
        breakdown=breakdown,
        comparable=bool(agreed),
        total=str(total[0]) if total else None,
    )
