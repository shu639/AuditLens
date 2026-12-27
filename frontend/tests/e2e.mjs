import { setTimeout as pause } from "node:timers/promises";
import { suites } from "./pacing.mjs";
import { traffic } from "./setup.mjs";

// Only wait between suites, never during an action.
for (const [name, reserve] of suites) {
  let ms;
  while ((ms = traffic.delay(reserve)) > 0) {
    console.log(`启动 ${name} 前等待 ${ms} ms，预留 ${reserve} 次 API 请求`);
    await pause(ms);
  }
  const before = traffic.count;
  await import(`./${name}.mjs`);
  const used = traffic.count - before;
  console.log(`${name} · ${used} 次 API 请求`);
  if (process.exitCode) break;
  if (used > reserve)
    throw new Error(
      `${name} 超出单组预算 ${reserve}，请核对新增请求后更新测试`,
    );
}
