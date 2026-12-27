import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { apiGet, base, browserOptions, desktopPage } from "./setup.mjs";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  const network = [];
  p.on("pageerror", (e) => errors.push(e.stack || e.message));
  p.on("request", (r) => {
    if (r.url().startsWith("http"))
      network.push(r.method() + " " + r.url().split("?")[0]);
  });
  p.setDefaultTimeout(9000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const preview = async () => {
    await p.locator(".paper canvas[width]:visible").waitFor();
    assert.equal(await p.locator(".paper [role=alert]").count(), 0);
  };
  const shelf = p.getByRole("dialog", { name: "资料暂存", exact: true });
  const row = (name) => shelf.getByRole("listitem").filter({ hasText: name });
  const open = async (target) => {
    await click(target ? "从暂存取用 · " + target : "资料暂存");
    await shelf.getByRole("listitem").first().waitFor();
  };
  const close = async () => {
    await p.keyboard.press("Escape");
    await shelf.waitFor({ state: "hidden" });
  };
  const pick = async (file) => {
    const chooser = p.waitForEvent("filechooser");
    await click("从电脑添加");
    await (await chooser).setFiles(file);
    await click("确认暂存");
  };
  const add = async (file) => {
    await pick(file);
    await shelf.getByRole("status").filter({ hasText: "已暂存" }).waitFor();
    await row(sha(file.buffer).slice(0, 16)).first().waitFor();
  };
  const take = async (target, name) => {
    await open(target);
    await row(name).getByRole("button", { name: "取用" }).click();
    await shelf.waitFor({ state: "hidden" });
  };
  const download = async (locator, name) => {
    const event = p.waitForEvent("download");
    await locator.click();
    await (await event).saveAs(name);
    return readFileSync(name);
  };
  const get = async (path, name) => {
    const res = await apiGet(p, base + "/api/" + path);
    assert(res.ok());
    return {
      name,
      mimeType: res.headers()["content-type"],
      buffer: await res.body(),
    };
  };
  const layout = async (width) => {
    await p.setViewportSize({ width, height: width === 1280 ? 720 : 1080 });
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              "nav, .shelf[open],.shelf-toolbar,.shelf-list",
            ),
          ].every((e) => e.scrollWidth <= e.clientWidth + 1),
      ),
    );
  };
  await p.goto(base, { waitUntil: "networkidle" });
  const event = p.waitForResponse(base + "/api/carbon/demo/1");
  await p.getByText("排放数据差异", { exact: true }).click();
  const demo = await (await event).json();
  const pdf = await get("carbon/original?id=" + demo.id, "测试报告.PDF");
  const xls = await get(
    "carbon/original?kind=xlsx&id=" + demo.id,
    "测试台账.xlsx",
  );
  const bank = await get("reconcile/template?side=bank", "银行模板.xlsx");
  const book = await get("reconcile/template?side=book", "账面模板.xlsx");
  const jr = await get("journal/template", "总账模板.xlsx");
  assert.deepEqual(demo.hashes, [sha(pdf.buffer), sha(xls.buffer)]);
  await preview();
  await click("下载复核包");
  await p.locator("input[type=password]").fill("offline-test-only");
  await download(button("加密下载"), "shelf-test.zip");
  await click("删除资料");
  await click("确认删除");
  await p.locator(".drop").first().waitFor();
  await p.waitForLoadState("networkidle");
  const before = network.length;
  // Dragging and the existing computer picker must not persist anything.
  const drag = await p.evaluateHandle(
    ({ bytes, name }) => {
      const d = new DataTransfer();
      d.items.add(
        new File([new Uint8Array(bytes)], name, { type: "application/pdf" }),
      );
      return d;
    },
    { bytes: [...pdf.buffer], name: pdf.name },
  );
  await p
    .locator(".drop")
    .first()
    .dispatchEvent("drop", { dataTransfer: drag });
  await drag.dispose();
  await p.getByLabel("能耗与产量台账", { exact: true }).setInputFiles(xls);
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    pdf.name,
    xls.name,
  ]);
  const report = "ESG / 碳排放报告";
  await open(report);
  await shelf.getByText(/暂无资料/).waitFor();
  await click("暂存已选文件");
  await click("取消");
  await shelf.getByText(/暂无资料/).waitFor();
  await click("暂存已选文件");
  await click("确认暂存");
  await row(pdf.name).waitFor();
  await add(pdf);
  await shelf.getByText(/保留原到期时间/).waitFor();
  assert.equal(await row(pdf.name).count(), 1);
  await add(xls);
  await add(jr);
  await add(bank);
  await add(book);
  await add({ ...book, name: xls.name });
  await shelf.getByText("取用", { exact: true }).waitFor();
  assert(
    await row(jr.name).getByRole("button", { name: "仅限 PDF" }).isDisabled(),
  );
  const search = shelf.getByRole("searchbox");
  await search.fill(xls.name);
  assert.equal(await shelf.getByRole("listitem").count(), 2);
  await search.fill(sha(book.buffer).slice(0, 10));
  assert.equal(await shelf.getByRole("listitem").count(), 2);
  await search.fill("");
  for (const width of [1280, 1920]) {
    await layout(width);
    await p.screenshot({ path: "shelf-" + width + ".png" });
  }
  await row(xls.name)
    .filter({ hasText: sha(book.buffer).slice(0, 10) })
    .getByRole("button", { name: /移除暂存/ })
    .click();
  await click("确认移除");
  await shelf.getByText(/已移除 1 件/).waitFor();
  await shelf.locator("li").filter({ hasText: xls.name }).first().waitFor();
  assert.equal(await row(xls.name).count(), 1);
  assert.deepEqual(
    await download(button("下载副本 " + xls.name), "shelf-original.xlsx"),
    xls.buffer,
  );
  await close();
  await click("清空文件");
  assert.deepEqual(network.slice(before), []);
  await p.reload({ waitUntil: "networkidle" });
  const readAt = network.length;
  await take(report, pdf.name);
  await take("能耗与产量台账", xls.name);
  await open("能耗与产量台账");
  await row(jr.name).getByRole("button", { name: "取用" }).click();
  await click("取消");
  await close();
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    pdf.name,
    xls.name,
  ]);
  assert.deepEqual(network.slice(readAt), []);
  const uploading = p.waitForResponse(base + "/api/carbon/upload");
  await click("开始智能审计");
  const uploaded = await (await uploading).json();
  assert.deepEqual(uploaded.hashes, demo.hashes);
  assert.equal(uploaded.name, pdf.name);
  await p.locator(".editor input[type=checkbox]").first().check();
  await preview();
  await click("确认并执行核查");
  await p.locator("button.finding").first().waitFor();
  await download(button("导出底稿"), "shelf-carbon.xlsx");
  await p.locator(".steps button").nth(3).click();
  await click("追加整改资料");
  await take("新版台账（可选）", xls.name);
  await p.locator(".carbon-file").getByText(xls.name).waitFor();
  await click("移除新版台账（可选）");
  await p.keyboard.press("Escape");
  await click("删除资料");
  await click("确认删除");
  await click("导入复核包");
  await take("原始报告", pdf.name);
  await take("原始台账（如有）", xls.name);
  await p
    .locator('.modal input[accept=".zip"]')
    .setInputFiles("shelf-test.zip");
  await p.locator("input[type=password]").fill("offline-test-only");
  await layout(1280);
  await p.screenshot({ path: "shelf-restore.png" });
  const restoring = p.waitForResponse(base + "/api/carbon/restore");
  await click("恢复核查");
  assert.deepEqual((await (await restoring).json()).hashes, demo.hashes);
  await p.locator(".finding").first().waitFor();
  await preview();
  await click("删除资料");
  await click("确认删除");
  await button("开始智能审计").waitFor();
  console.log("PASS carbon entry, storage, no transmission, hashes, restore");
  const visit = async (name) => {
    await p.getByRole("link", { name, exact: true }).click();
    await p.getByRole("heading", { name, exact: true }).waitFor();
    // The heading can render on the server before the case list is hydrated.
    await p.locator(".sample").first().waitFor();
  };
  await visit("总账凭证核查");
  await take("总账分录明细", xls.name);
  await open("总账分录明细");
  await row(jr.name).getByRole("button", { name: "取用" }).click();
  await click("确认替换");
  await shelf.waitFor({ state: "hidden" });
  const journal = p.waitForResponse(base + "/api/journal/check");
  await click("开始核查");
  const proof = await (await journal).json();
  assert.equal(proof.digest, sha(jr.buffer));
  assert.equal(proof.name, jr.name);
  await p.locator(".jr-row").first().click();
  await download(button("导出底稿"), "shelf-journal.xlsx");
  await click("删除资料");
  await click("确认删除");
  await visit("银行对账");
  await take("银行流水", bank.name);
  await take("账面收付", book.name);
  const reconcile = p.waitForResponse(base + "/api/reconcile/check");
  await click("开始对账");
  const bankProof = await (await reconcile).json();
  for (const [name, file] of [
    ["bank", bank],
    ["book", book],
  ]) {
    assert.equal(bankProof.sources[name].digest, sha(file.buffer));
    assert.equal(bankProof.sources[name].name, file.name);
  }
  await p.getByText("银行流水 · 原行 2", { exact: true }).waitFor();
  await download(button("导出底稿"), "shelf-bank.xlsx");
  await click("删除资料");
  await click("确认删除");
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
    `import ast,sys,openpyxl
def summary(name):
    book=openpyxl.load_workbook("shelf-"+name+".xlsx",read_only=True,data_only=True)
    return book.worksheets[0]
assert ast.literal_eval(summary("carbon")["B8"].value) == sys.argv[1:3]
assert summary("journal")["B4"].value == sys.argv[3]
bank=summary("bank")
assert [bank[c].value for c in ("B4","C4")] == sys.argv[4:6]`,
    ...[pdf, xls, jr, bank, book].map((file) => sha(file.buffer)),
  ]);
  await visit("合同付款核查");
  await p.getByText("智能设备采购", { exact: true }).click();
  await p.getByText("¥80,000").waitFor();
  await preview();
  const contract = await get(
    (await p.locator('a[href^="/api/pdf"]').getAttribute("href")).slice(5),
    "采购模拟.pdf",
  );
  const payments = await get("template", "测试付款.xlsx");
  await click("删除资料");
  await click("删除并返回首页");
  await open();
  await add(contract);
  await add(payments);
  await close();
  assert(
    await button("资料暂存").evaluate((el) => document.activeElement === el),
  );
  await take("采购合同", contract.name);
  await take("付款明细", payments.name);
  // Removing a copy must not remove an already selected original.
  await open();
  await click("移除暂存 " + payments.name);
  await click("确认移除");
  await row(payments.name).waitFor({ state: "hidden" });
  await close();
  await click("开始核查");
  await p.getByLabel("编制人").fill("测试编制人");
  await preview();
  await click("确认并核查");
  await p.getByText("¥80,000").waitFor();
  await preview();
  await click("删除资料");
  await click("删除并返回首页");
  console.log(
    "PASS journal, reconciliation and payment from the same browser shelf",
  );

  await open();
  await pick({ ...xls, name: "错误类型.zip" });
  await shelf.getByRole("alert").filter({ hasText: "PDF 或 XLSX" }).waitFor();
  await pick({ ...xls, buffer: Buffer.alloc(0) });
  await shelf.getByRole("alert").filter({ hasText: "空文件" }).waitFor();
  const synthetic = async (name, size) => {
    await shelf.locator("input[type=file]").evaluate(
      (picker, { name, size }) => {
        const files = new DataTransfer();
        files.items.add(new File([new Uint8Array(size)], name));
        picker.files = files.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { name, size },
    );
    await click("确认暂存");
  };
  await synthetic("大台账.xlsx", 20 * 1024 * 1024 + 1);
  await shelf.getByRole("alert").filter({ hasText: "XLSX 上限" }).waitFor();
  await synthetic("大报告.pdf", 20 * 1024 * 1024 + 1);
  await row("大报告.pdf").waitFor();
  await close();
  await open("采购合同");
  assert(
    await row("大报告.pdf")
      .getByRole("button", { name: "限 20 MB" })
      .isDisabled(),
  );
  await click("清空全部");
  await p.keyboard.press("Escape");
  await row(jr.name).waitFor();
  await click("清空全部");
  await click("确认移除");
  await shelf.getByText(/暂无资料/).waitFor();
  await add(xls);
  await close();

  // Local fault injection in an ephemeral profile. Never affect the app server.
  await p.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("auditlens-shelf");
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["entries", "contents"], "readwrite");
        const all = tx.objectStore("entries").getAll();
        all.onsuccess = () =>
          tx
            .objectStore("contents")
            .put(new Blob(["changed"]), all.result[0].id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
  });
  await open("付款明细");
  await row(xls.name).getByRole("button", { name: "取用" }).click();
  await shelf.getByRole("alert").filter({ hasText: "摘要不符" }).waitFor();
  await close();
  await p.clock.setFixedTime(new Date(Date.now() + 25 * 60 * 60 * 1000));
  await open();
  await shelf.getByText(/暂无资料/).waitFor();
  await p.evaluate(() => {
    const save = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === "contents")
        throw new DOMException("test", "QuotaExceededError");
      return save.apply(this, args);
    };
  });
  await pick(xls);
  await shelf.getByRole("alert").filter({ hasText: "剩余空间不足" }).waitFor();
  await close();
  await open();
  await shelf.getByText(/暂无资料/).waitFor();
  await close();
  await p.evaluate(() =>
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw new DOMException("test", "SecurityError");
      },
    }),
  );
  await click("资料暂存");
  await shelf.getByRole("alert").filter({ hasText: "存储权限" }).waitFor();
  await close();
  await p.getByLabel("付款明细", { exact: true }).setInputFiles(payments);
  assert.equal(
    await p.locator(".drop strong").last().textContent(),
    payments.name,
  );
  console.log(
    "PASS clear, expiry, digest mismatch, quota rollback and unavailable storage fallback",
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
