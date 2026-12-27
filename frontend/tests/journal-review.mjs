import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";
const before = traffic.count;
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const run = (code) => execFileSync(python, ["-c", code]);
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  p.setDefaultTimeout(14000);
  const errors = [],
    external = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().startsWith("http") && new URL(r.url()).origin !== base)
      external.push(r.url());
  });
  const dialog = p.getByRole("dialog", { name: "审迹助手" });
  const b = (name) =>
    p.getByRole("button", { name, exact: typeof name === "string" });
  const click = (name) => b(name).click();
  const ask = async (text) => {
    await dialog.getByLabel("给审迹助手的反馈").fill(text);
    await dialog.getByRole("button", { name: /^(预览发送|获取建议)$/ }).click();
  };
  const draft = dialog.getByLabel("建议备注");
  const open = async () => {
    await click("审迹助手");
    await dialog.waitFor();
  };
  const close = async () => {
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  const save = async () => {
    await click("确认保存清单");
    await dialog.getByRole("status").waitFor();
  };
  const sample = (name) => p.getByText(name, { exact: true }).click();
  const voucher = (id) => p.locator(".jr-row").filter({ hasText: id }).click();
  const layout = async (width) => {
    await p.setViewportSize({ width, height: width === 1280 ? 720 : 1080 });
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,nav,.jr-results,.jr-evidence,.jr-list,.assist,.assist-feed,.assist-body,.heading,.jr-tools,.jr-supplement",
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => x.className || x.tagName),
      ),
      [],
    );
    await p.screenshot({ path: "journal-assist-" + width + ".png" });
  };
  const exportBook = async (name) => {
    const done = p.waitForEvent("download");
    await click("导出底稿");
    await (await done).saveAs(name);
  };
  await p.goto(base, { waitUntil: "networkidle" });
  await p.getByRole("link", { name: "总账凭证核查" }).click();
  await sample("相同分录与制审同人");
  await voucher("J0005");
  await open();
  assert.match(await dialog.innerText(), /制审同人/);
  await click("定位 R0006");
  await p.locator('tr.jr-anchor[data-row="6"]').waitFor();
  await open();
  await ask("为什么有这些线索");
  assert.match(await dialog.innerText(), /不能据此认定重复支付/);
  assert.equal(await draft.count(), 0);
  await ask("制审同人应该查哪些材料");
  assert.match(await draft.inputValue(), /授权日志/);
  await click("放弃建议");
  await close();
  assert.equal(await p.locator(".jr-supplement").count(), 0);
  await open();
  await ask("核实制单与审核人");
  const approved = (await draft.inputValue()) + "请补模拟岗位授权表。";
  await draft.fill(approved);
  await layout(1280);
  await save();
  await close();
  assert.equal(await p.locator(".jr-supplement p").innerText(), approved);
  await click("复核凭证");
  assert.equal(await p.getByLabel("复核依据").inputValue(), "");
  await p
    .getByRole("dialog", { name: "复核凭证" })
    .getByLabel(/复核状态/)
    .selectOption("已解释");
  await p.getByLabel("复核依据").fill("人工保留说明");
  await click("保存复核");
  await open();
  await click(/协作记录 ·/);
  assert(await b("撤销操作 1").isDisabled());
  await click("返回对话");
  await p.route("**/api/assistant/status", (route) =>
    route.fulfill({
      json: { local: true, configured: true, model: "deepseek-flash" },
    }),
  );
  await p.route("**/api/assistant/propose", (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    return route.fulfill({
      json: {
        model: "deepseek-flash",
        action: requests.length === 1 ? "factor" : "duplicate",
        refs: body.context.refs,
        tokens: 20,
      },
    });
  });
  await click("DeepSeek");
  await dialog.getByText("每次发送前均需确认").waitFor();
  for (const n of [1, 2]) {
    await ask("请检查是否重复入账");
    assert.equal(requests.length, n - 1);
    await dialog.getByLabel(/同意本次/).check();
    await dialog.getByLabel(/附上所列原行/).check();
    assert(await b("确认发送一次").isDisabled());
    await dialog.getByLabel(/同意本次/).check();
    await click("确认发送一次");
    if (n === 1) {
      await dialog.getByRole("alert").waitFor();
      assert.equal(await draft.count(), 0);
    } else await draft.waitFor();
  }
  assert.deepEqual(requests[1].context, {
    workspace: "journal",
    question: "请检查是否重复入账",
    previous: "sameUser",
    refs: ["R0005", "R0006", "R0007"],
    signal: "multipleFlags",
  });
  assert.doesNotMatch(
    JSON.stringify(requests),
    /账簿|人工保留|岗位授权|经办|原材料|904|购料/,
  );
  assert((await draft.inputValue()).startsWith(approved));
  assert.match(await draft.inputValue(), /原票/);
  await layout(1920);
  await save();
  await click("撤销");
  await dialog.getByRole("status").filter({ hasText: "已撤销" }).waitFor();
  await close();
  assert.equal(await p.locator(".jr-supplement p").innerText(), approved);
  assert.match(
    await p.locator(".jr-evidence .quote").innerText(),
    /人工保留说明/,
  );
  await voucher("J0008");
  assert.equal(await p.locator(".jr-supplement").count(), 0);
  await open();
  await ask("这里也是制审同人吗");
  assert.match(await dialog.innerText(), /无法判断制审是否同人/);
  assert.equal(await draft.count(), 0);
  await close();
  await voucher("J0005");
  await exportBook("journal-opinions.xlsx");
  run(`import openpyxl
b=openpyxl.load_workbook("journal-opinions.xlsx")
assert len(b.sheetnames)==7
assert b["凭证清单"]["M3"].value=="已解释"
assert b["凭证清单"]["N3"].value=="人工保留说明"
assert b["核查概览"]["B12"].value==1
notes=b["补证清单"]
events=b["协作追溯"]
roles=b["证据关系"]
assert notes.max_row==2 and notes["A2"].value=="J0005"
assert notes["C2"].value==events["H2"].value==events["H4"].value
assert notes["E2"].value==b["核查概览"]["B4"].value
assert events["C4"].value=="撤销 #2" and events["D3"].value=="deepseek-flash"
assert {row[3] for row in roles.values if row[2]=="writes"}=={"supplement"}
assert {row[4] for row in roles.values if row[2]=="reads"}=={"序时账 · 原行 "+str(i) for i in (5,6,7)}
assert "请检查是否重复入账" not in str(list(events.values))`);
  await click("返回");
  await click(/核查参数/);
  await p.getByLabel("大额门槛（元）").fill("1200");
  await click("应用参数");
  await sample("总额平衡但单张不平");
  await open();
  assert.match(await dialog.innerText(), /借减贷 200.00 元/);
  await ask("大额凭证需要补证吗？");
  assert.match(await draft.inputValue(), /审批额度/);
  await close();
  await voucher("J0004");
  await open();
  assert.match(await dialog.innerText(), /借减贷 -200.00 元/);
  await ask("借贷不平要查哪些材料？");
  assert.match(await draft.inputValue(), /红字方向/);
  await click("放弃建议");
  await ask("这一版不好看");
  await click("确认应用视图");
  await p.locator('.jr-results[data-density="reading"]').waitFor();
  await click("撤销");
  await close();
  await click("返回");
  run(`import openpyxl
b=openpyxl.Workbook(write_only=True)
s=b.create_sheet("合成序时账")
s.append(["记账日期","凭证号","科目名称","借方","贷方","制单","审核"])
for i in range(5000):
    s.append(["2025-12-31","001","合成科目",int(i%2==0),int(i%2==1),"模拟甲","模拟甲" if i==4999 else "模拟乙"])
b.save("journal-5000.xlsx")`);
  await p
    .getByLabel("总账分录明细", { exact: true })
    .setInputFiles("journal-5000.xlsx");
  await click("开始核查");
  await open();
  assert.equal(await dialog.locator(".assist-cite").count(), 3);
  assert.match(await dialog.innerText(), /共 5000 行/);
  await click("定位 R5001");
  await p.locator('.jr-anchor[data-row="5001"]').waitFor();
  assert(
    await p
      .locator(".jr-anchor")
      .evaluate((x) => x.getBoundingClientRect().top < innerHeight),
  );
  await open();
  await ask("请核查制审同人");
  await save();
  await close();
  await exportBook("journal-5000-proof.xlsx");
  run(`import openpyxl
b=openpyxl.load_workbook("journal-5000-proof.xlsx",read_only=True,data_only=True)
assert b["原表分录"].max_row==5001
assert b["凭证清单"]["M2"].value=="待复核" and not b["凭证清单"]["N2"].value
assert b["协作追溯"]["F2"].value=="R5001、R0002、R0003"
assert b["凭证清单"]["H2"].value==0`);
  await click("删除资料");
  await click("确认删除");
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log(
    "Journal review PASS · evidence, scope, consent, reversal, independent human review, 5000 rows and XLSX · API " +
      (traffic.count - before),
  );
} finally {
  await browser.close();
}
