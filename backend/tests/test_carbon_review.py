"""Synthetic opinion, authorization and evidence regression cases. See carbon/NOTICE.md."""

import json
import secrets
from copy import deepcopy
from decimal import Decimal
from io import BytesIO

import openpyxl
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from backend.carbon.api import build, execute
from backend.carbon.collaboration import (
    Opinion,
    apply_opinion,
    check_restored_log,
    review_sections,
    targets,
)
from backend.carbon.data import demo
from backend.carbon.grounding import claims, verify
from backend.carbon.output import excel, package, unpack

KEY = "CAR-10-L"


@pytest.fixture(scope="module")
def audited():
    c = build(*demo(1), "synthetic.pdf")
    p = c["plan"]
    p["meta"]["comparable"] = p["confirmed"] = True
    execute(c, p)
    return c


@pytest.fixture
def case(audited):
    return {k: deepcopy(v) if k != "mutex" else v for k, v in audited.items()}


def command(case, key=KEY, **kwargs):
    t = targets(case)[key]
    return Opinion.model_validate(
        {
            "target": key,
            "version": case["version"],
            "cursor": len(case["log"]),
            "revision": t["revision"],
            "confirmed": True,
            "intent": "proof",
            "source": "本机规则",
            "after": t["fact"] + " " + t["proof"],
            **kwargs,
        }
    )


# Adapted from Hermetic's extractNumbers tests (MIT). No financial scale
# suffixes. Keep the complete exponent, individual units and percentages.
def test_local_claim_values():
    values = list(claims("复算 1,234.50 tCO₂e，偏差 -1.56e-15%，源自 ２ 页，0 kWh。"))
    assert len(values) == 1
    assert values[0][1] == (
        (Decimal("1234.5"), "tCO2e"),
        (Decimal("-1.56e-15"), "%"),
        (Decimal(2), "页"),
        (Decimal(0), "kWh"),
    )
    assert not list(claims("请回查证据。"))


@pytest.mark.parametrize(
    "old,new",
    [
        ("516", "517"),
        ("516", "-516"),
        ("516", "51.6"),
        ("516", "5160"),
        ("tCO2e", "kgCO2e"),
        ("9.6161%", "9.6162%"),
        ("9.6161%", "9.6161"),
        ("5,366", "4,850"),
        ("台账", "报告"),
        ("复算减披露", "披露减复算"),
    ],
)
def test_local_evidence_requires_whole_claim(case, old, new):
    approved = command(case)
    after = approved.after.replace(old, new)
    assert approved.after != after
    with pytest.raises(ValueError, match="数值"):
        apply_opinion(case, command(case, after=after))
    assert not case["reviews"] and not case["log"]


@pytest.mark.parametrize(
    "invalid",
    [
        {"confirmed": 1},
        {"confirmed": False},
        {"confirmed": "true"},
        {"owner": "模拟"},
        {"status": "已关闭"},
        {"amount": 1},
        {"rule": "OK"},
        {"source": "unverified"},
        {"intent": "fees"},
        {"intent": "close"},
        {"after": "字" * 1201},
        {"undo": 0},
    ],
)
def test_confirmation_is_strict_and_fields_are_limited(case, invalid):
    with pytest.raises(ValidationError):
        command(case, **invalid)


def test_calculation_families_and_all_generated_opinions(case):
    options = targets(case)
    assert "报告电量" in options["CAR-10-R"]["reason"]
    assert "逐月" in options[KEY]["reason"]
    assert "原填" in options["CAR-10-E"]["reason"]
    for item in options.values():
        for topic in ("proof", "factor", "step", "correction"):
            for text in ("short", "fact"):
                verify(item[text] + " " + item[topic], "", item)
    assert len(options[KEY]["rows"]) == 12
    assert not options["CAR-10-R"]["rows"]
    assert "tCO2e" in options[KEY]["fact"]


