import assert from "node:assert/strict";
import test from "node:test";
import {
  kilograms,
  parseQuantity,
  tonnes,
} from "../shared/practice/quantity.ts";

// Adapted from cn2an/cn2an_test.py (Ailln/cn2an 0.5.24, MIT).
// See shared/practice/quantityLicense.ts for the pinned source and license.
test("strict Chinese integers, financial numerals and decimal digits", () => {
  for (const [text, kwh] of Object.entries({
    零: "0",
    十: "10",
    一十一: "11",
    二十一: "21",
    一百零一: "101",
    一千零十: "1010",
    一千零十一: "1011",
    一万零百一十一: "10111",
    十万: "100000",
    十万零一: "100001",
    一百万零一: "1000001",
    一千零一万一千零一: "10011001",
    壹拾壹万壹仟壹佰壹拾壹: "111111",
    一千零一亿一千零一万一千零一: "100110011001",
    一千亿一千万一千零一: "100010001001",
    一万亿: "1000000000000",
    零点零零零零零一: "0.000001",
    两万: "20000",
    十二点五万: "125000",
    "10.1万": "101000",
    "16.4亿": "1640000000",
  })) {
    assert.equal(parseQuantity(text + "度")?.kwh, kwh, text);
  }
});

test("reject malformed numerals and colloquial forms with omitted places", () => {
  for (const text of [
    "",
    "一一",
    "壹壹",
    "零点",
    "点一",
    "百十一",
    "十一十二",
    "十七十八",
    "一百二",
    "三万五",
    "两千六",
    "负十一",
    "10.1万零100",
    "10..1万",
    "一万点五万",
    "十两",
    "一亿亿",
    "零点零零零零零零一",
  ]) {
    assert.equal(parseQuantity(text + "度"), null, text);
  }
});

test("unit boundary, original expression and NFKC", () => {
  for (const [expression, unit] of [
    ["十万度", "度"],
    ["10万度电", "度电"],
    ["10万千瓦时", "千瓦时"],
    ["100000千瓦时", "千瓦时"],
    ["十万千瓦时", "千瓦时"],
    ["100,000 kwh", "kwh"],
    ["100 MWh", "MWh"],
    ["100兆瓦时", "兆瓦时"],
    ["0.1GWh", "GWh"],
    ["零点一吉瓦时", "吉瓦时"],
  ]) {
    assert.deepEqual(parseQuantity(expression), {
      kwh: "100000",
      expression,
      unit,
    });
  }
  assert.deepEqual(parseQuantity("　１，０００．２５　ｋＷｈ　"), {
    kwh: "1000.25",
    expression: "1,000.25 kWh",
    unit: "kWh",
  });
  assert.equal(parseQuantity("10千瓦时")?.kwh, "10");
  assert.equal(parseQuantity("一千千瓦时")?.kwh, "1000");
  assert.equal(parseQuantity("0.000001万度")?.kwh, "0.01");
  assert.equal(parseQuantity("0.000001 MWh")?.kwh, "0.001");
});

test("reject extra quantities, unsupported units, formulas and truncation", () => {
  for (const text of [
    "100",
    "100kW",
    "100Wh",
    "100瓦时",
    "100mWh",
    "100mwh",
    "10千瓦",
    "十万度或十二万度",
    "10-20万度",
    "2023年江苏十万度",
    "1 2度",
    "1度\n2度",
    "+1度",
    "-1度",
    "−1度",
    "＝10度",
    "3*2度",
    "10³度",
    "10^3度",
    "1e5度",
    "1,00度",
    "0001度",
    "1.度",
    ".9度",
    "0.0000001GWh",
    "1.0000000度",
    "1000000000000.000001度",
    "1000000.000001GWh",
    "一万亿零一度",
    "1".repeat(50000) + "度",
  ]) {
    assert.equal(parseQuantity(text), null, text);
  }
});

test("multiply as decimals, including amounts beyond Number precision", () => {
  assert.equal(kilograms("1000", "0.5827"), "582.7");
  assert.equal(kilograms("0.000001", "0.5827"), "0.0000005827");
  assert.equal(tonnes("100000", "0.5827"), "58.27");
  assert.equal(tonnes("100000", "0.5500"), "55");
  assert.equal(tonnes("100000", "0.1333"), "13.33");
  assert.equal(tonnes("0", "0.5827"), "0");
  assert.equal(tonnes("0.000001", "0.5827"), "0.0000000005827");
  const largest = parseQuantity("999,999,999,999.999999 kWh");
  assert.equal(largest.kwh, "999999999999.999999");
  assert.equal(tonnes(largest.kwh, "0.5827"), "582699999.9999999994173");
  assert.equal(tonnes("1000000000000", "0.5827"), "582700000");
  assert.throws(() => tonnes("1e5", "0.5827"), RangeError);
  assert.throws(() => tonnes("1", "0.58279"), RangeError);
  assert.throws(() => tonnes("1000000000001", "0.5827"), RangeError);
});
