import { base, browserOptions } from "./setup.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { statSync } from "node:fs";

const browser = await chromium.launch(browserOptions);
try {
  for (const width of [1280, 1920]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 1280 ? 720 : 1080 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(15000);
    const button = (name) =>
      p.getByRole("button", { name, exact: typeof name === "string" });
    const row = (id) => p.locator(".rc-row").filter({ hasText: id });
    const title = (name) => p.getByRole("heading", { name, exact: true });
    const filter = (name) => p.getByLabel("筛选对账状态").selectOption(name);
    const demo = async (name) => {
      await p.getByText(name, { exact: true }).click();
      await p.locator(".rc-results").waitFor();
    };
    const close = async () => {
      await p.keyboard.press("Escape");
      await p.getByRole("dialog").waitFor({ state: "hidden" });
    };
    const assertText = async (sel, pattern) =>
      assert.match(await p.locator(sel).innerText(), pattern);
    async function layout() {
      const overflow = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,nav,.split,.rc-source,.rc-row,.pane>.pad,.rc-tools,.stats,.modal,.start-grid",
          ),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.className || e.tagName),
      );
      assert.deepEqual(
        overflow,
        [],
        "desktop overflow " + width + ": " + overflow,
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollHeight <= innerHeight + 1,
        ),
      );
    }
    async function download(locator, file) {
      const event = p.waitForEvent("download");
      await locator.click();
      const d = await event;
      assert.match(d.suggestedFilename(), /\.xlsx$/);
      await d.saveAs(file);
      assert(statSync(file).size > 1500);
    }
    await p.goto(base);
    await p.getByRole("link", { name: "银行对账" }).click();
    await title("银行对账").waitFor();
    await p.locator(".sample").first().waitFor();
    assert.equal(new URL(p.url()).search, "?reconcile=1");
    await layout();
    await p.screenshot({ path: "reconcile-home-" + width + ".png" });
    for (const name of ["使用指南", "技术评测", "风险知识库"]) {
      await button(name).click();
      await p.getByRole("dialog").waitFor();
      await close();
    }
    assert(await button("开始对账").isDisabled());
    await p.getByLabel("日期窗口").fill("32");
    await p.locator(".sample").first().click();
    await p.getByRole("alert").filter({ hasText: "31" }).waitFor();
    await p.getByLabel("日期窗口").fill("3");
    const bank = "bank-" + width + ".xlsx",
      book = "book-" + width + ".xlsx";
    await download(p.getByRole("link", { name: "下载银行流水模板" }), bank);
    await download(p.getByRole("link", { name: "下载账面收付模板" }), book);
    const file = (s) => p.getByLabel(s, { exact: true });
    await file("银行流水").setInputFiles(book);
    await file("账面收付").setInputFiles(book);
    await button("开始对账").click();
    await p.getByRole("alert").filter({ hasText: "交易日期" }).waitFor();
    await file("银行流水").setInputFiles(bank);
    await button("开始对账").click();
    await title("银行流水 · 原行 2").waitFor();
    await button("核对范围").click();
    assert.equal(await p.locator(".rc-digest").count(), 2);
    await assertText(".modal", /13,400.50/);
    await assertText(".modal", /bank-[0-9]+.xlsx/);
    await layout();
    await close();
    await layout();
    await row("B0003").click();
    await assertText(".rc-signals", /银行减账面 -30.00/);
    assert(await button("不满足配对条件").isDisabled());
    await p.screenshot({ path: "reconcile-difference-" + width + ".png" });
    await filter("unmatched");
    assert.equal(await p.locator(".rc-row").count(), 1);
    await button("添加备注").click();
    await p.getByLabel("核查备注").fill("模拟手续费，待补回单");
    await button("保存备注").click();
    await filter("notes");
    await row("B0004").waitFor();
    assert(await button("批量复核 · 0").isDisabled());
    await filter("");
    await button("批量复核 · 1").click();
    await assertText(".rc-bulk", /B0006 \/ L0006/);
    assert(await button("确认本批").isDisabled());
    await p.getByLabel("复核依据").fill("核对模拟采购回单 HK-004");
    await button("确认本批").click();
    await row("B0002").click();
    await button("确认配对").click();
    await assertText(".modal", /记-001/);
    assert(await button("保存配对").isDisabled());
    await p.getByLabel("复核依据").fill("模拟回单 HK-001 与记-001 一致");
    await button("保存配对").click();
    await assertText(".stats", /2 组/);
    await button("查看 L0002").click();
    await title("账面收付 · 原行 2").waitFor();
    await button("撤销配对").click();
    await button("确认撤销").click();
    await assertText(".stats", /1 组/);
    await p.getByLabel("搜索原行").fill("记-003");
    await row("L0004").waitFor();
    assert.equal(await p.locator(".rc-row").count(), 1);
    await button("返回").click();
    await p.getByRole("dialog", { name: "返回上传页" }).waitFor();
    await button("取消").click();
    await download(button("导出底稿"), "reconcile-" + width + ".xlsx");
    await button("删除资料").click();
    await button("确认删除").click();
    await title("银行对账").waitFor();
    assert(await button("开始对账").isDisabled());
    await demo("同额多选与重复流水号");
    assert.deepEqual(
      await p
        .locator(".rc-candidate")
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label"))),
      ["对照 L0003", "对照 L0002"],
    );
    await p
      .locator(".rc-candidate")
      .first()
      .getByRole("button", { name: "确认配对" })
      .click();
    await p.getByLabel("复核依据").fill("已查验模拟合同 A");
    await button("保存配对").click();
    await row("B0003").click();
    assert(await button("已被占用").isDisabled());
    await row("B0004").click();
    await assertText(".rc-reason", /本侧 2 笔/);
    await button("账面收付").click();
    await row("L0004").click();
    await assertText(".rc-reason", /对侧 2 笔/);
    await button("返回").click();
    await button("确认返回").click();
    await demo("跨月、反向与分币差异");
    await assertText(".rc-signals", /相差 3 天/);
    assert(await button("确认配对").isEnabled());
    for (const [id, test] of [
      ["B0003", /方向相反/],
      ["B0004", /-0.01 元/],
      ["B0005", /超窗/],
    ]) {
      await row(id).click();
      await assertText(".rc-signals", test);
      assert(await button("不满足配对条件").isDisabled());
    }
    await button("返回").click();
    await p.getByLabel("日期窗口").fill("2");
    await demo("跨月、反向与分币差异");
    await assertText(".rc-signals", /超窗/);
    assert(await button("不满足配对条件").isDisabled());
    await layout();
    assert.deepEqual(errors, []);
    await p.close();
    console.log("reconciliation verified", width);
  }
} finally {
  await browser.close();
}
