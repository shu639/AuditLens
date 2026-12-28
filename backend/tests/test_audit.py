from hashlib import sha256
from io import BytesIO
import time, pytest, openpyxl
from fastapi.testclient import TestClient
from backend.main import app, clean
from backend.payment.api import cases
from backend.shared.spreadsheets import read_xlsx
from backend.payment.documents import sample, read_pdf, draft
from backend.payment.rules import Plan, run
from backend.payment.report import workbook
from datetime import date


@pytest.fixture
def setup():
    a, b = sample(0)
    chunks = read_pdf(a)
    _, headers, table = read_xlsx(b)
    return table, Plan.model_validate(draft(chunks, headers, 0)), chunks


def test_amounts(setup):
    table, p, c = setup
    r = run(*setup)
    assert r["paid"] == 1080000 and r["excess"] == 80000
    assert [x["status"] for x in r["items"]] == ["发现异常", "发现异常", "证据不足"]
    p.stages[2].earliest = date(2026, 4, 2)
    p.stages[2].source = "验收凭证"
    assert run(*setup)["items"][-1]["title"] == "质保金提前释放"
    p.cutoff = date(2025, 4, 1)
    assert run(*setup)["paid"] == 300000
    table[0][1][0] = "2024-01-01"
    assert run(*setup)["items"][0]["title"] == "预付款提前支付"


@pytest.mark.parametrize(
    "state,amount", [("退款", 80000), ("冲销", -80000), ("成功", -80000)]
)
def test_reversals(setup, state, amount):
    rows, p, c = setup
    rows.append((6, ["2025-10-01", amount, p.seller, "R1", p.number, "验收款", state]))
    assert run(*setup)["excess"] == 0
    assert run(*setup)["summary"][1]["diff"] == 0


def test_assignment(setup):
    rows, p, c = setup
    rows[0][1][5] = "材料"
    assert any(x["title"] == "付款阶段待分配" for x in run(*setup)["items"])
    p.assignments[2] = "预付款"
    assert run(*setup)["summary"][0]["paid"] == 300000
    rows[0][1][1] = "1.111"
    with pytest.raises(ValueError):
        run(*setup)


def test_sessions():
    h = {"x-audit": "1"}
    with TestClient(app) as a, TestClient(app) as b:
        c = a.post("/api/sample/1", headers=h).json()
        h["x-case"] = c["id"]
        assert b.get("/api/pdf?id=" + c["id"]).status_code == 404
        contract = a.get("/api/pdf?id=" + c["id"]).content
        assert contract.startswith(b"%PDF")
        assert c["hashes"][0] == sha256(contract).hexdigest()
        for s in c["initial"]["stages"]:
            s["cap"] = int(s["cap"])
        r = a.post("/api/check", headers=h, json=c["initial"]).json()
        assert {x["title"] for x in r["items"]} == {"收款主体待核实", "疑似重复付款"}
        book = a.post(
            "/api/export",
            headers=h,
            json={"rev": r["rev"], "reviews": {"F-001": "=A1"}},
        )
        w = openpyxl.load_workbook(BytesIO(book.content))
        assert len(w.worksheets) == 6 and w.worksheets[4]["I3"].data_type == "s"
        assert w.worksheets[1]["B4"].data_type == "f"
        assert w.worksheets[0]["B12"].value == "无"
        assert [w.worksheets[0][k].value for k in ("B14", "B15")] == c["hashes"]
        assert (
            a.post("/api/extract", headers=h, json={"confirmed": False}).status_code
            == 422
        )
        cases[a.cookies.get("audit")]["expires"] = time.time() - 1
        clean()
        assert a.get("/api/pdf?id=" + c["id"]).status_code == 404


def test_retry(monkeypatch):
    from backend.payment import agent

    monkeypatch.setenv("QUOTA_DB", ":memory:")
    calls = []

    def mock(url, **kwargs):
        calls.append(kwargs["json"])
        if len(calls) == 1:
            raise TimeoutError()

        class OK:
            def raise_for_status(self):
                pass

            def json(self):
                return {
                    "choices": [
                        {
                            "message": {
                                "content": '{"stages":[{"name":"预付款","pct":30,"cap":0,"condition":"签约","evidence":3,"retention":false}]}'
                            }
                        }
                    ]
                }

        return OK()

    for k in ("MODEL_URL", "MODEL_KEY", "MODEL_NAME"):
        monkeypatch.setenv(k, "mock")
    monkeypatch.setattr(agent.httpx, "post", mock)
    s = agent.graph.invoke({"parts": [{"index": 3, "text": "签约后付30%"}]})
    assert len(calls) == 2 and s["valid"]


def test_reject_bad_files():
    h = {"x-audit": "1"}
    with TestClient(app) as t:
        assert (
            t.post(
                "/api/upload",
                headers=h,
                files={"contract": ("x.pdf", b"oops"), "ledger": ("x.xlsx", b"")},
            ).status_code
            == 422
        )
        assert t.post("/api/sample/1").status_code == 403


def test_payment_same_name_replacement_matches_exported_rows():
    pdf, original = sample(0)
    changed = openpyxl.load_workbook(BytesIO(original))
    changed.active["B2"] = 307654
    updated = BytesIO()
    changed.save(updated)
    chunks = read_pdf(pdf)
    for ledger, expected in [(original, 300000), (updated.getvalue(), 307654)]:
        sheet, headers, table = read_xlsx(ledger)
        plan = Plan.model_validate(draft(chunks, headers))
        case = {
            "name": "same.pdf",
            "file": "same.xlsx",
            "sheet": sheet,
            "changes": [],
            "chunks": chunks,
            "hashes": [sha256(value).hexdigest() for value in (pdf, ledger)],
        }
        content = workbook(case, plan, run(table, plan, chunks), {})
        wb = openpyxl.load_workbook(BytesIO(content))
        assert [wb["01 核查说明"][k].value for k in ("B14", "B15")] == case["hashes"]
        assert wb["04 付款核对"]["A3"].value == "2"
        assert wb["04 付款核对"]["E3"].value == expected
