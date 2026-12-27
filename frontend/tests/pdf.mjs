import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  base,
  browserOptions,
  desktopPage,
  waitForFirstPage,
} from "./setup.mjs";

const browser = await chromium.launch(browserOptions);
try {
  for (const width of [1280, 1920]) {
    const p = await desktopPage(browser, {
      viewport: { width, height: width === 1280 ? 720 : 1080 },
    });
    p.setDefaultTimeout(14000);
    const failures = [];
    p.on("pageerror", (e) => failures.push(e.message));
    p.on("console", (e) => {
      if (e.text().includes("预览资源未能正常释放")) failures.push(e.text());
    });
    const workers = () =>
      p.workers().filter((w) => w.url().endsWith("/pdf.worker.min.mjs"));
    const button = (name) => p.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const original = base + "/api/carbon/original?*";
    const canvas = p.locator(".paper canvas[width]:visible");
    const remove = async () => {
      await click("删除资料");
      await click("确认删除");
      await p.locator(".drop").first().waitFor();
    };
    const example = () => p.getByText("排放数据差异", { exact: true }).click();

    await p.goto(base, { waitUntil: "networkidle" });
    // Delay the real request at the browser before any bytes arrive. The
    // consumer must release the request even when the server has not replied.
    for (const action of ["台账", "指标表", "删除资料"]) {
      const gate = Promise.withResolvers();
      await p.route(
        original,
        async (route) => {
          await gate.promise;
          await route.continue();
        },
        { times: 1 },
      );
      const started = p.waitForRequest(original);
      if (action === "台账") await example();
      else await click("报告原文");
      const pending = await started;
      const canceled = p.waitForEvent("requestfailed", {
        predicate: (r) => r === pending,
      });
      try {
        assert.equal(workers().length, 0);
        if (action === "删除资料") await remove();
        else await click(action);
      } finally {
        gate.resolve();
      }
      assert.match((await canceled).failure()?.errorText ?? "", /ABORTED/);
      assert.equal(await canvas.count(), 0);
    }

    // Loading errors unrelated to teardown must remain visible to the user.
    for (const response of [
      { status: 404, body: "expired" },
      { status: 200, contentType: "text/html", body: "not a report" },
      { status: 200, contentType: "application/pdf", body: "invalid document" },
    ]) {
      await p.route(original, (r) => r.fulfill(response), { times: 1 });
      if (response.status === 404) await example();
      else await click("报告原文");
      await p
        .locator(".paper")
        .getByRole("alert")
        .filter({ hasText: "预览失败" })
        .waitFor();
      assert(await p.getByRole("link", { name: "下载原件" }).isVisible());
      await click("台账");
      await p.locator(".ledger tbody tr").first().waitFor();
    }
    await click("报告原文");
    await canvas.waitFor();
    const jump = p.getByLabel("跳转到页");
    await jump.fill("2");
    await jump.press("Enter");
    await click("放大");
    await click("125%");
    await click("上一页");
    await waitForFirstPage(p);
    assert.equal(await jump.inputValue(), "1");
    await canvas.waitFor();
    await p.screenshot({ path: "pdf-reopened-" + width + ".png" });
    assert.equal(workers().length, 1);
    const worker = workers()[0];
    const released = worker.waitForEvent("close", { timeout: 10000 });
    await remove();
    await released;
    assert.equal(workers().length, 0);
    assert.deepEqual(failures, []);
    await p.close();
    console.log("PDF preview cancellation and recovery", width);
  }
} finally {
  await browser.close();
}
