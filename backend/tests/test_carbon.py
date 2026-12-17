import io, pytest, openpyxl, pyzipper
from fastapi.testclient import TestClient
from backend.main import app
from backend.carbon.api import sessions, purge
from backend.carbon.data import demo, read_report, extract, ledger, scale, D, pdf
from backend.carbon.rules import audit


def fixture(n=1, fixed=False):
    a, b = demo(n, fixed)
    chunks = read_report(a)[0]
    m, v, l = extract(chunks)
    m["comparable"] = True
    return dict(chunks=chunks, claims=l, ledger=ledger(b)), dict(
        meta=m, metrics=v, confirmed=True
    )


@pytest.mark.parametrize("n,want", [(0, {3}), (1, {10}), (2, {11, 12})])
def test_findings(n, want):
    r = audit(*fixture(n))
    assert {x["program"] for x in r["items"]} == want
    assert all(x["refs"] or x["rows"] for x in r["items"])
    assert not audit(*fixture(n, True))["items"]
    if n == 1:
        assert D(r["comparisons"][0]["difference"]) == 516


def test_missing_and_noncomparable():
    c, p = fixture()
    c["ledger"] = []
    assert len(audit(c, p)["items"]) == 1
    p["meta"]["comparable"] = False
    assert not audit(c, p)["comparisons"]
    c, p = fixture()
    c["ledger"][0]["method"] = "市场法"
    r = audit(c, p)
    assert r["rows"][0].get("skip") and not any(
        x["id"] == "CAR-10-L" for x in r["items"]
    )
    c["ledger"] = c["ledger"][1:]
    assert not any(x["id"] == "CAR-10-L" for x in audit(c, p)["items"])
    p["meta"]["source"] = ""
    assert not audit(c, p)["comparisons"]
    p["metrics"][0]["unit"] = "美元"
    with pytest.raises(ValueError):
        audit(c, p)


def test_units():
    assert scale("万吨", "tCO2e") == 10000
    assert scale("兆瓦时", "kWh") == 1000
    assert scale("tCO₂e/MWh", "kgCO2e/kWh") == 1
    assert not scale("tCO2", "tCO2e")
    c, p = fixture()
    p["metrics"].append(dict(p["metrics"][2], raw="8888"))
    assert any(x["program"] == 6 for x in audit(c, p)["items"])


def test_pdf_limits():
    doc = pdf.open()
    doc.new_page().insert_text(
        (24, 30), "2025年 外购电量 1.2 兆瓦时", fontname="china-s"
    )
    for _ in range(100):
        doc.new_page()
    chunks, n, bad = read_report(doc.tobytes())
    assert n == 101 and len(bad) == 100 and extract(chunks)[1][0]["raw"] == "1.2"
    for _ in range(200):
        doc.new_page()
    with pytest.raises(ValueError):
        read_report(doc.tobytes())


def test_session_and_export():
    a = TestClient(app)
    b = TestClient(app)
    url = "/api/carbon/"
    h = {"x-audit": "1"}
    c = a.post(url + "demo/1", headers=h).json()
    h["x-case"] = c["id"]
    src = url + "original?id=" + c["id"]
    assert b.get(src).status_code == 404
    assert b.post(url + "check", headers=h, json=c["plan"]).status_code == 404
    assert (
        a.post(
            url + "review", headers=h, json=dict(id="CAR-10-R", status="已关闭")
        ).status_code
        == 422
    )
    v = a.post(
        url + "review",
        headers=h,
        json=dict(id="CAR-10-R", status="已关闭", opinion="=test"),
    )
    assert v.status_code == 200
    files = {
        "report": ("a.pdf", a.get(src).content),
        "ledger": ("a.xlsx", a.get(src + "&kind=xlsx").content),
    }

    def export(k):
        return a.post(
            url + "export", headers=h, json=dict(kind=k, password="examplepass")
        ).content

    w = openpyxl.load_workbook(io.BytesIO(export("xlsx")))
    assert len(w.sheetnames) == 9
    assert w.worksheets[4]["G3"].data_type == "f"
    assert w.worksheets[7]["H3"].data_type == "s"
    assert "辅助核查" in pdf.open(stream=export("pdf"), filetype="pdf")[0].get_text()
    raw = export("zip")
    with pyzipper.AESZipFile(io.BytesIO(raw)) as z:
        assert z.namelist() == ["case.json"]
        with pytest.raises(RuntimeError):
            z.read("case.json")
    files["bundle"] = ("a.zip", raw)

    def restore(password="examplepass", new=False):
        return b.post(
            url + "restore",
            headers=h,
            files=files,
            data=dict(password=password, newVersion=new),
        )

    assert restore("wrong").status_code == 422
    assert restore().json()["reviews"]["CAR-10-R"]["opinion"] == "=test"
    files["report"] = ("other.pdf", demo(2)[0])
    assert restore().status_code == 409
    assert restore(new=True).json()["history"][0]["items"]
    sessions[a.cookies.get("carbon")]["expires"] = 0
    purge()
    assert a.get(src).status_code == 404
    b.delete(url + "current", headers=h)
