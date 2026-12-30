import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { BlockList, connect, isIPv4 } from "node:net";
import { createServer } from "node:tls";
import { fileURLToPath } from "node:url";

export function network({ ip, prefix }) {
  if (
    !isIPv4(ip) ||
    !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) ||
    !Number.isInteger(prefix) ||
    prefix < 8 ||
    prefix > 32
  ) {
    throw new Error("自宅のプライベートネットワークに接続してください。");
  }
  const subnet = new BlockList();
  subnet.addSubnet(ip, prefix);
  return (address) => isIPv4(address) && subnet.check(address);
}

export function lanConfig() {
  if (process.platform !== "win32") throw new Error("LAN接続にはWindowsとPowerShell 7が必要です。");
  return JSON.parse(
    execFileSync(
      "pwsh.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-File",
        fileURLToPath(new URL("./mobile-lan.ps1", import.meta.url)),
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    ),
  );
}

export function startLan(launch) {
  const config = lanConfig();
  const { host, ip, key, cert } = config;
  const inSubnet = network(config);
  const password = randomBytes(8).toString("hex");
  const fingerprint = new X509Certificate(cert).fingerprint256;
  return launch(
    {
      TANZAKOO_MOBILE_HOST: host,
      TANZAKOO_LAN_IP: ip,
    },
    (port, app) => {
      // Terminate TLS only. Axum handles the original HTTP request, including
      // Basic authentication, the exact Host/Origin pair and request size limits.
      const clients = new Set();
      const server = createServer(
        { key, cert, minVersion: "TLSv1.2", handshakeTimeout: 10000 },
        (client) => {
          if (!inSubnet(client.remoteAddress)) return client.destroy();
          const upstream = connect(port, "127.0.0.1");
          const close = () => {
            client.destroy();
            upstream.destroy();
          };
          for (const socket of [client, upstream]) {
            socket.on("error", close);
            socket.on("close", close);
            socket.setTimeout(90000, close);
          }
          client.pipe(upstream).pipe(client);
        },
      );
      server.maxConnections = 24;
      server.on("connection", (socket) => {
        if (!inSubnet(socket.remoteAddress)) return socket.destroy();
        clients.add(socket);
        socket.once("close", () => clients.delete(socket));
      });
      app.once("exit", () => {
        server.close();
        for (const client of clients) client.destroy();
      });
      server.on("error", (error) => {
        console.error(
          "LAN接続を開始できません。PCアプリを終了して設定を確認してください。",
          error.message,
        );
        process.exitCode = 1;
      });
      server.listen({ host: ip, port: 8443 }, () => {
        console.log("iPhoneのSafariで開くURL  https://" + host + ":8443/");
        console.log("名前が解決できない場合  https://" + ip + ":8443/");
        console.log("証明書のSHA-256  " + fingerprint);
        console.log("ユーザー名  i");
        console.log("今回のパスワード  " + password);
      });
    },
    "Basic " +
      Buffer.from("i:" + password).toString("base64") +
      "\n" +
      randomBytes(32).toString("hex"),
  );
}
