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
    "江苏省2023年一共用了十万度电",
    "二〇二三年江苏省购电量为十万千瓦时，产生多少二氧化碳",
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
  for (const [place, name] of [
    ["华东区域平均", "华东"],
    ["江苏省级", "江苏"],
    ["广西壮族自治区", "广西"],
    ["北京市", "北京"],
    ["全国平均", "全国"],
  ]) {
    assert.equal(interpret(place + "用电十万度", trial).draft.region, name);
  }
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
    "江苏按区域平均用电十万度",
    "2023年华东省级按地点法用电10万度",
    "改成区域平均，十二万度",
    "江苏按地区平均",
    "全国省级用电十万度",
    "江苏市十万度",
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

test("50,000 synthetic integer readings round-trip without guessing places", () => {
  // Generate from high to low, independently of the right-to-left parser.
  const places = [
    [1e8, "亿"],
    [1e4, "万"],
    [1e3, "千"],
    [100, "百"],
    [10, "十"],
  ];
  function say(n) {
    if (n < 10) return "零一二三四五六七八九"[n];
    const [place, unit] = places.find(([place]) => place <= n);
    const rest = n % place;
    return (
      say(Math.floor(n / place)) +
      unit +
      (rest ? (rest < place / 10 ? "零" : "") + say(rest) : "")
    );
  }
  for (let i = 0; i < 50000; i++) {
    const n = i <= 10000 ? i : (i * 915046583) % 1e12;
    const amount = say(n).replace(/^一十/, "十") + "度";
    const factor = factors[i % factors.length];
    const { draft, error } = interpret(
      "2023年" + factor.region + "按地点法用电" + amount,
    );
    assert.equal(error, "", amount);
    assert.equal(draft.amount, amount);
    const q = parseQuantity(draft.amount);
    assert.equal(q?.kwh, String(n), amount);
    const m = BigInt(n) * BigInt(factor.factor.slice(2));
    const decimal = m.toString().padStart(8, "0");
    const expected = (decimal.slice(0, -7) + "." + decimal.slice(-7)).replace(
      /\.?0+$/,
      "",
    );
    assert.equal(tonnes(q.kwh, factor.factor), expected, amount);
  }
});
