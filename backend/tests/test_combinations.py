"""Adapted from Open Reconcile CombinationFinderTest, 99bd8d0, Apache-2.0.

Copyright 2024 Pravin Khandke. See backend/reconcile/NOTICE.md and licenses/.
Changed to Python with exact CNY cents, deterministic caps, small exhaustive
comparisons, two-sided accounting, independent HTTP and workbook checks.
"""

import json
from io import BytesIO
from itertools import combinations
from random import Random

import openpyxl
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.reconcile import combinations as search
from backend.reconcile.rules import DATE_LABEL, HEADERS, parse, proposals

from .test_reconcile import BASE, line, make, pair

client = TestClient(app, headers={"X-Audit": "1"}, client=("split-desktop", 51001))


def post(path, fields, decisions=None, sources=None):
    files = {side: (side + ".xlsx", data) for side, data in (sources or {}).items()}
    if decisions is not None:
        files["decisions"] = (
            "review.json",
            json.dumps(decisions, ensure_ascii=False).encode(),
        )
    return client.post(BASE + path, data=fields, files=files)


@pytest.fixture(scope="module")
def example():
    fields = {"example": 3}
    return dict(fields, revision=post("check", fields).json()["revision"])


def test_ported_cardinality_order_and_exact_money():
    assert search.subsets([10, 20, 30, 40, 999], 100).groups == [(0, 1, 2, 3)]
    assert not search.subsets([10, 20, 30, 15, 25], 100).groups
    assert search.subsets([100, 60, 40], 100).groups == [(1, 2)]
    assert search.subsets([0, -5, 70, 30], 100).groups == [(2, 3)]
    assert not search.subsets([1, 1], 0).groups
    assert search.subsets([10, 20, 100], 30).groups == [(0, 1)]
    assert search.subsets([1007, 2014], 3021).groups == [(0, 1)]
    assert not search.subsets([1007, 2014], 3022).groups
    assert search.subsets([50] * 4, 100).groups == [
        (0, 1),
        (0, 2),
        (0, 3),
        (1, 2),
        (1, 3),
        (2, 3),
    ]
    assert search.subsets([25, 25, 50, 75], 100).groups == [(0, 3), (1, 3), (0, 1, 2)]


def test_random_small_sets_agree_with_exhaustive_search():
    random = Random(12345)
    for _ in range(400):
        data = [random.randrange(1, 50) for _ in range(random.randrange(0, 12))]
        target = random.randrange(1, 150)
        expected = sorted(
            (
                ids
                for size in range(2, 5)
                for ids in combinations(range(len(data)), size)
                if sum(data[i] for i in ids) == target
            ),
            key=lambda ids: (len(ids), sum(ids), ids),
        )
        found = search.subsets(data, target)
        assert found.groups == expected[: search.MAX_RESULTS]
        assert found.cutoffs == (
            ["results"] if len(expected) > search.MAX_RESULTS else []
        )


def test_pool_visit_result_and_collect_limits_are_observable_and_deterministic():
    # A useful candidate beyond row 60 must not make an empty preview conclusive.
    no_hit = search.subsets([3] * 60 + [7], 10)
    assert no_hit.groups == [] and no_hit.cutoffs == ["pool"]
    dense = search.subsets([2] * 60, 8)
    assert dense.collected == search.MAX_COLLECT
    assert len(dense.groups) == search.MAX_RESULTS
    assert dense.cutoffs == ["collect", "results"]
    random = Random(1)
    amounts = [2 * random.randrange(1, 250) for _ in range(60)]
    bounded = search.subsets(amounts, 1001)
    assert bounded.visited == search.MAX_NODES
    assert not bounded.groups and bounded.cutoffs == ["nodes"]
    assert search.subsets(amounts, 1001) == bounded


def test_preserve_complete_results_when_budget_runs_out(monkeypatch):
    monkeypatch.setattr(search, "MAX_NODES", 2)
    r = search.subsets([600, 400, 300, 200], 1000)
    assert r.groups == [(0, 1)] and r.cutoffs == ["nodes"]


def test_bidirectional_http_multi_solution_and_one_cent(example):
    for anchor, expected in {
        "B0002": [["L0002", "L0003"]],
        "L0004": [["B0004", "B0003"]],
        "B0005": [["L0005", "L0006"], ["L0005", "L0007"]],
        "B0006": [],
    }.items():
        r = post("combinations", dict(example, anchor=anchor)).json()
        assert r["anchor"] == anchor and r["revision"] == example["revision"]
        assert r["groups"] == expected and not r["cutoffs"]
    assert (
        post("combinations", dict(example, anchor="L0004", days=2)).status_code == 409
    )
    assert post("combinations", dict(example, anchor="B1000")).status_code == 422
    assert post("combinations", example).status_code == 422
    assert TestClient(app).post(BASE + "combinations", data=example).status_code == 403


