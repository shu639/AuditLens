import { test } from "node:test";
import { factors } from "../shared/practice/trial.ts";
import assert from "node:assert/strict";
import {
  blankMeter,
  meterIntent,
  readMeter,
} from "../shared/practice/meterWords.ts";

const sample = {
  ...blankMeter,
  start: "1000",
  end: "2250",
  multiplier: "80",
  bill: "98 MWh",
};
const periods = {
  meterFrom: "2023-05-01",
  meterTo: "2023-05-31",
  billFrom: "2023-05-01",
  billTo: "2023-05-31",
};
const spoken = "上次1000，本次2250，倍率80，账单98 MWh";

test("routes meter checks without capturing ordinary trial or bank questions", () => {
  for (const q of [
    spoken,
    "电表和账单一致吗",
    "倍率是多少",
    "查抄表记录",
    "期初读数0 期末读数1",
  ])
    assert.ok(meterIntent(q), q);
  for (const q of [
    "2023年江苏用电十万度，排放是多少",
    "想看看电费单和碳排放差多少",
    "银行对账单",
    "账单100 MWh",
    "继续上次核查",
    "银行账单上次1000，本次2000，哪笔少了",
    "期初余额0，期末余额1",
  ])
    assert.ok(!meterIntent(q), q);
});
test("keeps raw bill unit and parses labeled edits without guessing missing fields", () => {
  for (const q of [
    spoken,
    "上次抄表1000度，本次抄表2250 kWh，倍率80倍，账单98 MWh",
    "请帮我核对电表和账单，" + spoken,
    "请核对电表：1000→2250，倍率80，账单98 MWh",
    spoken + "，帮我核对一下。",

    "上次：１０００ 本次：２２５０ 倍率８０ 账单电量98 MWh",
  ]) {
    assert.deepEqual(readMeter(q), { draft: sample, error: "" }, q);
  }
  const exact =
    "2023年江苏地点法，上次抄表1000，本次抄表2250，倍率80，账单98000度，用电量对得上吗";
  assert.deepEqual(readMeter(exact), {
    draft: { ...sample, bill: "98000度" },
    error: "",
  });
  assert.deepEqual(readMeter("上次0，本次0，账单0度").draft, {
    ...blankMeter,
    start: "0",
    end: "0",
    bill: "0度",
  });
  for (const { region } of factors)
    assert.deepEqual(
      readMeter(
        "2023年" + region + "地点法，电表1000→2250，倍率80，账单98 MWh",
      ),
      { draft: sample, error: "" },
      region,
    );
  const prior = Object.freeze({ ...sample });
  for (const [q, patch] of [
    ["账单改成100 MWh", { bill: "100 MWh" }],
    ["把倍率更正为0.001", { multiplier: "0.001" }],
    ["起始读数为0.1200", { start: "0.1200" }],
    ["账单十万度", { bill: "十万度" }],
    ["结算电量100,000 kWh", { bill: "100,000 kWh" }],
  ]) {
    assert.deepEqual(
      readMeter(q, prior),
      { draft: { ...sample, ...patch }, error: "" },
      q,
    );
  }
  assert.deepEqual(prior, sample);
});
test("extracts both full periods separately and keeps dates across bill corrections", () => {
  const q = "计量日期2023-05-01至2023-05-31，账单日期2023年5月1日到31日";
  const { draft, error } = readMeter(spoken + "，" + q);
  assert.equal(error, "");
  assert.deepEqual(draft, { ...sample, ...periods });
  assert.deepEqual(readMeter("账单改成100 MWh", draft).draft, {
    ...draft,
    bill: "100 MWh",
  });
  const one = readMeter("计量期间2023年5月1日至5月31日", sample).draft;
  assert.deepEqual(one, {
    ...sample,
    meterFrom: periods.meterFrom,
    meterTo: periods.meterTo,
  });
  assert.deepEqual(readMeter("账期2023-05-01–2023-05-31", one).draft, draft);
});
test("equal kWh must never conceal a mismatch, even if year is missing", () => {
  const equal = { ...sample, bill: "100 MWh" };
  for (const q of [
    "计量日期5月1–31日，账单6月1–30日",
    "计量日期 5 月 1–31 日、账单 6 月 1–30 日",
    "计量5月1日至5月31日，账单6月1日至6月30日",
    "电表2023-05-01至2023-05-31，账单2024-05-01至2024-05-31",
    "计量期间2023-05-01到2023-05-31，账期2023-05-02到2023-05-31",
    "计量2023年5月1–31日，账期2023年5月1–30日",
    "账期不同，账单100 MWh",
  ]) {
    const { draft, error } = readMeter(q, equal);
    assert.match(error, /账期不同/, q);
    assert.deepEqual(draft, blankMeter);
  }
});
test("ambiguous instructions clear any previous preview", () => {
  for (const q of [
    "账单改成100",
    "账单100元",
    "账单100kW",
    "账单100mWh",
    "账单−100度",
    "本次-1",
    "换表地点法，倍率80",
    "上月1000 本月2250",
    "2024年华东地点法，计量期2023年5月1日到31日",
    "电表1000→2250→3250",
    "电表1000→2250，本次2000",
    "电表1000→-2250",
    "倍率0",
    "倍率0.0",
    "倍率80/100",
    "倍率80 倍率40",
    "上次1或2",
    "上次10³",
    "本次1e3",
    "本次2250 2249",
    "改成100 MWh",
    "账单98 MWh或100 MWh",
    "电表回卷，上次0",
    "换表，本次1",
    "倒转",
    "已折算，倍率80",
    "账单=1+2度",
    "上次80 MWh",
    "上次1，本次2，表2",
    "计量日期5月1–31日，账单5月1–31日",
    "账期2023年2月1日至29日",
    "账期2023年5月31日到1日",
    "账期2023年5月1–31日，账期2023年5月1–31日",
    "账单100 MWh" + " ".repeat(250) + "或98 MWh",
  ]) {
    const { draft, error } = readMeter(q, sample);
    assert.ok(error, q);
    assert.deepEqual(draft, blankMeter, q);
  }
});
