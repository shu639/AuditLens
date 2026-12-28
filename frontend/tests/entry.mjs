// Boundary and nested drag cases adapted from react-dropzone 14.3.8,
// src/utils/index.spec.js and src/index.spec.js. MIT, see shared/upload/license.ts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";

const before = traffic.count;
const root = fileURLToPath(new URL("../../", import.meta.url));
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const hash = (file) => createHash("sha256").update(file.buffer).digest("hex");
const pick = (name, buffer = Buffer.from("synthetic")) => ({
  name,
  mimeType: name.endsWith(".pdf")
    ? "application/pdf"
    : "application/octet-stream",
  buffer,
});
const homes = [
  ["carbon", "/", ["ESG / 碳排放报告", "能耗与产量台账"]],
  ["payment", "/?payment=1", ["采购合同", "付款明细"]],
  ["journal", "/?journal=1", ["总账分录明细"]],
  ["bank", "/?reconcile=1", ["银行流水", "账面收付"]],
];

execFileSync(python, [
  "-c",
  `
from io import BytesIO
from pathlib import Path
import openpyxl,sys
sys.path.insert(0,sys.argv[1])
from backend.benchmarks.campus import ledger,report
from backend.payment.documents import sample
for key,(pdf,xlsx),amount in [
    ("carbon",(report(2),ledger(12)),117654),("payment",sample(0),307654)
]:
    Path(key+"-entry.pdf").write_bytes(pdf)
    Path(key+"-A.xlsx").write_bytes(xlsx)
    w=openpyxl.load_workbook(BytesIO(xlsx))
    w.active["B2"]=amount
    w.save(key+"-C.xlsx")
`,
  root,
]);

// Headless Chromium cancels its native chooser when no file chooser is
// intercepted. Exercise the trusted cancel event independently of bad input.
async function cancel(input) {
  await input.evaluate((el) => {
    delete el.dataset.cancelled;
    el.addEventListener(
      "cancel",
      (e) => {
        el.dataset.cancelled = String(e.isTrusted);
      },
      { once: true },
    );
  });
  await input.press("Enter");
  await input
    .page()
    .waitForFunction(
      (el) => el.dataset.cancelled === "true",
      await input.elementHandle(),
    );
}

