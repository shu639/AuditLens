"""Run the local opinion save/undo path against each frozen synthetic case."""

import json
from collections import Counter

from backend.carbon.api import digest
from backend.carbon.collaboration import Opinion, apply_opinion, targets
from backend.carbon.data import demo, extract, ledger, read_report
from backend.carbon.rules import audit
from backend.shared.runtime import RESULTS


def run():
    truth = json.loads((RESULTS / "carbon_cases.json").read_text(encoding="utf8"))
    counts = Counter()
    topics = {
        "proof": "proof",
        "factor": "factor",
        "correction": "correct",
        "step": "note",
    }
    for row in truth:
        seed = row["seed"]
        raw, book = demo(
            (seed - 1) % 3, (seed - 1) % 4 == 0, seed, row["template"] == "B"
        )
        chunks = read_report(raw)[0]
        meta, metrics, claims = extract(chunks)
        meta["comparable"] = True
        case = {
            "id": "synthetic",
            "version": 1,
            "hashes": [digest(raw), digest(book)],
            "log": [],
            "reviews": {},
            "claims": claims,
            "ledger": ledger(book),
            "chunks": chunks,
        }
        case["result"] = audit(
            case, {"meta": meta, "metrics": metrics, "confirmed": True}
        )
        counts["reports"] += 1
        for key, target in targets(case).items():
            counts["targets"] += 1
            counts[target["signal"]] += 1
            for topic, intent in topics.items():
                for wording in ("fact", "short"):
                    text = target[wording] + " " + target[topic]
                    edit = Opinion(
                        target=key,
                        version=1,
                        cursor=len(case["log"]),
                        revision=target["revision"],
                        confirmed=True,
                        intent=intent if wording == "fact" else "brief",
                        source="本机规则",
                        after=text,
                    )
                    record = apply_opinion(case, edit)
                    if case["reviews"][key]["opinion"] != text:
                        raise ValueError("确认内容不一致")
                    undo = Opinion.model_validate(
                        {
                            **edit.model_dump(),
                            "after": "",
                            "undo": record,
                            "cursor": record,
                        }
                    )
                    apply_opinion(case, undo)
                    if (
                        key in case["reviews"]
                        or case["log"][-1]["collaboration"]["undo"] != record
                    ):
                        raise ValueError("撤销未恢复初始状态")
                    counts["save_undo"] += 1
    if (
        counts["reports"] != 50
        or not counts["targets"]
        or counts["save_undo"] != 8 * counts["targets"]
    ):
        raise ValueError("复核样本不完整")
    print(dict(counts))
    return counts


if __name__ == "__main__":
    run()
