// src/google-auth.ts
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync as writeFileSync2 } from "node:fs";
import http from "node:http";

// src/config.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
var POINTER_FILE = path.join(os.homedir(), ".gemini", "config", ".context-radar-data-dir");
var PLUGIN_DATA_DIR = path.join(os.homedir(), ".gemini", "antigravity", "plugin_data", "context-radar");
var DEFAULT_DATA_DIR = path.join(os.homedir(), ".gemini", "config", "context-radar-data");
function isInsideTempDir(targetPath) {
  const normTarget = path.resolve(targetPath).toLowerCase();
  const normTmp = path.resolve(os.tmpdir()).toLowerCase();
  return normTarget === normTmp || normTarget.startsWith(`${normTmp}${path.sep}`);
}
function resolveDataDir(explicitDir) {
  const workerOverride = process.env.CONTEXT_RADAR_INSIDE_WORKER === "1" ? process.env.CONTEXT_RADAR_DATA_DIR?.trim() : "";
  const candidate = workerOverride || explicitDir?.trim() || process.env.CONTEXT_RADAR_DATA_DIR?.trim() || process.env.PLUGIN_DATA?.trim();
  if (candidate) {
    mkdirSync(candidate, { recursive: true });
    const isCliDataDir = /[\\/]antigravity-cli[\\/]/i.test(candidate);
    let pointerAlreadyHasDb = false;
    if (isCliDataDir && existsSync(POINTER_FILE)) {
      try {
        const cur = readFileSync(POINTER_FILE, "utf8").trim();
        pointerAlreadyHasDb = Boolean(cur && existsSync(path.join(cur, "radar.db")));
      } catch {
        pointerAlreadyHasDb = false;
      }
    }
    if (!workerOverride && !isInsideTempDir(candidate) && process.env.CONTEXT_RADAR_NO_POINTER !== "1" && !(isCliDataDir && pointerAlreadyHasDb)) {
      try {
        mkdirSync(path.dirname(POINTER_FILE), { recursive: true });
        writeFileSync(POINTER_FILE, candidate, "utf8");
      } catch {
      }
    }
    return candidate;
  }
  try {
    if (existsSync(POINTER_FILE)) {
      const saved = readFileSync(POINTER_FILE, "utf8").trim();
      if (saved && !isInsideTempDir(saved) && existsSync(saved)) {
        return saved;
      }
    }
  } catch {
  }
  if (existsSync(PLUGIN_DATA_DIR)) {
    return PLUGIN_DATA_DIR;
  }
  mkdirSync(DEFAULT_DATA_DIR, { recursive: true });
  return DEFAULT_DATA_DIR;
}
function defaultWorkspaceRoots() {
  const home = os.homedir();
  const candidates = [
    path.join(home, "code"),
    path.join(home, "Code"),
    path.join(home, "projects"),
    path.join(home, "Projects"),
    path.join(home, "workspace"),
    path.join(home, "dev")
  ];
  const seen = /* @__PURE__ */ new Set();
  const roots = [];
  for (const dir of candidates) {
    const key = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    if (existsSync(dir)) {
      seen.add(key);
      roots.push(dir);
    }
  }
  return roots;
}
function defaultConfig() {
  return {
    workspaceRoots: defaultWorkspaceRoots(),
    feishuWebhookUrl: "",
    feishuNotifyEnabled: false,
    googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    maxSessionAgeDays: 30,
    sessionStartMaxItems: 4,
    autoSyncMinutes: 30,
    ignoredRepos: [],
    strictPrivacyMode: true,
    autonomousHeadlessEnabled: true,
    language: "auto"
  };
}
function configPath(dataDir) {
  return path.join(dataDir, "config.json");
}
function googleTokenPath(dataDir) {
  return path.join(dataDir, "google-tokens.json");
}
function loadConfig(dataDir) {
  const defaults = defaultConfig();
  const file = configPath(dataDir);
  if (!existsSync(file)) return defaults;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const lang = parsed.language;
    const validLang = lang === "zh" || lang === "en" || lang === "auto" ? lang : "auto";
    const roots = Array.isArray(parsed.workspaceRoots) ? parsed.workspaceRoots : typeof parsed.workspaceRoots === "string" ? [parsed.workspaceRoots] : defaults.workspaceRoots;
    return {
      ...defaults,
      ...parsed,
      workspaceRoots: roots,
      ignoredRepos: Array.isArray(parsed.ignoredRepos) ? parsed.ignoredRepos : defaults.ignoredRepos,
      strictPrivacyMode: parsed.strictPrivacyMode !== false,
      autonomousHeadlessEnabled: parsed.autonomousHeadlessEnabled !== false,
      language: validLang
    };
  } catch {
    return defaults;
  }
}
function saveConfig(dataDir, patch) {
  const current = loadConfig(dataDir);
  const next = {
    ...current,
    ...patch,
    workspaceRoots: patch.workspaceRoots ? patch.workspaceRoots.map((s) => s.trim()).filter(Boolean) : current.workspaceRoots,
    ignoredRepos: patch.ignoredRepos ? patch.ignoredRepos.map((s) => s.trim()).filter(Boolean) : current.ignoredRepos
  };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(configPath(dataDir), JSON.stringify(next, null, 2), "utf8");
  return next;
}

