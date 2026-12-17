from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re
from collections import defaultdict
from pydantic import BaseModel, Field, ConfigDict

D = Decimal


def money(x):
    try:
        v = D(str(x).replace(",", "").replace("￥", "").replace("¥", "").strip())
        if not v.is_finite() or abs(v) >= 10**13 or v.quantize(D(".01")) != v:
            raise ValueError
        return v.quantize(D(".01"))
    except (InvalidOperation, ValueError):
        raise ValueError("金额应为有效数字，最多两位小数")


class Stage(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)
    pct: Decimal = Field(ge=0, le=100)
    cap: Decimal = Field(ge=0)
    condition: str = Field(max_length=500)
    earliest: date | None = None
    evidence: int = Field(ge=0)
    source: str = Field(default="", max_length=200)
    retention: bool = False


class Plan(BaseModel):
    number: str = ""
    seller: str = ""
    total: Decimal = Field(gt=0)
    stages: list[Stage] = Field(min_length=1, max_length=30)
    cutoff: date
    mapping: dict[str, int]
    assignments: dict[int, str] = {}
    preparer: str = ""
    reviewer: str = ""


fields = {
    "date": "付款日期|交易日期|日期|支付日期",
    "amount": "付款金额|交易金额|金额|支付金额",
    "name": "收款单位|收款方|收款人|对方户名|供应商",
    "id": "流水编号|流水号|交易编号|交易流水号",
    "no": "合同编号|合同号",
    "memo": "摘要|备注|用途|付款阶段",
    "state": "交易状态|状态|交易类型",
}


def detect(headers):
    return {
        k: next(
            (
                i
                for i, h in enumerate(headers)
                if re.sub(r"[（(].*", "", h).strip() in a.split("|")
            ),
            -1,
        )
        for k, a in fields.items()
    }


def clean(x):
    return re.sub(r"\s+", "", str(x)).replace("（", "(").replace("）", ")").casefold()


def parse_date(x):
    if isinstance(x, datetime):
        return x.date()
    value = str(x).strip().split(" ")[0].replace("/", "-").replace(".", "-")
    return datetime.strptime(value, "%Y-%m-%d").date()


def ledger(table, p):
    names = [s.name for s in p.stages]
    cols = [v for v in p.mapping.values() if v >= 0]
    if len(set(cols)) != len(cols) or any(
        p.mapping.get(k, -1) < 0 for k in ("date", "amount", "name")
    ):
        raise ValueError("请分别指定日期、金额和收款方列，各字段不能共用同一列")
    rows = []
    for i, values in table:

        def cell(k):
            n = p.mapping.get(k, -1)
            return str(
                values[n] if 0 <= n < len(values) and values[n] != None else ""
            ).strip()

        try:
            day = parse_date(cell("date"))
            amt = money(cell("amount"))
        except ValueError:
            raise ValueError(
                f"付款表第 {i} 行日期或金额无效，请使用 YYYY-MM-DD 和数值金额"
            )
        state = cell("state")
        why = ""
        if day > p.cutoff:
            why = "截止日后"
        elif re.search("失败|待支付|已撤销|作废|处理中|未支付|已取消", state):
            why = "未生效"
        elif cell("no") and p.number and clean(cell("no")) != clean(p.number):
            why = "其他合同"
        elif state and not re.fullmatch(
            "已?成功|已?付款|已?支付|已完成|完成|正常|支出|转账|支付成功|交易成功|退款|冲销|冲正|退款成功|已入账",
            state,
        ):
            raise ValueError(
                f"第 {i} 行交易状态「{state[:25]}」不明确，请将状态整理为成功、退款、冲销或作废"
            )
        if re.fullmatch("退款|冲销|冲正|退款成功", state):
            amt = -abs(amt)
        matches = [n for n in names if n in cell("memo")]
        stage = p.assignments.get(i, matches[0] if len(matches) == 1 else "")
        if stage not in names:
            stage = ""
        rows.append(
            dict(
                row=i,
                day=str(day),
                amount=amt,
                net=amt if not why else D(0),
                name=cell("name"),
                id=cell("id"),
                memo=cell("memo"),
                stage=stage,
                why=why,
                state=state,
                no=cell("no"),
            )
        )
    return rows