def test_scope_excludes_mixed_sign_cross_account_late_or_consumed():
    bank = make("bank", [line(income=100), line(income=40)])
    book = make(
        "book",
        [
            line(income=60),
            line(income=40, day=4),
            line(income=40, day=5),
            line(income=40, account="002"),
            line(income=None, expense=40),
            line(income=100),
        ],
    )
    sources = {"bank": bank, "book": book}
    fields = {"revision": post("check", {}, sources=sources).json()["revision"]}
    ask = dict(fields, anchor="B0002")
    r = post("combinations", ask, {}, sources).json()
    assert r["eligible"] == 2 and r["groups"] == [["L0002", "L0003"]]
    occupied = {"pairs": [pair("B0003", "L0003")]}
    r = post("combinations", ask, occupied, sources).json()
    assert r["eligible"] == 1 and r["groups"] == [] and r["eligibleIds"] == ["L0002"]
    assert (
        post(
            "combinations", dict(fields, anchor="L0003"), occupied, sources
        ).status_code
        == 422
    )
    for extra in ["L0004", "L0005", "L0006", "L0007"]:
        bad = {"pairs": [pair("B0002", ["L0002", extra])]}
        assert post("export", fields, bad, sources).status_code == 422


def test_invalid_or_repeated_allocations_never_export(example):
    left = pair("B0002", ["L0002", "L0003"])
    right = pair(["B0003", "B0004"], "L0004")
    for bad in [
        [left, left],
        [right, right],
        [pair("B0005", ["L0005", "L0006"]), pair("B0005", ["L0005", "L0007"])],
        [pair("B0002", ["L0002", "L0002"])],
        [pair("B0002", ["L0002", "B0003"])],
        [pair("B0002", ["L0002", "L8888"])],
        [pair(["B0002", "B0003"], ["L0002", "L0003"])],
        [pair("B0006", ["L0008", "L0009"])],
        [dict(left, note=" ")],
        [dict(left, amount=100000)],
        [pair("B0002", [])],
        [pair([], "L0002")],
        [pair("B0002", ["L0002", "L0003", "L0004", "L0005", "L0006"])],
    ]:
        assert post("export", example, {"pairs": bad}).status_code == 422
    assert (
        post(
            "combinations", dict(example, anchor="L0004"), {"pairs": [left, left]}
        ).status_code
        == 422
    )


def test_algebraic_balance_never_authorizes_mixed_directions_or_many_to_many():
    sources = {
        "bank": make("bank", [line(income=100), line(income=100)]),
        "book": make(
            "book",
            [
                line(income=120),
                line(income=None, expense=20),
                line(income=80),
                line(income=50),
            ],
        ),
    }
    fields = {"revision": post("check", {}, sources=sources).json()["revision"]}
    for p in [
        pair("B0002", ["L0002", "L0003"]),
        pair(["B0002", "B0003"], ["L0002", "L0004"]),
        pair("B0002", ["L0005", "L0005"]),
    ]:
        assert post("export", fields, {"pairs": [p]}, sources).status_code == 422


def test_export_normalizes_edges_and_only_counts_each_original_once(example):
    state = {
        "pairs": [
            pair("B0002", ["L0002", "L0003"]),
            pair(["B0003", "B0004"], "L0004"),
            pair("B0005", ["L0005", "L0007"]),
        ],
        "notes": {"L0006": "还有一笔同额，待补证"},
    }
    response = post("export", example, state)
    assert response.status_code == 200
    data = BytesIO(response.content)
    h, accounts, groups, edges, b, l = openpyxl.load_workbook(
        data, data_only=True
    ).worksheets
    assert (h["B6"].value, h["C6"].value) == (4, 5)
    assert h["B9"].value == h["C9"].value == 0
    assert (h["B10"].value, h["C10"].value) == (640.01, 840)
    assert accounts["H2"].value == accounts["H3"].value == 0
    assert list(groups.values)[1][1:5] == ("B0002", 2, "L0002 / L0003", "2 / 3")
    assert [r[11] for r in list(edges.values)[1:]] == [600, 400, 500, 700, 500, 200]
    assert [r[8] for r in list(edges.values)[1:]] == [0, 1, 3, 1, 0, 0]
    for r in list(groups.values)[1:]:
        assert (
            r[7]
            == r[8]
            == r[13]
            == sum(e[11] for e in list(edges.values)[1:] if e[0] == r[0])
        )
        assert r[9] == r[14] == 0
    assert b["O3"].value == b["O4"].value == l["O4"].value == "P0002"
    assert l["O6"].value is None and l["Q6"].value == "还有一笔同额，待补证"
    formulas = openpyxl.load_workbook(data)["配对明细"]
    assert "SUMIF" in formulas["N2"].value and "$L$7" in formulas["N2"].value
    assert formulas["O3"].value == "=ROUND(H3-N3,2)"


def test_large_pool_prioritizes_reference_before_name_date_and_original_order():
    b = parse(
        "bank", [DATE_LABEL["bank"], *HEADERS], [(2, line(income=100, party="目标"))]
    )
    rows = [(i, line(income=40, ref="", party="其他")) for i in range(2, 5000)]
    rows.extend(
        [(5000, line(income=40, ref="", party="目标")), (5001, line(income=60, day=4))]
    )
    l = parse("book", [DATE_LABEL["book"], *HEADERS], rows)
    r = proposals(b, l, 3, {}, "B0002")
    assert r["eligible"] == 5000 and r["searched"] == 60
    assert len(set(r["eligibleIds"])) == 5000
    assert r["groups"][0] == ["L5001", "L5000"]
    assert r["cutoffs"] == ["pool", "results"]
