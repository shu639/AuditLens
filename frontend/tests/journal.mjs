import { base, browserOptions, desktopPage } from "./setup.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { statSync } from "node:fs";

const browser = await chromium.launch(browserOptions);
try {
  for (const width of [1280, 1920]) {
    const p = await desktopPage(browser, {
      viewport: { width, height: width === 1280 ? 720 : 1080 },
    });
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    p.setDefaultTimeout(15000);
    const button = (name) =>
      p.getByRole("button", { name, exact: typeof name === "string" });
    const demo = (name) => p.getByText(name, { exact: true }).click();
    const close = async () => {
      await p.keyboard.press("Escape");
      await p.getByRole("dialog").waitFor({ state: "hidden" });
    };
    async function download(locator, file) {
      const event = p.waitForEvent("download");
      await locator.click();
      const d = await event;
      assert.match(d.suggestedFilename(), /\.xlsx$/);
      await d.saveAs(file);
      assert(statSync(file).size > 1000);
    }
    async function layout() {
      assert(
        await p.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            (!document.querySelector(".jr-results") ||
              document.documentElement.scrollHeight <= innerHeight) &&
            [
              ...document.querySelectorAll(".pane>.pad,.jr-row,.stats,nav"),
            ].every((e) => e.scrollWidth <= e.clientWidth + 1),
        ),
        "desktop overflow " + width,
      );
    }
    await p.goto(base);
    await p.getByRole("link", { name: "总账凭证核查" }).click();
    await p.getByRole("heading", { name: "总账凭证核查" }).waitFor();
    await p.locator(".sample").first().waitFor();
    assert.equal(new URL(p.url()).search, "?journal=1");
    await layout();
    await p.screenshot({ path: "journal-home-" + width + ".png" });
    await button("风险知识库").click();
    await p.getByRole("dialog", { name: "总账风险知识库" }).waitFor();
    assert.equal(await p.locator(".modal article").count(), 5);
    await close();
    await demo("相同分录与制审同人");
    await button(/制审可比 6 \/ 8 行/).waitFor();
    await p.getByLabel("筛选规则").selectOption("duplicate");
    assert.equal(await p.locator(".jr-row").count(), 2);
    await button(/J0005/)
      .filter({ hasText: /^J0005$/ })
      .click();
    await p
      .locator(".jr-evidence")
      .getByText("记 · 004", { exact: true })
      .waitFor();
    assert.deepEqual(
      await p.locator(".jr-table tbody tr td:first-child").allTextContents(),
      ["5", "6", "7"],
    );
    await layout();
    await p.screenshot({ path: "journal-evidence-" + width + ".png" });
    await button("复核凭证").click();
    assert(await button("保存复核").isDisabled());
    await p.getByLabel("复核依据").fill("请核对两张模拟入库单");
    await button("保存复核").click();
    await p.getByLabel("筛选复核状态").selectOption("需补证");
    assert.equal(await p.locator(".jr-row").count(), 1);
    await button("返回").click();
    await p.getByRole("dialog", { name: "返回上传页" }).waitFor();
    await button("取消").click();
    await download(button("导出底稿"), "journal-reviewed-" + width + ".xlsx");
    await p.getByLabel("搜索凭证").fill("无此编号");
    await button("清空筛选").click();
    assert.equal(await p.locator(".jr-row").count(), 3);
    await button("返回").click();
    const filename = "journal-source-" + width + ".xlsx";
    await download(p.getByRole("link", { name: "下载序时账模板" }), filename);
    await p.getByLabel("总账分录明细", { exact: true }).setInputFiles(filename);
    const input = p.getByLabel("总账分录明细", { exact: true });
    await input.setInputFiles({
      name: "模拟数据.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("x"),
    });
    await p
      .locator(".drop")
      .getByRole("alert")
      .filter({ hasText: "20 MB" })
      .waitFor();
    assert(await button("开始核查").isDisabled());
    await input.setInputFiles(filename);
    await button(/核查参数/).click();
    await p.getByLabel("大额门槛（元）").fill("1200");
    await p.getByLabel("源账分录行数").fill("5");
    await p.getByLabel("源账借方合计（元）").fill("2000.00");
    await button("应用参数").click();
    await button("开始核查").click();
    await button(/分录行数有差异/).click();
    await p.locator(".modal").getByText("-1", { exact: true }).waitFor();
    await close();
    await p.getByLabel("筛选规则").selectOption("large");
    assert.equal(await p.locator(".jr-row").count(), 1);
    await p.getByLabel("筛选规则").selectOption("balance");
    assert.equal(await p.locator(".jr-row").count(), 2);
    await p.locator(".jr-row").last().click();
    await p
      .getByText(/借方减贷方 -200.00 元/)
      .first()
      .waitFor();
    await layout();
    await download(button("导出底稿"), "journal-control-" + width + ".xlsx");
    await button("删除资料").click();
    await button("确认删除").click();
    await demo("跨月同号与红字");
    await p.locator(".jr-row").last().click();
    await p
      .locator(".jr-table tbody")
      .getByText("-1,600.25", { exact: true })
      .first()
      .waitFor();
    await layout();
    await button("返回").click();
    assert.deepEqual(errors, []);
    await p.close();
  }
  console.log("Journal audit PASS");
} finally {
  await browser.close();
}
