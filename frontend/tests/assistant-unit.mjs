// Adapted from LibreChat packages/api/src/files/citations.spec.ts at 7e4744a.
// Copyright (c) 2026 LibreChat. MIT notice in shared/assistant/license.ts.
// Changes: use Node's test runner and add local row, cap, order and intent checks.
import test from "node:test";
import assert from "node:assert/strict";
import { selectCitations } from "../shared/assistant/citations.ts";

import {
  contextFor,
  understand,
  makeSuggestion,
  initialView,
  isAction,
  sensitive,
} from "../shared/assistant/plans.ts";
const sample = [
  { fileId: "a", id: "B0002", relevance: 0.9 },
  { fileId: "a", id: "B0003", relevance: 0.8 },
  { fileId: "b", id: "L0002", relevance: 0.7 },
  { fileId: "c", id: "R0002", relevance: 0.2 },
];
test("limits by total, source and relevance without losing identity", () => {
  assert.deepEqual(selectCitations(sample, 2, 1), [sample[0], sample[2]]);
  assert.deepEqual(selectCitations(sample, 3, 1, 0.5), [sample[0], sample[2]]);
  assert.deepEqual(selectCitations(undefined), []);
  assert.equal(selectCitations(sample)[0], sample[0]);
});
test("keeps distinct rows tied on score but removes duplicate keys", () => {
  const tied = { ...sample[0], id: "B0008" };
  assert.deepEqual(
    selectCitations([sample[0], sample[0], tied, sample[2], sample[3]]),
    [sample[0], tied, sample[2]],
  );
});
const subject = {
  id: "B0002",
  evidence: [sample[0], sample[2]],
  workspace: "bank",
  signal: "conflict",
  before: "手写",
  guard: "未动",
  fact: "待核差异",
  short: "待查",
  step: "请核对。",
  revision: "do-not-send",
};
test("maps natural feedback, rejects unknown operations and ignores prototype keys", () => {
  assert.equal(understand("这一版不好看"), "reading");
  assert.equal(understand("结果要改正"), "note");
  assert.equal(understand("直接修改金额"), "clarify");
  assert.equal(understand("请核查银行扣费"), "fees");
  assert.equal(understand("换个样子", "reading"), "compact");
  for (const key of [
    "constructor",
    "__proto__",
    "delete",
    "set_rule",
    undefined,
    1,
  ])
    assert.equal(isAction(key), false);
  assert.equal(sensitive("不小心贴入了sk-" + "x".repeat(28)), true);
  assert.equal(sensitive("账号" + "0".repeat(16)), true);
  assert.equal(
    sensitive("为什么这两笔金额不一致，请帮我把该笔的回单和原始凭证核对一遍"),
    false,
  );
});
test("never overwrites an existing note or edits the source on preview", () => {
  const change = makeSuggestion(subject, "brief", initialView, "fees");
  assert.match(change.edit.after, /^手写\n待查.*手续费/);
  assert.equal(subject.before, "手写");
  assert.equal(makeSuggestion(subject, "explain", initialView).edit, undefined);
  assert.equal(makeSuggestion(subject, "clarify", initialView).edit, undefined);
  assert.equal(
    makeSuggestion(subject, "balanced", initialView).edit,
    undefined,
  );
  assert.equal(
    makeSuggestion(subject, "focus", initialView).edit.view.width,
    37,
  );
});
test("only explicitly selected context fields leave the page", () => {
  assert.deepEqual(contextFor(subject, "这条呢", false), {
    workspace: "bank",
    question: "这条呢",
    refs: [],
  });
  assert.deepEqual(contextFor(subject, "这条呢", true, "note"), {
    workspace: "bank",
    question: "这条呢",
    refs: ["B0002", "L0002"],
    signal: "conflict",
    previous: "note",
  });
});
