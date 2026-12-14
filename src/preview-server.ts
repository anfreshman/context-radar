import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { resolveDataDir } from "./config.ts";

function getArg(flag: string, fallback = ""): string {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? (process.argv[idx + 1] ?? fallback) : fallback;
}

const port = Number(getArg("--port", process.env.PORT || "4173"));
const dataDir = resolveDataDir(getArg("--data-dir"));
const serverScript = path.join(import.meta.dirname, "mcp-server.mjs");
const dashboardFile = path.join(import.meta.dirname, "dashboard.html");

if (!existsSync(serverScript) || !existsSync(dashboardFile)) {
  console.error("Build artifacts missing. Run `npm run build` first.");
  process.exit(1);
}

const mcp = spawn(
  process.execPath,
  ["--disable-warning=ExperimentalWarning", serverScript, "--data-dir", dataDir],
  { stdio: ["pipe", "pipe", "inherit"] },
);

const pending = new Map<number, (resp: any) => void>();
let stdoutBuf = "";
let rpcId = 1;

mcp.stdout.on("data", (chunk: Buffer) => {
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
      // Ignore non-JSON lines.
    }
  }
});

function callMcp(method: string, params: Record<string, unknown> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = rpcId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`MCP RPC timeout: ${method}`));
    }, 30_000);
    pending.set(id, (resp) => {
      clearTimeout(timer);
      resolve(resp);
    });
    mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

await callMcp("initialize", {
  protocolVersion: "2025-03-26",
  clientInfo: { name: "context-radar-local-preview", version: "2.0.0" },
});

const HOST_SHELL_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Context Radar — 本地侧栏预览</title>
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
      <strong>Context Radar 本地实时预览</strong>
      <span style="opacity:0.65">直连本机 SQLite（127.0.0.1 仅本机可访问）</span>
    </div>
    <div class="bar-left">
      <button id="btn-side" class="pill active">侧栏模式 410px</button>
      <button id="btn-wide" class="pill">全页模式</button>
      <button id="btn-theme" class="pill">切换亮/暗色</button>
    </div>
  </header>
  <main class="stage">
    <div id="wrap" class="frame-wrap">
      <iframe id="app-frame" src="/app"></iframe>
    </div>
    <aside class="chat-box" id="chat-log">
      <strong>对话接收区（预览模拟）</strong>
      <div style="opacity:0.7">当你在左侧卡片点击「确认并带入处理」「带入对话」或「在当前对话续接」时，发送给 Antigravity 对话框的指令会显示在这里。</div>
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HOST_SHELL_HTML);
    return;
  }
  if (req.method === "GET" && url.pathname === "/app") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(readFileSync(dashboardFile, "utf8"));
    return;
  }
  if (req.method === "POST" && url.pathname === "/rpc") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        method: string;
        params?: Record<string, unknown>;
      };
      const rpcResp = await callMcp(body.method, body.params ?? {});
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(rpcResp));
    } catch (err: any) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { code: -32603, message: String(err?.message ?? err) } }));
    }
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

server.listen(port, "127.0.0.1", () => {
  console.log(`\nContext Radar 本地实时预览已启动：http://127.0.0.1:${port}`);
  console.log(`数据目录（严格本地）：${dataDir}`);
  console.log(`按 Ctrl+C 停止预览服务。\n`);
});

function shutdown() {
  server.close();
  mcp.stdin.end();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
