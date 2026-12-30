import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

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

async function start() {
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
    stdio: ["inherit", "pipe", "inherit"],
    env: { ...process.env, TANZAKOO_MOBILE_LOGIN: login, TANZAKOO_MOBILE_HOST: host },
  });
  let proxy;
  let closed = false;
  app.on("exit", (code) => {
    closed = true;
    if (proxy?.exitCode === null) proxy.kill();
    if (code) process.exitCode = code;
  });
  app.on("error", (err) => {
    closed = true;
    console.error(err.message);
    process.exitCode = 1;
  });
  for await (const line of createInterface({ input: app.stdout })) {
    const match = /^TANZAKOO_MOBILE_PORT=(\d+)$/.exec(line);
    if (!match || closed || proxy) continue;
    const target = "http://127.0.0.1:" + match[1];
    if (inUse(read("serve", "status"))) throw new Error("Tailscaleの8443番が使用中です。");
    console.log("iPhoneのSafariで開くURL  https://" + host + ":8443/");
    // The foreground session belongs to this process. Never use Funnel, --bg or reset.
    proxy = spawn(cli, ["serve", "--https=8443", target], { stdio: "inherit" });
    proxy.on("error", (err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
    proxy.on("exit", () => {
      if (!closed)
        console.error("Tailscale Serveが停止しました。PCアプリを終了してから再起動してください。");
    });
  }
  if (!proxy)
    throw new Error("個人版を開始できませんでした。PCで起動済みのTanzakooを確認してください。");
}

if (import.meta.main) {
  start().catch((error) => {
    console.error(
      error.code === "ENOENT" ? "Tailscaleをインストールして接続してください。" : error.message,
    );
    process.exitCode = 1;
  });
}
