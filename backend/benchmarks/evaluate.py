"""Deterministic synthetic benchmark. No model API or visitor files."""

import json, random, os
from backend.shared.runtime import RESULTS
from backend.shared.retrieval import rank
from backend.payment.documents import draft
from backend.payment.rules import Plan, run
from datetime import date


def benchmark():
    rng = random.Random(2025)
    hits = {m: 0 for m in ["bm25", "vector", "hybrid", "payment"]}
    exact = correct = citations = tp = fp = fn = 0
    for i in range(50):
        price = rng.randrange(10, 200) * 10000
        ratio = rng.choice([10, 20, 25, 30, 40])
        third = rng.choice([5, 10])
        names = ["预付款", "验收款", "质保金"]
        ratios = [ratio, 100 - ratio - third, third]
        values = [price * x // 100 for x in ratios]
        patterns = [
            "{name}：{cond}支付合同总金额的{pct}%。",
            "{cond}十日内应付{pct}％作为{name}。",
            "{name}以总价的{pct}%计，{cond}结清。",
            "{name}（占比{pct}%）于{cond}一次汇出。",
        ]
        terms = [
            rng.choice(patterns).format(name=name, cond=cond, pct=pct)
            for name, cond, pct in zip(
                names, ["签订后", "验收合格后", "质保期满后"], ratios
            )
        ]
        lines = terms + [
            f"合同总金额：人民币 {price:,} 元",
            "乙方：示例供应商",
            "甲方：示例采购方",
            "验收标准为行业通用标准",
            "付款申请应提交财务审核",
            "质保服务由乙方承担",
            "书面变更合同",
            "结算账户应保持一致",
            "违约金支付条件",
            "合同有效期限",
            "争议解决方式",
            "不可抗力",
            "质保期内免费维修",
            "交货时间及地点",
        ]
        lines += rng.sample(
            [
                "付款申请附件需包括预付款发票和收据",
                "质保金支付申请请另附验收记录",
                "合同总金额不包括乙方自行承担的运输保险",
                "验收款发票须在付款前提交",
                "预付款保函有效期自签发日起算",
                "逾期付款按日收取0.01%的违约金",
                "质保金返还申请的签字人必须有授权",
                "未按约交货时，违约金比例为合同总金额的5%",
            ],
            rng.randrange(1, 8),
        )
        rng.shuffle(lines)
        chunks = [dict(text=t, heading="", page=1) for t in lines]
        for m in hits:
            hits[m] += len({lines[j] for j in rank(chunks, mode=m)[:5]} & set(terms))
        raw = draft(chunks, ["日期", "金额", "收款方", "摘要"])
        p = Plan.model_validate(raw)
        for s in p.stages:
            j = names.index(s.name)
            exact += s.pct == ratios[j] and s.cap == values[j]
            citations += lines[s.evidence] == terms[j]
            s.earliest = date(2024, 1, 1)
            s.source = "模拟凭证"
        p.cutoff = date(2025, 12, 31)
        for scenario in range(4):
            table = [
                (n + 2, ["2025-02-01", v, p.seller, names[n]])
                for n, v in enumerate(values)
            ]
            expected = set()
            if scenario == 1:
                table[1][1][1] += 1200
                expected = {"累计超额付款", "验收款阶段超额"}
            if scenario == 2:
                table[0][1][2] = "未授权主体"
                expected = {"收款主体待核实"}
            if scenario == 3:
                next(s for s in p.stages if s.retention).earliest = None
                expected = {"质保金支付条件待核实"}
            r = run(table, p, chunks)
            actual = {x["title"] for x in r["items"]}
            tp += len(actual & expected)
            fn += len(expected - actual)
            fp += len(actual - expected)
            correct += r["paid"] == price + (1200 if scenario == 1 else 0)
    return {
        "样本": "50 份合成条款集 / 200 组流水",
        "向量方式": os.getenv("LOCAL_ENCODER", "本地字符哈希"),
        **{k + " Recall@5": f"{v / 150:.1%}" for k, v in hits.items()},
        "模板阶段金额与比例": f"{exact}/150",
        "原文索引命中": f"{citations}/150",
        "规则异常 F1": f"{2 * tp / (2 * tp + fp + fn):.1%}",
        "净付款校验": f"{correct}/200",
    }


if __name__ == "__main__":
    results = benchmark()
    print(results)
    (RESULTS / "metrics.json").write_text(
        json.dumps(results, ensure_ascii=False, indent=2), encoding="utf8"
    )
