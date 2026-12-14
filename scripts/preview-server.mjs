// src/preview-server.ts
import { spawn } from "node:child_process";
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import http from "node:http";
import path2 from "node:path";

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

// src/preview-server.ts
function getArg(flag, fallback = "") {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] ?? fallback : fallback;
}
var port = Number(getArg("--port", process.env.PORT || "4173"));
var dataDir = resolveDataDir(getArg("--data-dir"));
var serverScript = path2.join(import.meta.dirname, "mcp-server.mjs");
var dashboardFile = path2.join(import.meta.dirname, "dashboard.html");
if (!existsSync2(serverScript) || !existsSync2(dashboardFile)) {
  console.error("Build artifacts missing. Run `npm run build` first.");
  process.exit(1);
}
var mcp = spawn(
  process.execPath,
  ["--disable-warning=ExperimentalWarning", serverScript, "--data-dir", dataDir],
  { stdio: ["pipe", "pipe", "inherit"] }
);
var pending = /* @__PURE__ */ new Map();
var stdoutBuf = "";
var rpcId = 1;
mcp.stdout.on("data", (chunk) => {
  stdoutBuf += chunk.toString("utf8");
  while (true) {
    const nl = stdoutBuf.indexOf("\n");
    if (nl === -1) break;
    const line = stdoutBuf.slice(0, nl).trim();
    stdoutBuf = stdoutBuf.slice(nl + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      const cb = pending.get(msg.id);
      if (cb) {
        pending.delete(msg.id);
        cb(msg);
      }
    } catch {
    }
  }
});
function callMcp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = rpcId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`MCP RPC timeout: ${method}`));
    }, 3e4);
    pending.set(id, (resp) => {
      clearTimeout(timer);
      resolve(resp);
    });
    mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}