// src/google-auth.ts
var SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/tasks.readonly",
  "https://www.googleapis.com/auth/userinfo.email"
].join(" ");
function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] ?? "" : "";
}
function openBrowser(url) {
  if (process.platform === "win32") {
    execFile("cmd.exe", ["/d", "/s", "/c", "start", "", url], { windowsHide: true }, () => {
    });
  } else if (process.platform === "darwin") {
    execFile("open", [url], () => {
    });
  } else {
    execFile("xdg-open", [url], () => {
    });
  }
}
async function main() {
  const dataDir = resolveDataDir(getArg("--data-dir"));
  const config = loadConfig(dataDir);
  const clientId = getArg("--client-id") || process.env.GOOGLE_CLIENT_ID || config.googleClientId;
  const clientSecret = getArg("--client-secret") || process.env.GOOGLE_CLIENT_SECRET || config.googleClientSecret;
  if (!clientId) {
    console.error(
      "\u7F3A\u5C11 Google OAuth Client ID\u3002\n\u7528\u6CD5\uFF1Anode scripts/google-login.mjs --client-id <CLIENT_ID> [--client-secret <SECRET>]\n\u6216\u5728\u770B\u677F\u300C\u8FDE\u63A5\u4E0E\u8BBE\u7F6E\u300D\u4E2D\u5148\u4FDD\u5B58 Google Client ID\u3002"
    );
    process.exit(1);
  }
  saveConfig(dataDir, { googleClientId: clientId, googleClientSecret: clientSecret });
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("hex");
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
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
  console.log(`
\u8BF7\u5728\u6D4F\u89C8\u5668\u4E2D\u5B8C\u6210 Google \u53EA\u8BFB\u6388\u6743\uFF08Gmail / Calendar / Drive / Tasks\uFF09\uFF1A
${authUrl.toString()}
`);
  openBrowser(authUrl.toString());
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("\u6388\u6743\u8D85\u65F6\uFF083 \u5206\u949F\uFF09\uFF0C\u8BF7\u91CD\u8BD5")), 18e4);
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
        res.end("<h2>\u6388\u6743\u5931\u8D25\uFF0C\u8BF7\u8FD4\u56DE\u7EC8\u7AEF\u67E5\u770B\u8BE6\u60C5\u3002</h2>");
        clearTimeout(timer);
        reject(new Error(err || "Invalid OAuth callback state/code"));
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end("<h2>Context Radar Google \u6388\u6743\u6210\u529F\uFF01\u53EF\u4EE5\u5173\u95ED\u6B64\u9875\u9762\u3002</h2>");
      clearTimeout(timer);
      resolve(gotCode);
    });
  }).finally(() => server.close());
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier
  });
  if (clientSecret) body.set("client_secret", clientSecret);
  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  const tokenJson = await tokenResp.json();
  if (!tokenResp.ok || !tokenJson.access_token) {
    throw new Error(`\u6362\u53D6 Token \u5931\u8D25: ${JSON.stringify(tokenJson)}`);
  }
  let email = "";
  try {
    const userResp = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` }
    });
    if (userResp.ok) {
      const info = await userResp.json();
      email = info.email ?? "";
    }
  } catch {
  }
  const outFile = googleTokenPath(dataDir);
  writeFileSync2(
    outFile,
    JSON.stringify(
      {
        access_token: tokenJson.access_token,
        refresh_token: tokenJson.refresh_token,
        expires_at: Date.now() + Number(tokenJson.expires_in ?? 3600) * 1e3,
        scope: tokenJson.scope ?? SCOPES,
        email,
        client_id: clientId,
        client_secret: clientSecret
      },
      null,
      2
    ),
    { encoding: "utf8", mode: 384 }
  );
  console.log(`\u6388\u6743\u6210\u529F\uFF01\u8D26\u53F7\uFF1A${email || "\u5DF2\u9A8C\u8BC1"}\uFF0C\u51ED\u636E\u5DF2\u4FDD\u5B58\u81F3 ${outFile}`);
}
main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
