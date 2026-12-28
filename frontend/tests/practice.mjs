import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
  base,
  browserOptions,
  desktopPage,
  traffic,
  apiGet,
} from "./setup.mjs";

const before = traffic.count;
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  p.setDefaultTimeout(9000);
  const active = p.locator(".try-active");
  const errors = [],
    sent = [];
  const marker = "exercise-local";
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("filechooser", () => errors.push("unexpected file chooser"));
  p.on("request", (r) => {
    const url = new URL(r.url());
    if (!url.protocol.startsWith("http")) return;
    if (
      url.origin !== base ||
      url.pathname.startsWith("/api/assistant/") ||
      url.pathname.endsWith("/upload") ||
      r.url().includes(marker) ||
      r.postDataBuffer()?.includes(marker)
    )
      sent.push(url.pathname);
  });
  p.on("response", (r) => {
    if (r.status() >= 400)
      errors.push(new URL(r.url()).pathname + " " + r.status());
  });
  const b = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => b(name).click();
  const focus = p.locator(".try-active .try-target:focus");
  const locate = async (text) => {
    await click("定位操作");
    await focus.waitFor();
    if (text) assert.match(await focus.innerText(), text);
  };
  const current = async (practice = false) =>
    (
      await apiGet(
        p,
        base + "/api/carbon/current" + (practice ? "?practice=1" : ""),
      )
    ).json();
  const exit = async () => {
    await click("退出体验");
    await click("结束并返回");
    await active.waitFor({ state: "hidden" });
  };
  const layout = async (name) => {
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html, .try-start, .try-line, .try-picker, .try-nav, .try-progress, .try-hint, .try-active .workspace",
          ),
        ]
          .filter(
            (x) =>
              x.offsetWidth &&
              (x.scrollWidth > x.clientWidth + 2 ||
                x.getBoundingClientRect().right > innerWidth + 1),
          )
          .map((x) => x.className || x.tagName),
      ),
      [],
    );
    await p.screenshot({ path: "practice-" + name + ".png" });
  };
  const exportBook = async (area) => {
    await click("下一步");
    await locate(/导出底稿/);
    const pending = p.waitForEvent("download");
    await p.keyboard.press("Enter");
    const file = await pending;
    assert.match(file.suggestedFilename(), /^模拟练习_.*\.xlsx$/);
    await file.saveAs("practice-" + area + ".xlsx");
    execFileSync(python, [
      "-c",
      `import sys, openpyxl
area=sys.argv[1]
book=openpyxl.load_workbook("practice-"+area+".xlsx",read_only=True,data_only=True)
def cells(sheet):
    return "\\n".join(str(x) for row in sheet.values for x in row if x is not None)
assert "模拟练习" in cells(book.worksheets[0]),book.sheetnames
text="\\n".join(map(cells,book))
needle={"carbon":"CAR-10-R","payment":"练习核对履约依据","journal":"J0002","bank":"HK-002"}[area]
assert needle in text,needle
assert "exercise-local" not in text
book.close()`,
      area,
    ]);
    console.log(area, "evidence, guidance and marked workbook OK");
  };
  await p.goto(base, { waitUntil: "networkidle" });
  await layout("home");
  const q = p.getByLabel("想查什么", { exact: true });
  await q.fill("没有资料怎么开始");
  // cmdk test/keybind.test.ts @ dd2250e, adapted to a native dialog
  // and IME guard. MIT, Paco Coursey. See shared/practice/license.ts.
  const initial = traffic.count;
  await q.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  const pick = p.getByRole("dialog", { name: "想体验哪项核查？" });
  assert.ok(!(await pick.isVisible()));
  await q.press("Enter");
  await pick.getByText(/暂时没找到/).waitFor();
  const revise = pick.getByLabel("修改体验问题");
  await revise.fill("银行流水和总账");
  assert.equal(await pick.locator(".try-options button").count(), 2);
  await layout("choice");
  await pick.getByRole("button", { name: "合同付款", exact: true }).click();
  assert.equal(await pick.locator(".try-options button").count(), 3);
  await p.keyboard.press("Escape");
  assert.equal(traffic.count, initial);
  assert.equal(await q.evaluate((x) => x === document.activeElement), true);
  await q.fill("123456789012");
  assert.equal(await q.inputValue(), "");
  await q.fill("想看看电费单和碳排放差多少 " + marker);
  await q.press("Enter");
  await revise.press("ArrowDown");
  assert.match(await p.locator(":focus").innerText(), /用电量能算/);
  await p.keyboard.press("Enter");
  await active.locator(".paper canvas[width]:visible").first().waitFor();
  assert.equal(await current(), null);
  const c = await current(true);
  assert.ok(c.practice && !c.cloud && c.demo === 1);
  assert.match(await active.innerText(), /5,366 − 4,850 = 516/);
  await layout("carbon");
  await click("练习提示");
  await p
    .getByRole("dialog", { name: "练习提示" })
    .getByText(/516 吨/)
    .waitFor();
  await p.keyboard.press("Escape");
  await locate(/报告电力排放差异/);
  await p.keyboard.press("Enter");
  await active.locator("#CAR-10-R").waitFor();
  await click("下一步");
  await locate(/审迹助手/);
  await p.keyboard.press("Enter");
  const assistant = p.getByRole("dialog", { name: "审迹助手" });
  await assistant.waitFor();
  assert.doesNotMatch(await assistant.innerText(), /DeepSeek/);
  await assistant.getByLabel("给审迹助手的反馈").fill("这个结果要改正");
  await click("获取建议");
  const draft = assistant.getByLabel("建议备注");
  assert.match(await draft.inputValue(), /516 tCO2e/);
  assert.equal((await current(true)).log.length, 0);
  const note = (await draft.inputValue()) + " 请复查模拟资料。";
  await draft.fill(note);
  await layout("review");
  await click("确认保存意见");
  await assistant.getByRole("status").waitFor();
  assert.equal((await current(true)).reviews["CAR-10-R"].opinion, note);
  const undo = p.waitForResponse(base + "/api/carbon/opinion?practice=1");
  await click("撤销");
  assert.equal((await (await undo).json()).reviews["CAR-10-R"], undefined);
  await p.keyboard.press("Escape");
  await assistant.waitFor({ state: "hidden" });
  await exportBook("carbon");
  await click("退出体验");
  await click("继续练习");
  await exit();
  assert.equal(await current(true), null);
  assert.equal(await q.inputValue(), "");

  // An existing non-practice session plus an unsubmitted new local selection.
  const projectLoaded = p.waitForResponse(base + "/api/carbon/demo/0");
  await p.locator(".sample").first().click();
  const project = await (await projectLoaded).json();
  // Hold the real resume GET until after the file is selected. A slow
  // response must preserve a locally chosen file as well as the prior case.
  const gate = Promise.withResolvers();
  const slow = async (route) => {
    await gate.promise;
    await route.continue();
  };
  await p.route("**/api/carbon/current", slow);
  const pending = p.waitForRequest(base + "/api/carbon/current");
  await p.reload({ waitUntil: "domcontentloaded" });
  await pending;
  await p
    .locator(".drop input")
    .first()
    .setInputFiles({
      name: marker + ".pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(marker),
    });
  gate.resolve();
  await p.getByText(/继续上次核查/).waitFor();
  await p.unroute("**/api/carbon/current", slow);
  assert.match(
    await p.locator(".drop").first().innerText(),
    /exercise-local.pdf/,
  );
  await click("算用电排放");
  await active.locator(".paper canvas[width]:visible").first().waitFor();
  assert.notEqual((await current(true)).id, project.id);
  await exit();
  assert.deepEqual(await current(), project);
  assert.match(
    await p.locator(".drop").first().innerText(),
    /exercise-local.pdf/,
  );
  await p.setViewportSize({ width: 1920, height: 1080 });
  await layout("preserved");
  await click("查多付款");
  await active.locator(".paper canvas[width]:visible").first().waitFor();
  await locate(/累计超额付款/);
  await p.keyboard.press("Enter");
  await active
    .getByRole("button", { name: /关联流水/ })
    .first()
    .click();
  assert.match(await active.innerText(), /80,000/);
  await click("下一步");
  await locate();
  await focus.fill("练习核对履约依据");
  await layout("payment");
  await exportBook("payment");
  await exit();
  // A failed configuration GET has no side effects. User explicitly retries.
  // Keep the outage until observed. Development mode can mount effects twice.
  const outage = (route) => route.abort();
  await p.route("**/api/journal/info", outage);
  await click("找不平凭证");
  await active.getByText(/无法加载凭证核查配置/).waitFor();
  await p.unroute("**/api/journal/info", outage);
  await click("重新加载配置");
  await active.locator(".jr-row").first().waitFor();
  await locate(/J0002/);
  await p.keyboard.press("Enter");
  assert.match(await active.innerText(), /差额 -200\.00/);
  await click("下一步");
  await locate(/审迹助手/);
  await layout("journal");
  await exportBook("journal");
  await exit();
  await click("核对银行差额");
  await active.locator(".rc-row").first().waitFor();
  await locate(/HK-002/);
  await p.keyboard.press("Enter");
  await active
    .getByText(/3,190\.00/)
    .first()
    .waitFor();
  await click("下一步");
  await locate(/审迹助手/);
  await layout("bank");
  await exportBook("bank");
  await exit();
  assert.deepEqual(await current(), project);
  assert.match(
    await p.locator(".drop").first().innerText(),
    /exercise-local.pdf/,
  );
  await click("删除资料");
  await click("确认删除");
  assert.deepEqual(sent, []);
  assert.deepEqual(errors, []);
  console.log("Practice PASS · API", traffic.count - before);
} finally {
  await browser.close();
}
