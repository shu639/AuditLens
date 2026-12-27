"""Synthetic provider only. No external traffic or real files."""

import asyncio
import getpass
import json
import secrets
import warnings

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.assistant import api
from backend.assistant.__main__ import ask
from backend.main import app

BASE = "http://127.0.0.1:8732"
ENDPOINT = "/api/assistant/propose"
HEADERS = {"X-Audit": "1", "Origin": BASE, "Sec-Fetch-Site": "same-origin"}
CLIENT = TestClient(app, base_url=BASE, client=("127.0.0.1", 51190), headers=HEADERS)


def payload():
    return {
        "request_id": secrets.token_hex(16),
        "consent": True,
        "context": {
            "workspace": "bank",
            "question": "这笔费用对不上，能帮我看看是否有银行手续费需要单独确认吗？",
            "signal": "conflict",
            "refs": ["B0003", "L0003"],
            "previous": "explain",
        },
    }


def reply(content=None, finish="stop"):
    return {
        "choices": [
            {
                "finish_reason": finish,
                "message": {
                    "content": json.dumps(
                        {"action": "fees", "refs": ["B0003", "L0003"]}
                    )
                    if content is None
                    else content,
                },
            }
        ],
        "usage": {"total_tokens": 123},
    }


@pytest.fixture
def stub(monkeypatch, tmp_path):
    key = secrets.token_hex(24)
    monkeypatch.setenv("DEEPSEEK_API_KEY", key)
    monkeypatch.setenv("QUOTA_DB", str(tmp_path / "quota.db"))
    monkeypatch.setenv("DAILY_CALLS", "2")
    monkeypatch.setenv("DAILY_CNY", "1")
    monkeypatch.setenv("CALL_RESERVE_CNY", "0.5")
    monkeypatch.setattr(api, "_recent", {})
    calls = []

    def handle(request):
        assert request.method == "POST"
        assert str(request.url) == "https://api.deepseek.com/chat/completions"
        assert request.headers["authorization"] == "Bearer " + key
        assert key.encode() not in request.content
        data = json.loads(request.content)
        calls.append(data)
        return httpx.Response(200, json=reply())

    monkeypatch.setattr(
        api,
        "provider",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(handle)),
    )
    return key, calls


def test_single_consent_and_limited_payload(stub, caplog):
    key, calls = stub
    info = CLIENT.get("/api/assistant/status")
    assert info.json() == {"configured": True, "local": True, "model": "deepseek-flash"}
    body = payload()
    result = CLIENT.post(ENDPOINT, json=body)
    assert result.status_code == 200
    assert result.headers["Cache-Control"] == "no-store"
    assert result.json() == {
        "action": "fees",
        "refs": body["context"]["refs"],
        "model": "deepseek-flash",
        "tokens": 123,
    }
    assert CLIENT.post(ENDPOINT, json=body).status_code == 409
    assert len(calls) == 1
    data = calls[0]
    system, user = data["messages"]
    assert "JSON" in system["content"] and user["role"] == "user"
    assert json.loads(user["content"]) == body["context"]
    assert data["response_format"] == {"type": "json_object"}
    assert data["stream"] is False and data["thinking"] == {"type": "disabled"}
    assert data["max_tokens"] <= 160 and "tools" not in data
    assert key not in result.text + info.text + caplog.text
    assert body["context"]["question"] not in caplog.text


def test_no_extra_context_or_server_credential_in_browser(stub, monkeypatch):
    _, calls = stub
    monkeypatch.delenv("DEEPSEEK_API_KEY")
    assert CLIENT.get("/api/assistant/status").json()["configured"] is False
    assert CLIENT.post(ENDPOINT, json=payload()).status_code == 409
    assert not calls


@pytest.mark.parametrize(
    "override",
    [
        {"origin": "https://other.invalid"},
        {"origin": BASE + ".invalid"},
        {"sec-fetch-site": "cross-site"},
        {"host": "public.invalid:8732"},
        {"host": "127.0.0.1:8732@other.invalid"},
        {"X-Audit": "0"},
    ],
)
def test_no_remote_or_cross_site_use(stub, override):
    assert CLIENT.post(ENDPOINT, json=payload(), headers=override).status_code == 403
    assert not stub[1]


