import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { base, browserOptions, desktopPage } from "./setup.mjs";

const browser = await chromium.launch(browserOptions);
try {
  for (const width of [1280, 1920]) {
    const p = await desktopPage(browser, {
      viewport: { width, height: width === 1280 ? 720 : 1080 },
    });
    p.setDefaultTimeout(10000);
    const errors = [],
      outgoing = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (
        r.url().startsWith("http") &&
        (new URL(r.url()).origin !== base ||
          r.url().includes("/assistant/propose"))
      )
        outgoing.push(r.method());
    });
    const dialog = p.getByRole("dialog", { name: "审迹助手" });
    const b = (name) => p.getByRole("button", { name, exact: true });
    const talk = async () => {
      await b("审迹助手").click();
      await dialog.waitFor();
    };
    const close = async () => {
      await p.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    };
    const feedback = p.getByLabel("给审迹助手的反馈");
    const draft = p.getByLabel("建议备注");
    const ask = async (q) => {
      await feedback.fill(q);
      await b("获取建议").click();
    };
    const row = (id) => p.locator(".rc-row").filter({ hasText: id });
    const locate = async (id) => {
      await row(id).click();
      await talk();
    };
    async function layout() {
      assert.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              "html,nav,.heading,.split,.assist,.assist-main,.assist-feed,.assist-body,.assist-ask,.assist-event,.assist-box, .rc-tools, .rc-row,.rc-source",
            ),
          ]
            .filter((e) => e.scrollWidth > e.clientWidth + 2)
            .map((e) => e.className || e.tagName),
        ),
        [],
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollHeight <= innerHeight + 1,
        ),
      );
    }
    await p.goto(base);
    await p.getByRole("link", { name: "银行对账" }).click();
    await p.getByText("同号差额与双向未达", { exact: true }).click();
    await locate("B0003");
    await layout();
    await p.screenshot({ path: "assist-start-" + width + ".png" });
    await b("为什么是这个结果？").click();
    assert.match(await dialog.innerText(), /银行减账面 -30.00/);
    assert.equal(await draft.count(), 0);
    await feedback.fill("sk-" + "x".repeat(24));
    assert.equal(await feedback.inputValue(), "");
    await p.getByRole("alert").filter({ hasText: "已拦截" }).waitFor();
    await ask("直接修改金额");
    assert.equal(await draft.count(), 0);
    await ask("这一版不好看");
    assert.match(await dialog.innerText(), /证据栏 57%/);
    assert.equal(
      await p.locator(".rc-results").getAttribute("data-density"),
      "normal",
    );
    await b("确认应用视图").click();
    assert.equal(
      await p.locator(".rc-results").getAttribute("data-density"),
      "reading",
    );
    await layout();
    await b("撤销").click();
    assert.equal(
      await p.locator(".rc-results").getAttribute("data-density"),
      "normal",
    );
    await ask("扩大右侧证据栏");
    await b("确认应用视图").click();
    await close();
    assert.equal(
      await p.getByRole("separator").getAttribute("aria-valuenow"),
      "37",
    );
    await layout();
    await talk();
    await b("协作记录 · 3").click();
    await b("撤销操作 3").click();
    await b("返回对话").click();
    await ask("这个结果要改正");
    await draft.waitFor();
    assert.match(await draft.inputValue(), /B0003.*L0003.*-30.00/);
    assert.doesNotMatch(await row("B0003").innerText(), /有备注/);
    await b("放弃建议").click();
    await ask("帮我把手续费也加上");
    assert.match(await draft.inputValue(), /手续费/);
    await ask("再短一点");
    assert.match(await draft.inputValue(), /手续费/);
    const approved = (await draft.inputValue()) + " 试算复核";
    await draft.fill(approved);
    await layout();
    await p.screenshot({ path: "assist-preview-" + width + ".png" });
    await b("确认保存备注").click();
    await row("B0003").filter({ hasText: "有备注" }).waitFor();
    await b("撤销").click();
    assert.doesNotMatch(await row("B0003").innerText(), /有备注/);
    await ask("更正这笔的备注");
    await draft.fill(approved);
    await b("确认保存备注").click();
    await b("协作记录 · 7").click();
    await layout();
    const download = p.waitForEvent("download");
    await b("下载协作记录").click();
    const trace = JSON.parse(
      readFileSync(await (await download).path(), "utf8"),
    );
    assert.equal(trace.events.length, 7);
    assert.equal(trace.events[6].after, approved);
    assert.deepEqual(trace.events[6].refs, ["B0003", "L0003"]);
    assert.equal(trace.events[5].undoOf, 5);
    assert(!JSON.stringify(trace).includes("这个结果要改正"));
    assert(!JSON.stringify(trace).includes("模拟物流乙"));
    await close();
    const book = p.waitForEvent("download");
    await b("导出底稿").click();
    const file = "assist-bank-" + width + ".xlsx";
    await (await book).saveAs(file);
    const python = fileURLToPath(
      new URL(
        process.platform === "win32"
          ? "../../.venv/Scripts/python.exe"
          : "../../.venv/bin/python",
        import.meta.url,
      ),
    );
    execFileSync(python, [
      "-c",
      `import sys,openpyxl
ws=openpyxl.load_workbook(sys.argv[1],read_only=True,data_only=True)
rows=[tuple(row) for row in ws['银行流水'].values]
hits=[r for r in rows if sys.argv[2] in r]
assert len(hits)==1 and 'B0003' in hits[0]
assert ws['配对明细'].max_row==1
assert len(ws.sheetnames)==6`,
      file,
      approved,
    ]);
    await b("编辑备注").click();
    await p.getByLabel("核查备注").fill("已由人工修改");
    await b("保存备注").click();
    await talk();
    await b("协作记录 · 7").click();
    assert(await b("撤销操作 7").isDisabled());
    await b("返回对话").click();
    await ask("补充回单");
    assert((await draft.inputValue()).startsWith("已由人工修改"));
    await b("定位 L0003").click();
    await p.getByRole("heading", { name: "账面收付 · 原行 3" }).waitFor();
    assert.equal(await dialog.count(), 0);
    await b("银行流水").click();
    await locate("B0004");
    assert.match(await dialog.innerText(), /未找到合格的单笔/);
    await b("DeepSeek").click();
    await dialog.getByText(/隐藏输入 DeepSeek|每次发送前均需确认/).waitFor();
    await layout();
    await close();
    await b("返回").click();
    await b("确认返回").click();
    await p.getByText("同额多选与重复流水号", { exact: true }).click();
    await locate("B0002");
    assert.match(await dialog.innerText(), /同额多选/);
    await b("协作记录 · 0").waitFor();
    assert.equal(await dialog.locator(".assist-cite").count(), 3);
    await close();
    assert.deepEqual(errors, []);
    assert.deepEqual(outgoing, []);
    await p.close();
    console.log("Assistant offline verified", width);
  }
} finally {
  await browser.close();
}
