import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 915 } });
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
  await p.goto(process.env.SITE || "http://127.0.0.1:8732/", {
    waitUntil: "networkidle",
  });
  await p.screenshot({ path: "carbon-home.png" });
  await p.setViewportSize({ width: 390, height: 850 });
  await p.screenshot({ path: "carbon-mobile.png", fullPage: true });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1360, height: 960 });
  await click("排放数据差异");
  await p.locator(".finding").first().waitFor();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: "carbon-work.png" });
  await p.locator("button.finding").first().click();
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
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.getByLabel("删除资料").click();
  await click("确认删除");
  console.log("PASS");
} finally {
  await browser.close();
}
