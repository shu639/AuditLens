import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { base, browserOptions, desktopPage, traffic } from "./setup.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const python = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
    import.meta.url,
  ),
);
const before = traffic.count;
execFileSync(python, [
  "-c",
  `
from pathlib import Path
import sys
sys.path.insert(0,sys.argv[1])
from backend.carbon.data import demo, pdf
data, ledger=demo(0,False,31,True)
Path("scope-31.pdf").write_bytes(data)
Path("scope-31.xlsx").write_bytes(ledger)
with pdf.open(stream=data,filetype="pdf") as doc:
    page=doc.new_page()
    for y,line in [(96,"2024年 2025年 范围2 2100 7418.495 tCO2e"),(144,"2025年 Scope 3 10 12 tCO2e")]:
        page.insert_text((36,y),line,fontname="china-s",fontsize=12)
    doc.save("scope-columns.pdf")
`,
  root,
]);
const browser = await chromium.launch(browserOptions);
try {
  const p = await desktopPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const upload = async (name) => {
    await p.getByLabel("ESG / 碳排放报告", { exact: true }).setInputFiles(name);
    await p
      .getByLabel("能耗与产量台账", { exact: true })
      .setInputFiles("scope-31.xlsx");
    const res = p.waitForResponse(base + "/api/carbon/upload");
    await click("开始智能审计");
    await p.locator(".editor input[type=checkbox]").first().check();
    return (await res).json();
  };
  const clear = async () => {
    await click("删除资料");
    await click("确认删除");
    await p.locator(".drop").first().waitFor();
  };
  const validate = async () => {
    const res = p.waitForResponse(base + "/api/carbon/check");
    await click("确认并执行核查");
    const value = await res;
    assert(value.ok());
    await p.locator(".month-summary").waitFor();
    return (await value.json()).result;
  };
  // A visible canvas alone can be the empty target of an in-flight paint.
  const highlighted = async (chunk) => {
    await p.waitForFunction(({ height, box }) => {
      const canvas = document.querySelector(".paper canvas[width]");
      if (!canvas || canvas.hidden) return false;
      const scale = canvas.height / height;
      const [x, y, right, bottom] = box;
      const pixels = canvas
        .getContext("2d")
        .getImageData(
          x * scale,
          y * scale,
          (right - x) * scale,
          (bottom - y) * scale,
        ).data;
      for (let i = 0; i < pixels.length; i += 16) {
        if (
          pixels[i] > 245 &&
          pixels[i + 1] > 218 &&
          pixels[i + 1] < 245 &&
          pixels[i + 2] < 205
        )
          return true;
      }
      return false;
    }, chunk);
  };
  const layout = async () => {
    assert.deepEqual(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,.editor,.metric,.metric-ambiguity,.pane",
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 1)
          .map((x) => x.className || x.tagName),
      ),
      [],
    );
  };
  await p.goto(base, { waitUntil: "networkidle" });
  const first = await upload("scope-31.pdf");
  const index = first.plan.metrics.findIndex((m) => m.key === "s2");
  assert(index >= 0);
  const row = p.locator(".metric").nth(index);
  const input = (r, k) =>
    r.getByLabel({ year: "年度", raw: "数值", unit: "单位" }[k], {
      exact: true,
    });
  for (const [k, v] of Object.entries({
    year: "2025",
    raw: "7418.495",
    unit: "tCO2e",
  }))
    assert.equal(await input(row, k).inputValue(), v);
  await row.getByRole("button", { name: "P2" }).click();
  await p
    .locator(".evidence .quote")
    .filter({ hasText: "范围2 7418.495 tCO2e" })
    .waitFor();
  await highlighted(first.chunks[first.plan.metrics[index].ref]);
  await layout();
  await p.screenshot({ path: "scope-31-1280.png" });
  const r = await validate();
  assert.equal(r.coverage.calculated, 12);
  assert.equal(r.metrics.find((m) => m.key === "s2").value, "7418.495");
  await clear();
  await p.setViewportSize({ width: 1920, height: 1080 });
  const columns = await upload("scope-columns.pdf");
  const flagged = p
    .locator(".metric")
    .filter({ has: p.locator(".metric-ambiguity") });
  assert.equal(await flagged.count(), 2);
  const ambiguous = flagged.first();
  for (const key of ["year", "unit", "raw"])
    assert.equal(await input(ambiguous, key).inputValue(), "");
  await ambiguous.getByRole("button", { name: "P3" }).click();
  await p
    .locator(".evidence .quote")
    .filter({ hasText: "2100 7418.495" })
    .waitFor();
  await highlighted(
    columns.chunks[
      columns.plan.metrics.find((m) => m.original === "多值待核").ref
    ],
  );
  await layout();
  await p.screenshot({ path: "scope-columns-1920.png" });
  await flagged.last().locator("input[type=checkbox]").uncheck();
  for (const [k, v] of Object.entries({
    year: "2025",
    raw: "7,418.495",
    unit: "tCO2e",
  }))
    await input(ambiguous, k).fill(v);
  const corrected = await validate();
  const multi = corrected.metrics.filter((m) => m.original === "多值待核");
  assert.deepEqual(
    multi.map((m) => [m.enabled, m.value]),
    [
      [true, "7418.495"],
      [false, null],
    ],
  );
  const download = p.waitForEvent("download");
  await click("导出底稿");
  await (await download).saveAs("scope-result.xlsx");
  execFileSync(python, [
    "-c",
    `
import openpyxl
w=openpyxl.load_workbook("scope-result.xlsx")
assert len(w.sheetnames)==12
a,b=[row for row in w.worksheets[3].values if row[2]=="多值待核"]
assert a[3]==a[5]==7418.495 and a[8]=="人工修正"
assert b[3] is None and b[9]=="排除"
source=next(row for row in w.worksheets[8].values if row[0]==a[7])
assert source[2]=="P3" and "2100 7418.495" in source[3]
`,
  ]);
  await clear();
  assert.deepEqual(errors, []);
  console.log(
    "Scope labels verified 1280/1920 · seed 31, ambiguity, corrections, exclusion and XLSX · API",
    traffic.count - before,
  );
} finally {
  await browser.close();
}