`);
  });
}
await callMcp("initialize", {
  protocolVersion: "2025-03-26",
  clientInfo: { name: "context-radar-local-preview", version: "2.0.0" }
});
var HOST_SHELL_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Context Radar \u2014 \u672C\u5730\u4FA7\u680F\u9884\u89C8</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0b0e14;
      color: #e6ebf4;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      display: flex;
      flex-direction: column;
    }
    body.light { background: #eef1f5; color: #101828; }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 18px;
      border-bottom: 1px solid rgba(128,128,128,0.2);
      font-size: 12.5px;
    }
    .bar-left { display: flex; align-items: center; gap: 10px; }
    .pill {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid rgba(128,128,128,0.3);
      background: transparent;
      color: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .pill.active { background: #2563eb; border-color: #2563eb; color: #fff; }
    .stage {
      flex: 1;
      display: flex;
      justify-content: center;
      align-items: stretch;
      padding: 16px;
      gap: 16px;
    }
    .frame-wrap {
      width: 410px;
      max-width: 100%;
      height: calc(100vh - 82px);
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid rgba(128,128,128,0.28);
      box-shadow: 0 20px 50px rgba(0,0,0,0.35);
      transition: width 180ms ease;
    }
    .frame-wrap.wide { width: 1060px; }
    iframe { width: 100%; height: 100%; border: 0; display: block; }
    .chat-box {
      width: 340px;
      max-width: 100%;
      height: calc(100vh - 82px);
      border-radius: 14px;
      border: 1px solid rgba(128,128,128,0.22);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow-y: auto;
      font-size: 12px;
      background: rgba(128,128,128,0.06);
    }
    .chat-msg {
      padding: 9px 11px;
      border-radius: 10px;
      border: 1px solid rgba(128,128,128,0.2);
      white-space: pre-wrap;
      line-height: 1.5;
    }
    @media (max-width: 820px) { .chat-box { display: none; } }
  </style>
</head>
<body>
  <header class="bar">
    <div class="bar-left">
      <strong>Context Radar \u672C\u5730\u5B9E\u65F6\u9884\u89C8</strong>
      <span style="opacity:0.65">\u76F4\u8FDE\u672C\u673A SQLite\uFF08127.0.0.1 \u4EC5\u672C\u673A\u53EF\u8BBF\u95EE\uFF09</span>
    </div>
    <div class="bar-left">
      <button id="btn-side" class="pill active">\u4FA7\u680F\u6A21\u5F0F 410px</button>
      <button id="btn-wide" class="pill">\u5168\u9875\u6A21\u5F0F</button>
      <button id="btn-theme" class="pill">\u5207\u6362\u4EAE/\u6697\u8272</button>
    </div>
  </header>
  <main class="stage">
    <div id="wrap" class="frame-wrap">
      <iframe id="app-frame" src="/app"></iframe>
    </div>
    <aside class="chat-box" id="chat-log">
      <strong>\u5BF9\u8BDD\u63A5\u6536\u533A\uFF08\u9884\u89C8\u6A21\u62DF\uFF09</strong>
      <div style="opacity:0.7">\u5F53\u4F60\u5728\u5DE6\u4FA7\u5361\u7247\u70B9\u51FB\u300C\u786E\u8BA4\u5E76\u5E26\u5165\u5904\u7406\u300D\u300C\u5E26\u5165\u5BF9\u8BDD\u300D\u6216\u300C\u5728\u5F53\u524D\u5BF9\u8BDD\u7EED\u63A5\u300D\u65F6\uFF0C\u53D1\u9001\u7ED9 Antigravity \u5BF9\u8BDD\u6846\u7684\u6307\u4EE4\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002</div>
    </aside>
  </main>
  <script>
    let theme = "dark";
    const frame = document.getElementById("app-frame");
    const wrap = document.getElementById("wrap");
    const chatLog = document.getElementById("chat-log");

    function postToApp(msg) {
      frame.contentWindow?.postMessage(msg, "*");
    }

    window.addEventListener("message", async (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;
      const { id, method, params } = msg;

      if (method === "ui/initialize") {
        postToApp({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: params?.protocolVersion || "2025-11-21",
            hostInfo: { name: "Context Radar Local Preview", version: "2.0.0" },
            hostCapabilities: {
              openLinks: {},
              serverTools: {},
              message: { text: {} },
              updateModelContext: { text: {} },
            },
            hostContext: { theme },
          },
        });
        return;
      }

      if (method === "tools/call" && id !== undefined) {
        const res = await fetch("/rpc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ method: "tools/call", params }),
        });
        const rpcResp = await res.json();
        postToApp({ jsonrpc: "2.0", id, result: rpcResp.result, error: rpcResp.error });
        return;
      }

      if (method === "ui/message" && id !== undefined) {
        const text = (params?.content || []).map((c) => c.text || "").join("\\n");
        const box = document.createElement("div");
        box.className = "chat-msg";
        box.textContent = text;
        chatLog.appendChild(box);
        postToApp({ jsonrpc: "2.0", id, result: {} });
        return;
      }

      if (method === "ui/open-link" && id !== undefined) {
        if (params?.url && /^https?:\\/\\//i.test(params.url)) window.open(params.url, "_blank", "noopener");
        postToApp({ jsonrpc: "2.0", id, result: {} });
        return;
      }

      if (id !== undefined) {
        postToApp({ jsonrpc: "2.0", id, result: {} });
      }
    });

    document.getElementById("btn-side").onclick = () => {
      wrap.classList.remove("wide");
      document.getElementById("btn-side").classList.add("active");
      document.getElementById("btn-wide").classList.remove("active");
    };
    document.getElementById("btn-wide").onclick = () => {
      wrap.classList.add("wide");
      document.getElementById("btn-wide").classList.add("active");
      document.getElementById("btn-side").classList.remove("active");
    };
    document.getElementById("btn-theme").onclick = () => {
      theme = theme === "dark" ? "light" : "dark";
      document.body.classList.toggle("light", theme === "light");
      postToApp({ jsonrpc: "2.0", method: "ui/notifications/host-context-changed", params: { theme } });
    };
  </script>
</body>
</html>`;
var server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HOST_SHELL_HTML);
    return;
  }
  if (req.method === "GET" && url.pathname === "/app") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(readFileSync2(dashboardFile, "utf8"));
    return;
  }
  if (req.method === "POST" && url.pathname === "/rpc") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const rpcResp = await callMcp(body.method, body.params ?? {});
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(rpcResp));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { code: -32603, message: String(err?.message ?? err) } }));
    }
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});
server.listen(port, "127.0.0.1", () => {
  console.log(`
Context Radar \u672C\u5730\u5B9E\u65F6\u9884\u89C8\u5DF2\u542F\u52A8\uFF1Ahttp://127.0.0.1:${port}`);
  console.log(`\u6570\u636E\u76EE\u5F55\uFF08\u4E25\u683C\u672C\u5730\uFF09\uFF1A${dataDir}`);
  console.log(`\u6309 Ctrl+C \u505C\u6B62\u9884\u89C8\u670D\u52A1\u3002
`);
});
function shutdown() {
  server.close();
  mcp.stdin.end();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
