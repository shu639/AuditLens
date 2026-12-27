import { base, browserOptions, desktopPage } from "./setup.mjs";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

function fixture(action) {
  const root = new URL("../../", import.meta.url);
  const python =
    process.platform === "win32"
      ? ".venv/Scripts/python.exe"
      : ".venv/bin/python";
  execFileSync(
    fileURLToPath(new URL(python, root)),
    [
      fileURLToPath(new URL("backend/benchmarks/reconcile_eval.py", root)),
      action,
    ],
    { stdio: "inherit" },
  );
}
fixture("generate");
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  p.setDefaultTimeout(120000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.goto(base);
  await p.getByRole("link", { name: "银行对账" }).click();
  await p
    .getByLabel("银行流水", { exact: true })
    .setInputFiles("dense-bank.xlsx");
  await p
    .getByLabel("账面收付", { exact: true })
    .setInputFiles("dense-book.xlsx");
  console.time("check through first render");
  await button("开始对账").click();
  await button("批量复核 · 4999").waitFor();
  console.timeEnd("check through first render");
  assert.equal(await p.locator(".rc-row").count(), 30);
  assert.equal(await p.locator(".rc-candidate").count(), 6);
  await button("查看全部候选").click();
  await p.getByLabel("搜索全部候选").fill("L5001");
  await button("查看 L5001").click();
  await p.getByRole("heading", { name: "账面收付 · 原行 5001" }).waitFor();
  await button("银行流水").click();
  await button("添加备注").click();
  await p.getByLabel("核查备注").fill("无流水号，留待查验");
  await button("保存备注").click();
  await button("批量复核 · 4999").click();
  assert.equal(await p.locator(".rc-bulk tbody tr").count(), 50);
  await p.getByRole("dialog").getByRole("button", { name: "下一页" }).click();
  assert.match(
    await p.locator(".rc-bulk tbody tr").first().innerText(),
    /B0053/,
  );
  await p.getByLabel("复核依据").fill("模拟清单逐号核验");
  await button("确认本批").click();
  await p.getByText("4999 组", { exact: true }).waitFor();
  const event = p.waitForEvent("download");
  console.time("export through download");
  await button("导出底稿").click();
  await (await event).saveAs("dense-report.xlsx");
  console.timeEnd("export through download");
  // Combine the first and last ledger rows. The latter is far outside
  // the bounded recommendation pool and already has a one-to-one proposal.
  await button("删除资料").click();
  await button("确认删除").click();
  await p
    .getByLabel("银行流水", { exact: true })
    .setInputFiles("dense-combined.xlsx");
  await p
    .getByLabel("账面收付", { exact: true })
    .setInputFiles("dense-book.xlsx");
  await button("开始对账").click();
  await button("批量复核 · 4999").waitFor();
  console.time("search 5,000 eligible rows through render");
  await button("查找拆合").click();
  await button("推荐组合 · 10").waitFor();
  console.timeEnd("search 5,000 eligible rows through render");
  assert.match(await p.getByRole("dialog").innerText(), /仅搜索前 60 笔/);
  await button("手选原行 · 5000").click();
  await p.getByLabel("选择 L0002").check();
  await p.getByLabel("搜索可分配原行").fill("L5001");
  await p.getByLabel("选择 L5001").check();
  await button("复核所选").click();
  await p.getByLabel("复核依据").fill("模拟首尾两笔合计核验");
  await button("保存配对").click();
  await button("批量复核 · 4998").click();
  await p.getByLabel("复核依据").fill("模拟逐行核实剩余项目");
  await button("确认本批").click();
  await p.getByText("4999 组", { exact: true }).waitFor();
  await p.getByLabel("筛选对账状态").selectOption("pending");
  assert.equal(await p.locator(".rc-row").count(), 1);
  assert.match(await p.locator(".rc-row").innerText(), /B5001/);
  assert(await button("已被占用").first().isDisabled());
  const second = p.waitForEvent("download");
  await button("导出底稿").click();
  await (await second).saveAs("dense-split.xlsx");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
fixture("check");
