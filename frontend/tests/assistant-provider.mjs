import { chromium } from "playwright";
import assert from "node:assert/strict";
import { base, browserOptions, desktopPage } from "./setup.mjs";

assert.equal(
  process.env.AUDIT_TEST_FIXTURE,
  "offline",
  "Run through python -m backend.benchmarks.assistant_eval only",
);
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch(browserOptions);
try {
  const page = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  page.setDefaultTimeout(9000);
  const posts = [],
    unexpected = [],
    errors = [];
  page.on("request", (r) => {
    if (r.url().startsWith("http") && new URL(r.url()).origin !== base)
      unexpected.push(r.method());
    if (r.url() === base + "/api/assistant/propose")
      posts.push(r.postDataJSON());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  const b = (name) => page.getByRole("button", { name, exact: true });
  const d = page.getByRole("dialog", { name: "审迹助手" });
  await page.goto(base);
  await page.getByRole("link", { name: "银行对账" }).click();
  await page.getByText("同号差额与双向未达", { exact: true }).click();
  await page.locator(".rc-row").filter({ hasText: "B0003" }).click();
  await b("审迹助手").click();
  await b("DeepSeek").click();
  await d.getByText("每次发送前均需确认").waitFor();
  const input = page.getByLabel("给审迹助手的反馈");
  const share = page.getByLabel("附上所列原行索引和线索类型");
  const agree = page.getByLabel("同意本次将以上内容发送至 DeepSeek");
  const send = b("确认发送一次");
  async function preview(q, include) {
    await input.fill(q);
    await b("预览发送").click();
    assert(!(await share.isChecked()));
    assert(!(await agree.isChecked()));
    assert(await send.isDisabled());
    await agree.check();
    if (include) {
      await share.check();
      assert(await send.isDisabled());
      await agree.check();
    }
  }
  await preview("取消这次请求", true);
  await b("取消发送").click();
  assert.equal(posts.length, 0);
  await preview("把右边做得好读些", false);
  await send.click();
  await b("确认应用视图").waitFor();
  assert.deepEqual(posts[0].context, {
    workspace: "bank",
    question: "把右边做得好读些",
    refs: [],
  });
  assert.equal(
    await page.locator(".rc-results").getAttribute("data-density"),
    "normal",
  );
  await b("放弃建议").click();
  const text = "这两张金额不一样，银行是否另外收取了费用？";
  await preview(text, true);
  await page.screenshot({ path: "assist-consent.png" });
  await send.click();
  const draft = page.getByLabel("建议备注");
  assert.match(await draft.inputValue(), /手续费/);
  assert.match(await draft.inputValue(), /-30.00/);
  assert.deepEqual(posts[1].context, {
    workspace: "bank",
    question: text,
    refs: ["B0003", "L0003"],
    signal: "conflict",
    previous: "reading",
  });
  assert.equal(posts[1].consent, true);
  assert.deepEqual(Object.keys(posts[1]).sort(), [
    "consent",
    "context",
    "request_id",
  ]);
  assert(
    !JSON.stringify(posts.map((x) => x.context)).match(
      /模拟物流乙|记-002|HK-002|3160|3190|\.xlsx/,
    ),
  );
  await b("确认保存备注").click();
  await b("撤销").click();
  for (const [q, issue] of [
    ["模拟错误引用", /未收到可核实/],
    ["模拟余额不足", /余额不足/],
  ]) {
    await preview(q, true);
    await send.click();
    await page.getByRole("alert").filter({ hasText: issue }).waitFor();
    assert(!(await d.innerText()).includes("DO_NOT_DISPLAY_FIXTURE"));
    assert.equal(await draft.count(), 0);
  }
  await preview("模拟中止", true);
  await Promise.all([
    page.waitForRequest((r) => r.url() === base + "/api/assistant/propose"),
    send.click(),
  ]);
  await b("停止等待").click();
  await d.getByText(/已停止等待/).waitFor();
  await b("本机建议").click();
  await input.fill("只想知道为什么");
  await b("获取建议").click();
  await page.waitForTimeout(1150);
  assert.equal(await draft.count(), 0);
  assert.equal(posts.length, 5);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  assert(
    await page.evaluate(
      () => localStorage.length === 0 && sessionStorage.length === 0,
    ),
  );
  console.log(
    "Verified explicit consent, field restriction, provider selection, refusal, cancellation and offline recovery",
  );
} finally {
  await browser.close();
}
