import assert from "node:assert/strict";
import test from "node:test";
import { checkMeter, meterRows } from "../shared/practice/meter.ts";
import { blankMeter } from "../shared/practice/meterWords.ts";
import { parseQuantity } from "../shared/practice/quantity.ts";
import { activeRecords } from "../shared/practice/records.ts";
import { practiceCsv } from "../shared/practice/trial.ts";

const sample = {
  ...blankMeter,
  start: "1000",
  end: "2250",
  multiplier: "80",
  bill: "98 MWh",
};
const check = (patch = {}, accepted = true) =>
  checkMeter({ ...sample, ...patch }, accepted, parseQuantity);
test("one explicit positive multiplier and a signed comparison with the original bill", () => {
  const r = check().value;
  assert.deepEqual(
    [r.reading, r.measured, r.billed, r.direction, r.difference, r.unit],
    ["1250", "100000", "98000", "多", "2000", "MWh"],
  );
  assert.match(r.period, /日期未提供/);
  for (const bill of ["十万度", "100000 kWh", "100兆瓦时", "0.1 GWh"]) {
    const m = check({ bill }).value;
    assert.equal(m.input.bill, bill);
    assert.equal(m.direction, "相等");
  }
  assert.equal(check({ bill: "101 MWh" }).value.direction, "少");
  assert.equal(check({ end: "1000", bill: "0 度" }).value.direction, "相等");
  assert.equal(check({ end: "1000" }).value.difference, "98000");
});

test("decimal subtraction, fractional multipliers and differences beyond binary precision", () => {
  // Adapted from MikeMcl/big.js v7.0.1 minus.js L29–34, times.js L23–28 (MIT).
  // The meter cannot run backwards. Negative vectors compare consumption to billing.
  for (const [
    start,
    end,
    multiplier,
    bill,
    measured,
    direction,
    difference,
  ] of [
    ["0.09", "1", "1", "1度", "0.91", "少", "0.09"],
    ["0", "1", "22", "22度", "22", "相等", "0"],
    ["0", "1", "1", "6.1915度", "1", "少", "5.1915"],
    ["0", "1", "6.1915", "1度", "6.1915", "多", "5.1915"],
    ["0.1", "0.3", "1.5", "0.3度", "0.3", "相等", "0"],
    [
      "99999999999.999998",
      "99999999999.999999",
      "0.000001",
      "0度",
      "0.000000000001",
      "多",
      "0.000000000001",
    ],
  ]) {
    const v = check({ start, end, multiplier, bill }).value;
    assert.deepEqual(
      [v.measured, v.direction, v.difference],
      [measured, direction, difference],
    );
  }
});
test("missing facts, resets and invalid numbers stop comparison", () => {
  assert.match(check({}, false).error, /直接比较/);
  assert.match(check({ start: "2", end: "1" }).error, /回卷/);
  for (const key of ["start", "end", "multiplier", "bill"]) {
    for (const s of [
      "",
      " ",
      "-1",
      "1e1",
      "1.0000001",
      "=12",
      "10²",
      "1+1",
      "0.3\n1",
      "NaN",
      "３".repeat(300),
    ]) {
      assert.equal(check({ [key]: s }).value, null, key + s);
    }
  }
  for (const s of ["0", "0.000", "倍率80", "80倍", "0008"])
    assert.equal(check({ multiplier: s }).value, null);
  for (const bill of ["1kW", "100元", "98MWh或100MWh", "10mWh", "100×80度"])
    assert.equal(check({ bill }).value, null);
});

test("even identical energy needs matching dated periods or explicit undated confirmation", () => {
  const may = {
    bill: "100 MWh",
    meterFrom: "2024-05-01",
    meterTo: "2024-05-31",
    billFrom: "2024-05-01",
    billTo: "2024-05-31",
  };
  assert.equal(check(may, false).value, null);
  assert.equal(check(may).value.direction, "相等");
  assert.match(check(may).value.period, /日期相同/);
  for (const patch of [
    { billFrom: "2024-06-01", billTo: "2024-06-30" },
    { billFrom: "2024-05-02" },
    { billTo: "2024-05-30" },
    { billFrom: "2023-05-01", billTo: "2023-05-31" },
  ]) {
    for (const comparable of [true, false]) {
      const r = check({ ...may, ...patch }, comparable);
      assert.equal(r.value, null);
      assert.match(r.error, /账期不同/);
    }
  }
  for (const patch of [
    { billTo: "" },
    { meterTo: "2024-05-00" },
    { billFrom: "2024-05-31", billTo: "2024-05-01" },
    { billFrom: "2023-02-29" },
    { billFrom: "2024-02-30" },
    { meterFrom: "=1" },
  ])
    assert.equal(check({ ...may, ...patch }).value, null);
});

test("audit log is reversible and CSV fields cannot execute spreadsheet formulas", () => {
  const first = check().value;
  const history = [
    { action: "确认", target: 0, value: first },
    { action: "确认", target: 0, value: check({ bill: "100 MWh" }).value },
    { action: "撤销", target: 2, value: first },
  ];
  assert.deepEqual(
    activeRecords(history).map((x) => x.id),
    [1],
  );
  history.push({ action: "撤销", target: 1, value: null });
  assert.equal(activeRecords(history).length, 0);
  const rows = meterRows(history);
  assert.ok(rows.every((r) => r.length === 22));
  assert.deepEqual(rows[1].slice(4), rows[3].slice(4));
  assert.match(practiceCsv(rows), /"多","2000"/);
  assert.throws(() => practiceCsv([["=1+1"]]));
});