def run(table, p, chunks):
    total = money(p.total)
    if len({s.name for s in p.stages}) != len(p.stages):
        raise ValueError("阶段名称不能重复")
    for s in p.stages:
        if s.evidence >= len(chunks):
            raise ValueError("引用不存在")
        if s.earliest and not s.source.strip():
            raise ValueError(f"请注明「{s.name}」最早付款日的资料来源")
        if s.pct and abs(
            money(s.cap) - (total * s.pct / 100).quantize(D(".01"), ROUND_HALF_UP)
        ) > D(".01"):
            raise ValueError(f"「{s.name}」比例与金额不符，固定金额请将比例设为 0")
    if sum(money(s.cap) for s in p.stages) != total:
        raise ValueError("各阶段金额合计必须等于合同总额，请核对条款或补充遗漏阶段")
    rows = ledger(table, p)
    valid = [r for r in rows if not r["why"]]
    if not valid:
        raise ValueError("没有可计入的流水，请检查合同编号、截止日及交易状态")
    paid = sum(r["net"] for r in valid)
    items = []

    def add(title, status, fact, selected, impact, need, stage=None):
        items.append(
            dict(
                id=f"F-{len(items) + 1:03}",
                title=title,
                status=status,
                fact=fact,
                rows=[r["row"] for r in selected],
                impact=impact,
                need=need,
                stage=stage.name if stage else "",
                evidence=stage.evidence if stage else None,
            )
        )

    if paid > total:
        add(
            "累计超额付款",
            "发现异常",
            f"有效净付款 {paid:,.2f} − 合同总额 {total:,.2f} = 超付 {paid - total:,.2f} 元",
            valid,
            "若无有效变更，可能产生资金追回风险。",
            "获取补充协议和变更审批，向供应商核实往来余额。",
        )
    unknown = [r for r in valid if not r["stage"]]
    if unknown:
        add(
            "付款阶段待分配",
            "证据不足",
            f"{len(unknown)} 笔无法唯一匹配，阶段差额暂按已分配金额展示。",
            unknown,
            "可能影响阶段超付和付款时点判断。",
            "获取付款申请单，核实每笔付款所属阶段。",
        )
    mismatched = [
        r for r in valid if not p.seller or clean(r["name"]) != clean(p.seller)
    ]
    if mismatched:
        add(
            "收款主体待核实",
            "存在疑点" if p.seller else "证据不足",
            f"{len(mismatched)} 笔收款方未能匹配约定主体 {p.seller or '（未提供）'}。",
            mismatched,
            "可能存在未经授权的第三方代收。",
            "核查收款账户证明及委托收款授权书。",
        )
    groups = defaultdict(list)
    for r in valid:
        if r["net"] > 0:
            if r["id"]:
                groups[("流水编号", r["id"])].append(r)
            groups[("同日同收款方同金额", r["day"], clean(r["name"]), r["net"])].append(
                r
            )
    seen = set()
    for key, group in groups.items():
        ids = tuple(r["row"] for r in group)
        if len(group) > 1 and ids not in seen:
            seen.add(ids)
            refunds = [
                r
                for r in valid
                if r["net"] == -group[0]["net"]
                and clean(r["name"]) == clean(group[0]["name"])
                and r["day"] >= group[0]["day"]
            ]
            add(
                "疑似重复付款",
                "存在疑点",
                f"{key[0]}重复，共 {len(group)} 笔正向记录，另有 {len(refunds)} 笔可能关联的退款或冲销。",
                group + refunds,
                "可能存在重复支付或重复导入，净额未自动去重。",
                "逐笔比对银行回单、原始发票及冲销凭证。",
            )
    summary = []
    for s in p.stages:
        g = [r for r in valid if r["stage"] == s.name]
        net = sum((r["net"] for r in g), D(0))
        pos = [r for r in g if r["net"] > 0]
        if net > s.cap:
            add(
                s.name + "阶段超额",
                "存在疑点" if unknown else "发现异常",
                f"已分配净额 {net:,.2f} − 阶段上限 {s.cap:,.2f} = {net - s.cap:,.2f} 元",
                g,
                "阶段资金占用可能超过约定。",
                "核对付款审批、补充协议及阶段结算单。",
                s,
            )
        if pos and not s.earliest:
            add(
                s.name + "支付条件待核实",
                "证据不足",
                f"尚缺可验证的最早付款日。约定为「{s.condition}」。",
                pos,
                "暂时无法判断是否提前支付。",
                "获取" + s.name + "对应的签署、验收或质保到期证明。",
                s,
            )
        elif pos:
            early = [r for r in pos if r["day"] < str(s.earliest)]
            if early:
                add(
                    "质保金提前释放" if s.retention else s.name + "提前支付",
                    "发现异常",
                    f"{len(early)} 笔早于 {s.earliest}，合计 {sum(r['net'] for r in early):,.2f} 元。依据为{s.source}。",
                    early,
                    "存在履约保障减弱或资金提前占用风险。",
                    "复核付款条件成就日期及付款授权。",
                    s,
                )
        summary.append(dict(name=s.name, cap=s.cap, paid=net, diff=net - s.cap))
    return dict(
        rows=rows,
        items=items,
        summary=summary,
        paid=paid,
        count=len(valid),
        excess=max(D(0), paid - total),
    )
