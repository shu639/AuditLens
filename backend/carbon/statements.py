"""Session-local projections and auditable manual decisions."""

import time
from collections import Counter
from typing import Literal

from pydantic import BaseModel, Field

from .greenwashing import DEFAULTS, version
from .verification import analyze


class Decision(BaseModel):
    id: str
    decision: Literal["确认风险", "误报", "待补证"]
    opinion: str = Field(min_length=1, max_length=1000)
    link: str = ""
    version: int
    ruleVersion: str


def run_statements(c):
    c["_statements"] = analyze(c, c["plan"], c["result"])
    c["statementCount"] = len(c["_statements"])
    c["ruleVersion"] = version(c.get("_rules", DEFAULTS))


def get_statement(c, sid):
    s = c.get("_statements", {}).get(sid)
    if not s:
        raise ValueError("该版本未找到声明，请重新加载")
    return s


def matches(c, s):
    refs = set(s["refs"])
    return [
        f["id"]
        for f in c["result"]["items"]
        if refs.intersection(f["refs"]) and not f.get("statementId")
    ]


def decision(c, d, restore=False):
    s = get_statement(c, d.id)
    if d.version != c["version"] or d.ruleVersion != c["ruleVersion"]:
        raise ValueError("核查版本或规则已变更，请刷新后复核")
    if not d.opinion.strip():
        raise ValueError("请填写判断依据")
    if d.link and (d.decision != "确认风险" or d.link not in matches(c, s)):
        raise ValueError("请关联引用相同原文的已有发现")
    entry = d.model_dump()
    uid = f"CAR-GW-{d.id}-V{d.version}"
    generated = [x for x in c["result"]["items"] if x["id"] == uid]
    if generated and uid in c["reviews"] and (d.link or d.decision != "确认风险"):
        raise ValueError("发现已有整改记录，请从整改复核处理")
    items = [x for x in c["result"]["items"] if x["id"] != uid]
    if d.decision == "确认风险" and not d.link:
        rule_map = {x["code"]: x for x in c.get("_rules", DEFAULTS)}
        rule = (
            rule_map[max(s["hits"], key=lambda x: x["weight"])["code"]]
            if s["hits"]
            else rule_map["GW-09"]
        )
        refs = list(
            dict.fromkeys(
                s["refs"] + [i for check in s["checks"] for i in check["refs"]]
            )
        )
        rows = list(dict.fromkeys(i for check in s["checks"] for i in check["rows"]))
        items.append(
            {
                "id": uid,
                "statementId": d.id,
                "title": rule["name"] + " · " + d.id,
                "dim": "文本逻辑性",
                "goal": "准确性、完整性",
                "level": "高" if s["score"] >= 60 else s["level"],
                "program": [1, 4, 1, 1, 8, 5, 2, 3, 1][int(rule["code"][-1]) - 1],
                "reason": f"{rule['code']} · {s['score']} 分 · {s['outcome']} · {s['ruleVersion']}",
                "fact": s["raw"] + "　复核意见　" + d.opinion,
                "explain": "披露范围、统计口径或依据可能不完整",
                "refs": refs,
                "rows": rows,
                "need": rule["need"],
                "action": rule["action"],
            }
        )
        entry["finding"] = uid
    else:
        entry["finding"] = d.link
    c["result"]["items"] = items
    if not restore:
        entry.update(
            at=int(time.time()),
            text=s["raw"],
            page=s["page"],
            score=s["score"],
            outcome=s["outcome"],
        )
        c["_decisions"].append(entry)
    s["review"] = entry


def page_data(c, page, size, q, category, level, outcome, heading, sort):
    data = list(c["_statements"].values())
    counts = Counter(x["outcome"] for x in data)
    sections = {}
    for s in data:
        counts_by_level = sections.setdefault(s["heading"], Counter())
        counts_by_level[s["level"]] += 1
    rows = [
        x
        for x in data
        if (not category or any(h["code"] == category for h in x["hits"]))
        and (not level or x["level"] == level)
        and (not outcome or x["outcome"] == outcome)
        and (not heading or heading == x["heading"])
        and q.casefold() in (x["id"] + " " + x["text"]).casefold()
    ]
    if sort == "risk":
        rows.sort(key=lambda x: -x["score"])
    elif sort == "score":
        rows.sort(key=lambda x: x["score"])
    elif sort == "page":
        rows.sort(key=lambda x: x["page"])
    else:
        raise ValueError("无效排序")
    return {
        "total": len(rows),
        "count": len(data),
        "counts": counts,
        "sections": sections,
        "priority": sum(x["score"] >= 80 for x in data),
        "categories": {r["code"]: r["name"] for r in DEFAULTS},
        "items": [
            {
                k: x.get(k)
                for k in (
                    "id",
                    "text",
                    "page",
                    "level",
                    "outcome",
                    "refs",
                    "score",
                    "review",
                )
            }
            for x in rows[(page - 1) * size : page * size]
        ],
    }