async function layout(p) {
  assert.deepEqual(
    await p.evaluate(() => {
      const checks = [
        "nav",
        ".home",
        ".intro",
        ".upload",
        ".samples",
        ".slot",
        ".drop",
        ".source-actions",
        ".submit",
        ".home footer",
      ];
      const bad = [...document.querySelectorAll(checks.join(","))]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            e.scrollWidth > e.clientWidth + 1 ||
            r.left < 0 ||
            r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1
          );
        })
        .map((e) => e.className || e.tagName);
      if (document.documentElement.scrollWidth > innerWidth) bad.push("page");
      return bad;
    }),
    [],
  );
}
async function rejected(input, pattern) {
  const slot = input.locator("..");
  await slot.getByRole("alert").filter({ hasText: pattern }).waitFor();
  assert.equal(await input.getAttribute("aria-invalid"), "true");
  assert(
    await input.evaluate((e) =>
      e
        .getAttribute("aria-describedby")
        .split(" ")
        .some((id) => document.getElementById(id)?.role === "alert"),
    ),
  );
}
async function dropAt(p, drop, names, size = 1) {
  const dataTransfer = await p.evaluateHandle(
    ({ names, size }) => {
      const t = new DataTransfer();
      for (const name of names)
        t.items.add(new File([new Uint8Array(size)], name));
      return t;
    },
    { names, size },
  );
  await drop.dispatchEvent("dragenter", { dataTransfer });
  await drop.dispatchEvent("dragenter", { dataTransfer });
  await drop.dispatchEvent("dragleave", { dataTransfer });
  await drop.getByText("松开选择文件").waitFor();
  await drop.dispatchEvent("drop", { dataTransfer });
  await dataTransfer.dispose();
  await drop.getByText("松开选择文件").waitFor({ state: "hidden" });
}
async function verifySlots(p, tag, labels, width) {
  const primary = p.locator(".home .primary");
  const inputs = p.locator(".drop input");
  assert(await primary.isDisabled());
  assert.equal(await p.locator(".sample").count(), tag === "bank" ? 4 : 3);
  await p.locator(".templates a").last().focus();
  await p.keyboard.press("Tab");
  assert(
    await inputs
      .first()
      .evaluate(
        (e) =>
          document.activeElement === e &&
          getComputedStyle(e.parentElement).outlineStyle !== "none",
      ),
  );
  const required = tag === "carbon" ? 1 : labels.length;
  assert.equal(
    await p.locator('.drop input[aria-required="true"]').count(),
    required,
  );
  const names = [];
  for (const [i, title] of labels.entries()) {
    const input = p.getByLabel(title, { exact: true });
    const ext = await input.getAttribute("accept");
    const name = "合成资料".repeat(25) + i + ext.toUpperCase();
    names.push(name);
    await input.setInputFiles(pick(name));
  }
  assert(await primary.isEnabled());
  await layout(p);
  await inputs.first().setInputFiles(pick("错误.csv"));
  await rejected(inputs.first(), /格式不符/);
  assert(await primary.isDisabled());
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    labels[0],
    ...names.slice(1),
  ]);
  await layout(p);
  await inputs.first().setInputFiles(pick(names[0], Buffer.alloc(0)));
  await rejected(inputs.first(), /空文件/);
  const drop = p.locator(".drop").first();
  await dropAt(p, drop, ["第一份.xlsx", "第二份.xlsx"]);
  await rejected(inputs.first(), /只能选一份/);
  if (width === 1280 && ["carbon", "journal"].includes(tag)) {
    const max = (tag === "carbon" ? 50 : 20) * 1024 * 1024;
    await dropAt(p, drop, [names[0]], max + 1);
    await rejected(inputs.first(), /超过/);
    await dropAt(p, drop, [names[0]], max);
  } else await dropAt(p, drop, [names[0]]);
  assert(await primary.isEnabled());
  assert.equal(await inputs.first().getAttribute("aria-invalid"), "false");
  assert(
    await p.evaluate(() => {
      const t = new DataTransfer();
      t.items.add(new File(["synthetic"], "stray.pdf"));
      const outside = document.querySelector(".samples");
      const send = (type, dataTransfer) =>
        !outside.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          }),
        );
      const text = new DataTransfer();
      text.setData("text/plain", "note");
      return send("dragover", t) && send("drop", t) && !send("drop", text);
    }),
  );
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), names);
  await p
    .getByRole("button", { name: "移除" + labels[0], exact: true })
    .click();
  assert(await inputs.first().evaluate((e) => document.activeElement === e));
  assert(await primary.isDisabled());
  if (tag === "carbon") {
    await inputs.first().setInputFiles(pick(names[0]));
    await inputs.last().setInputFiles(pick("wrong.xls"));
    await rejected(inputs.last(), /格式不符/);
    assert(await primary.isDisabled());
    await layout(p);
    await p.getByRole("button", { name: "不使用台账" }).click();
    assert(await primary.isEnabled());
    await p.getByRole("status").filter({ hasText: "仅核查报告" }).waitFor();
  }
  if (labels.length === 2 && tag !== "bank") {
    await p.getByRole("button", { name: "清空文件" }).click();
    await p.waitForFunction(
      () => document.activeElement === document.querySelector(".drop input"),
    );
    assert.deepEqual(await p.locator(".drop strong").allTextContents(), labels);
  }
  await layout(p);
}

