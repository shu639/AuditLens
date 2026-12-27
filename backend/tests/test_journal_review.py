# Qualifier and identity tests adapted from IBM AgenticHarvest test_ocel.py.
# Copyright IBM Corp. 2026, Apache-2.0. See backend/journal/NOTICE.md.
# Uses synthetic entries and the local read-only journal API, no tools or macros.
import json
from copy import deepcopy
from io import BytesIO

import openpyxl
import pytest
from fastapi import HTTPException, UploadFile

from backend.journal.api import evaluate, export
from backend.journal.trace import references, replay
from backend.tests.test_journal import book


def example(n=1, threshold=""):
    return evaluate(None, n, threshold, "", "", "")


def body(r, id="J0005"):
    v = next(v for v in r["entries"] if v["id"] == id)
    return {
        "digest": r["digest"],
        "revision": r["revision"],
        "events": [
            {
                "voucher": id,
                "refs": v["citationRefs"],
                "before": "",
                "after": "取得模拟审批单",
                "intent": "proof",
                "source": "本机规则",
                "at": 123,
                "manual": 0,
            }
        ],
    }


def data(x):
    return json.dumps(x, ensure_ascii=False).encode()


def upload(x):
    return UploadFile(BytesIO(data(x)))


def undo(event, number=1):
    return {**event, "before": event["after"], "after": event["before"], "undo": number}


def test_aggregate_and_evidence_positions():
    a = example(0, "1200")
    assert a["entries"][0]["citationRefs"] == ["R0002", "R0003"]
    assert a["entries"][1]["citationRefs"] == ["R0004", "R0005"]
    assert [v["difference"] for v in a["entries"]] == [20000, -20000]
    v = {
        "sameRows": [5001],
        "lines": [
            {"row": row, "debit": int(row % 2 == 0), "credit": row % 2}
            for row in range(2, 5002)
        ],
    }
    assert references(v) == ["R5001", "R0002", "R0003"]
    assert v["sameRows"] == [5001]


def test_reads_and_writes_keep_one_identity_across_events():
    result = example()
    original = deepcopy(result)
    h = body(result)
    h["events"].append(undo(h["events"][0]))
    log = replay(result, data(h))
    assert log.active == {} and result == original
    assert len(log.objects) == 6
    roles = {(log.objects[key].kind, role) for _, role, key in log.links}
    assert roles == {
        ("workbook", "target"),
        ("voucher", "subject"),
        ("row", "reads"),
        ("supplement", "writes"),
    }
    assert len(log.links) == 12
    assert {k for n, _, k in log.links if n == 1} == {
        k for n, _, k in log.links if n == 2
    }
    assert all(
        x.parent in log.objects for x in log.objects.values() if x.kind != "workbook"
    )
    assert all(
        result["digest"] in x.key
        for x in log.objects.values()
        if x.kind != "supplement"
    )


def test_non_contiguous_physical_rows_are_preserved():
    source = book(
        [
            ["2026-01-05", "001", "银行", 10, None],
            [],
            ["2026-01-05", "002", "收入", None, 5],
            ["2026-01-05", "001", "收入", None, 10],
        ]
    )
    r = evaluate(
        UploadFile(BytesIO(source), filename="simulated.xlsx"), None, "", "", "", ""
    )
    assert r["entries"][0]["citationRefs"] == ["R0002", "R0005"]
    assert r["entries"][1]["citationRefs"] == ["R0004"]
    first = body(r, "J0002")
    second = body(r, "J0004")
    h = {
        **first,
        "events": [*first["events"], *second["events"], undo(first["events"][0])],
    }
    assert replay(r, data(h)).active == {"J0004": "取得模拟审批单"}


@pytest.mark.parametrize(
    "change",
    [
        {"voucher": "J0008"},
        {"voucher": "J9999"},
        {"before": "另一份清单"},
        {"intent": "balance"},
        {"intent": "fees"},
        {"at": -1},
        {"manual": -1},
        {"after": ""},
        {"after": " "},
        {"after": "清单" * 151},
        {"after": "0" * 13},
        {"refs": ["R0005"]},
        {"refs": ["R0005", "R0007", "R0006"]},
        {"refs": ["R0005", "R0006", "R0008"]},
        {"refs": ["R0005", "R0006", "R0006"]},
        {"status": "已解释"},
        {"question": "私密反馈"},
        {"undo": 1},
    ],
)
def test_cross_voucher_records_and_unexpected_fields_are_rejected(change):
    r = example()
    h = body(r)
    h["events"][0].update(change)
    with pytest.raises(ValueError):
        export(r, r["revision"], collaboration=upload(h))


@pytest.mark.parametrize(
    "override",
    [
        {"source": "deepseek-flash"},
        {"intent": "weekend"},
        {"manual": 1},
        {"after": "旧建议"},
        {"undo": 2},
    ],
)
def test_undo_checks_approval_identity_and_manual_generation(override):
    r = example()
    h = body(r)
    h["events"].append({**undo(h["events"][0]), **override})
    with pytest.raises(ValueError):
        replay(r, data(h))


def test_reimport_hash_and_declared_revision_must_match():
    r = example()
    h = body(r)
    with pytest.raises(HTTPException) as changed:
        export(example(1, "80"), r["revision"], collaboration=upload(h))
    assert changed.value.status_code == 409
    for key in ("revision", "digest"):
        with pytest.raises(ValueError):
            replay(r, data({**h, key: "f" * 64}))


def test_workbook_does_not_reclassify_or_execute_human_text():
    r = example()
    h = body(r)
    h["events"][0]["after"] = "{=SUM(A:A)}"
    reviews = {"J0002": {"status": "已解释", "note": "{=SUM(B:B)}"}}
    download = export(r, r["revision"], upload(reviews), upload(h))
    b = openpyxl.load_workbook(BytesIO(download.body))
    assert b["补证清单"]["C2"].data_type == "s"
    assert b["补证清单"]["C2"].value == "{=SUM(A:A)}"
    assert b["协作追溯"]["H2"].data_type == "s"
    assert b["凭证清单"]["N2"].data_type == "s"
    assert b["凭证清单"]["M3"].value == "待复核"
    assert b["凭证清单"]["N3"].value is None
    assert b["凭证清单"]["F3"].data_type == "f"
    assert b["补证清单"]["E2"].value == r["digest"]
    assert b["核查概览"]["B12"].value == 1
    h["events"].append(undo(h["events"][0]))
    out = export(r, r["revision"], upload(reviews), upload(h))
    book_after = openpyxl.load_workbook(BytesIO(out.body))
    assert book_after["补证清单"].max_row == 1
    assert book_after["协作追溯"]["C3"].value == "撤销 #1"


def test_thousand_operations_keep_stable_links_and_no_active_item():
    r = example()
    h = body(r)
    first = h["events"][0]
    h["events"] = []
    for i in range(500):
        h["events"].extend([first, undo(first, 2 * i + 1)])
    trace = replay(r, data(h))
    assert len(trace.events) == 1000 and not trace.active
    assert len(trace.objects) == 6 and len(trace.links) == 6000
    h["events"].append(first)
    with pytest.raises(ValueError):
        replay(r, data(h))
