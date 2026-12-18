import hashlib
import json
import re
from pathlib import Path
from .sentences import clean, sentences

DEFAULTS = json.loads(
    Path(__file__).with_name("greenwashing_rules.json").read_text("utf8")
)
CONTEXT = re.compile(
    "碳|净零|排放|减排|能耗|能源|环保|环境|绿色|绿电|绿证|节能|用电|电量|购电|范围[一二三]|电力|气候|温室气体|CCER",
    re.I,
)
NUMBER = re.compile(
    r"\d[\d,.]*(?:%|万?吨|t(?:co2e?)?|千克|kg|千瓦时|兆瓦时|[km]wh|度)", re.I
)
LEVELS = ["低", "中", "高", "重点复核"]
OUTCOMES = ["支持", "部分支持", "矛盾", "缺证"]


def configure(items):
    # Only literal terms and weights are editable. Never execute imported patterns.
    if not isinstance(items, list) or len(items) != 9:
        raise ValueError("请提供完整的九类规则")
    result = []
    for base, item in zip(DEFAULTS, items):
        if not isinstance(item, dict) or item.get("code") != base["code"]:
            raise ValueError("规则编号或顺序无效")
        weight = item.get("weight")
        terms = item.get("terms")
        if type(weight) != int or not 0 <= weight <= 30:
            raise ValueError("权重应为 0–30 的整数")
        if (
            not isinstance(terms, list)
            or len(terms) > 60
            or not all(isinstance(t, str) and 1 <= len(clean(t)) <= 40 for t in terms)
        ):
            raise ValueError("每类最多 60 个非空词项，每项最长 40 字")
        result.append(
            dict(
                base, weight=weight, terms=list(dict.fromkeys(clean(t) for t in terms))
            )
        )
    return result


def version(rules):
    return (
        "2.1-"
        + hashlib.sha256(json.dumps(rules, sort_keys=True).encode()).hexdigest()[:12]
    )


def hits(text, rules=DEFAULTS):
    s = clean(text).replace(" ", "")
    if not CONTEXT.search(s):
        return []
    matches = []
    for i, r in enumerate(rules, 1):
        if re.search(r["exclude"], s):
            continue
        if i == 2 and not re.search("已经|已完成|已达|已实现|取得|已兑现|现已", s):
            continue
        if i == 3 and NUMBER.search(s):
            continue
        if i == 4 and not re.search(
            "证明|标志|代表|全面|整体|全公司|零碳|实现|中和", s
        ):
            continue
        if i == 6 and not re.search("抵销|抵消|抵扣|中和|净零|零碳|冲抵", s):
            continue
        pattern = re.search(r["pattern"], s)
        terms = [t for t in r["terms"] if t.replace(" ", "").casefold() in s.casefold()]
        if terms or pattern:
            matches.append(
                dict(
                    code=r["code"],
                    terms=terms,
                    pattern=pattern[0] if pattern else "",
                    weight=r["weight"],
                )
            )
    return matches


def candidates(chunks, rules=DEFAULTS):
    for sentence in sentences(chunks):
        t = sentence["text"].replace(" ", "")
        if not CONTEXT.search(t):
            continue
        found = hits(t, rules)
        if found or re.search(
            "增长|上升|降低|下降|减少|减排|提升|节约|中和|净零|低碳|绿色|同比|增加|达成|实现|为|达到",
            t,
        ):
            yield dict(sentence, hits=found)


def score(sentence, outcome):
    lang = min(30, sum(h["weight"] for h in sentence["hits"]))
    quant = 0 if NUMBER.search(sentence["text"].replace(" ", "")) else 20
    evidence = {"支持": 0, "部分支持": 10, "缺证": 20, "矛盾": 0}[outcome]
    conflict = 30 if outcome == "矛盾" else 0
    deduction = (lang + quant) // 2 if outcome == "支持" else 0
    points = lang + quant + evidence + conflict - deduction
    return dict(
        score=points,
        level=LEVELS[sum(points >= n for n in (30, 60, 80))],
        breakdown={
            "语言特征": lang,
            "量化缺失": quant,
            "证据不足": evidence,
            "数据矛盾": conflict,
            "支持修正": -deduction,
        },
    )