async function verifyVersion(p, tag, labels) {
  const carbon = tag === "carbon";
  const button = (name) => p.getByRole("button", { name, exact: true });
  const pdf = pick("原件.pdf", readFileSync(tag + "-entry.pdf"));
  const [a, c] = ["A", "C"].map((v) =>
    pick("同名资料.xlsx", readFileSync(tag + "-" + v + ".xlsx")),
  );
  assert.notEqual(hash(a), hash(c));
  const first = p.getByLabel(labels[0], { exact: true });
  const second = p.getByLabel(labels[1], { exact: true });
  const primary = p.locator(".home .primary");
  const calls = traffic.count;
  await first.setInputFiles(pdf);
  await second.setInputFiles(a);
  await cancel(second);
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    pdf.name,
    a.name,
  ]);
  assert(await primary.isEnabled());
  await second.setInputFiles(pick("错误版本.xls"));
  await rejected(second, /格式不符/);
  assert(await primary.isDisabled());
  await primary.evaluate((el) => el.click());
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    pdf.name,
    labels[1],
  ]);
  await p.screenshot({ path: "entry-" + tag + "-wrong.png" });
  await button("从暂存取用 · " + labels[1]).click();
  const dialog = p.getByRole("dialog", { name: "资料暂存" });
  const row = (file) =>
    dialog.getByRole("listitem").filter({ hasText: hash(file).slice(0, 16) });
  for (const file of [a, c]) {
    const chooser = p.waitForEvent("filechooser");
    await button("从电脑添加").click();
    await (await chooser).setFiles(file);
    await button("确认暂存").click();
    await row(file).waitFor();
  }
  assert.equal(
    await dialog.getByRole("listitem").filter({ hasText: a.name }).count(),
    2,
  );
  await row(c).getByRole("button", { name: "取用", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await p
    .locator(".slot-digest")
    .filter({ hasText: hash(c).slice(0, 16) })
    .waitFor();
  assert.equal(
    await p.locator(".drop").last().getAttribute("title"),
    c.name + " · SHA-256 " + hash(c),
  );
  assert.deepEqual(await p.locator(".drop strong").allTextContents(), [
    pdf.name,
    c.name,
  ]);
  assert(await primary.isEnabled());
  await layout(p);
  assert.equal(traffic.count, calls, "选择和暂存不应发出 API 请求");
  await p.screenshot({ path: "entry-" + tag + "-verified.png" });
  const prefix = base + (carbon ? "/api/carbon/" : "/api/");
  const upload = p.waitForResponse(prefix + "upload");
  const original = p.waitForResponse(
    (r) =>
      new URL(r.url()).pathname ===
      (carbon ? "/api/carbon/original" : "/api/pdf"),
  );
  await primary.click();
  const response = await upload;
  assert.equal(response.status(), 200);
  assert.deepEqual((await response.json()).hashes, [hash(pdf), hash(c)]);
  const documentResponse = await original;
  assert.equal(documentResponse.status(), 200);
  assert.deepEqual(await documentResponse.body(), pdf.buffer);
  await p.locator(".paper canvas[width]:visible").waitFor();
  assert.equal(await p.locator(".paper [role=alert]").count(), 0);
  if (carbon) await p.locator(".editor input[type=checkbox]").first().check();
  else await p.getByLabel("编制人").fill("合成测试");
  const checked = p.waitForResponse(prefix + "check");
  await button(carbon ? "确认并执行核查" : "确认并核查").click();
  const result = await checked;
  assert.equal(result.status(), 200);
  const download = p.waitForEvent("download");
  await button("导出底稿").click();
  await (await download).saveAs(tag + "-entry.xlsx");
  execFileSync(python, [
    "-c",
    `
import ast,sys,openpyxl
tag,pdf,a,c=sys.argv[1:]
book=openpyxl.load_workbook(tag+"-entry.xlsx",data_only=True)
info=dict(book.worksheets[0].iter_rows(min_row=3,values_only=True))
if tag=="carbon":
    assert ast.literal_eval(info["资料摘要 SHA256"])==[pdf,c]
    row=book.worksheets[4][3]
    assert [x.value for x in row[:3]]==["2025-01","2",117654], [x.value for x in row[:3]]
    assert row[6].value==58.827
else:
    assert [info["合同 PDF SHA-256"],info["付款明细 XLSX SHA-256"]]==[pdf,c]
    row=book["04 付款核对"][3]
    assert (row[0].value,row[4].value)==("2",307654)
assert all(a not in str(cell.value) for sheet in book for row in sheet for cell in row)
`,
    tag,
    hash(pdf),
    hash(a),
    hash(c),
  ]);
  await button("删除资料").click();
  await button(carbon ? "确认删除" : "删除并返回首页").click();
  await p.locator(".drop").first().waitFor();
}

const browser = await chromium.launch(browserOptions);
try {
  for (const width of [1280, 1920]) {
    for (const [tag, path, labels] of homes) {
      const page = await desktopPage(browser, {
        viewport: { width, height: width === 1280 ? 720 : 1080 },
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(9500);
      await page.goto(base + path, { waitUntil: "networkidle" });
      await page.locator(".sample").first().waitFor();
      await layout(page);
      await page.screenshot({ path: "entry-" + tag + width + ".png" });
      const calls = traffic.count;
      await verifySlots(page, tag, labels, width);
      assert.equal(traffic.count, calls);
      if (width === 1280 && ["carbon", "payment"].includes(tag))
        await verifyVersion(page, tag, labels);
      if (width === 1920 && tag === "payment") {
        // Even when files are selected, the sample path must not upload them.
        const seen = [];
        page.on("request", (r) => {
          if (r.method() === "POST")
            seen.push([
              new URL(r.url()).pathname,
              r.headers()["content-type"] || "",
            ]);
        });
        await page
          .getByLabel(labels[0], { exact: true })
          .setInputFiles(pick("local.pdf"));
        await page
          .getByLabel(labels[1], { exact: true })
          .setInputFiles(pick("local.xlsx"));
        await page.getByText("智能设备采购", { exact: true }).click();
        await page.getByText("¥80,000").waitFor();
        assert.deepEqual(
          seen.map(([path]) => path),
          ["/api/sample/0", "/api/check"],
        );
        assert(!seen.some(([, type]) => type.includes("multipart")));
        await page
          .getByRole("button", { name: "删除资料", exact: true })
          .click();
        await page.getByRole("button", { name: "删除并返回首页" }).click();
        await page.locator(".drop").first().waitFor();
      }
      assert.deepEqual(errors, []);
      console.log(tag, width, "OK");
      await page.close();
    }
  }
  console.log(
    "Entry PASS · keyboard, native cancel, invalid replacement, SHA-256 and XLSX readback · API",
    traffic.count - before,
  );
} finally {
  await browser.close();
}