def test_external_client_and_development_proxy(stub, monkeypatch):
    monkeypatch.setenv("AUDIT_WEB_PORT", "3000")
    outsider = TestClient(
        app, base_url=BASE, headers=HEADERS, client=("192.0.2.2", 57123)
    )
    assert outsider.get("/api/assistant/status").json()["configured"] is False
    assert outsider.post(ENDPOINT, json=payload()).status_code == 403
    body = payload()
    assert CLIENT.post(ENDPOINT, json={**body, "consent": False}).status_code == 403
    assert (
        CLIENT.post(
            ENDPOINT,
            json=body,
            headers={
                "origin": "http://127.0.0.1:3000",
                "x-forwarded-host": "127.0.0.1:3000",
            },
        ).status_code
        == 200
    )
    assert len(stub[1]) == 1


@pytest.mark.parametrize(
    "context",
    [
        {"account": "do not transmit"},
        {"question": ""},
        {"question": " "},
        {"question": "a" * 241},
        {"question": "疑似sk-" + "x" * 18 + "请看"},
        {"question": "卡号" + "0" * 16},
        {"signal": None},
        {"refs": []},
        {"refs": ["B0001"]},
        {"refs": ["B0002", "L5002"]},
        {"refs": ["B0002", "B0003"]},
        {"refs": ["B0003", "L0002", "L0002"]},
        {"refs": ["B0003", "L0001", "L0002", "L0003"]},
        {"signal": "override"},
        {"previous": "change_balance"},
    ],
)
def test_invalid_input_not_forwarded(stub, context):
    body = payload()
    body["context"].update(context)
    result = CLIENT.post(ENDPOINT, json=body)
    assert result.status_code == 422
    assert not stub[1] and "do not transmit" not in result.text


def test_budget_reservation_and_text_only_context(stub):
    body = payload()
    body["context"] = {"workspace": "bank", "question": "这一版不好看", "refs": []}
    # The stub returns two rows that were not shared. No references may be invented.
    assert CLIENT.post(ENDPOINT, json=body).status_code == 502
    assert CLIENT.post(ENDPOINT, json=payload()).status_code == 200
    assert CLIENT.post(ENDPOINT, json=payload()).status_code == 503
    assert len(stub[1]) == 2


@pytest.mark.parametrize(
    "fault",
    [
        401,
        402,
        429,
        503,
        302,
        "empty",
        "truncated",
        "unexpected",
        "too_long",
        "timeout",
        "network",
        "nochoice",
        "extrachoice",
        "order",
        "unknown",
        "duplicates",
        "tool",
        "badusage",
    ],
)
def test_provider_failure_is_opaque_never_retried(stub, monkeypatch, caplog, fault):
    key, _ = stub
    count = 0

    def handle(request):
        nonlocal count
        count += 1
        if type(fault) is int:
            return httpx.Response(
                fault, text=key, headers={"Location": "https://other.invalid/"}
            )
        if fault == "timeout":
            raise httpx.ReadTimeout(key)
        if fault == "network":
            raise httpx.ConnectError(key)
        obj = reply()
        choice = obj["choices"][0]
        message = choice["message"]
        if fault == "empty":
            message["content"] = "   "
        if fault == "truncated":
            choice["finish_reason"] = "length"
        if fault == "unexpected":
            message["content"] = json.dumps(
                {"action": "fees", "refs": ["B0003", "L0003"], "raw": key}
            )
        if fault == "too_long":
            return httpx.Response(200, content=b"x" * (api.MAX_REPLY + 1))
        if fault == "nochoice":
            obj["choices"] = []
        if fault == "extrachoice":
            obj["choices"].append(choice)
        if fault == "order":
            message["content"] = json.dumps(
                {"action": "fees", "refs": ["L0003", "B0003"]}
            )
        if fault == "unknown":
            message["content"] = json.dumps(
                {"action": "confirm_all", "refs": ["B0003", "L0003"]}
            )
        if fault == "duplicates":
            message["content"] = (
                '{"action":"fees","action":"note","refs":["B0003","L0003"]}'
            )
        if fault == "tool":
            message["tool_calls"] = [{"text": key}]
        if fault == "badusage":
            obj["usage"] = key
        return httpx.Response(200, json=obj)

    monkeypatch.setattr(
        api,
        "provider",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(handle)),
    )
    resp = CLIENT.post(ENDPOINT, json=payload())
    assert resp.status_code == (504 if fault == "timeout" else 502)
    assert count == 1
    assert key not in resp.text + caplog.text


def test_busy_does_not_reserve(stub, monkeypatch):
    lock = asyncio.Lock()
    asyncio.run(lock.acquire())
    monkeypatch.setattr(api, "_busy", lock)
    assert CLIENT.post(ENDPOINT, json=payload()).status_code == 409
    assert not stub[1]


