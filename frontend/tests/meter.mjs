import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";

const before = traffic.count;
const root = fileURLToPath(new URL("../../", import.meta.url));
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const [start, end] = JSON.parse(
  execFileSync(python, [
    "-c",
    `
from io import BytesIO
from pathlib import Path
import json,sys,openpyxl
sys.path.insert(0,sys.argv[1])
from backend.benchmarks.campus import generate
files=generate()
Path("meter-kept.pdf").write_bytes(files["campus-v1.pdf"])
book=openpyxl.load_workbook(BytesIO(files["campus-handoff.xlsx"]),data_only=False)
row=book["05 首批抄表单"][2]
assert row[5].value=="=E2-D2"
print(json.dumps([str(row[3].value),str(row[4].value)]))
book.close()
`,
    root,
  ]).toString(),
);
const hash = createHash("sha256")
  .update(readFileSync("meter-kept.pdf"))
  .digest("hex");
const browser = await chromium.launch(browserOptions);
try {
  const page = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  page.setDefaultTimeout(10000);
  const q = page.getByLabel("想查什么", { exact: true });
  const d = page.getByRole("dialog", { name: "电表与账单核对" });
  const label = (n) => d.getByLabel(n, { exact: true });
  const ask = label("描述或修改抄表数据"),
    basis = label("人工核对前提");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const output = d.locator(".meter-result");
  const save = button("导出核对单");
  const errors = [];
  let inside = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      inside &&
      /^https?:$/.test(url.protocol) &&
      (r.method() !== "GET" ||
        url.origin !== base ||
        url.pathname.startsWith("/api/"))
    )
      errors.push(url.pathname);
  });
  const result = async (n) =>
    assert.equal(await output.locator("strong").innerText(), n);
  async function blocked() {
    assert.equal(await output.count(), 0);
    assert.ok(await save.isDisabled());
    assert.ok(await d.locator("button.primary").isDisabled());
  }
  async function say(text) {
    await ask.fill(text);
    await blocked();
    await ask.press("Enter");
  }
  async function screen(name) {
    assert.deepEqual(
      await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            "html,.try-examples,.meter-dialog,.meter-inputs,.meter-result,.power-actions",
          ),
        )
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => x.className || x.tagName),
      ),
      [],
    );
    assert.ok(
      await save.evaluate(
        (x) => x.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await page.screenshot({ path: "meter-" + name + ".png" });
  }
  async function download(path) {
    const event = page.waitForEvent("download");
    await save.click();
    const file = await event;
    assert.match(file.suggestedFilename(), /^模拟核对_.*csv$/);
    await file.saveAs(path);
  }
  await page.goto(base, { waitUntil: "networkidle" });
  await q.waitFor();
  await page
    .getByLabel("ESG / 碳排放报告", { exact: true })
    .setInputFiles("meter-kept.pdf");
  inside = true;
  await q.fill("上次抄表1000，本次抄表2250，倍率80，账单98 MWh");
  await q.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.ok(!(await d.isVisible()));
  await q.press("Enter");
  await d.waitFor();
  await blocked();
  assert.equal(await basis.inputValue(), "");
  await basis.selectOption("ok");
  await result("+2000");
  assert.match(await output.innerText(), /日期未提供/);
  assert.ok(await save.isDisabled());
  await click("确认核对");
  await screen("preview");
  await say("账单改成100 MWh");
  await blocked();
  assert.equal(await basis.inputValue(), "");
  await basis.selectOption("ok");
  await result("0");
  await click("确认修改");
  await click("撤销确认");
  await result("+2000");
  await download("meter-history.csv");
  await say("账单100 MWh，计量日期5月1–31日，账单6月1–30日");
  await blocked();
  assert.match(await d.innerText(), /账期不同/);
  assert.ok(await basis.isDisabled());
  await screen("conflict");
  await click("填入抄表示例");
  await label("账单电量与单位").fill("100 MWh");
  for (const [key, v] of [
    ["计量开始", "2024-05-01"],
    ["计量结束", "2024-05-31"],
    ["账期开始", "2024-06-01"],
    ["账期结束", "2024-06-30"],
  ]) {
    await label(key).fill(v);
    assert.ok(await basis.isDisabled());
    assert.equal(await basis.inputValue(), "");
    await blocked();
  }
  assert.match(await d.innerText(), /账期不同/);
  await screen("mismatch");
  await label("账期开始").fill("2024-05-01");
  await label("账期结束").fill("2024-05-31");
  await blocked();
  await basis.selectOption("ok");
  await result("0");
  await click("确认修改");
  await screen("matched");
  await download("meter-dated.csv");
  execFileSync(python, [
    "-c",
    `
from pathlib import Path
from decimal import Decimal
import csv
for name,count in [("history",3),("dated",4)]:
 raw=Path("meter-"+name+".csv").read_bytes()
 assert raw.startswith(bytes([239,187,191]))
 text=raw.decode("utf-8-sig")
 assert "上次抄表" not in text and "2024-06" not in text and "meter-kept" not in text
 header,*rows=csv.reader(text.splitlines())
 assert len(header)==22 and len(rows)==count and all(len(r)==22 for r in rows)
 assert rows[2][2:4]==["撤销","2"] and rows[2][4:]==rows[0][4:]
 assert [r[18] for r in rows[:3]]==["多","相等","多"]
 for r in rows:
  assert all(not s.startswith(("=","-","+","@")) for s in r)
  assert "模拟" in r[0] and "补差" in r[-1]
  assert (Decimal(r[11])-Decimal(r[10]))*Decimal(r[13])==Decimal(r[14])==100000
  assert r[16]=="MWh" and Decimal(r[15].split()[0])*1000==Decimal(r[17])
  assert Decimal(r[14])-Decimal(r[17])==Decimal(r[19])*{"多":1,"少":-1,"相等":0}[r[18]]
  if r[4]:
   assert r[4:6]==r[6:8]==["2024-05-01","2024-05-31"] and "日期相同" in r[8]
  else: assert "日期未提供" in r[8]
`,
  ]);
  for (const option of ["boundary", "scale", "reset", "period"]) {
    await basis.selectOption(option);
    await blocked();
  }
  for (const text of [
    "换表，本次1",
    "账单98 MWh或100 MWh",
    "电表998→1，倍率2，账单2度",
    "倍率0",
    "账单15元",
    "本次-200",
  ]) {
    await click("填入抄表示例");
    await say(text);
    if (await basis.isEnabled()) await basis.selectOption("ok");
    await blocked();
  }
  await page.keyboard.press("Escape");
  await d.waitFor({ state: "hidden" });
  assert.equal(await q.inputValue(), "");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await click("核对电表和账单");
  await blocked();
  assert.equal(await label("起始表底 kWh").inputValue(), "");
  for (const [key, v] of [
    ["起始表底 kWh", start],
    ["截止表底 kWh", end],
    ["账单电量与单位", "100 MWh"],
  ])
    await label(key).fill(v);
  await basis.selectOption("ok");
  await blocked();
  assert.match(await d.innerText(), /正倍率/);
  await label("倍率").fill("1");
  await basis.selectOption("ok");
  await result("0");
  await screen("campus");
  await say("账单改成102 MWh");
  await basis.selectOption("ok");
  await result("−2000");
  await say("上次0.1，本次0.3，倍率1.5，账单0.3度");
  await basis.selectOption("ok");
  await result("0");
  await click("关闭电表核对");
  await click("按用电量试算");
  assert.equal(
    await page.getByLabel("用电量与原单位", { exact: true }).inputValue(),
    "",
  );
  await click("关闭用电试算");
  assert.deepEqual(errors, []);
  assert.equal(
    await page.evaluate(() =>
      [
        location.href,
        JSON.stringify(sessionStorage),
        JSON.stringify(localStorage),
      ].some((s) => s.includes("抄表1000") || s.includes("98 MWh")),
    ),
    false,
  );
  inside = false;
  const posted = page.waitForResponse(base + "/api/carbon/upload");
  await click("开始智能审计");
  const project = await (await posted).json();
  assert.equal(project.hashes[0], hash);
  assert.ok(project.plan.metrics.some((x) => x.raw === "500"));
  await click("删除资料");
  await click("确认删除");
  await q.waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Meter PASS · 1280/1920, speech text, period conflicts, edits, independent CSV, campus register, unchanged PDF · API",
    traffic.count - before,
  );
} finally {
  await browser.close();
}
