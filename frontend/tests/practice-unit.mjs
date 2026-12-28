import test from "node:test";
import assert from "node:assert/strict";
import {
  exercises,
  recommend,
  score,
  starters,
} from "../shared/practice/catalog.ts";

// MiniSearch src/MiniSearch.test.js @ a8bcf33, adapted from its BM25+
// parameter comparisons. MIT, Luca Ongaro. See shared/practice/license.ts.
test("BM25+ preserves frequency, length normalization and offset", () => {
  const very = [3, 1, 2, 5, 3.5];
  const shared = [1, 2, 2, 5, 3.5];
  assert.ok(score(...very) > score(...very, { k: 1 }));
  assert.ok(score(...shared) > score(...shared, { b: 1 }));
  assert.ok(score(...shared) > score(...shared, { d: 0.1 }));
  assert.equal(score(...very), score(...very, { k: 1.2, b: 0.7, d: 0.5 }));
});

test("every prompt finds its own fixed example and IDs are unique", () => {
  const ids = new Set();
  for (const task of exercises) {
    const id = task.area + task.index;
    assert.ok(!ids.has(id), id);
    ids.add(id);
    assert.equal(recommend(task.question)[0]?.task, task, task.question);
  }
  assert.equal(ids.size, 13);
  assert.equal(new Set(starters.map((t) => t.area)).size, 4);
});

test("ordinary language, input methods, abbreviations and specific overlaps", () => {
  for (const [q, id] of Object.entries({
    用电量是否有异常: "carbon2",
    "算一算，ＣＯ２": "carbon1",
    "算 kW h": "carbon1",
    是不是漂绿: "carbon0",
    合同有没有多付: "payment0",
    查重复付款: "payment1",
    我想查付款计划: "payment2",
    借贷不平: "journal0",
    分录重复: "journal1",
    凭证红字: "journal2",
    银行和账上对不上: "reconcile0",
    银行流水号: "reconcile1",
    和明细只差一分钱: "reconcile2",
    合并付款: "reconcile3",
  })) {
    const { task } = recommend(q)[0];
    assert.equal(task.area + task.index, id, q);
  }
});
test("ambiguity stays selectable, repeated terms do not outweigh other subjects", () => {
  const q = "银行流水和总账";
  const ranks = recommend(q);
  assert.deepEqual(ranks.map((r) => r.task.area).sort(), [
    "journal",
    "reconcile",
  ]);
  assert.deepEqual(recommend(q + "总账总账"), ranks);
  assert.deepEqual(recommend("重复付款")[0].hits, ["重复付款"]);
  for (const q of ["", "没有资料怎么开始", "？", "啊".repeat(240) + "总账"])
    assert.deepEqual(recommend(q), []);
});