def test_refuses_echoed_terminal(monkeypatch, capsys):
    def unavailable(prompt):
        warnings.warn("unavailable", getpass.GetPassWarning, stacklevel=1)
        raise AssertionError("would have echoed")

    monkeypatch.setattr(getpass, "getpass", unavailable)
    assert ask() == ""
    assert "本机" in capsys.readouterr().out


def carbon_context():
    return {
        "workspace": "carbon",
        "question": "请列出需要补充的证明材料",
        "signal": "disclosure",
        "refs": ["E00024", "T0002", "T0003"],
        "previous": "factor",
    }


@pytest.mark.parametrize(
    "changes",
    [
        {"refs": ["B0002"]},
        {"refs": ["E00000"]},
        {"refs": ["E30001"]},
        {"refs": ["T0001"]},
        {"refs": ["T5002"]},
        {"refs": ["T0002", "T0002"]},
        {"signal": "missing"},
        {"signal": "conflict"},
        {"previous": "fees"},
        {"fact": "不传送的本机原文"},
        {"workspace": "bank"},
    ],
)
def test_scoped_carbon_context(changes):
    with pytest.raises(ValueError):
        api.Context.model_validate({**carbon_context(), **changes})


def test_carbon_consent_round_trip(stub, monkeypatch):
    key, calls = stub
    context = carbon_context()
    body = {**payload(), "context": context}

    def classify(request):
        data = json.loads(request.content)
        calls.append(data)
        content = json.dumps({"action": "proof", "refs": context["refs"]})
        return httpx.Response(200, json=reply(content))

    monkeypatch.setattr(
        api,
        "provider",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(classify)),
    )
    assert CLIENT.post(ENDPOINT, json={**body, "consent": False}).status_code == 403
    assert not calls
    result = CLIENT.post(ENDPOINT, json=body)
    assert result.status_code == 200
    assert result.json()["action"] == "proof"
    assert len(calls) == 1
    system, user = calls[0]["messages"]
    assert system["content"] == api.CARBON_PROMPT
    assert json.loads(user["content"]) == context
    assert key not in result.text
    assert "tools" not in calls[0]


@pytest.mark.parametrize(
    "change",
    [
        {"action": "fees"},
        {"action": "correct", "value": 516},
        {"refs": ["E00024"]},
        {"refs": ["T0003", "E00024", "T0002"]},
        {"refs": ["E00025", "T0002", "T0003"]},
    ],
)
def test_model_cannot_approve_or_replace_carbon_evidence(change):
    context = api.Context(**carbon_context())
    content = json.dumps({"action": "proof", "refs": context.refs, **change})
    with pytest.raises(ValueError):
        api.parse(json.dumps(reply(content)).encode(), context)


@pytest.mark.parametrize(
    "change",
    [
        {"refs": ["B0002"]},
        {"refs": ["R0001"]},
        {"refs": ["R5002"]},
        {"refs": ["R0002", "R0002"]},
        {"signal": "narrative"},
        {"signal": "amount"},
        {"previous": "factor"},
        {"previous": "fees"},
        {"voucher": "J0002"},
        {"debit": "100"},
        {"memo": "本地摘要"},
        {"checker": "仅限本机"},
    ],
)
def test_isolate_journal_context(change):
    context = {
        "workspace": "journal",
        "question": "补哪些材料",
        "refs": ["R0002"],
        "signal": "balance",
    }
    with pytest.raises(ValueError):
        api.Context.model_validate({**context, **change})


def test_journal_intent_and_prompt_are_limited_to_selected_fields(stub, monkeypatch):
    _, calls = stub

    def classify(request):
        data = json.loads(request.content)
        calls.append(data)
        text = json.dumps({"action": "sameUser", "refs": ["R0005"]})
        return httpx.Response(200, json=reply(text))

    monkeypatch.setattr(
        api,
        "provider",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(classify)),
    )
    body = payload()
    body["context"] = {
        "workspace": "journal",
        "question": "这张制审标识怎么复核",
        "refs": ["R0005"],
        "signal": "sameUser",
    }
    result = CLIENT.post(ENDPOINT, json=body)
    assert result.status_code == 200 and result.json()["action"] == "sameUser"
    assert len(calls) == 1
    system, user = calls[0]["messages"]
    assert (
        system["content"] == api.JOURNAL_PROMPT
        and json.loads(user["content"]) == body["context"]
    )
    for action in ("factor", "fees", "reversal"):
        content = json.dumps({"action": action, "refs": ["R0005"]})
        with pytest.raises(ValueError):
            api.parse(
                json.dumps(reply(content)).encode(), api.Context(**body["context"])
            )
