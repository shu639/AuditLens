import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const base = new URL(
  process.env.AUDIT_TEST_URL || "http://127.0.0.1:8732",
).origin;
const output = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(output, { recursive: true });
process.chdir(output);

export const browserOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: process.env.CHROME || "chrome" };
