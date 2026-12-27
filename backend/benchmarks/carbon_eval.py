"""Rebuild independent synthetic fixtures and evaluate the same parsers and audit rules used on the site."""

import os, json, time
from backend.shared.runtime import RESULTS
from backend.carbon.data import demo, read_report, ledger, extract, query
from backend.shared.retrieval import rank
from backend.carbon.rules import audit
from collections import defaultdict


def score(pairs):
    hit = sum(a and b for a, b in pairs)
    p = hit / max(1, sum(b for a, b in pairs))
    r = hit / max(1, sum(a for a, b in pairs))
    return f"{p:.1%} / {r:.1%} / {2 * p * r / max(1e-9, p + r):.1%}"


def experiment(results=None):
    output = RESULTS if results is None else results
    start = time.monotonic()
    tests = defaultdict(list)
    hits = defaultdict(int)
    cases = []
    right = refs = 0
    for i in range(50):
        hold = i >= 30
        n = i % 3
        fixed = i % 4 == 0
        raw, xl = demo(n, fixed, i + 1, hold)
        chunks = read_report(raw)[0]
        rows = ledger(xl)
        m, v, l = extract(chunks)
        m["comparable"] = True
        r = audit(
            dict(chunks=chunks, ledger=rows, claims=l),
            dict(meta=m, metrics=v, confirmed=True),
        )
        expected = [
            n == 0 and not fixed,
            n == 1 and not fixed,
            n == 2 and not fixed,
            n == 2 and not fixed,
        ]
        predicted = [
            any(x["program"] == p for x in r["items"]) for p in (3, 10, 11, 12)
        ]
        cases.append(
            dict(
                company=m["company"],
                template="B" if hold else "A",
                split="test" if hold else "dev",
                seed=i + 1,
                labels=expected,
                predicted=predicted,
            )
        )
        if not hold:
            continue
        target = {
            j
            for j, c in enumerate(chunks)
            if c["text"].startswith("2025年 ")
            and ("温室气体排放量" in c["text"] or "排放总量" in c["text"])
            or c["text"].startswith(("外购电力排放量", "购电量", "外购电量"))
        }
        assert len(target) == 3
        for mode in ("bm25", "vector", "hybrid", "carbon"):
            ids = rank(chunks, query, mode)[:5]
            hits[mode] += len(set(ids) & target)
        keyword = any("下降" in x["text"] for x in chunks)
        candidates = rank(chunks, "本年度温室气体排放总量下降或减少", "vector")[:3]
        semantic = any(
            any(t in chunks[j]["text"] for t in ["下降", "减少"]) for j in candidates
        )
        tests["文本 · 关键词"].append((expected[0], keyword))
        tests["文本 · 语义候选"].append((expected[0], semantic))
        tests["文本 · 检索后交叉核对"].append(
            (expected[0], predicted[0] and any(j in l for j in candidates))
        )
        threshold = any(float(x["power"]) > 1000000 for x in rows)
        tests["能耗 · 固定阈值"].append((expected[2], threshold))
        tests["能耗 · MAD / IQR"].append((expected[2], predicted[2]))
        tests["能耗 · 组合"].append((expected[2], any(predicted[2:])))
        basic = [
            keyword,
            any(
                abs(
                    float(x["power"]) * float(x["factor"]) / 1000 - float(x["electric"])
                )
                > 0.01
                for x in rows
            ),
            threshold,
            False,
        ]
        tests["基础核对"].extend(zip(expected, basic))
        tests["多源核查"].extend(zip(expected, predicted))
        right += sum(
            abs(float(x["calc"]) - float(x["power"]) * 0.5366 / 1000) < 0.000001
            for x in r["rows"]
            if "calc" in x
        )
        for x in r["items"]:
            refs += 1
            indices = [chunks[j]["text"] for j in x["refs"]]
            ok = (
                any("减少" in s for s in indices)
                if x["program"] == 3
                else any("外购电力排放量" in s for s in indices)
                if x["program"] == 10
                else bool(set(x["rows"]) & {4, 5, 6, 7, 10})
            )
            if ok:
                hits["refs"] += 1
    metrics = {
        "模拟报告 / 标注事项": "50 / 200",
        "开发集 A / 独立测试集 B": "30 / 20",
        "编码方式": os.getenv("LOCAL_ENCODER") or "字符哈希",
        "以下三项依次为": "精确率 / 召回率 / F1",
    }
    metrics.update({k: score(v) for k, v in tests.items()})
    for mode in ("bm25", "vector", "hybrid", "carbon"):
        metrics[("领域重排" if mode == "carbon" else mode) + " Recall@5"] = (
            f"{hits[mode] / 60:.1%}"
        )
    metrics.update(
        {
            "命中标注证据的发现": f"{hits['refs']} / {refs}",
            "月度计算正确": f"{right} / 240",
            "生成及评测用时": f"{time.monotonic() - start:.2f} 秒",
            "云模型成本": "0 元 · 本地执行",
        }
    )
    for name, d in [("carbon_metrics", metrics), ("carbon_cases", cases)]:
        (output / (name + ".json")).write_text(
            json.dumps(d, ensure_ascii=False, indent=2), encoding="utf8"
        )
    print(metrics)


if __name__ == "__main__":
    experiment()
