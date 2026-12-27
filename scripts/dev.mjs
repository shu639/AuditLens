import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

// Do not pass the optional server credential to npm, Next, uv or a browser.
const serverKey = process.env.DEEPSEEK_API_KEY;
delete process.env.DEEPSEEK_API_KEY;

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const host = "127.0.0.1";
const apiPort = Number(process.env.AUDIT_API_PORT || 8732);
const webPort = Number(process.env.AUDIT_WEB_PORT || 3000);
const api = "http://" + host + ":" + apiPort;
const web = "http://" + host + ":" + webPort;
const python = ".venv/Scripts/python.exe";
const cmd = process.env.ComSpec || "cmd.exe";
const owned = new Map();
let stopping = false;

function run(command, args, message) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) throw new Error(message);
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  // Only processes spawned by this window are ours. Never kill by port or name.
  for (const child of owned.keys()) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    }
  }
  process.exit(code);
}

function fail(error) {
  console.error("\n启动失败 · " + error.message);
  stop(1);
}

function launch(name, command, args, env = {}) {
  console.log("正在启动" + name + "…");
  const child = spawn(command, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "inherit", "inherit"],
  });
  owned.set(child, name);
  child.once("error", fail);
  child.once("exit", (code) => {
    owned.delete(child);
    if (!stopping)
      fail(new Error(name + "已退出（" + code + "），请查看上方日志。"));
  });
}

function listening(url) {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port: Number(new URL(url).port) });
    function finish(active) {
      socket.destroy();
      resolve(active);
    }
    socket.setTimeout(1500, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

async function ready(url, frontend = false) {
  try {
    const options = { signal: AbortSignal.timeout(8000), redirect: "error" };
    if (frontend) {
      const page = await fetch(url, options);
      if (!page.ok || !(await page.text()).includes("AuditLens")) return false;
    }
    const response = await fetch(url + "/api/carbon/info", options);
    return response.ok && Array.isArray((await response.json()).library);
  } catch {
    return false;
  }
}

async function waitFor(name, url, frontend, reused) {
  const deadline = Date.now() + (reused ? 20000 : 90000);
  do {
    if (await ready(url, frontend)) {
      console.log(name + "就绪  " + url);
      return;
    }
    await delay(600);
  } while (Date.now() < deadline);
  throw new Error(
    url +
      (reused
        ? " 已被占用，但未检测到可用的审迹服务，请检查端口及代理。"
        : " 未能按时就绪，请检查日志。"),
  );
}

async function main() {
  if (
    apiPort === webPort ||
    [apiPort, webPort].some(
      (port) => !Number.isInteger(port) || port < 1 || port > 65535,
    )
  )
    throw new Error("请为前后端分别指定不同的有效端口。");
  if (Number(process.versions.node.split(".")[0]) < 20)
    throw new Error("请先安装 Node.js 24（含 npm）。");
  const [hasApi, hasWeb] = await Promise.all([listening(api), listening(web)]);
  if (hasApi || hasWeb)
    console.log(
      "已有服务将保留原启动配置。若需开启热更新，请先在原窗口停止对应服务。",
    );

  if (!hasApi) {
    const needUv = "请安装 uv 并检查网络，重新打开启动器。";
    if (!existsSync(python)) run("uv", ["venv", "--python", "3.12"], needUv);
    run(
      "uv",
      [
        "pip",
        "install",
        "--python",
        python,
        "-r",
        "backend/requirements.txt",
        "--system-certs",
      ],
      needUv,
    );
    const model = {};
    if (serverKey) model.DEEPSEEK_API_KEY = serverKey;
    if (
      !process.env.LOCAL_ENCODER &&
      existsSync(".venv/Lib/site-packages/fastembed") &&
      existsSync(
        join(
          process.env.TEMP || "",
          "fastembed_cache",
          "models--Qdrant--bge-small-zh-v1.5",
        ),
      )
    ) {
      model.LOCAL_ENCODER = "BAAI/bge-small-zh-v1.5";
      model.HF_HUB_OFFLINE = "1";
    }
    launch(
      "后端",
      python,
      [
        "-m",
        "uvicorn",
        "backend.main:app",
        "--reload",
        "--reload-dir",
        "backend",
        "--host",
        host,
        "--port",
        String(apiPort),
      ],
      model,
    );
  }
  await waitFor("后端", api, false, hasApi);

  if (!hasWeb) {
    const installed = "frontend/node_modules/.package-lock.json";
    if (
      !existsSync("frontend/node_modules/.bin/next.cmd") ||
      !existsSync(installed) ||
      statSync(installed).mtimeMs <
        statSync("frontend/package-lock.json").mtimeMs
    ) {
      run(
        cmd,
        ["/d", "/c", "npm.cmd --prefix frontend ci"],
        "前端依赖安装失败，请检查 Node.js、npm 和网络。",
      );
    }
    launch(
      "前端",
      cmd,
      [
        "/d",
        "/c",
        "npm.cmd --prefix frontend run dev -- --hostname 127.0.0.1 --port " +
          webPort,
      ],
      { AUDIT_API_ORIGIN: api },
    );
  }
  await waitFor("前端及接口代理", web, true, hasWeb);
  if (!process.argv.includes("--no-open")) {
    const opened = spawnSync(cmd, ["/d", "/c", "start", web], {
      stdio: "ignore",
    });
    if (opened.status !== 0) console.log("请手动打开 " + web);
  }
  if (!owned.size) return;
  console.log(
    "\n请保留此窗口。按回车停止本窗口启动的" +
      [...owned.values()].join("和") +
      "。",
  );
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (s) => {
    if (/[\r\n]/.test(s)) stop(0);
  });
}

process.on("SIGINT", () => stop(0));
main().catch(fail);
