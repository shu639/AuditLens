# Portions adapted from IBM AgenticHarvest 0.1.0, Copyright IBM Corp. 2026.
# SPDX-License-Identifier: Apache-2.0
# Changes: map confirmed local requests to read-only Excel rows and separate
# supplement objects. No paths, runtime hooks, tools or ledger writes.
"""Validate the browser's journal history against the re-imported workbook."""

from dataclasses import dataclass
from typing import Annotated, Literal, NamedTuple

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from backend.assistant.api import TOKEN_PATTERN

from .rules import RULES

Hex = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
Ref = Annotated[str, StringConstraints(pattern=r"^R[0-9]{4}$")]


class Edit(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    voucher: str = Field(pattern=r"^J[0-9]{4}$")
    refs: list[Ref] = Field(min_length=1, max_length=3)
    before: str = Field(max_length=300)
    after: str = Field(max_length=300)
    source: Literal["本机规则", "deepseek-flash"]
    intent: Literal[
        "note", "proof", "brief", "balance", "weekend", "duplicate", "sameUser", "large"
    ]
    at: int = Field(ge=0, le=253402300799999)
    manual: int = Field(ge=0, le=1000000)
    undo: int | None = Field(default=None, ge=1)


class Trail(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: Hex
    digest: Hex
    events: list[Edit] = Field(min_length=1, max_length=1000)


def references(entry):
    """Prefer the first relevant control exception and both sides. Preserve physical rows."""
    lines = entry["lines"]
    candidates = entry["sameRows"][:1]
    for side in ("debit", "credit"):
        if x := next((x for x in lines if x[side]), None):
            candidates.append(x["row"])
    candidates.extend(x["row"] for x in lines[:3])
    return [f"R{n:04}" for n in list(dict.fromkeys(candidates))[:3]]


class EvidenceObject(NamedTuple):
    kind: str
    key: str
    parent: str
    location: str


@dataclass
class Mapping:
    events: list[Edit]
    active: dict[str, str]
    objects: dict[str, EvidenceObject]
    links: list[tuple[int, str, str]]


def map_events(result, trail):
    """Adapt ExcelOCEL.map/_enrich. Object names depend only on verified inputs."""
    if (trail.revision, trail.digest) != (result["revision"], result["digest"]):
        raise ValueError("补证记录与当前原件或核查范围不一致")
    entries = {v["id"]: v for v in result["entries"]}
    last = {}
    active = {}
    objects = {}
    links = []
    root = f"workbook:{result['digest']}"
    objects[root] = EvidenceObject("workbook", root, "", result["sheet"])
    for number, event in enumerate(trail.events, 1):
        vid = event.voucher
        v = entries.get(vid)
        if v is None or event.refs != v["citationRefs"]:
            raise ValueError("补证清单引用了其他凭证或原行")
        if event.intent in RULES and event.intent not in v["flags"]:
            raise ValueError("所选复核线索与凭证不一致")
        previous = last.get(vid)
        if (
            event.before != active.get(vid, "")
            or event.before == event.after
            or event.after != event.after.strip()
            or TOKEN_PATTERN.search(event.after)
            or (previous and trail.events[previous - 1].manual > event.manual)
        ):
            raise ValueError("补证记录不连续或内容无效")
        if event.undo is not None:
            if event.undo != previous:
                raise ValueError("只能撤销本凭证最近的有效记录")
            original = trail.events[previous - 1]
            if (
                original.undo is not None
                or original.before != event.after
                or original.manual != event.manual
                or original.intent != event.intent
                or original.source != event.source
            ):
                raise ValueError("撤销记录与当前补证清单不一致")
        elif not event.after:
            raise ValueError("补证清单不能为空")
        last[vid] = number
        if event.after:
            active[vid] = event.after
        else:
            active.pop(vid, None)

        # An object seen across several approvals has the same identity.
        # Each relation is to that object; writes never target the source file.
        links.append((number, "target", root))
        voucher = f"voucher:{result['digest']}:{vid}"
        objects.setdefault(voucher, EvidenceObject("voucher", voucher, root, vid))
        links.append((number, "subject", voucher))
        for ref in event.refs:
            key = f"row:{result['digest']}:{ref}"
            objects.setdefault(
                key,
                EvidenceObject(
                    "row", key, voucher, f"{result['sheet']} · 原行 {int(ref[1:])}"
                ),
            )
            links.append((number, "reads", key))
        memo = f"supplement:{result['revision']}:{vid}"
        objects.setdefault(
            memo, EvidenceObject("supplement", memo, voucher, "补证清单 · " + vid)
        )
        links.append((number, "writes", memo))
    return Mapping(trail.events, active, objects, links)


def replay(result, data):
    try:
        trace = Trail.model_validate_json(data)
    except ValidationError:
        raise ValueError("请核对补证清单的凭证、操作格式与长度") from None
    return map_events(result, trace)
