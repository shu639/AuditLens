import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";

const start = traffic.count;
const root = fileURLToPath(new URL("../../", import.meta.url));
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
execFileSync(python, [
  "-c",
  `
from pathlib import Path
import sys,xlsxwriter
sys.path.insert(0,sys.argv[1])
from backend.benchmarks.campus import generate
for key,val in generate().items():
    Path(key).write_bytes(val)
with xlsxwriter.Workbook("volume.xlsx", {"constant_memory":True}) as book:
    sheet=book.add_worksheet("模拟总账")
    for i in range(10000):
        sheet.write(i,0,10+i)
        sheet.write_formula(i,1,f"=A{i+1}*2")
    other=book.add_worksheet("风险样例")
    other.write_formula("B2","=SUM(A2:A3,A3:A4)")
    other.write_formula("B3","='不存在'!C1")
    other.write_formula("B4","=SUM(#REF!)")
    other.hide()
`,
  root,
]);
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const origins = new Set();
  p.on("request", (r) => {
    if (r.url().startsWith("http")) origins.add(new URL(r.url()).origin);
  });
  p.setDefaultTimeout(15000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const select = (title, file) =>
    p.getByLabel(title, { exact: true }).setInputFiles(file);
  const ledger = "能耗与产量台账";
  const dialog = p.getByRole("dialog", { name: "原表公式核查" });
  const source = "campus-v1.xlsx";
  const digest = createHash("sha256")
    .update(readFileSync(source))
    .digest("hex");
  async function audit(title, status = 200) {
    const before = traffic.count;
    await click("核查原表公式 · " + title);
    assert.equal(traffic.count, before);
    const res = p.waitForResponse(base + "/api/workbook/check");
    await click("开始检查原表");
    const response = await res;
    assert.equal(response.status(), status);
    if (status === 200) await dialog.locator(".wb-summary").waitFor();
    return response.json();
  }
  async function layout(width) {
    await p.setViewportSize({ width, height: width === 1280 ? 720 : 1080 });
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,.wb-dialog,.wb-layout,.wb-detail,.wb-tools,.source-actions",
          ),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className || el.tagName),
      ),
      [],
    );
    const box = await button("导出核查底稿").boundingBox();
    assert(box.y + box.height < (width === 1280 ? 720 : 1080));
    await p.screenshot({ path: "workbook-" + width + ".png" });
  }
  await p.goto(base, { waitUntil: "networkidle" });
  await select(ledger, source);
  const one = await audit(ledger);
  assert.equal(one.digest, digest);
  assert.deepEqual(
    one.items.map((i) => [i.address, i.related]),
    [["B13", "云榆楼电力!B12"]],
  );
  assert.equal(await dialog.locator("code").textContent(), "=SUM(B2:B11)");
  await dialog.getByLabel("人工复核状态").selectOption("需补证");
  assert(await button("导出核查底稿").isDisabled());
  await dialog.getByLabel("跟进人").fill("虚构制表岗甲");
  await dialog
    .getByLabel("复核依据")
    .fill("模拟电单-11 对应 B12，核对原始明细后请更正汇总范围。");
  await layout(1280);
  await layout(1920);
  const d = p.waitForEvent("download");
  await click("导出核查底稿");
  await (await d).saveAs("workbook-proof.xlsx");
  execFileSync(python, [
    "-c",
    `
import sys,openpyxl
b=openpyxl.load_workbook("workbook-proof.xlsx")
assert b.worksheets[0]["B3"].value==sys.argv[1]
s=b.worksheets[2]
assert (s["D2"].value,s["E2"].value,s["H2"].value,s["J2"].value)==("=SUM(B2:B11)","云榆楼电力!B12","需补证","虚构制表岗甲")
assert not any(c.data_type=="f" or c.hyperlink for sh in b for row in sh for c in row)
`,
    digest,
  ]);
  await click("关闭原表公式核查");
  // Save only by explicit choice. A later workspace must receive identical bytes.
  await click("从暂存取用 · " + ledger);
  await click("暂存已选文件");
  await click("确认暂存");
  const shelf = p.getByRole("dialog", { name: "资料暂存" });
  await shelf.getByRole("listitem").filter({ hasText: source }).waitFor();
  await p.keyboard.press("Escape");
  await select("ESG / 碳排放报告", "campus-v1.pdf");
  const rejected = p.waitForResponse(base + "/api/carbon/upload");
  await click("开始智能审计");
  const rejection = await rejected;
  assert.equal(rejection.status(), 422);
  assert.match((await rejection.json()).detail, /公式/);
  for (const v of [1, 2]) {
    if (v === 2) {
      await select(ledger, "campus-v2.xlsx");
      const fixed = await audit(ledger);
      assert.notEqual(fixed.digest, digest);
      assert.equal(fixed.items.length, 0);
      await dialog.getByText("本次静态检查未命中线索").waitFor();
      await click("关闭原表公式核查");
    }
    await select("ESG / 碳排放报告", "campus-v" + v + ".pdf");
    await select(ledger, "campus-values-v" + v + ".xlsx");
    await click("开始智能审计");
    await p.locator(".editor input[type=checkbox]").first().check();
    const response = p.waitForResponse(base + "/api/carbon/check");
    await click("确认并执行核查");
    const { result } = await (await response).json();
    assert.equal(result.coverage.calculated, 10 + v);
    assert.equal(result.coverage.pending, 2 - v);
    assert.equal(result.coverage.months[11].row, v === 1 ? null : 13);
    assert.equal(
      result.rows.reduce((sum, r) => sum + Number(r.calc), 0),
      v === 1 ? 550 : 600,
    );
    assert.equal(
      Number(result.metrics.find((m) => m.key === "s2").value),
      v === 1 ? 500 : 600,
    );
    await p.locator(".month-summary").first().waitFor();
    await click("删除资料");
    await click("确认删除");
    await p.locator(".drop").first().waitFor();
  }
  const visit = async (name) => {
    await p.getByRole("link", { name, exact: true }).click();
    await p.locator(".sample").first().waitFor();
  };
  await visit("总账凭证核查");
  await click("从暂存取用 · 总账分录明细");
  await shelf.getByRole("button", { name: "取用", exact: true }).click();
  const repeat = await audit("总账分录明细");
  assert.equal(repeat.digest, digest);
  assert.equal(repeat.items[0].id, one.items[0].id);
  await click("关闭原表公式核查");
  await select("总账分录明细", "volume.xlsx");
  const t = performance.now();
  const large = await audit("总账分录明细");
  assert.equal(large.sheets[0].formulas, 10000);
  assert.equal(large.sheets[1].hidden, true);
  assert.equal(large.items.length, 3);
  console.log(
    "10,003 formulas via journal desktop · " +
      Math.round(performance.now() - t) +
      " ms",
  );
  await dialog.getByLabel("筛选工作表").selectOption("风险样例");
  await dialog.getByLabel("筛选线索").selectOption("OVERLAP");
  await dialog.getByLabel("查找单元格或公式").fill("A3");
  assert.equal(await dialog.locator(".wb-items button").count(), 1);
  await dialog.getByText("相关位置　风险样例!A3").waitFor();
  // Escape in the native search input clears its value first.
  await dialog.locator(".wb-items button").first().focus();
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  for (const [name, title] of [
    ["银行对账", "银行流水"],
    ["合同付款核查", "付款明细"],
  ]) {
    await visit(name);
    await select(title, source);
    assert.equal((await audit(title)).digest, digest);
    await click("关闭原表公式核查");
  }
  await select("付款明细", {
    name: "bad.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("bad"),
  });
  await audit("付款明细", 422);
  await dialog.getByRole("alert").waitFor();
  await click("关闭原表公式核查");
  assert.deepEqual(errors, []);
  assert.deepEqual([...origins], [base]);
  console.log(
    "Workbook PASS · 4 workspaces, 2 campus versions, shelf, carbon coverage and safe XLSX · API " +
      (traffic.count - start),
  );
} finally {
  await browser.close();
}
