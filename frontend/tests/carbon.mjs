import { base } from "./setup.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  p.setDefaultTimeout(22000);
  p.on("pageerror", (e) => console.log(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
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
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1920, height: 1080 });
  await click("排放数据差异");
  await p.locator(".finding").first().waitFor();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: "carbon-work.png" });
  await p.locator("button.finding").first().click();
  const article = p
    .locator("article")
    .filter({ hasText: "风险机理与应对" })
    .first();
  const id = await article.getAttribute("id");
  const audit = await (
    await p.request.get(base + "/api/carbon/current")
  ).json();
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
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert(await riskButton.evaluate((el) => el === document.activeElement));
  await p.locator("article .chips button").first().click();
  await p.waitForTimeout(600);
  await dl("导出底稿", "carbon-example.xlsx");
  await p.locator(".steps button").nth(2).click();
  await dl("导出 PDF 报告", "carbon-example.pdf");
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
