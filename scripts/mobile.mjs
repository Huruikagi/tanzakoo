import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { startLan } from "./mobile-lan.mjs";

export function identity(status) {
  const login = status.User?.[status.Self?.UserID]?.LoginName;
  const host = status.Self?.DNSName?.replace(/\.$/, "").toLowerCase();
  if (
    status.BackendState !== "Running" ||
    !login ||
    !host?.endsWith(".ts.net") ||
    status.Self.Tags?.length
  ) {
    throw new Error("PCを個人のTailscaleアカウントで接続してください。タグ付き端末は対象外です。");
  }
  return { login, host };
}

export function inUse(config) {
  return (
    !!config &&
    (!!config.TCP?.["8443"] ||
      [config.Web, config.AllowFunnel].some((map) =>
        Object.keys(map ?? {}).some((key) => key.endsWith(":8443")),
      ) ||
      Object.values(config.Foreground ?? {}).some(inUse))
  );
}

function start() {
  const installed = resolve(process.env.ProgramFiles ?? ".", "Tailscale", "tailscale.exe");
  const cli = existsSync(installed) ? installed : "tailscale";
  const read = (...args) =>
    JSON.parse(
      execFileSync(cli, [...args, "--json"], {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
        stdio: ["ignore", "pipe", "inherit"],
      }),
    );
  const { login, host } = identity(read("status"));
  if (inUse(read("serve", "status")))
    throw new Error("Tailscaleの8443番は使用中です。既存の設定は変更しません。");

  return launch({ TANZAKOO_MOBILE_LOGIN: login, TANZAKOO_MOBILE_HOST: host }, (port, app) => {
    const target = "http://127.0.0.1:" + port;
    if (inUse(read("serve", "status"))) throw new Error("Tailscaleの8443番が使用中です。");
    console.log("iPhoneのSafariで開くURL  https://" + host + ":8443/");
    // The foreground session belongs to this process. Never use Funnel, --bg or reset.
    const proxy = spawn(cli, ["serve", "--https=8443", target], { stdio: "inherit" });
    app.once("exit", () => {
      if (proxy.exitCode === null) proxy.kill();
    });
    proxy.on("error", (err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
    proxy.on("exit", () => {
      if (app.exitCode === null && app.signalCode === null)
        console.error("Tailscale Serveが停止しました。PCアプリを終了してから再起動してください。");
    });
  });
}

async function launch(settings, connect, authorization) {
  // Use the project's mise-managed pnpm and an embedded frontend, without a dev server.
  const pnpm = process.env.npm_execpath;
  const build = ["run", "build:mobile-host"];
  if (/\.[cm]?js$/i.test(pnpm)) {
    execFileSync(process.execPath, [pnpm, ...build], { stdio: "inherit" });
  } else {
    execFileSync(pnpm, build, { stdio: "inherit" });
  }
  const exe = resolve(process.env.CARGO_TARGET_DIR || "src-tauri/target", "debug", "tanzakoo.exe");
  const app = spawn(exe, [], {
    stdio: [authorization ? "pipe" : "inherit", "pipe", "inherit"],
    env: { ...process.env, ...settings },
  });
  // Do not pass the LAN password in argv or an environment inherited by AI tools.
  if (authorization) {
    app.stdin.on("error", () => console.error("LAN認証の初期化に失敗しました。"));
    app.stdin.end(authorization + "\n");
  }
  let connected = false;
  let closed = false;
  app.on("exit", (code) => {
    closed = true;
    if (code) process.exitCode = code;
  });
  app.on("error", (err) => {
    closed = true;
    console.error(err.message);
    process.exitCode = 1;
  });
  for await (const line of createInterface({ input: app.stdout })) {
    const match = /^TANZAKOO_MOBILE_PORT=(\d+)$/.exec(line);
    if (!match || closed || connected) continue;
    connected = true;
    connect(Number(match[1]), app);
  }
  if (!connected)
    throw new Error("個人版を開始できませんでした。PCで起動済みのTanzakooを確認してください。");
}

if (import.meta.main) {
  const lan = process.argv.includes("--lan");
  Promise.resolve()
    .then(() => (lan ? startLan(launch) : start()))
    .catch((error) => {
      console.error(
        error.code === "ENOENT" && !lan
          ? "Tailscaleをインストールして接続してください。"
          : error.message,
      );
      process.exitCode = 1;
    });
}
