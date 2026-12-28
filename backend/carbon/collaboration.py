"""Build local review targets and apply explicitly approved opinion-only edits."""

import hashlib
import json
import time
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.assistant.api import TOKEN_PATTERN

from .grounding import verify

FACTOR = "请核对因子原始文件、适用年度、地区和地点法或市场法口径，确认电量单位和转换过程。缺少依据时先补证。"
CORRECT = (
    "请回查原件和编制依据，列出差异原因、原披露及拟更正内容，取得更正件后重新核查。"
)


class Opinion(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    target: str = Field(min_length=1, max_length=80)
    version: int = Field(ge=1)
    cursor: int = Field(ge=0)
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    confirmed: Literal[True]
    intent: Literal["brief", "note", "proof", "factor", "correct"]
    source: Literal["本机规则", "deepseek-flash"]
    after: str = Field(max_length=1200)
    undo: int | None = Field(default=None, ge=1)

    @field_validator("confirmed", mode="before")
    @classmethod
    def require_confirmation(cls, value):
        if value is not True:
            raise ValueError("需要明确确认")
        return value


# The three emissions comparisons have different inputs. Do not equate
# summing the ledger's declared emissions with recalculation from activity.
CALCULATIONS = {
    "CAR-10-R": "用报告电量（kWh）乘报告因子（kgCO₂e/kWh），除以 1,000 换算为吨，再减去报告披露的外购电力排放量。",
    "CAR-10-L": "逐月用电量（kWh）乘当月因子（kgCO₂e/kWh）并换算为吨，合计后减去报告披露的外购电力排放量。",
    "CAR-10-E": "将台账原填的月排放量相加，减去报告披露量。此项核对汇总一致性，因子另行核查。",
    "CAR-10-P": "将台账原填的月电量相加，减去报告披露电量。",
    "CAR-10-O": "将台账原填的月产量相加，减去报告披露产量。",
}


def target(
    case, key, label, signal, fact, reason, step, proof, refs, rows, correction=CORRECT
):
    pages = [
        i
        for i in dict.fromkeys(refs)
        if isinstance(i, int) and 0 <= i < len(case["chunks"])
    ]
    ledger = {r["row"]: r for r in case["ledger"]}
    physical = [i for i in dict.fromkeys(rows) if i in ledger]
    current = case["reviews"].get(key, {})
    before = current.get("opinion", "")
    info = {
        "id": key,
        "label": label,
        "signal": signal,
        "fact": fact,
        "reason": reason,
        "step": step,
        "proof": proof,
        "correction": correction,
        "factor": FACTOR,
        "short": f"请复核{label}。",
        "refs": pages,
        "rows": physical,
    }
    # Do not store a new capability. The session cookie, x-case and exact
    # current version are also required, under the same lock as manual review.
    stable = json.dumps(
        [case["id"], case["version"], case["hashes"], info], sort_keys=True
    )
    info["revision"] = hashlib.sha256(stable.encode()).hexdigest()
    info["before"] = before
    info["closed"] = current.get("status") == "已关闭"
    return info


def targets(case):
    result = case.get("result")
    if not result:
        return {}
    choices = {}
    for finding in result["items"]:
        n = finding["program"]
        category = (
            "narrative"
            if n <= 5
            else "factor"
            if n == 9
            else "consumption"
            if n >= 11
            else "disclosure"
        )
        key = finding["id"]
        calculation = CALCULATIONS.get(key, "")
        if key == "CAR-10-R" and result.get("electricity", {}).get("gas") == "CO2":
            calculation = calculation.replace("kgCO₂e/kWh", "kgCO₂/kWh")
        choices[key] = target(
            case,
            key,
            finding["title"],
            category,
            finding["fact"],
            calculation + finding["reason"],
            finding["action"] + "。",
            "请补充" + finding["need"] + "，核实来源和适用期间。",
            finding["refs"],
            finding["rows"],
        )
    coverage = result["coverage"]
    lookup = {r["row"]: r for r in result["rows"]}
    for m in coverage["months"]:
        if not m["issues"]:
            continue
        key = "MONTH-" + m["month"]
        row = lookup.get(m["row"])
        issues = "、".join(x["label"] for x in m["issues"])
        proof = "".join(dict.fromkeys(x["action"] for x in m["issues"]))
        if row:
            source = next(
                (s for s in coverage["sources"] if s["id"] == row.get("sourceId")), None
            )
            refs = source["refs"].copy() if source else []
            if coverage["factorRef"] is not None and not row.get("factor"):
                refs.append(coverage["factorRef"])
            fact = f"{m['month']} 台账第 {row['row']} 行，{issues}。"
            proposal = target(
                case,
                key,
                m["month"] + " 月度核对",
                "monthly",
                fact,
                m["status"],
                proof,
                proof,
                refs,
                [row["row"]],
            )
        else:
            # An absent month has no cell, source id or synthetic page.
            fact = f"{m['month']} 缺少月度记录。没有可定位的原行，不能按零计入或据此推断全年。"
            proposal = target(
                case,
                key,
                m["month"] + " 月度补证",
                "missing",
                fact,
                issues,
                proof,
                proof,
                [],
                [],
                correction="先取得该月独立证据，再补充台账并重新核查。",
            )
        choices[key] = proposal
    return choices


def locators(case, item):
    refs = [f"P{case['chunks'][n]['page']} / E{n + 1}" for n in item["refs"]]
    ledger = {r["row"]: r for r in case["ledger"]}
    return refs + [
        f"{ledger[n]['sheet']} · 原行 {n} · {ledger[n]['month']}" for n in item["rows"]
    ]


def apply_opinion(case, command):
    """Caller holds the case lock. No source, rule, conclusion or workflow state edits."""
    key = command.target
    item = targets(case).get(key)
    log = case["log"]
    if (
        not item
        or command.version != case["version"]
        or command.cursor != len(log)
        or command.revision != item["revision"]
    ):
        raise HTTPException(409, "发现、版本或人工记录已更新，请刷新并重新核对")
    if item["closed"]:
        raise ValueError("已关闭事项仅供查阅，请使用人工复核流程")
    prior = case["reviews"].get(key)
    before = item["before"]
    after = command.after.strip()
    source = command.source
    intent = command.intent
    remove = False
    if command.undo is not None:
        last = log[command.undo - 1] if command.undo <= len(log) else {}
        change = last.get("collaboration", {})
        if (
            change.get("revision") != item["revision"]
            or change.get("undo")
            or last.get("id") != key
            or last.get("opinion") != before
            or change.get("before") != command.after
            or any(x.get("id") == key for x in log[command.undo :])
        ):
            raise HTTPException(409, "已有新记录或该操作已撤销，不能覆盖当前意见")
        after = change["before"]
        source = change["source"]
        intent = change["intent"]
        remove = not change["existed"]
    else:
        if (
            not after
            or after == before
            or TOKEN_PATTERN.search(after)
            or TOKEN_PATTERN.search(before)
            or len(before) > 1200
        ):
            raise ValueError("请核对意见内容，移除敏感信息，保留有效修改")
        verify(after, before, item)
    if len(log) >= 1000:
        raise ValueError("复核记录已达上限，请先导出并新建核查")
    entry = {
        **(
            prior
            or {
                "id": key,
                "status": "待补证",
                "owner": "",
                "action": "",
                "due": "",
                "reply": "",
            }
        ),
        "opinion": after,
        "at": int(time.time()),
        "version": case["version"],
    }
    change = {
        "source": source,
        "intent": intent,
        "before": before,
        "existed": prior is not None,
        "undo": command.undo,
        "revision": item["revision"],
        "title": item["label"],
        "basis": item["fact"],
        "evidence": locators(case, item),
        "hashes": case["hashes"].copy(),
    }
    if remove:
        case["reviews"].pop(key, None)
    else:
        case["reviews"][key] = entry
    log.append({**entry, "collaboration": change})
    return len(log)


class Trace(BaseModel):
    """Only the opinion history format may be restored as an assistant record."""

    model_config = ConfigDict(extra="forbid", strict=True)
    source: Literal["本机规则", "deepseek-flash"]
    intent: Literal["brief", "note", "proof", "factor", "correct"]
    before: str = Field(max_length=1200)
    existed: bool
    undo: int | None = Field(ge=1)
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    title: str
    basis: str
    evidence: list[str]
    hashes: list[str] = Field(min_length=2, max_length=2)


def check_restored_log(log):
    for number, row in enumerate(log, 1):
        if "collaboration" in row:
            trace = Trace.model_validate(row["collaboration"])
            if trace.undo is not None and trace.undo >= number:
                raise ValueError("撤销记录顺序错误")
            if not isinstance(row["opinion"], str) or not isinstance(row["id"], str):
                raise ValueError("协作意见格式错误")


def review_sections(log):
    # Adapted from DeepAnalyze extract_sections_from_history (MIT).
    # Keep decisions and a separate evidence appendix. Never parse raw assistant
    # turns, reconstruct user prompts or store executable/code segments.
    parts, appendix = [], []
    for number, row in enumerate(log, 1):
        info = row.get("collaboration")
        if not isinstance(info, dict):
            continue
        origin = info.get("undo")
        parts.append(
            [
                number,
                row["version"],
                row["id"],
                info.get("title", ""),
                "撤销 #" + str(origin) if origin else "人工确认",
                info.get("source", ""),
                info.get("intent", ""),
                info.get("before", ""),
                row["opinion"],
                row.get("at", ""),
            ]
        )
        appendix.append(
            [
                number,
                row["version"],
                row["id"],
                info.get("basis", ""),
                "、".join(info.get("evidence", [])) or "无匹配原行，待补证",
                *info.get("hashes", ["", ""]),
            ]
        )
    return parts, appendix