def test_undo_restores_exact_prior_and_never_touches_review_or_source(case):
    prior = {
        "id": KEY,
        "status": "整改中",
        "owner": "模拟岗",
        "due": "2025-12-31",
        "action": "取得原件",
        "reply": "待核实",
        "opinion": "原意见 2024 年记录。",
        "version": 1,
        "at": 1,
    }
    case["reviews"][KEY] = prior.copy()
    original = deepcopy(
        [case[x] for x in ("result", "plan", "hashes", "ledger", "chunks")]
    )
    cmd = command(case, after=prior["opinion"] + "\n" + command(case).after)
    assert apply_opinion(case, cmd) == 1
    current = case["reviews"][KEY]
    assert all(current[k] == prior[k] for k in prior if k not in ("opinion", "at"))
    assert case["log"][0]["collaboration"]["before"] == prior["opinion"]
    with pytest.raises(HTTPException):
        apply_opinion(case, command(case, undo=1, after="覆盖他人修改"))
    undo = command(case, undo=1, after=prior["opinion"])
    assert apply_opinion(case, undo) == 2
    assert case["reviews"][KEY]["opinion"] == prior["opinion"]
    assert case["log"][1]["collaboration"]["undo"] == 1
    with pytest.raises(HTTPException):
        apply_opinion(case, command(case, undo=1, after=prior["opinion"]))
    assert original == [
        case[x] for x in ("result", "plan", "hashes", "ledger", "chunks")
    ]


@pytest.mark.parametrize(
    "alteration", ["cursor", "version", "files", "session", "item", "closed"]
)
def test_stale_and_closed_drafts_are_not_applied(case, alteration):
    edit = command(case)
    if alteration == "cursor":
        case["log"].append({"id": "manual"})
    if alteration == "version":
        case["version"] += 1
    if alteration == "files":
        case["hashes"][0] = "0" * 64
    if alteration == "session":
        case["id"] = "other"
    if alteration == "item":
        case["result"]["items"][1]["fact"] = "已变更"
    if alteration == "closed":
        case["reviews"][KEY] = {"status": "已关闭"}
    with pytest.raises((ValueError, HTTPException)):
        apply_opinion(case, edit)
    assert not case["reviews"].get(KEY, {}).get("opinion")


def test_cannot_overwrite_newer_manual_note_even_with_same_text(case):
    apply_opinion(case, command(case))
    case["log"].append(case["reviews"][KEY].copy())
    with pytest.raises(HTTPException):
        apply_opinion(case, command(case, undo=1, after=""))
    assert len(case["log"]) == 2


def test_absent_month_never_invents_citations_or_zero(case):
    case["ledger"].pop()
    execute(case, case["plan"])
    key = "MONTH-2025-12"
    t = targets(case)[key]
    assert not t["rows"] and not t["refs"] and "不能按零" in t["fact"]
    with pytest.raises(ValueError):
        apply_opinion(case, command(case, key, after="该月排放 0 tCO2e。"))
    apply_opinion(case, command(case, key))
    assert case["log"][0]["collaboration"]["evidence"] == []
    apply_opinion(case, command(case, key, undo=1, after=""))
    assert key not in case["reviews"]


def test_encrypted_handoff_and_workbook_are_inert_and_linked(case):
    text = "{=SUM(A:A)}"
    assert len(openpyxl.load_workbook(BytesIO(excel(case))).worksheets) == 12
    apply_opinion(case, command(case, after=text))
    password = secrets.token_hex(12)
    handoff = unpack(package(case, password), password)
    assert handoff["log"] == case["log"]
    check_restored_log(handoff["log"])
    decisions, appendix = review_sections(handoff["log"])
    assert decisions[0][:3] == appendix[0][:3] == [1, 1, KEY]
    assert appendix[0][-2:] == case["hashes"]
    assert "原行 13" in appendix[0][4] and "P2 / E24" in appendix[0][4]
    assert "question" not in json.dumps(handoff["log"])
    b = openpyxl.load_workbook(BytesIO(excel(case)))
    cell = b["13 协作追溯"]["I3"]
    assert cell.value == text and cell.data_type == "s"
    assert b["14 协作依据"]["F3"].value == case["hashes"][0]
    handoff["log"][0]["collaboration"]["evidence"] = ["模拟", {}]
    with pytest.raises(ValueError):
        check_restored_log(handoff["log"])
