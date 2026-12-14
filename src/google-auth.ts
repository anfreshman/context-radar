import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import http from "node:http";
import { googleTokenPath, loadConfig, resolveDataDir, saveConfig } from "./config.ts";

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/tasks.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

function getArg(flag: string): string {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? (process.argv[idx + 1] ?? "") : "";
}

function openBrowser(url: string) {
  if (process.platform === "win32") {
    execFile("cmd.exe", ["/d", "/s", "/c", "start", "", url], { windowsHide: true }, () => {});
  } else if (process.platform === "darwin") {
    execFile("open", [url], () => {});
  } else {
    execFile("xdg-open", [url], () => {});
  }
}

async function main() {
  const dataDir = resolveDataDir(getArg("--data-dir"));
  const config = loadConfig(dataDir);
  const clientId = getArg("--client-id") || process.env.GOOGLE_CLIENT_ID || config.googleClientId;
  const clientSecret = getArg("--client-secret") || process.env.GOOGLE_CLIENT_SECRET || config.googleClientSecret;

  if (!clientId) {
    console.error(
      "缺少 Google OAuth Client ID。\n用法：node scripts/google-login.mjs --client-id <CLIENT_ID> [--client-secret <SECRET>]\n或在看板「连接与设置」中先保存 Google Client ID。",
    );
    process.exit(1);
  }

  saveConfig(dataDir, { googleClientId: clientId, googleClientSecret: clientSecret });

  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("hex");

  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", SCOPES);
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);

  console.log(`\n请在浏览器中完成 Google 只读授权（Gmail / Calendar / Drive / Tasks）：\n${authUrl.toString()}\n`);
  openBrowser(authUrl.toString());

  const code = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("授权超时（3 分钟），请重试")), 180_000);
    server.on("request", (req, res) => {
      const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
      if (url.pathname !== "/oauth2callback") {
        res.statusCode = 404;
        res.end("Not found");
        return;
      }
      const err = url.searchParams.get("error");
      const gotState = url.searchParams.get("state");
      const gotCode = url.searchParams.get("code");
      if (err || !gotCode || gotState !== state) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end("<h2>授权失败，请返回终端查看详情。</h2>");
        clearTimeout(timer);
        reject(new Error(err || "Invalid OAuth callback state/code"));
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end("<h2>Context Radar Google 授权成功！可以关闭此页面。</h2>");
      clearTimeout(timer);
      resolve(gotCode);
    });
  }).finally(() => server.close());

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });
  if (clientSecret) body.set("client_secret", clientSecret);

  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const tokenJson = (await tokenResp.json()) as Record<string, any>;
  if (!tokenResp.ok || !tokenJson.access_token) {
    throw new Error(`换取 Token 失败: ${JSON.stringify(tokenJson)}`);
  }

  let email = "";
  try {
    const userResp = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (userResp.ok) {
      const info = (await userResp.json()) as { email?: string };
      email = info.email ?? "";
    }
  } catch {
    // Email lookup is optional.
  }

  const outFile = googleTokenPath(dataDir);
  writeFileSync(
    outFile,
    JSON.stringify(
      {
        access_token: tokenJson.access_token,
        refresh_token: tokenJson.refresh_token,
        expires_at: Date.now() + Number(tokenJson.expires_in ?? 3600) * 1000,
        scope: tokenJson.scope ?? SCOPES,
        email,
        client_id: clientId,
        client_secret: clientSecret,
      },
      null,
      2,
    ),
    { encoding: "utf8", mode: 0o600 },
  );

  console.log(`授权成功！账号：${email || "已验证"}，凭据已保存至 ${outFile}`);
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
