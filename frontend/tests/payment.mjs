import { base, browserOptions, desktopPage, apiGet } from "./setup.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1920, height: 1080 },
  });
  p.setDefaultTimeout(11000);
  p.on("pageerror", (e) => console.log(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") console.log(e.text());
  });
  const click = (x) => p.getByText(x, { exact: true }).first().click();
  const originalViewport = p.viewportSize();
  const nav = p.getByRole("navigation", { name: "主导航" });
  const trigger = nav.getByRole("button", { name: "风险知识库" });
  async function checkNav(current) {
    const items = nav.locator(".links > *");
    assert.deepEqual(await items.allTextContents(), [
      "碳排放审计",
      "合同付款核查",
      "总账凭证核查",
      "银行对账",
      "风险知识库",
      "技术评测",
    ]);
    for (const item of await items.all()) {
      assert(await item.isVisible());
      const box = await item.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= p.viewportSize().width);
    }
    assert.equal(
      await nav.locator('[aria-current="page"]').innerText(),
      current,
    );
    assert(await nav.getByRole("button", { name: "使用指南" }).isVisible());
  }
  async function visitKnowledge(closeWithEscape) {
    const url = p.url();
    await trigger.focus();
    const scroll = await p.evaluate(() => window.scrollY);
    await trigger.press("Enter");
    const dialog = p.getByRole("dialog", { name: "碳排放风险知识库" });
    await dialog.locator("article").first().waitFor();
    const close = dialog.getByRole("button", { name: "关闭知识库" });
    assert(await close.evaluate((el) => el === document.activeElement));
    if (closeWithEscape) await p.keyboard.press("Escape");
    else await close.click();
    await dialog.waitFor({ state: "hidden" });
    assert(await trigger.evaluate((el) => el === document.activeElement));
    assert.equal(p.url(), url);
    assert.equal(await p.evaluate(() => window.scrollY), scroll);
  }
  for (const width of [1920, 1280]) {
    await p.setViewportSize({ width, height: width === 1920 ? 1080 : 720 });
    await p.goto(base);
    await trigger.waitFor();
    await checkNav("碳排放审计");
    await nav.getByRole("link", { name: "合同付款核查" }).click();
    await p.getByRole("heading", { name: "合同付款核查" }).waitFor();
    await checkNav("合同付款核查");
    await visitKnowledge(width === 1280);
  }
  await p.setViewportSize(originalViewport);
  await p.screenshot({ path: "home.png" });
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.screenshot({ path: "payment-laptop.png", fullPage: true });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("智能设备采购");
  await p.getByText("¥80,000").waitFor();
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1920, height: 1080 });
  await p.waitForTimeout(1800);
  await p.screenshot({ path: "work.png" });
  await p.locator("button.finding").first().click();
  await p
    .getByRole("button", { name: /关联流水/ })
    .first()
    .click();
  await p.getByLabel("筛选付款流水").fill("no-such-transaction");
  assert.equal(await p.locator(".evidence tbody tr").count(), 0);
  await click("显示全部");
  await p.locator(".evidence tbody tr").first().waitFor();
  await click("查看合同依据");
  await p.getByPlaceholder("填写复核意见，随底稿导出").first().fill("复核样本");
  await visitKnowledge(false);
  assert.equal(
    await p.getByPlaceholder("填写复核意见，随底稿导出").first().inputValue(),
    "复核样本",
  );
  const dl = p.waitForEvent("download");
  await click("导出底稿");
  await (await dl).saveAs("example.xlsx");
  const pdf = await apiGet(
    p,
    base + (await p.locator('a[href^="/api/pdf"]').getAttribute("href")),
  );
  const xl = await apiGet(p, base + "/api/template");
  await click("删除资料");
  await click("删除并返回首页");
  for (const [i, name, resp] of [
    [0, "sample.pdf", pdf],
    [1, "payments.xlsx", xl],
  ]) {
    await p
      .locator("input[type=file]")
      .nth(i)
      .setInputFiles({
        name,
        mimeType: resp.headers()["content-type"],
        buffer: await resp.body(),
      });
  }
  await visitKnowledge(true);
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    "sample.pdf",
    "payments.xlsx",
  ]);
  await click("开始核查");
  await p.getByLabel("编制人").fill("测试编制人");
  await visitKnowledge(false);
  assert.equal(await p.getByLabel("编制人").inputValue(), "测试编制人");
  await click("确认并核查");
  await p.getByText("¥80,000").waitFor();
  await click("删除资料");
  await click("删除并返回首页");
  await click("检测仪器采购");
  await p.getByText(/核查通过/).waitFor();
  await click("删除资料");
  await click("删除并返回首页");
  console.log("PASS");
} finally {
  await browser.close();
}
