import assert from "node:assert/strict";
import test from "node:test";
import { ApiTraffic, suites } from "./pacing.mjs";

const origin = "http://127.0.0.1:8732";
const api = origin + "/api/reconcile/info";

test("only counts local APIs and distinguishes limit errors from validation", () => {
  const traffic = new ApiTraffic(origin);
  for (const url of [
    origin + "/",
    origin + "/_next/file",
    "https://other.invalid/api/info",
    origin + "/apix/",
  ])
    traffic.record(url, 0);
  assert.equal(traffic.count, 0);
  traffic.record(api, 1);
  assert.equal(traffic.count, 1);
  const response = (code, url) => ({ status: () => code, url: () => url });
  assert.equal(traffic.limited(response(422, api)), false);
  assert.equal(traffic.limited(response(429, origin + "/")), false);
  assert.equal(traffic.limited(response(429, api)), true);
});

test("a suite must fit one window and reserve only whole requests", () => {
  const traffic = new ApiTraffic(origin);
  for (const reserve of [0, -1, 100.1, 101, 0.5, NaN])
    assert.throws(() => traffic.delay(reserve, 0), RangeError);
  assert.equal(traffic.delay(100, 0), 0);
  for (let i = 0; i < 56; i++) traffic.record(api, 10);
  assert.equal(traffic.delay(44, 10), 0);
  traffic.record(api, 20);
  assert.equal(traffic.delay(44, 20.5), 60_990);
  assert.equal(traffic.delay(44, 61_009), 1);
  assert.equal(traffic.delay(44, 61_010), 0);
});

test("waits for enough calls to expire, not just the first", () => {
  const traffic = new ApiTraffic(origin);
  for (let i = 0; i < 100; i++) traffic.record(api, 100 * i);
  assert.equal(traffic.delay(44, 10_000), 55_300);
  assert.equal(traffic.delay(44, 65_300), 0);
  assert.equal(traffic.delay(100, 70_900), 0);
});

test("the measured suites and their full budgets fit every starting second", () => {
  const measured = {
    carbon: 25,
    payment: 27,
    statements: 25,
    journal: 18,
    reconcile: 36,
    assistant: 14,
    shelf: 38,
    pdf: 26,
    months: 21,
    scopes: 11,
    workbook: 22,
    "carbon-review": 27,
    "journal-review": 11,
    entry: 24,
    practice: 48,
    factors: 23,
    trial: 8,
    meter: 5,
  };
  const batches = suites.map(([name, reserve]) => {
    assert.ok(measured[name] <= reserve);
    return [measured[name], reserve];
  });
  for (const full of [false, true]) {
    for (const interval of [0, 400, 1200]) {
      for (let second = 0; second < 60; second++) {
        const minutes = new Map();
        const traffic = new ApiTraffic(origin);
        let now = 1000 * second;
        for (const [used, reserve] of batches) {
          now += traffic.delay(reserve, now);
          assert.equal(traffic.delay(reserve, now), 0);
          for (let i = 0; i < (full ? reserve : used); i++) {
            const bucket = Math.floor(now / 60_000);
            minutes.set(bucket, (minutes.get(bucket) ?? 0) + 1);
            traffic.record(api, now);
            now += interval;
          }
        }
        assert.equal(
          traffic.count,
          batches.reduce(
            (n, [used, reserve]) => n + (full ? reserve : used),
            0,
          ),
        );
        assert.ok(Math.max(...minutes.values()) <= 100);
      }
    }
  }
});
