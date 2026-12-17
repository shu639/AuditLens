"""Opt-in cloud experiment on synthetic inputs only. Uses the same quota as agent.py."""

import os, time, json
from backend.shared.runtime import RESULTS
from backend.payment.agent import invoke, graph
from backend.payment.documents import sample, read_pdf, preview


def compare():
    if not all(os.getenv(k) for k in ("MODEL_URL", "MODEL_KEY", "MODEL_NAME")):
        raise SystemExit(
            "请先设置 MODEL_URL、MODEL_KEY、MODEL_NAME。仅发送内置模拟合同。"
        )
    results = []
    for n in range(3):
        chunks = read_pdf(sample(n)[0])
        parts = preview(chunks)
        direct = [{"index": j, "text": c["text"]} for j, c in enumerate(chunks)]
        for mode in ("全文单次", "检索单次", "检索与引文校验"):
            start = time.monotonic()
            if mode == "检索与引文校验":
                state = graph.invoke({"parts": parts})
            else:
                state = invoke({"context": direct if mode == "全文单次" else parts[:6]})
            stages = (
                state["answer"].get("stages", []) if state.get("valid", True) else []
            )
            expected = {"预付款": 30, "验收款": 60, "质保金": 10}
            correct = 0
            for name, pct in expected.items():
                hits = [
                    s
                    for s in stages
                    if s["name"] == name
                    and s["pct"] == pct
                    and 0 <= s["evidence"] < len(chunks)
                    and s["condition"] in chunks[s["evidence"]]["text"]
                    and name in chunks[s["evidence"]]["text"]
                ]
                correct += len(hits) == 1
            results.append(
                dict(
                    case=n,
                    mode=mode,
                    correct=correct,
                    expected=3,
                    returned=len(stages),
                    attempts=state["attempt"],
                    tokens=state["tokens"],
                    estimated_cny=state["cost"],
                    seconds=round(time.monotonic() - start, 2),
                )
            )
    (RESULTS / "cloud-results.json").write_text(
        json.dumps(results, ensure_ascii=False, indent=2), encoding="utf8"
    )
    print(results)


if __name__ == "__main__":
    compare()
