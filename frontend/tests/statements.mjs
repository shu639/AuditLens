import { base, browserOptions, desktopPage } from "./setup.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch(browserOptions);
try {
  for (const width of [1280, 1920]) {
    const p = await desktopPage(browser, {
      viewport: { width, height: width === 1280 ? 720 : 1080 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(12000);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await p.goto(base);
    await click("减排声明核实");
    await click("风险知识库");
    await p.getByText(/会话识别规则/).click();
    await p
      .getByText(/GW-01 · 模糊承诺/)
      .first()
      .click();
    await p.getByLabel("GW-01 权重").fill("18");
    await click("应用并重算");
    await p.getByRole("dialog").waitFor({ state: "hidden" });
    await click("章节风险热力图与核验分布");
    await p
      .getByRole("button", { name: /矛盾 · / })
      .first()
      .click();
    await click("声明核验");
    await p.getByLabel("核验结论").selectOption("矛盾");
    await p
      .locator(".statement-row")
      .filter({ hasText: "显著下降" })
      .first()
      .click();
    await p
      .getByText(/变化率 .*15%/)
      .first()
      .waitFor();
    await p.locator(".evidence .quote").waitFor();
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".pane>.pad")].every(
            (x) => x.scrollWidth <= x.clientWidth + 1,
          ),
      ),
    );
    await p.getByLabel("人工判断").selectOption("确认风险");
    assert((await p.getByLabel("关联发现").inputValue()).startsWith("CAR-"));
    await p.getByLabel("判断依据").fill("已核实基期和当期数据");
    await click("保存判断");
    await p.getByRole("button", { name: /查看发现 CAR-/ }).click();
    await p.locator("article").first().waitFor();
    await p.getByLabel("删除资料").click();
    await click("确认删除");
    await p.locator(".home").waitFor();
    assert.deepEqual(errors, []);
    await p.close();
  }
  console.log("Statement review PASS");
} finally {
  await browser.close();
}
