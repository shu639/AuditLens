import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import {
  base,
  browserOptions,
  desktopPage,
  apiGet,
  traffic,
} from "./setup.mjs";

const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const browser = await chromium.launch(browserOptions);
const before = traffic.count;
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.url().startsWith(base + "/api/") && r.status() >= 400)
      errors.push(r.status());
  });
  p.setDefaultTimeout(12000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const grid = p.locator(".month-grid button");
  const detail = p.locator(".month-detail");
  const rows = p.locator(".ledger tbody tr");
  const filter = p.getByLabel("筛选核查月份");
  const layout = async (width) => {
    await p.setViewportSize({ width, height: width === 1280 ? 720 : 1080 });
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,nav,.carbon-check-tabs,.month-grid,.monthly,.month-detail,.month-stats,.month-source,.month-summary",
          ),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className || el.tagName),
      ),
      [],
    );
    assert(
      await p.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight,
      ),
    );
  };
  const clear = async () => {
    await click("删除资料");
    await click("确认删除");
    await p.locator(".drop").first().waitFor();
  };
  const upload = async (file) => {
    await p
      .getByLabel("ESG / 碳排放报告", { exact: true })
      .setInputFiles("month-report.pdf");
    if (file)
      await p.getByLabel("能耗与产量台账", { exact: true }).setInputFiles(file);
    await click("开始智能审计");
    await p.locator(".editor input[type=checkbox]").first().check();
  };
  const check = async () => {
    const response = p.waitForResponse(base + "/api/carbon/check");
    await click("确认并执行核查");
    const r = await (await response).json();
    await p.locator(".month-summary").waitFor();
    return r.result;
  };
  const download = async (name, path) => {
    const d = p.waitForEvent("download");
    await click(name);
    await (await d).saveAs(path);
  };
  await p.goto(base, { waitUntil: "networkidle" });
  const data = p.waitForResponse(base + "/api/carbon/demo/1");
  await p.getByText("排放数据差异", { exact: true }).click();
  const demo = await (await data).json();
  for (const [kind, path] of [
    ["pdf", "month-report.pdf"],
    ["xlsx", "month-original.xlsx"],
  ]) {
    const res = await apiGet(
      p,
      base + "/api/carbon/original?id=" + demo.id + "&kind=" + kind,
    );
    assert(res.ok());
    writeFileSync(path, await res.body());
  }
  await p.locator(".month-summary").waitFor();
  await layout(1280);
  assert.match(await p.locator(".month-summary").innerText(), /12\/12 可复算/);
  await p.locator(".month-summary").click();
  await grid.first().waitFor();
  assert.equal(await grid.count(), 12);
  assert.match(await detail.innerText(), /440\.0120/);
  await click("2025-01 · 可复算");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.deepEqual((await rows.locator("td").allTextContents()).slice(0, 2), [
    "2",
    "2025-01",
  ]);
  await layout(1280);
  assert.equal(
    await p.locator(".month-original dd").nth(1).innerText(),
    "未填",
  );
  assert.match(await detail.innerText(), /2025（计划）/);
  await p.screenshot({ path: "month-complete-1280.png" });
  await p.locator(".month-refs button").first().click();
  const quote = p.locator(".evidence .quote");
  await quote.filter({ hasText: "因子来源" }).waitFor();
  await p.locator(".paper canvas:visible").waitFor();
  assert.equal(await p.getByLabel("跳转到页").inputValue(), "1");
  await p.locator(".month-refs button").last().click();
  await quote.filter({ hasText: "0.5366" }).waitFor();
  assert.equal(await p.getByLabel("跳转到页").inputValue(), "2");
  await layout(1920);
  await p.locator(".paper canvas:visible").waitFor();
  await p.screenshot({ path: "month-source-1920.png" });
  await filter.selectOption("不可复算");
  await p.locator(".monthly [role=status]").waitFor();
  assert.equal(await grid.count(), 0);
  await clear();
  // Mixed annual, sparse and reversed source rows, one blank month, and
  // unrelated periods. Use only generated data from the public demo route.
  execFileSync(python, [
    "-c",
    `
import openpyxl
w=openpyxl.load_workbook("month-original.xlsx")
s=w.active
months=list(s.values)[1:]
s.delete_rows(2,12)
for y in range(2000,2030):
    if y == 2025: continue
    for m in range(1,13): s.append([f"{y}-{m:02}",1000,5,0.6,0.6])
s.append([])
for vals in reversed(months):
    row=list(vals)
    month=int(row[0][-2:])
    if month==2:continue
    if month==1:row[3]=0
    if month==3:row[1]=None
    if month==4:row[6]="市场法"
    if month==5:row[5]="独立来源"
    if month==6:row[9]=2024
    if month==7:row[4]=None
    if month==8:row[1]=row[4]=0
    s.append(row)
s.append(["2030-01",1000,5,0.6,0.6])
w.save("month-input.xlsx")
`,
  ]);
  await upload("month-input.xlsx");
  const r = await check();
  assert.equal(r.rows.length, 360);
  assert.deepEqual(
    [
      r.coverage.supplied,
      r.coverage.excluded,
      r.coverage.aligned,
      r.coverage.calculated,
      r.coverage.compared,
      r.coverage.pending,
    ],
    [11, 349, 10, 6, 5, 7],
  );
  assert.equal(r.breakdown.length, 0);
  assert(!r.comparisons.some((x) => x.label === "台账电力排放"));
  await click("补充资料");
  await p.locator(".month-summary").click();
  await p.locator(".month-task").first().waitFor();
  assert.match(await detail.innerText(), /零因子待核实/);
  await click("2025-01 · 待补证");
  await rows.first().waitFor();
  assert.equal(await rows.first().locator("td").first().textContent(), "361");
  await layout(1920);
  await p.screenshot({ path: "month-gaps-1920.png" });
  await filter.selectOption("待补与待核");
  assert.equal(await grid.count(), 7);
  await click("2025-07 · 可复算");
  assert.match(await detail.innerText(), /缺月度披露值/);
  await filter.selectOption("不可复算");
  assert.equal(await grid.count(), 6);
  assert.equal(await rows.first().locator("td").first().textContent(), "361");
  await click("2025-02 · 缺月");
  await rows.nth(359).waitFor();
  assert.match(await detail.innerText(), /没有对应原行/);
  await click("2025-03 · 待补证");
  assert.match(await detail.innerText(), /缺电量/);
  await click("2025-04 · 口径待核");
  assert.match(await detail.innerText(), /核算方法不一致/);
  await click("2025-05 · 待补证");
  assert.match(await detail.innerText(), /缺适用年度/);
  assert.equal(await p.locator(".month-refs button").count(), 1);
  await click("2025-06 · 待补证");
  assert.match(await detail.innerText(), /适用年度不符/);
  await layout(1280);
  assert.equal(
    await p.locator(".month-original dd").nth(1).innerText(),
    "2024",
  );
  await p.screenshot({ path: "month-gaps-1280.png" });
  await filter.selectOption("全部月份");
  await click("2025-08 · 可复算");
  assert.equal(Number(await detail.locator("dd").nth(2).textContent()), 0);
  assert.equal(await rows.count(), 1);
  await p.locator(".month-all").click();
  await rows.nth(359).waitFor();
  await p.locator(".steps button").nth(2).click();
  await download("下载十二表底稿", "month-check.xlsx");
  await download("导出 Word 报告", "month-check.docx");
  await download("导出 PDF 报告", "month-check.pdf");
  execFileSync(python, [
    "-c",
    `
from hashlib import sha256
from pathlib import Path
import openpyxl,docx,pymupdf
book=openpyxl.load_workbook("month-check.xlsx")
assert len(book.sheetnames)==12
for name in ["month-input.xlsx","month-report.pdf"]:
    assert sha256(Path(name).read_bytes()).hexdigest() in str(list(book.worksheets[0].values))
s=book.worksheets[4]
months={a.value:a.row for a in s["A"]}
assert "台账电力排放" not in months
assert s[f'O{months["2025-02"]}'].value=="缺月"
assert s[f'G{months["2025-02"]}'].value is None
jan=months["2025-01"]
assert s[f"Q{jan}"].value=="L361"
assert book.worksheets[8][s[f"Q{jan}"].hyperlink.location.split("!")[1]].value=="L361"
assert "零排放依据" in s[f"E{jan}"].comment.text
for t in ["".join(p.text for p in docx.Document("month-check.docx").paragraphs),"".join(p.get_text() for p in pymupdf.open("month-check.pdf"))]:
    for x in ["原行361","缺少月份","零因子待核实","台账覆盖11/12","已复算6/12"]:
        assert x in "".join(t.split()),x
`,
  ]);
  await p.locator(".steps button").first().click();
  await p
    .locator(".editor summary")
    .filter({ hasText: "CA-10" })
    .locator("input")
    .uncheck();
  const paused = await check();
  assert.equal(paused.coverage.calculated, 0);
  await click("月度核查");
  await p
    .locator(".monthly")
    .getByText(/已排除 CA-10/)
    .waitFor();
  await clear();
  await upload();
  const empty = await check();
  assert.equal(empty.coverage.supplied, 0);
  await click("月度核查");
  await p
    .locator(".monthly")
    .getByText(/未提供本年度台账/)
    .waitFor();
  assert.equal(await grid.count(), 12);
  await layout(1280);
  await clear();
  assert.deepEqual(errors, []);
  console.log(
    "PASS · 十二月、跨年 360 行、原文及台账、两档桌面、三种导出、排除程序、无台账 · API",
    traffic.count - before,
  );
} finally {
  await browser.close();
}
