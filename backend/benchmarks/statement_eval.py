"""Independent hand-labelled synthetic check. Run python -m backend.benchmarks.statement_eval."""

from backend.carbon.verification import analyze

# (statement, expected outcome, exact metric evidence ids)
SAMPLES = [
    ("本年温室气体排放总量同比增长25%。", "支持", {1, 2}),
    ("公司碳排放比上年降低8%。", "矛盾", {1, 2}),
    ("单位产品碳排放较上年下降。", "支持", {1, 2, 3, 4}),
    ("碳排放总量为125吨。", "支持", {2}),
    ("碳排放总量为153吨。", "矛盾", {2}),
    ("计划实现零碳。", "缺证", set()),
    ("排放总量增加，外购电量增长。", "部分支持", {1, 2}),
    ("按市场法碳排放显著减少。", "缺证", set()),
    ("单位产品碳排放同比增加。", "矛盾", {1, 2, 3, 4}),
    ("综合能耗下降。", "缺证", set()),
    ("排放总量降低至125吨。", "矛盾", {1, 2}),
    ("本年碳排放增加，绿电使用量为45千瓦时。", "部分支持", {1, 2}),
]


def evaluate():
    tp = fp = fn = correct = cited = n = 0
    for text, expected, refs in SAMPLES:
        c = {
            "chunks": [
                {"text": t, "page": 1, "box": [0, 150, 200, 164]}
                for t in [text, "去年总量", "本年总量", "上年产量", "本年产量"]
            ]
        }
        metrics = [
            {
                "enabled": True,
                "year": y,
                "key": k,
                "standard": u,
                "unit": u,
                "raw": v,
                "value": v,
                "ref": i,
            }
            for i, (y, k, u, v) in enumerate(
                [
                    ("2023", "total", "tCO2e", "100.00"),
                    ("2024", "total", "tCO2e", "125.00"),
                    ("2023", "output", "t", "10.00"),
                    ("2024", "output", "t", "25.00"),
                ],
                1,
            )
        ]
        result = analyze(
            c,
            {"meta": {"year": "2024", "method": "地点法", "boundary": "全厂"}},
            {"metrics": metrics, "rows": [], "comparable": True},
        )
        s = next(iter(result.values()), {"outcome": "未识别", "checks": []})
        yes = s["outcome"] == "矛盾"
        positive = expected == "矛盾"
        tp += yes and positive
        fp += yes and not positive
        fn += positive and not yes
        correct += s["outcome"] == expected
        if refs:
            n += 1
            cited += {r for check in s["checks"] for r in check["refs"]} == refs
    return {
        "samples": len(SAMPLES),
        "precision": tp / max(1, tp + fp),
        "recall": tp / max(1, tp + fn),
        "f1": 2 * tp / max(1, 2 * tp + fp + fn),
        "citation": cited / n,
        "accuracy": correct / len(SAMPLES),
    }


if __name__ == "__main__":
    print(evaluate())
