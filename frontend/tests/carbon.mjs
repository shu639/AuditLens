import { base, browserOptions, desktopPage, apiGet } from "./setup.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1920, height: 1080 },
  });
  p.setDefaultTimeout(22000);
  p.on("pageerror", (e) => console.log(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log("HTTP", r.status());
  });
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const dl = async (t, file) => {
    const ev = p.waitForEvent("download");
    await click(t);
    await (await ev).saveAs(file);
  };
  await p.goto(base, {
    waitUntil: "networkidle",
  });
  await p.screenshot({ path: "carbon-home.png" });
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.screenshot({ path: "carbon-laptop.png", fullPage: true });
  await click("技术评测");
  await p.getByRole("dialog", { name: "技术评测" }).waitFor();
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1920, height: 1080 });
  await click("排放数据差异");
  await p.locator(".finding").first().waitFor();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: "carbon-work.png" });
  await p.setViewportSize({ width: 1280, height: 720 });
  const divider = p.getByRole("separator", { name: "调整证据栏宽度" });
  const pane = p.locator(".evidence");
  const width = async () => (await pane.boundingBox()).width;
  const initial = await width();
  await divider.press("ArrowRight");
  assert((await width()) > initial);
  const handle = await divider.boundingBox();
  await p.mouse.move(handle.x + 9, handle.y + 30);
  await p.mouse.down();
  await p.mouse.move(handle.x - 95, handle.y + 30);
  await p.mouse.up();
  assert((await width()) < initial);
  await divider.dblclick();
  assert.equal(await width(), initial);
  assert(
    await p.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight,
    ),
  );
  const jump = p.getByLabel("跳转到页");
  await jump.fill("2");
  await jump.press("Enter");
  await p.getByLabel("放大", { exact: true }).click();
  assert(
    await p.locator(".paper").evaluate((el) => el.scrollWidth > el.clientWidth),
  );
  await click("125%");
  await click("上一页");
  // Page and input update in separate React renders. Require both before
  // following an evidence link, including on slower desktop machines.
  await p.waitForFunction(
    () =>
      document.querySelector('.pager input[aria-label="跳转到页"]').value ===
        "1" && document.querySelector(".pager button").disabled,
  );
  assert.equal(await jump.inputValue(), "1");
  await p.locator("button.finding").first().click();
  const search = p.getByLabel("搜索审计发现");
  await search.fill("no-such-finding");
  await click("清空筛选");
  await p.getByLabel("筛选审计发现").selectOption({ index: 1 });
  await p.getByLabel("筛选审计发现").selectOption({ index: 0 });
  await p
    .locator("article")
    .getByRole("button", { name: /台账 ·/ })
    .first()
    .click();
  await p.locator(".ledger tbody tr").first().waitFor();
  await p.setViewportSize({ width: 1920, height: 1080 });
  const article = p
    .locator("article")
    .filter({ hasText: "风险机理与应对" })
    .first();
  const id = await article.getAttribute("id");
  const audit = await (await apiGet(p, base + "/api/carbon/current")).json();
  const program = audit.result.items.find((item) => item.id === id).program;
  const riskButton = article.getByRole("button", { name: "风险机理与应对" });
  await riskButton.click();
  const dialog = p.getByRole("dialog", { name: "碳排放风险知识库" });
  await dialog.locator("article").waitFor();
  assert.equal(await dialog.locator("article").count(), 1);
  assert(
    (await dialog.locator("article strong").innerText()).startsWith(
      "CA-" + String(program).padStart(2, "0"),
    ),
  );
  await dialog.getByRole("button", { name: /显示全部/ }).click();
  assert((await dialog.locator("article").count()) > 1);
  await p.getByLabel("搜索风险知识库").fill("CA-01");
  assert.equal(await dialog.locator("article").count(), 1);
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert(await riskButton.evaluate((el) => el === document.activeElement));
  await p.locator("article .chips button").first().click();
  await p.waitForTimeout(600);
  await dl("导出底稿", "carbon-example.xlsx");
  await p.locator(".steps button").nth(2).click();
  await dl("导出 PDF 报告", "carbon-example.pdf");
  await dl("导出 Word 报告", "carbon-example.docx");
  await dl("下载十二表底稿", "carbon-example.xlsx");
  await click("下载复核包");
  await dl("原报告", "carbon-report.pdf");
  await dl("原台账", "carbon-ledger.xlsx");
  await p.locator("input[type=password]").fill("testing-demo-only");
  await dl("加密下载", "test-review.zip");
  await p.locator(".steps button").nth(3).click();
  await click("演示整改后核查");
  await p
    .getByText(/V2.*此版本未命中/)
    .first()
    .waitFor();
  await p.locator("article .outline").first().click();
  await p.locator(".modal input").last().fill("已复核供电结算单");
  await p.locator(".modal select").selectOption("已关闭");
  await click("保存复核记录");
  await p
    .getByText(/已关闭 · 填写/)
    .first()
    .waitFor();
  await p.getByLabel("删除资料").click();
  await click("确认删除");
  await click("导入复核包");
  for (const [i, f] of [
    "carbon-report.pdf",
    "carbon-ledger.xlsx",
    "test-review.zip",
  ].entries())
    await p.locator(".modal input[type=file]").nth(i).setInputFiles(f);
  await p.locator("input[type=password]").fill("testing-demo-only");
  await click("恢复核查");
  await p.locator(".finding").first().waitFor();
  await p.getByLabel("删除资料").click();
  await click("确认删除");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles("carbon-report.pdf");
  await click("开始智能审计");
  await p.locator(".editor input[type=checkbox]").first().check();
  await click("确认并执行核查");
  await p.locator("button.finding").first().waitFor();
  await p.setViewportSize({ width: 1280, height: 720 });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.getByLabel("删除资料").click();
  await click("确认删除");
  console.log("PASS");
} finally {
  await browser.close();
}
