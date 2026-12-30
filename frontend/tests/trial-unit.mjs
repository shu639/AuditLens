import { test } from "node:test";
import assert from "node:assert/strict";
import {
  interpret,
  trialIntent,
  empty,
  example,
  problem,
  factors,
  trialCsv,
  reference,
} from "../shared/practice/trial.ts";
import { parseQuantity, tonnes } from "../shared/practice/quantity.ts";
const trial = interpret(example).draft;
test("official MEE 2023 tables 1–3, published decimals and page breaks", () => {
  assert.equal(new Set(factors.map((f) => f.region)).size, 38);
  for (const [table, page, count, check] of [
    [1, 1, 1, 5306],
    [2, 1, 7, 34311],
    [3, 1, 10, 58321],
    [3, 2, 20, 94196],
  ]) {
    const rows = factors.filter((f) => f.table === table && f.page === page);
    assert.equal(rows.length, count);
    assert.equal(
      rows.reduce((s, x) => s + Number(x.factor.slice(2)), 0),
      check,
    );
  }
  for (const f of factors) {
    assert.match(f.factor, /^0\.\d{4}$/);
    assert.equal(
      interpret(f.region + "用电10万度", trial).draft.region,
      f.region,
    );
    assert.equal(
      Number(tonnes("100000", f.factor)),
      Number(f.factor.slice(2)) / 100,
    );
  }
  assert.equal(reference.date, "2025-12-31");
  assert.ok(
    !factors.some((x) => ["0.5777", "0.6096", "0.8273"].includes(x.factor)),
  );
});
test("explicit edits keep other parameters; missing method never assumed", () => {
  assert.deepEqual(empty, { amount: "", region: "", year: "", method: "" });
  assert.deepEqual(trial, {
    amount: "十万度",
    region: "江苏",
    year: "2023",
    method: "地点法",
  });
  for (const q of [
    "2023年江苏用电十万度，排放是多少",
    "二〇二三年江苏省用了十万度电，碳排放是多少",
    "江苏2023年 0.1 GWh",
    "江苏省2023年用电10 万千瓦时",
    "2023年江苏100 MWh",
    "江苏2023年用电100,000 kWh",
  ]) {
    assert.ok(trialIntent(q), q);
    const { draft, error } = interpret(q);
    assert.equal(error, "", q);
    assert.equal(parseQuantity(draft.amount)?.kwh, "100000", q);
    assert.equal(draft.method, "");
    assert.match(problem(draft, true), /方法/);
    assert.equal(problem(interpret("按地点法", draft).draft, true), "");
  }
  assert.deepEqual(interpret("改成十二万度", trial).draft, {
    ...trial,
    amount: "十二万度",
  });
  assert.deepEqual(interpret("换成广东", trial).draft, {
    ...trial,
    region: "广东",
  });
  assert.equal(interpret("十万度").draft.region, "");
  assert.equal(interpret("江苏用电十万度").draft.year, "");
  assert.equal(interpret("2023年江苏地点法").draft.amount, "");
  assert.ok(!trialIntent("核对银行差额 100 元"));
  assert.ok(trialIntent("我想知道用电排放是多少"));
  assert.equal(interpret("我想知道用电排放是多少").draft.amount, "");
});
test("unsafe or ambiguous requests cannot confirm a previous scenario", () => {
  for (const q of [
    "负十万度",
    "−20kWh",
    "1e3度",
    "10³度",
    "1+2度",
    "2到3万度",
    "十万度或20万度",
    "2023年和2024年",
    "2024年",
    "西藏",
    "香港用电五十度",
    "江苏或全国",
    "江苏和上海",
    "按0.5777 kgCO2e/kWh",
    "市场法",
    "2024年电力产品碳足迹0.5777",
    "今年10万度",
    "每月10万度",
    "绿电5万度",
    "10万度直接排放",
    "改成100 kW",
    "10000",
    "换到南京",
    "不是江苏",
    "表3江苏100kWh",
    "=1+2",
    "10,02度",
    "四万五度",
    "10mWh",
    "约五千度",
  ]) {
    const { draft, error } = interpret(q, trial);
    assert.ok(error || problem(draft, !!parseQuantity(draft.amount)), q);
  }
});
test("CSV preserves normalized expression and reversals, no executable fields", () => {
  const value = {
    ...factors[17],
    ...parseQuantity("100,000 kWh"),
    result: "58.27",
  };
  const records = [
    { action: "确认", target: 0, value },
    { action: "撤销", target: 1, value: null },
  ];
  const csv = trialCsv(records);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"100,000 kWh"/);
  assert.match(csv, /"撤销","1"/);
  assert.throws(() =>
    trialCsv([
      { action: "确认", target: 0, value: { ...value, expression: "=A1" } },
    ]),
  );
});
