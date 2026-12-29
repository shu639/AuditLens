import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";

const before = traffic.count;
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const root = fileURLToPath(new URL("../../", import.meta.url));
execFileSync(python, [
  "-c",
  `import sys
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from backend.tests.test_factor_boundaries import cases, book, PRODUCT
for name,data in cases().items(): Path("factor-"+name+".pdf").write_bytes(data)
from io import BytesIO
from openpyxl import load_workbook
w=load_workbook(BytesIO(book(PRODUCT,2024)))
w.active["F8"]="模拟表3（kgCO2/kWh）"
w.save("factor-months.xlsx")
w.close()
`,
  root,
]);

const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  p.setDefaultTimeout(13000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400)
      errors.push(r.status() + " " + new URL(r.url()).pathname);
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const banner = p.getByRole("region", { name: "电力排放口径" });
  const download = async (label, path) => {
    const d = p.waitForEvent("download");
    await click(label);
    await (await d).saveAs(path);
  };
  const run = async (name, monthly = false) => {
    await p
      .getByLabel("ESG / 碳排放报告", { exact: true })
      .setInputFiles("factor-" + name + ".pdf");
    if (monthly)
      await p
        .getByLabel("能耗与产量台账", { exact: true })
        .setInputFiles("factor-months.xlsx");
    const uploaded = p.waitForResponse(base + "/api/carbon/upload");
    await click("开始智能审计");
    const c = await (await uploaded).json();
    assert.deepEqual(
      c.plan.metrics.map((m) => m.key),
      ["factor", "power", "electric"],
    );
    assert.equal(c.plan.metrics[0].ref, 7);
    await p.locator(".editor input[type=checkbox]").first().check();
    const next = p.waitForResponse(base + "/api/carbon/check");
    await click("确认并执行核查");
    const checked = await (await next).json();
    assert.deepEqual(checked.hashes, c.hashes);
    await p.locator(".month-summary").waitFor();
    await p.locator(".paper canvas[width]:visible").waitFor();
    return checked;
  };
  const clear = async () => {
    await click("删除资料");
    await click("确认删除");
    await p.locator(".drop").first().waitFor();
  };
  const highlightSource = async (pattern) => {
    await banner.getByRole("button", { name: "因子依据 · P1 · E6" }).click();
    await p.locator(".evidence .quote").filter({ hasText: pattern }).waitFor();
    // A mounted canvas may still be waiting for PDF.js to paint the evidence.
    await p.waitForFunction(() => {
      const page = document.querySelector(".paper canvas[width]");
      if (!page) return false;
      const pixels = page
        .getContext("2d")
        .getImageData(0, 0, page.width, page.height).data;
      for (let i = 0; i < pixels.length; i += 16)
        if (pixels[i] > 240 && pixels[i + 1] - pixels[i + 2] > 40) return true;
      return false;
    });
  };
  const layout = async (name) => {
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,nav,.power-basis,.workspace,.split,.power-basis .chips,.month-detail",
          ),
        ]
          .filter((x) => x.offsetWidth && x.scrollWidth > x.clientWidth + 1)
          .map((x) => x.className || x.tagName),
      ),
      [],
    );
    await p.screenshot({ path: "factor-" + name + ".png" });
  };
  await p.goto(base, { waitUntil: "networkidle" });
  const loc = await run("js");
  const pair = loc.result.comparisons[0];
  assert.deepEqual(
    [Number(pair.calc), pair.unit, Number(pair.difference)],
    [58.27, "tCO2", 0],
  );
  assert.match(await banner.innerText(), /CO2 单独核对/);
  await highlightSource(/表\s*3/);
  await layout("location");
  await p
    .locator(".finding")
    .filter({ hasText: /58\.27 − 58\.27 = 0 tCO2$/ })
    .click();
  await p.locator(".steps button").nth(2).click();
  await download("下载十二表底稿", "factor-js.xlsx");
  await download("导出 PDF 报告", "factor-js-result.pdf");
  await download("导出 Word 报告", "factor-js.docx");
  await clear();

  const bad = await run("product");
  assert.equal(bad.result.comparisons.length, 0);
  assert.equal(bad.result.items[0].id, "CAR-09-A");
  assert.match(await banner.innerText(), /产品碳足迹/);
  await highlightSource(/碳足迹因子/);
  await layout("product");
  await download("导出底稿", "factor-product.xlsx");
  await p.locator(".finding").first().click();
  await p.locator("#CAR-09-A .assist-trigger").click();
  const assistant = p.getByRole("dialog", { name: "审迹助手" });
  assert.match(await assistant.innerText(), /生命周期/);
  assert.doesNotMatch(await assistant.innerText(), /7\.77 tCO2e/);
  await p.keyboard.press("Escape");
  await assistant.waitFor({ state: "hidden" });
  await clear();

  await p.setViewportSize({ width: 1920, height: 1080 });
  const corrected = await run("mismatch");
  assert.equal(Number(corrected.result.comparisons[0].difference), 8.27);
  await p.locator(".finding").first().click();
  await p.locator("#CAR-10-R .assist-trigger").click();
  await assistant.getByLabel("给审迹助手的反馈").fill("这个结果要改正");
  await click("获取建议");
  const note = await assistant.getByLabel("建议备注").inputValue();
  assert.match(note, /8\.27 tCO2(?!e)/);
  await layout("review");
  await p.keyboard.press("Escape");
  await assistant.waitFor({ state: "hidden" });
  await clear();

  const independent = await run("control", true);
  assert.equal(independent.result.coverage.calculated, 0);
  assert.equal(independent.result.comparisons[0].unit, "tCO2e");
  assert.ok(!independent.result.breakdown.length);
  assert.ok(
    !independent.result.comparisons.some(
      (x) => x.label === "月度汇总外购电力排放",
    ),
  );
  await click("核对台账月份");
  await click("2024-06 · 待补证");
  await p
    .locator(".month-detail")
    .filter({ hasText: "产品碳足迹口径" })
    .waitFor();
  await p.locator(".ledger tbody tr").first().waitFor();
  assert.equal(await p.locator(".ledger tbody tr td").first().innerText(), "7");
  assert.match(await p.locator(".month-stats").innerText(), /边界与方法一致/);
  await layout("ledger");
  await click("2024-07 · 待补证");
  await p
    .locator(".month-detail")
    .filter({ hasText: "CO2 与 CO2e 口径待核" })
    .waitFor();
  assert.equal(await p.locator(".ledger tbody tr td").first().innerText(), "8");
  await download("导出底稿", "factor-ledger.xlsx");
  await clear();

  execFileSync(python, [
    "-c",
    `from pathlib import Path
import openpyxl,docx,pymupdf
def sheet(area,n):
    w=openpyxl.load_workbook("factor-"+area+".xlsx", data_only=True)
    rows=list(w.worksheets[n-1].values)
    w.close()
    return rows
metrics=sheet("js",4)
assert metrics[2][4:7]==("kgCO2/kWh",0.5827,"kgCO2/kWh")
row=next(r for r in sheet("js",5) if r[0]=="报告电力排放")
assert row[1]=="tCO2" and row[5:8]==(58.27,58.27,0)
assert "E6" in row[10] and "E8" in row[10]
assert "产品碳足迹口径" in str(sheet("product",1))
assert not any(row[0]=="报告电力排放" for row in sheet("product",5))
assert "产品碳足迹口径" in str(sheet("product",3))
assert "产品碳足迹口径" in str(sheet("product",6))
for i,r in enumerate(sheet("ledger",5)[2:14],1):
    label="CO2 与 CO2e 口径待核" if i==7 else "产品碳足迹口径"
    assert r[6] is None and label in str(r),r
word="".join(x.text for x in docx.Document("factor-js.docx").paragraphs)
with pymupdf.open("factor-js-result.pdf") as pdf:
    text="".join(page.get_text() for page in pdf)
for t in [word,text]:
    t="".join(t.split())
    assert all(k in t for k in ["CO2单独核对","58.27","因子来源","表3江苏","差异0tCO2"])
`,
  ]);
  assert.deepEqual(errors, []);
  console.log(
    "Factor boundaries PASS · CO2, product, source, assistant, ledger, three exports · API",
    traffic.count - before,
  );
} finally {
  await browser.close();
}
