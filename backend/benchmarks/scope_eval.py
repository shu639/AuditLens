"""Re-run frozen research cases without writing into the tracked results directory."""

import json
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path
from tempfile import TemporaryDirectory

from backend.benchmarks.carbon_eval import experiment
from backend.carbon.data import demo, extract, ledger, read_report
from backend.shared.runtime import RESULTS


# Ported from ClimateXtract evaluate_helpers.py, MIT. See carbon/NOTICE.md.
# Compare typed values, unit and page independently. A blank result never
# counts as correct; ambiguity and duplicates fail the entire match.
def compare_scope(metrics, chunks, expected):
    rows = [m for m in metrics if m["key"] == "s2"]
    if len(rows) != 1:
        return {}
    m = rows[0]
    try:
        number = Decimal(m["raw"].replace(",", ""))
    except InvalidOperation:
        number = None
    chunk = chunks[m["ref"]] if 0 <= m["ref"] < len(chunks) else {}
    return {
        "value": number == expected,
        "unit": m["unit"].strip() == "tCO2e",
        "page": chunk.get("page") == 2,
        "period": m["year"] == "2025",
        "source": any(label in chunk.get("text", "") for label in ("范围二", "范围2")),
    }


def run():
    truth = json.loads((RESULTS / "carbon_cases.json").read_text(encoding="utf8"))
    if len(truth) != 50:
        raise ValueError("冻结资料数量不符")
    with TemporaryDirectory() as folder:
        experiment(Path(folder))
        rows = json.loads(
            (Path(folder) / "carbon_cases.json").read_text(encoding="utf8")
        )
        metrics = json.loads(
            (Path(folder) / "carbon_metrics.json").read_text(encoding="utf8")
        )
    fields = ("company", "template", "seed", "split", "labels")
    if len(rows) != len(truth) or any(
        a[k] != b[k] for a, b in zip(truth, rows) for k in fields
    ):
        raise ValueError("种子、标签或样本划分与冻结基准不同")
    same = sum(a["predicted"] == b["predicted"] for a, b in zip(truth, rows))
    matched = Counter()
    for row in truth:
        seed = row["seed"]
        raw, book = demo(
            (seed - 1) % 3, (seed - 1) % 4 == 0, seed, row["template"] == "B"
        )
        chunks = read_report(raw)[0]
        candidates = extract(chunks)[1]
        # Independently compute the synthetic report amount from the ledger
        # and the known injected discrepancy, not the extracted report metric.
        quantity = sum(Decimal(x["power"]) for x in ledger(book))
        expected = (quantity * Decimal("0.5366") / 1000).quantize(Decimal("0.001"))
        if row["labels"][1]:
            expected -= 20 + seed * 7
        matched.update(compare_scope(candidates, chunks, expected))
    print(
        f"冻结资料与标签一致 50/50 · 预测相同 {same}/50 · 范围二独立核对 {dict(matched)}"
    )
    if (
        same != 50
        or metrics["月度计算正确"] != "240 / 240"
        or any(matched[k] != 50 for k in ["value", "unit", "page", "period", "source"])
    ):
        raise ValueError("冻结评测结果有变化，请复核")
    return matched


if __name__ == "__main__":
    run()
