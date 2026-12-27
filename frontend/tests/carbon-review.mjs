import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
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
const root = fileURLToPath(new URL("../../", import.meta.url));
execFileSync(python, [
  "-c",
  `import sys
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from backend.benchmarks.campus import generate
for name,value in generate().items():
    if "v1" in name: Path(name).write_bytes(value)
`,
  root,
]);
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  const errors = [],
    outgoing = [],
    remote = [];
  p.setDefaultTimeout(13000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().startsWith("http") && new URL(r.url()).origin !== base)
      outgoing.push(r.url());
  });
  const b = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => b(name).click();
  const dialog = p.getByRole("dialog", { name: "审迹助手" });
  const feedback = p.getByLabel("给审迹助手的反馈");
  const draft = p.getByLabel("建议备注");
  const ask = async (q) => {
    await feedback.fill(q);
    await dialog.getByRole("button", { name: /^(获取建议|预览发送)$/ }).click();
  };
  const open = async (id) => {
    await p.locator(id).getByRole("button", { name: "审迹助手" }).click();
    await dialog.waitFor();
  };
  const close = async () => {
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  const clear = async () => {
    await click("删除资料");
    await click("确认删除");
    await p.locator(".drop").first().waitFor();
  };
  const state = async () =>
    (await apiGet(p, base + "/api/carbon/current")).json();
  const save = async (label = "确认保存意见", status = 200) => {
    const done = p.waitForResponse(base + "/api/carbon/opinion");
    await click(label);
    const res = await done;
    assert.equal(res.status(), status);
    const c = await res.json();
    if (status === 200) await dialog.getByRole("status").waitFor();
    else await dialog.getByRole("alert").waitFor();
    return c;
  };
  const layout = async (width, name) => {
    await p.setViewportSize({ width, height: width === 1280 ? 720 : 1080 });
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,nav,.split,.assist,.assist-body,.assist-feed,.assist-box,.carbon-review-actions,.month-detail,.carbon-check-tabs",
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => x.className || x.tagName),
      ),
      [],
    );
    await p.screenshot({
      path: "carbon-assist-" + name + "-" + width + ".png",
    });
  };
  await p.goto(base, { waitUntil: "networkidle" });
  const loaded = p.waitForResponse(base + "/api/carbon/demo/1");
  await p.getByText("排放数据差异", { exact: true }).click();
  const initial = await (await loaded).json();
  await p.locator(".finding").first().click();
  await open("#CAR-10-R");
  assert.match(await dialog.innerText(), /516 tCO2e/);
  const ref = initial.reviewTargets["CAR-10-R"].refs[0];
  await click("定位 E" + String(ref + 1).padStart(5, "0"));
  await p
    .locator(".evidence .quote")
    .filter({ hasText: initial.chunks[ref].text })
    .waitFor();
  await p.locator(".paper canvas:visible").waitFor();
  assert.equal(
    await p.getByLabel("跳转到页").inputValue(),
    String(initial.chunks[ref].page),
  );
  await open("#CAR-10-L");
  await click("定位 T0002");
  await p.locator(".month-original").waitFor();
  assert.match(
    await p.locator(".ledger tbody tr").first().innerText(),
    /2025-01/,
  );
  await open("#CAR-10-L");
  await ask("这个差异怎么算？");
  assert.match(await dialog.innerText(), /逐月用电量/);
  assert.equal(await draft.count(), 0);
  await ask("这个结果要改正");
  const original = await draft.inputValue();
  assert.match(original, /516 tCO2e/);
  assert.equal((await state()).log.length, 0);
  await click("放弃建议");
  assert.equal((await state()).log.length, 0);
  await ask("请列出补证材料");
  await layout(1280, "evidence");
  const valid = await draft.inputValue();
  await draft.fill(valid.replace("516 tCO2e", "517 tCO2e"));
  await save("确认保存意见", 422);
  assert.match(await dialog.innerText(), /数值、单位/);
  const approved = valid + "\n请核对模拟结算清单。";
  await draft.fill(approved);
  const changed = await save();
  assert.equal(changed.reviews["CAR-10-L"].opinion, approved);
  assert.equal(changed.reviews["CAR-10-L"].status, "待补证");
  assert.deepEqual(changed.result, initial.result);
  assert.deepEqual(changed.hashes, initial.hashes);
  assert.deepEqual(changed.plan, initial.plan);
  assert.equal(changed.log[0].collaboration.evidence.length, 13);
  assert.equal((await save("撤销")).reviews["CAR-10-L"], undefined);
  await ask("这一版不好看");
  await click("确认应用视图");
  await p.locator('.workspace[data-density="reading"]').waitFor();
  await click("撤销");
  await close();
  await open("#CAR-10-R");
  await ask("这个因子为什么不能用？");
  assert.match(await draft.inputValue(), /因子原始文件/);
  await layout(1920, "factor");
  // A different reviewer updates this live case in between preview and confirmation.
  const manual = await p.evaluate(async (id) => {
    const r = await fetch("/api/carbon/review", {
      method: "POST",
      headers: {
        "X-Case": id,
        "X-Audit": "1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: "CAR-10-R",
        status: "整改中",
        owner: "模拟复核岗",
        opinion: "以手工复核为准",
      }),
    });
    return r.status;
  }, initial.id);
  assert.equal(manual, 200);
  await save("确认保存意见", 409);
  assert.equal((await state()).reviews["CAR-10-R"].opinion, "以手工复核为准");
  await close();
  await p.reload({ waitUntil: "networkidle" });
  await p.getByText(/继续上次核查/).click();
  await p.locator(".finding").first().click();
  await open("#CAR-10-R");
  await ask("帮我起草更正意见");
  assert((await draft.inputValue()).startsWith("以手工复核为准"));
  await click("放弃建议");
  await p.route("**/api/assistant/status", (r) =>
    r.fulfill({
      json: { local: true, configured: true, model: "deepseek-flash" },
    }),
  );
  await p.route("**/api/assistant/propose", (r) => {
    const body = r.request().postDataJSON();
    remote.push(body);
    return r.fulfill({
      json: {
        action: "proof",
        refs: remote.length === 1 ? ["T0003"] : body.context.refs,
        model: "deepseek-flash",
        tokens: 28,
      },
    });
  });
  await click("DeepSeek");
  await dialog.getByText("每次发送前均需确认").waitFor();
  for (const n of [1, 2]) {
    await ask("请给一个补证建议");
    assert.equal(remote.length, n - 1);
    assert(await b("确认发送一次").isDisabled());
    await dialog.getByLabel(/附上所列证据/).check();
    await dialog.getByLabel(/同意本次/).check();
    await click("确认发送一次");
    if (n === 1) {
      await dialog.getByRole("alert").waitFor();
      assert.equal(await draft.count(), 0);
    } else await draft.waitFor();
  }
  assert.equal(remote.length, 2);
  assert.deepEqual(remote[1].context, {
    workspace: "carbon",
    question: "请给一个补证建议",
    refs: initial.reviewTargets["CAR-10-R"].refs.map(
      (i) => "E" + String(i + 1).padStart(5, "0"),
    ),
    signal: "disclosure",
    previous: "correct",
  });
  assert(!JSON.stringify(remote).includes("手工复核"));
  const fromMock = await save();
  assert.equal(fromMock.reviews["CAR-10-R"].status, "整改中");
  assert.equal(fromMock.reviews["CAR-10-R"].owner, "模拟复核岗");
  assert.equal(fromMock.log.at(-1).collaboration.source, "deepseek-flash");
  await close();
  await p.locator(".steps button").nth(2).click();
  await b("下载十四表底稿").waitFor();
  await p.locator(".steps button").nth(3).click();
  const reverted = p.waitForResponse(base + "/api/carbon/opinion");
  await click("撤销意见 #4");
  const restored = await (await reverted).json();
  assert.equal(restored.reviews["CAR-10-R"].opinion, "以手工复核为准");
  const file = p.waitForEvent("download");
  await click("导出底稿");
  await (await file).saveAs("carbon-opinion.xlsx");
  execFileSync(python, [
    "-c",
    `import openpyxl
b=openpyxl.load_workbook("carbon-opinion.xlsx")
entries=b["13 协作追溯"]
refs=b["14 协作依据"]
assert entries.max_row==6 and refs.max_row==6
assert entries["E6"].value=="撤销 #4" and entries["I6"].value=="以手工复核为准"
assert "原行 2" in refs["E3"].value and "P2" in refs["E3"].value
assert "请给一个补证建议" not in str(list(entries.values))
`,
  ]);
  await clear();
  await p
    .getByLabel("ESG / 碳排放报告", { exact: true })
    .setInputFiles("campus-v1.pdf");
  await p
    .getByLabel("能耗与产量台账", { exact: true })
    .setInputFiles("campus-values-v1.xlsx");
  await click("开始智能审计");
  await p.locator(".editor input[type=checkbox]").first().check();
  await click("确认并执行核查");
  await p.locator(".month-summary").first().click();
  await open(".month-detail");
  assert.equal(await dialog.locator(".assist-cite").count(), 0);
  await ask("这个月要补什么材料");
  assert.match(await draft.inputValue(), /2025-12 缺少月度记录/);
  await layout(1280, "missing");
  const missing = await save();
  assert.deepEqual(missing.log[0].collaboration.evidence, []);
  assert.equal(missing.result.coverage.pending, 1);
  assert.equal(missing.result.coverage.months[11].row, null);
  await close();
  await clear();
  assert.deepEqual(outgoing, []);
  assert.deepEqual(errors, []);
  console.log(
    "Carbon review PASS · original report, ledger, evidence gap, consent, stale edits, undo, export · API " +
      (traffic.count - before),
  );
} finally {
  await browser.close();
}
