"""Exercise routing with synthetic request scopes and independent case stores."""

import threading

import pytest
from fastapi import HTTPException, Request, Response

from backend.carbon import api as carbon
from backend.payment import api as payment
from backend.shared import practice as mode


def req(
    query="practice=1", cookies="carbon=project; carbon_practice=sample", case="demo"
):
    return Request(
        {
            "type": "http",
            "method": "POST",
            "scheme": "https",
            "server": ("test.invalid", 443),
            "path": "/api/carbon/demo/0",
            "headers": [(b"cookie", cookies.encode()), (b"x-case", case.encode())],
            "query_string": query.encode(),
        }
    )


@pytest.mark.parametrize(
    "flag",
    [
        "practice",
        "practice=0",
        "practice=1&practice=1",
        "practice=yes",
        "practice=1&practice=0",
    ],
)
def test_explicit_or_malformed_flag_never_falls_back_to_project(flag):
    with pytest.raises(HTTPException) as error:
        mode.cookie(req(flag), "carbon")
    assert error.value.status_code == 422


@pytest.mark.parametrize("name", ["carbon", "audit"])
def test_cookie_slot_and_case_identity_must_both_match(name):
    cases = {"project": {"id": "formal"}, "sample": {"id": "demo", "practice": True}}
    cookies = f"{name}=project; {name}_practice=sample"
    assert mode.token(req("", cookies), name, cases) == "project"
    assert mode.token(req(cookies=cookies), name, cases) == "sample"
    swapped = f"{name}=sample; {name}_practice=project"
    for query in ("", "practice=1"):
        misplaced = req(query, swapped)
        assert mode.token(misplaced, name, cases) is None
        mode.remove(misplaced, name, cases)
        assert len(cases) == 2
    with pytest.raises(HTTPException) as error:
        mode.remove(req(cookies=cookies, case="stale"), name, cases)
    assert error.value.status_code == 409 and len(cases) == 2
    mode.remove(req(cookies=cookies), name, cases)
    assert list(cases) == ["project"]


def test_practice_rejects_import_restore_and_exporting_as_a_reusable_project(
    monkeypatch,
):
    c = {
        "id": "demo",
        "practice": True,
        "result": True,
        "mutex": threading.RLock(),
    }
    monkeypatch.setattr(carbon, "current", lambda req: c)
    for call in (
        lambda: carbon.upload(req(), Response(), None, None),
        lambda: payment.upload(req(), Response(), None, None),
        lambda: carbon.restore(req(), Response(), None, None, None),
        lambda: carbon.recheck(req(), Response(), None, None, False),
        lambda: carbon.recheck(req(), Response(), object(), None, True),
        lambda: carbon.export(req(), {"kind": "zip"}),
        lambda: carbon.activate({}, req(), Response()),
    ):
        with pytest.raises(HTTPException) as error:
            call()
        assert error.value.status_code == 422
    mode.require_project(req(""))


def test_practice_carbon_activation_keeps_existing_session(monkeypatch):
    store = {"project": {"id": "formal"}}
    monkeypatch.setattr(carbon, "sessions", store)
    monkeypatch.setattr(carbon, "public", lambda c: c)
    response = Response()
    c = carbon.activate({"demo": 0, "id": "new", "cloud": True}, req(), response)
    assert store["project"] == {"id": "formal"} and len(store) == 2
    assert c["practice"] and not c["cloud"]
    header = response.headers["set-cookie"]
    assert header.startswith("carbon_practice=")
    assert all(part in header for part in ["HttpOnly", "SameSite=strict", "Secure"])
