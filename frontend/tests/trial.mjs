import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";

const before = traffic.count;
const browser = await chromium.launch(browserOptions);
try {
  const page = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  let inside = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      inside &&
      /^https?:$/.test(url.protocol) &&
      (url.origin !== base ||
        url.pathname.startsWith("/api/") ||
        r.method() !== "GET")
    )
      errors.push("unexpected " + url.pathname);
  });
  page.setDefaultTimeout(10000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const q = page.getByLabel("想查什么", { exact: true });
  const trial = page.getByRole("dialog", { name: "用电排放试算" });
  const label = (name) => trial.getByLabel(name, { exact: true });
  const amount = label("用电量与原单位"),
    region = label("因子地域"),
    year = label("试算用电年度"),
    method = label("核算方法"),
    edit = label("描述或修改试算条件");
  const output = trial.locator(".power-result strong");
  const exportButton = trial.getByRole("button", { name: "导出试算单" });
  const layout = async (name) => {
    assert.deepEqual(
      await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            "html,.try-start,.power-dialog,.power-preview,.power-grid,.power-actions",
          ),
        )
          .filter((el) => el.offsetWidth && el.scrollWidth > el.clientWidth + 2)
          .map((el) => el.className || el.tagName),
      ),
      [],
    );
    if (await trial.isVisible())
      assert.ok(
        await exportButton.evaluate(
          (el) => el.getBoundingClientRect().bottom <= innerHeight,
        ),
      );
    await page.screenshot({ path: "trial-" + name + ".png" });
  };
  const submit = async (text) => {
    await edit.fill(text);
    await edit.press("Enter");
  };
  const close = async () => {
    await page.keyboard.press("Escape");
    await trial.waitFor({ state: "hidden" });
    assert.equal(await q.inputValue(), "");
  };
  const result = async (value) => assert.equal(await output.innerText(), value);
  const blocked = async () => {
    assert.equal(await output.count(), 0);
    assert.ok(await exportButton.isDisabled());
    assert.ok(await trial.locator("button.primary").isDisabled());
  };
  const load = async (path) => {
    inside = false;
    await page.goto(base + path, { waitUntil: "networkidle" });
    await q.waitFor();
    inside = true;
  };
  await load("/");
  await layout("home");
  const source = page.getByLabel("ESG / 碳排放报告", { exact: true });
  const python = fileURLToPath(
    new URL(
      process.platform === "win32"
        ? "../../.venv/Scripts/python.exe"
        : "../../.venv/bin/python",
      import.meta.url,
    ),
  );
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const selected = execFileSync(python, [
    "-c",
    "import sys;sys.path.insert(0,sys.argv[1]);from backend.tests.test_factor_boundaries import report;sys.stdout.buffer.write(report())",
    root,
  ]);
  await source.setInputFiles({
    name: "synthetic-kept.pdf",
    mimeType: "application/pdf",
    buffer: selected,
  });
  const raw = "2023年江苏用电十万度，排放是多少";
  await q.fill(raw);
  await q.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.ok(!(await trial.isVisible()));
  await q.press("Enter");
  await trial.waitFor();
  assert.ok(await edit.evaluate((el) => document.activeElement === el));
  assert.ok((await trial.innerText()).includes(raw));
  assert.equal(await amount.inputValue(), "十万度");
  assert.equal(await year.inputValue(), "2023");
  assert.equal(await region.inputValue(), "江苏");
  assert.equal(await method.inputValue(), "");
  await blocked();
  await click("选择地点法");
  await result("58.27");
  assert.ok(await exportButton.isDisabled());
  assert.match(
    await trial.innerText(),
    /100000 kWh × 0.5827 kgCO₂\/kWh ÷ 1000/,
  );
  assert.match(await trial.innerText(), /2025-12-31/);
  assert.match(await trial.innerText(), /58270 kgCO₂/);
  const pdf = trial.locator(".power-source a").first();
  assert.match(
    await pdf.getAttribute("href"),
    /www\.mee\.gov\.cn\/.*332528.pdf#page=1$/,
  );
  assert.match(await pdf.getAttribute("rel"), /noreferrer/);
  await layout("preview");
  await click("确认试算");
  await edit.fill("改成十二万度");
  await blocked();
  await edit.press("Enter");
  await result("69.924");
  assert.ok(await exportButton.isDisabled());
  await click("确认修改");
  await click("撤销确认");
  await result("58.27");
  await layout("restored");
  const downloading = page.waitForEvent("download");
  await exportButton.click();
  const file = await downloading;
  assert.match(file.suggestedFilename(), /^模拟试算_.*csv$/);
  await file.saveAs("trial-history.csv");
  execFileSync(python, [
    "-c",
    `import csv
from decimal import Decimal
from pathlib import Path
raw=Path("trial-history.csv").read_bytes()
assert raw.startswith(bytes([239,187,191]))
text=raw.decode("utf-8-sig")
rows=list(csv.reader(text.splitlines()))
assert len(rows)==4 and all(len(r)==23 for r in rows)
assert all(not v.startswith(("=","-","+","@")) for r in rows for v in r)
assert "排放是多少" not in text and "synthetic-kept" not in text
assert rows[3][2:4]==["撤销","2"] and rows[3][4:]==rows[1][4:]
assert [r[15] for r in rows[1:]]==["58.27","69.924","58.27"]
for row in rows[1:]:
 assert row[0].startswith("情景试算") and "结算单" in row[-1]
 assert row[7:14]==["江苏","省级","2023","地点法","2023","0.5827","kgCO2/kWh"]
 assert row[17:21]==["2025-12-31","3","1","3"] and row[21].endswith("#page=1")
 assert Decimal(row[6])*Decimal(row[12])/1000==Decimal(row[15])
assert rows[1][4:6]==["十万度","度"]`,
  ]);
  await submit("改成2024年江苏电力产品碳足迹0.5777 kgCO2e/kWh");
  await blocked();
  assert.match(await trial.innerText(), /生命周期/);
  await layout("product");
  await click("撤销确认");
  await blocked();
  await close();
  assert.match(
    await page.locator(".drop").first().innerText(),
    /synthetic-kept\.pdf/,
  );
  assert.equal(
    await page.evaluate(() =>
      [
        JSON.stringify(localStorage),
        JSON.stringify(sessionStorage),
        location.href,
      ].some((x) => x.includes("十万度") || x.includes("十二万度")),
    ),
    false,
  );
  await page.setViewportSize({ width: 1920, height: 1080 });
  await click("按用电量试算");
  await blocked();
  assert.equal(await amount.inputValue(), "");
  await amount.fill("100");
  await click("MWh");
  await region.selectOption("江苏");
  await year.selectOption("2023");
  await method.selectOption("地点法");
  await result("58.27");
  await click("确认试算");
  await submit("换成浙江");
  await result("49.74");
  assert.match(await pdf.getAttribute("href"), /#page=2$/);
  await layout("manual");
  await method.selectOption("市场法");
  await blocked();
  await method.selectOption("产品碳足迹");
  await blocked();
  for (const text of [
    "改为十万度或十二万度",
    "江苏和浙江",
    "江苏按区域平均用电十万度",
    "改成区域平均，十二万度",
    "2023年华东省级按地点法用电10万度",
    "西藏用电十万度",
    "2024年",
    "2023年和2024年",
    "-10度",
    "一万五度",
    "1mWh",
    "一万千瓦",
    "按市场法核算",
    "10³度",
  ]) {
    await click("填入江苏示例");
    await result("58.27");
    await submit(text);
    await blocked();
  }
  await click("清空输入");
  for (const t of ["十万度", "江苏", "2023年"]) {
    await submit(t);
    await blocked();
  }
  await submit("地点法");
  await result("58.27");
  await submit("改成华东区域平均，十万度");
  await result("55");
  assert.match(await trial.innerText(), /0.5500 kgCO₂/);
  await edit.fill("江苏十万度" + " ".repeat(240) + "或十二万度");
  await blocked();
  await click("填入江苏示例");
  await amount.fill("0度");
  await result("0");
  await amount.fill("");
  await blocked();
  await close();
  inside = false;
  const uploaded = page.waitForResponse(base + "/api/carbon/upload");
  await click("开始智能审计");
  const project = await (await uploaded).json();
  assert.equal(
    project.hashes[0],
    createHash("sha256").update(selected).digest("hex"),
  );
  assert.equal(project.plan.metrics[1].raw, "100000");
  await click("删除资料");
  await click("确认删除");
  await q.waitFor();
  for (const path of ["/?journal=1", "/?payment=1", "/?reconcile=1"]) {
    await load(path);
    await click("按用电量试算");
    await click("填入江苏示例");
    await result("58.27");
    await close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "No-file electricity PASS · four launchers, prompts, presets, ambiguity, privacy, undo, CSV · API",
    traffic.count - before,
  );
} finally {
  await browser.close();
}
