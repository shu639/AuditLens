import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHROME || "chrome",
});
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  p.setDefaultTimeout(11000);
  p.on("pageerror", (e) => console.log(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") console.log(e.text());
  });
  const click = (x) => p.getByText(x, { exact: true }).first().click();
  await p.goto("http://127.0.0.1:8732/?payment=1", { waitUntil: "networkidle" });
  await p.screenshot({ path: "home.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "phone.png", fullPage: true });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1360, height: 960 });
  await click("智能设备采购");
  await p.getByText("¥80,000").waitFor();
  await p.waitForTimeout(1800);
  await p.screenshot({ path: "work.png" });
  await p.locator("button.finding").first().click();
  await click("查看合同依据");
  await p.getByPlaceholder("填写复核意见，随底稿导出").first().fill("复核样本");
  const dl = p.waitForEvent("download");
  await click("导出底稿");
  await (await dl).saveAs("example.xlsx");
  const pdf = await p.request.get(
    "http://127.0.0.1:8732" +
      (await p.locator('a[href^="/api/pdf"]').getAttribute("href")),
  );
  const xl = await p.request.get("http://127.0.0.1:8732/api/template");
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
  await click("开始核查");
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
