from fastapi.testclient import TestClient

from backend.benchmarks.statement_eval import evaluate
from backend.carbon.rules import audit
from backend.carbon.verification import analyze
from backend.main import app
from backend.tests.test_carbon import fixture


def test_results():
    c, p = fixture(0)
    s = next(iter(analyze(c, p, audit(c, p)).values()))
    assert s["outcome"] == "矛盾" and s["score"] == 80
    p["meta"]["comparable"] = False
    assert all(x["outcome"] == "缺证" for x in analyze(c, p, audit(c, p)).values())
    result = evaluate()
    assert all(
        result[k] >= 0.9 for k in ("precision", "recall", "f1", "citation", "accuracy")
    )


def test_zero_and_no_self():
    c, p = fixture()
    c["ledger"] = []
    r = audit(c, p)
    i = next(i for i, x in enumerate(c["chunks"]) if "排放总量有所增长" in x["text"])
    c["chunks"][i]["text"] = "碳排放总量为100吨。"
    m = next(x for x in r["metrics"] if x["key"] == "total" and x["year"] == "2025")
    m.update(raw="0", value="0")
    check = next(iter(analyze(c, p, r).values()))["checks"][0]
    assert check["relative"] is None and check["outcome"] == "矛盾"
    m["ref"] = i
    assert next(iter(analyze(c, p, r).values()))["outcome"] == "缺证"


def test_review_and_isolation():
    a, b = TestClient(app), TestClient(app)
    url = "/api/carbon/"
    h = {"x-audit": "1"}
    c = a.post(url + "demo/0", headers=h).json()
    h["x-case"] = c["id"]
    u = url + "statements"
    assert b.get(u).status_code == 404
    page = a.get(u + "?category=GW-08&size=1", headers=h).json()
    assert page["priority"] >= 1
    s = a.get(u + "/" + page["items"][0]["id"], headers=h).json()
    assert s["matches"]
    data = {
        "id": s["id"],
        "decision": "确认风险",
        "opinion": "查原始记录",
        "version": 1,
        "ruleVersion": s["ruleVersion"],
        "link": s["matches"][0],
    }

    def review():
        return a.post(u + "/review", headers=h, json=data).json()["result"]["items"]

    assert len(review()) == 1
    data["link"] = ""
    assert len(review()) == len(review()) == 2
    data["decision"] = "误报"
    assert len(review()) == 1
    assert a.get(u + "?page=2&size=1", headers=h).json()["items"]
    a.delete(url + "current", headers=h)


def test_pagination_and_unsupported_method():
    from backend.carbon.statements import page_data

    c, p = fixture()
    r = audit(c, p)
    c["chunks"].extend(
        {"text": "市场法碳排放显著下降。", "page": i + 3, "box": [0, 260, 140, 290]}
        for i in range(81)
    )
    c["_statements"] = analyze(c, p, r)
    page = page_data(c, 7, 12, "市场法", "", "", "缺证", "", "page")
    assert page["total"] == 81 and len(page["items"]) == 9
    assert page["items"][-1]["page"] == 83
