import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ApiTraffic } from "./pacing.mjs";

export const base = new URL(
  process.env.AUDIT_TEST_URL || "http://127.0.0.1:8732",
).origin;
const output = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(output, { recursive: true });
process.chdir(output);

export const browserOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: process.env.CHROME || "chrome" };

export const traffic = new ApiTraffic(base);

function checkLimit(response) {
  if (traffic.limited(response)) {
    console.error(
      "HTTP 429 · 工作台 API 触发限流，请独占测试站点。未重试请求。",
    );
    process.exitCode = 1;
  }
}

export async function desktopPage(browser, options) {
  const page = await browser.newPage(options);
  page.on("request", (request) => traffic.record(request.url()));
  page.on("response", checkLimit);
  return page;
}

// Playwright's APIRequestContext does not emit browser page events.
export async function apiGet(page, url) {
  traffic.record(url);
  const response = await page.request.get(url);
  checkLimit(response);
  return response;
}

export async function waitForFirstPage(page) {
  // Page and input update in separate React renders. Require both before
  // following an evidence link, including on slower desktop machines.
  await page.waitForFunction(
    () =>
      document.querySelector('.pager input[aria-label="跳转到页"]')?.value ===
        "1" && document.querySelector(".pager button")?.disabled,
  );
}
