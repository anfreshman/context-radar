// src/hooks/session-stop.ts
import { existsSync as existsSync4, readFileSync as readFileSync3 } from "node:fs";

// src/collectors/sessions.ts
import { existsSync as existsSync2, openSync, readFileSync, readSync, readdirSync, statSync, closeSync } from "node:fs";
import os from "node:os";
import path3 from "node:path";

// src/privacy.ts
import path from "node:path";
var SECRET_RULES = [
  { label: "PEM_PRIVATE_KEY", rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { label: "GITHUB_TOKEN", rx: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { label: "GITHUB_PAT", rx: /\bgithub_pat_[A-Za-z0-9_]{24,}\b/g },
  { label: "OPENAI_ANTHROPIC_KEY", rx: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { label: "GOOGLE_API_KEY", rx: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { label: "SLACK_TOKEN", rx: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g },
  { label: "FEISHU_WEBHOOK", rx: /https:\/\/open\.(?:feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\/[A-Za-z0-9_-]+/gi },
  { label: "BEARER_TOKEN", rx: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/gi },
  { label: "JWT", rx: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  {
    label: "INLINE_SECRET",
    rx: /((?:api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|app[_-]?secret|password|passwd)\s*[:=]\s*["']?)([^\s"',;}{]{8,})(["']?)/gi
  }
];
var sessionRedactedTotal = 0;
function redactSecrets(text) {
  if (!text) return { text: "", redactedCount: 0 };
  let out = text;
  let count = 0;
  for (const rule of SECRET_RULES) {
    if (rule.label === "INLINE_SECRET") {
      out = out.replace(rule.rx, (_m, prefix, _secret, suffix) => {
        count += 1;
        return `${prefix}[REDACTED]${suffix}`;
      });
    } else {
      out = out.replace(rule.rx, () => {
        count += 1;
        return `[REDACTED:${rule.label}]`;
      });
    }
  }
  if (count > 0) sessionRedactedTotal += count;
  return { text: out, redactedCount: count };
}
function sanitizeForStorage(text) {
  return redactSecrets(text).text;
}

// src/utils.ts
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path2 from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
function prettyPath(input) {
  if (!input) return "";
  return input.replace(/\\/g, "/");
}
function cleanText(text, maxLen = 280) {
  const single = text.replace(/\s+/g, " ").trim();
  const chars = [...single];
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join("")}\u2026` : single;
}
function extractUrls(text) {
  const matches = text.match(/https?:\/\/[^\s<>"'`)\]]+/g) ?? [];
  const cleaned = matches.map((u) => u.replace(/[.,;:!?]+$/, ""));
  return [...new Set(cleaned)].slice(0, 20);
}
function extractGithubRepos(text) {
  const repos = /* @__PURE__ */ new Set();
  for (const m of text.matchAll(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/(?:pull|issues)\/\d+)?/gi)) {
    const repo = m[1].replace(/\.git$/i, "");
    if (!repo.startsWith("settings/")) repos.add(repo);
  }
  return [...repos];
}

// src/collectors/sessions.ts
var MAX_BYTES_FULL_READ = 12 * 1024 * 1024;
var MAX_TURNS_STORED = 48;
var MAX_TURN_LEN = 1800;
function readBoundedUtf8(filePath, size) {
  if (size <= MAX_BYTES_FULL_READ) {
    return readFileSync(filePath, "utf8");
  }
  const headBytes = 96 * 1024;
  const tailBytes = 2 * 1024 * 1024;
  const fd = openSync(filePath, "r");
  try {
    const headBuf = Buffer.alloc(headBytes);
    const tailBuf = Buffer.alloc(tailBytes);
    const hRead = readSync(fd, headBuf, 0, headBytes, 0);
    const tRead = readSync(fd, tailBuf, 0, tailBytes, Math.max(0, size - tailBytes));
    const headText = headBuf.subarray(0, hRead).toString("utf8");
    const tailText = tailBuf.subarray(0, tRead).toString("utf8");
    const firstNewlineInTail = tailText.indexOf("\n");
    return `${headText}
${firstNewlineInTail >= 0 ? tailText.slice(firstNewlineInTail + 1) : tailText}`;
  } finally {
    closeSync(fd);
  }
}
function stripNoiseWrappers(text) {
  let out = text;
  const userReq = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(out);
  if (userReq?.[1]) {
    out = userReq[1];
  }
  out = out.replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, " ").replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, " ").replace(/<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>/gi, " ").replace(/<permissions instructions>[\s\S]*?<\/permissions instructions>/gi, " ").replace(/<collaboration_mode>[\s\S]*?<\/collaboration_mode>/gi, " ").replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, " ").replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/gi, " ").replace(/<command-name>[\s\S]*?<\/command-name>/gi, " ");
  return sanitizeForStorage(out.trim());
}
function inferWorkspaceCwd(text, workspaceRoots) {
  const counts = /* @__PURE__ */ new Map();
  const normalizedRoots = workspaceRoots.map((r) => prettyPath(r).replace(/\/+$/, ""));
  const normalizedText = text.replace(/\\\\/g, "/").replace(/\\/g, "/");
  for (const root of normalizedRoots) {
    if (!root) continue;
    const escaped = root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(`(${escaped}/[^/\\s"'\`<>|;,)]+)`, "gi");
    for (const m of normalizedText.matchAll(rx)) {
      const candidate = m[1].replace(/[.,;:]+$/, "");
      const key = process.platform === "win32" ? candidate.toLowerCase() : candidate;
      const existing = counts.get(key) ?? 0;
      counts.set(key, existing + 1);
    }
  }
  let best = "";
  let bestCount = 0;
  for (const [dir, count] of counts.entries()) {
    if (count > bestCount) {
      best = dir;
      bestCount = count;
    }
  }
  if (!best) return "";
  if (process.platform === "win32") {
    for (const root of normalizedRoots) {
      if (best.startsWith(`${root.toLowerCase()}/`)) {
        const sub = best.slice(root.length + 1);
        const diskPath = path3.join(root, sub);
        if (existsSync2(diskPath)) return diskPath;
      }
    }
  }
  return best;
}
function extractTextBlocks(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const item of content) {
    if (!item || typeof item !== "object") continue;
    const rec = item;
    if ((rec.type === "text" || rec.type === "input_text" || rec.type === "output_text") && typeof rec.text === "string") {
      parts.push(rec.text);
    }
  }
  return parts.join("\n");
}
function parseAntigravityTranscript(filePath, harness, raw, size, mtimeMs, workspaceRoots, cwdHint) {
  const convId = path3.basename(path3.resolve(path3.dirname(filePath), "../.."));
  const sessionId = `${harness}:${convId}`;
  const turns = [];
  let startedAt = "";
  let updatedAt = "";
  const pathHints = [];
  const allTextParts = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = typeof rec.created_at === "string" ? rec.created_at : "";
    if (ts) {
      if (!startedAt) startedAt = ts;
      updatedAt = ts;
    }
    if (rec.source === "USER_EXPLICIT" && rec.type === "USER_INPUT" && typeof rec.content === "string") {
      const cleaned = stripNoiseWrappers(rec.content);
      if (cleaned) {
        turns.push({
          sessionId,
          seq: turns.length + 1,
          role: "user",
          timestamp: ts || new Date(mtimeMs).toISOString(),
          content: cleanText(cleaned, MAX_TURN_LEN)
        });
        allTextParts.push(cleaned);
      }
    } else if (rec.source === "MODEL" && rec.type === "PLANNER_RESPONSE") {
      if (typeof rec.content === "string" && rec.content.trim()) {
        const cleaned = stripNoiseWrappers(rec.content);
        if (cleaned) {
          turns.push({
            sessionId,
            seq: turns.length + 1,
            role: "assistant",
            timestamp: ts || new Date(mtimeMs).toISOString(),
            content: cleanText(cleaned, MAX_TURN_LEN)
          });
          allTextParts.push(cleaned);
        }
      }
      if (Array.isArray(rec.tool_calls)) {
        for (const call of rec.tool_calls) {
          if (call && typeof call === "object") {
            const argsStr = typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments ?? "");
            if (argsStr) pathHints.push(argsStr);
          }
        }
      }
    }
  }
  if (turns.length === 0) return null;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t2) => t2.role === "user");
  const assistantTurns = turns.filter((t2) => t2.role === "assistant");
  const joinedText = `${allTextParts.join("\n")}
${pathHints.join("\n")}`;
  const inferredCwd = cwdHint || inferWorkspaceCwd(joinedText, workspaceRoots);
  const title = cleanText(userTurns[0]?.content || assistantTurns[0]?.content || convId, 76);
  return {
    record: {
      id: sessionId,
      harness,
      filePath,
      title,
      cwd: inferredCwd,
      gitBranch: "",
      startedAt: startedAt || fallbackIso,
      updatedAt: updatedAt || fallbackIso,
      messageCount: turns.length,
      lastUserPrompt: cleanText(userTurns[userTurns.length - 1]?.content ?? "", 260),
      lastAssistantSummary: cleanText(assistantTurns[assistantTurns.length - 1]?.content ?? "", 320),
      urls: extractUrls(joinedText),
      repos: extractGithubRepos(joinedText),
      fileSize: size,
      fileMtimeMs: mtimeMs
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t2, idx) => ({ ...t2, seq: idx + 1 }))
  };
}
function parseCodexTranscript(filePath, raw, size, mtimeMs, workspaceRoots, cwdHint) {
  let rawId = path3.basename(filePath, ".jsonl");
  let cwd = cwdHint || "";
  let gitBranch = "";
  let startedAt = "";
  let updatedAt = "";
  const turns = [];
  const allTextParts = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = typeof rec.timestamp === "string" ? rec.timestamp : "";
    if (ts) {
      if (!startedAt) startedAt = ts;
      updatedAt = ts;
    }
    const payload = rec.payload && typeof rec.payload === "object" ? rec.payload : {};
    if (rec.type === "session_meta") {
      if (typeof payload.id === "string" && payload.id) rawId = payload.id;
      else if (typeof payload.session_id === "string" && payload.session_id) rawId = payload.session_id;
      if (typeof payload.cwd === "string" && payload.cwd) cwd = payload.cwd;
      if (typeof payload.git?.branch === "string") gitBranch = payload.git.branch;
    } else if (rec.type === "turn_context") {
      if (typeof payload.cwd === "string" && payload.cwd) cwd = payload.cwd;
    } else if (rec.type === "response_item" && payload.type === "message") {
      const role = payload.role;
      if (role !== "user" && role !== "assistant") continue;
      const text = stripNoiseWrappers(extractTextBlocks(payload.content));
      if (!text || text.startsWith("# AGENTS.md instructions")) continue;
      turns.push({
        sessionId: `codex:${rawId}`,
        seq: turns.length + 1,
        role,
        timestamp: ts || new Date(mtimeMs).toISOString(),
        content: cleanText(text, MAX_TURN_LEN)
      });
      allTextParts.push(text);
    }
  }
  if (turns.length === 0) return null;
  const sessionId = `codex:${rawId}`;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t2) => t2.role === "user");
  const assistantTurns = turns.filter((t2) => t2.role === "assistant");
  const joined = allTextParts.join("\n");
  if (!cwd) cwd = inferWorkspaceCwd(joined, workspaceRoots);
  const title = cleanText(userTurns[0]?.content || assistantTurns[0]?.content || rawId, 76);
  return {
    record: {
      id: sessionId,
      harness: "codex",
      filePath,
      title,
      cwd,
      gitBranch,
      startedAt: startedAt || fallbackIso,
      updatedAt: updatedAt || fallbackIso,
      messageCount: turns.length,
      lastUserPrompt: cleanText(userTurns[userTurns.length - 1]?.content ?? "", 260),
      lastAssistantSummary: cleanText(assistantTurns[assistantTurns.length - 1]?.content ?? "", 320),
      urls: extractUrls(joined),
      repos: extractGithubRepos(joined),
      fileSize: size,
      fileMtimeMs: mtimeMs
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t2, idx) => ({ ...t2, sessionId, seq: idx + 1 }))
  };
}
function parseClaudeTranscript(filePath, raw, size, mtimeMs, workspaceRoots, cwdHint) {
  let rawId = path3.basename(filePath, ".jsonl");
  let customTitle = "";
  let cwd = cwdHint || "";
  let gitBranch = "";
  let startedAt = "";
  let updatedAt = "";
  const turns = [];
  const allTextParts = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    if (rec.isSidechain === true) continue;
    if (typeof rec.sessionId === "string" && rec.sessionId) rawId = rec.sessionId;
    if (typeof rec.cwd === "string" && rec.cwd) cwd = rec.cwd;
    if (typeof rec.gitBranch === "string" && rec.gitBranch) gitBranch = rec.gitBranch;
    if (rec.type === "custom-title" && typeof rec.customTitle === "string") customTitle = rec.customTitle;
    if (rec.type === "attachment" && rec.attachment?.snapshot?.workingDirectory) {
      cwd = String(rec.attachment.snapshot.workingDirectory);
    }
    const ts = typeof rec.timestamp === "string" ? rec.timestamp : "";
    if (ts) {
      if (!startedAt) startedAt = ts;
      updatedAt = ts;
    }
    if (rec.type === "user" || rec.type === "assistant") {
      const text = stripNoiseWrappers(extractTextBlocks(rec.message?.content));
      if (!text) continue;
      turns.push({
        sessionId: `claude:${rawId}`,
        seq: turns.length + 1,
        role: rec.type,
        timestamp: ts || new Date(mtimeMs).toISOString(),
        content: cleanText(text, MAX_TURN_LEN)
      });
      allTextParts.push(text);
    }
  }
  if (turns.length === 0) return null;
  const sessionId = `claude:${rawId}`;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t2) => t2.role === "user");
  const assistantTurns = turns.filter((t2) => t2.role === "assistant");
  const joined = allTextParts.join("\n");
  if (!cwd) cwd = inferWorkspaceCwd(joined, workspaceRoots);
  const title = cleanText(customTitle || userTurns[0]?.content || assistantTurns[0]?.content || rawId, 76);
  return {
    record: {
      id: sessionId,
      harness: "claude",
      filePath,
      title,
      cwd,
      gitBranch,
      startedAt: startedAt || fallbackIso,
      updatedAt: updatedAt || fallbackIso,
      messageCount: turns.length,
      lastUserPrompt: cleanText(userTurns[userTurns.length - 1]?.content ?? "", 260),
      lastAssistantSummary: cleanText(assistantTurns[assistantTurns.length - 1]?.content ?? "", 320),
      urls: extractUrls(joined),
      repos: extractGithubRepos(joined),
      fileSize: size,
      fileMtimeMs: mtimeMs
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t2, idx) => ({ ...t2, sessionId, seq: idx + 1 }))
  };
}
function parseOpenClawTranscript(filePath, raw, size, mtimeMs, workspaceRoots, cwdHint) {
  const rawId = path3.basename(filePath, ".jsonl");
  const sessionId = `openclaw:${rawId}`;
  let startedAt = "";
  let updatedAt = "";
  const turns = [];
  const allTextParts = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = typeof rec.timestamp === "string" ? rec.timestamp : "";
    if (ts) {
      if (!startedAt) startedAt = ts;
      updatedAt = ts;
    }
    if (rec.type === "message" && (rec.message?.role === "user" || rec.message?.role === "assistant")) {
      const text = stripNoiseWrappers(extractTextBlocks(rec.message?.content));
      if (!text) continue;
      turns.push({
        sessionId,
        seq: turns.length + 1,
        role: rec.message.role,
        timestamp: ts || new Date(mtimeMs).toISOString(),
        content: cleanText(text, MAX_TURN_LEN)
      });
      allTextParts.push(text);
    }
  }
  if (turns.length === 0) return null;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t2) => t2.role === "user");
  const assistantTurns = turns.filter((t2) => t2.role === "assistant");
  const joined = allTextParts.join("\n");
  const cwd = cwdHint || inferWorkspaceCwd(joined, workspaceRoots);
  const title = cleanText(userTurns[0]?.content || assistantTurns[0]?.content || rawId, 76);
  return {
    record: {
      id: sessionId,
      harness: "openclaw",
      filePath,
      title,
      cwd,
      gitBranch: "",
      startedAt: startedAt || fallbackIso,
      updatedAt: updatedAt || fallbackIso,
      messageCount: turns.length,
      lastUserPrompt: cleanText(userTurns[userTurns.length - 1]?.content ?? "", 260),
      lastAssistantSummary: cleanText(assistantTurns[assistantTurns.length - 1]?.content ?? "", 320),
      urls: extractUrls(joined),
      repos: extractGithubRepos(joined),
      fileSize: size,
      fileMtimeMs: mtimeMs
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t2, idx) => ({ ...t2, seq: idx + 1 }))
  };
}
function parseSessionFile(filePath, harness, workspaceRoots, cwdHint) {
  if (!existsSync2(filePath)) return null;
  const st = statSync(filePath);
  if (st.size === 0) return null;
  const raw = readBoundedUtf8(filePath, st.size);
  switch (harness) {
    case "antigravity":
    case "antigravity-cli":
      return parseAntigravityTranscript(filePath, harness, raw, st.size, st.mtimeMs, workspaceRoots, cwdHint);
    case "codex":
      return parseCodexTranscript(filePath, raw, st.size, st.mtimeMs, workspaceRoots, cwdHint);
    case "claude":
      return parseClaudeTranscript(filePath, raw, st.size, st.mtimeMs, workspaceRoots, cwdHint);
    case "openclaw":
      return parseOpenClawTranscript(filePath, raw, st.size, st.mtimeMs, workspaceRoots, cwdHint);
  }
}
function indexSingleTranscript(db, filePath, harness, workspaceRoots, cwdHint) {
  if (!existsSync2(filePath)) return null;
  const st = statSync(filePath);
  const existing = db.getSessionFileState(filePath);
  if (existing && existing.fileSize === st.size && Math.abs(existing.fileMtimeMs - st.mtimeMs) < 1) {
    return null;
  }
  const parsed = parseSessionFile(filePath, harness, workspaceRoots, cwdHint);
  if (!parsed) return null;
  db.upsertSession(parsed.record, parsed.turns);
  return parsed.record;
}

// src/config.ts
import { existsSync as existsSync3, mkdirSync, readFileSync as readFileSync2, writeFileSync } from "node:fs";
import os2 from "node:os";
import path4 from "node:path";
var POINTER_FILE = path4.join(os2.homedir(), ".gemini", "config", ".context-radar-data-dir");
var PLUGIN_DATA_DIR = path4.join(os2.homedir(), ".gemini", "antigravity", "plugin_data", "context-radar");
var DEFAULT_DATA_DIR = path4.join(os2.homedir(), ".gemini", "config", "context-radar-data");
function isInsideTempDir(targetPath) {
  const normTarget = path4.resolve(targetPath).toLowerCase();
  const normTmp = path4.resolve(os2.tmpdir()).toLowerCase();
  return normTarget === normTmp || normTarget.startsWith(`${normTmp}${path4.sep}`);
}
function resolveDataDir(explicitDir) {
  const workerOverride = process.env.CONTEXT_RADAR_INSIDE_WORKER === "1" ? process.env.CONTEXT_RADAR_DATA_DIR?.trim() : "";
  const candidate = workerOverride || explicitDir?.trim() || process.env.CONTEXT_RADAR_DATA_DIR?.trim() || process.env.PLUGIN_DATA?.trim();
  if (candidate) {
    mkdirSync(candidate, { recursive: true });
    const isCliDataDir = /[\\/]antigravity-cli[\\/]/i.test(candidate);
    let pointerAlreadyHasDb = false;
    if (isCliDataDir && existsSync3(POINTER_FILE)) {
      try {
        const cur = readFileSync2(POINTER_FILE, "utf8").trim();
        pointerAlreadyHasDb = Boolean(cur && existsSync3(path4.join(cur, "radar.db")));
      } catch {
        pointerAlreadyHasDb = false;
      }
    }
    if (!workerOverride && !isInsideTempDir(candidate) && process.env.CONTEXT_RADAR_NO_POINTER !== "1" && !(isCliDataDir && pointerAlreadyHasDb)) {
      try {
        mkdirSync(path4.dirname(POINTER_FILE), { recursive: true });
        writeFileSync(POINTER_FILE, candidate, "utf8");
      } catch {
      }
    }
    return candidate;
  }
  try {
    if (existsSync3(POINTER_FILE)) {
      const saved = readFileSync2(POINTER_FILE, "utf8").trim();
      if (saved && !isInsideTempDir(saved) && existsSync3(saved)) {
        return saved;
      }
    }
  } catch {
  }
  if (existsSync3(PLUGIN_DATA_DIR)) {
    return PLUGIN_DATA_DIR;
  }
  mkdirSync(DEFAULT_DATA_DIR, { recursive: true });
  return DEFAULT_DATA_DIR;
}
function defaultWorkspaceRoots() {
  const home = os2.homedir();
  const candidates = [
    path4.join(home, "code"),
    path4.join(home, "Code"),
    path4.join(home, "projects"),
    path4.join(home, "Projects"),
    path4.join(home, "workspace"),
    path4.join(home, "dev")
  ];
  const seen = /* @__PURE__ */ new Set();
  const roots = [];
  for (const dir of candidates) {
    const key = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    if (existsSync3(dir)) {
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
  return path4.join(dataDir, "config.json");
}
function loadConfig(dataDir) {
  const defaults = defaultConfig();
  const file = configPath(dataDir);
  if (!existsSync3(file)) return defaults;
  try {
    const parsed = JSON.parse(readFileSync2(file, "utf8").replace(/^\uFEFF/, ""));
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

// src/db.ts
import { mkdirSync as mkdirSync2 } from "node:fs";
import path5 from "node:path";
import { DatabaseSync } from "node:sqlite";
var RadarDB = class {
  db;
  dbPath;
  constructor(dataDir) {
    mkdirSync2(dataDir, { recursive: true });
    this.dbPath = path5.join(dataDir, "radar.db");
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    this.migrate();
  }
  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        harness TEXT NOT NULL,
        file_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        cwd TEXT NOT NULL DEFAULT '',
        git_branch TEXT NOT NULL DEFAULT '',
        started_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        message_count INTEGER NOT NULL DEFAULT 0,
        last_user_prompt TEXT NOT NULL DEFAULT '',
        last_assistant_summary TEXT NOT NULL DEFAULT '',
        urls_json TEXT NOT NULL DEFAULT '[]',
        repos_json TEXT NOT NULL DEFAULT '[]',
        file_size INTEGER NOT NULL DEFAULT 0,
        file_mtime_ms REAL NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_cwd ON sessions(cwd);

      CREATE TABLE IF NOT EXISTS session_turns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        role TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        content TEXT NOT NULL,
        UNIQUE(session_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_turns_session ON session_turns(session_id, seq);

      CREATE VIRTUAL TABLE IF NOT EXISTS sessions_fts USING fts5(
        session_id UNINDEXED,
        harness,
        title,
        cwd,
        body,
        tokenize='unicode61'
      );

      CREATE TABLE IF NOT EXISTS signals (
        id TEXT PRIMARY KEY,
        ecosystem TEXT NOT NULL,
        kind TEXT NOT NULL,
        priority TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        source_ref TEXT NOT NULL DEFAULT '',
        anchor_key TEXT NOT NULL,
        cwd TEXT NOT NULL DEFAULT '',
        repo TEXT NOT NULL DEFAULT '',
        timestamp TEXT NOT NULL,
        due_at TEXT NOT NULL DEFAULT '',
        raw_meta_json TEXT NOT NULL DEFAULT '{}',
        seen_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_signals_anchor ON signals(anchor_key);
      CREATE INDEX IF NOT EXISTS idx_signals_eco ON signals(ecosystem, timestamp DESC);

      CREATE TABLE IF NOT EXISTS item_states (
        target_key TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'active',
        pinned INTEGER NOT NULL DEFAULT 0,
        snoozed_until TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS connectors (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        state TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        item_count INTEGER NOT NULL DEFAULT 0,
        last_sync_at TEXT NOT NULL,
        setup_hint TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS missions (
        id TEXT PRIMARY KEY,
        anchor_key TEXT NOT NULL,
        title TEXT NOT NULL,
        tier TEXT NOT NULL DEFAULT 'P1',
        status TEXT NOT NULL DEFAULT 'proposed',
        origin TEXT NOT NULL DEFAULT 'auto_proposed',
        source_tag TEXT NOT NULL DEFAULT '',
        source_tags_json TEXT NOT NULL DEFAULT '[]',
        did_summary TEXT NOT NULL DEFAULT '',
        stopped_at TEXT NOT NULL DEFAULT '',
        aligned_goal TEXT NOT NULL DEFAULT '',
        alignment_score INTEGER NOT NULL DEFAULT 60,
        cwd TEXT NOT NULL DEFAULT '',
        repo TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        external_action_json TEXT NOT NULL DEFAULT 'null',
        iterations_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_missions_status ON missions(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_missions_anchor ON missions(anchor_key);

      CREATE TABLE IF NOT EXISTS persona_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        generated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }
  close() {
    this.db.close();
  }
  getKv(key) {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(key);
    return row ? row.value : null;
  }
  setKv(key, value) {
    this.db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }
  getSessionFileState(filePath) {
    const row = this.db.prepare("SELECT id, file_size, file_mtime_ms FROM sessions WHERE file_path = ?").get(filePath);
    return row ? { id: row.id, fileSize: row.file_size, fileMtimeMs: row.file_mtime_ms } : null;
  }
  upsertSession(record, turns) {
    this.db.exec("BEGIN");
    try {
      this.db.prepare(
        `INSERT INTO sessions (
            id, harness, file_path, title, cwd, git_branch, started_at, updated_at,
            message_count, last_user_prompt, last_assistant_summary, urls_json, repos_json, file_size, file_mtime_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            harness = excluded.harness,
            file_path = excluded.file_path,
            title = excluded.title,
            cwd = excluded.cwd,
            git_branch = excluded.git_branch,
            started_at = excluded.started_at,
            updated_at = excluded.updated_at,
            message_count = excluded.message_count,
            last_user_prompt = excluded.last_user_prompt,
            last_assistant_summary = excluded.last_assistant_summary,
            urls_json = excluded.urls_json,
            repos_json = excluded.repos_json,
            file_size = excluded.file_size,
            file_mtime_ms = excluded.file_mtime_ms`
      ).run(
        record.id,
        record.harness,
        record.filePath,
        record.title,
        record.cwd,
        record.gitBranch,
        record.startedAt,
        record.updatedAt,
        record.messageCount,
        record.lastUserPrompt,
        record.lastAssistantSummary,
        JSON.stringify(record.urls),
        JSON.stringify(record.repos),
        record.fileSize,
        record.fileMtimeMs
      );
      this.db.prepare("DELETE FROM session_turns WHERE session_id = ?").run(record.id);
      const insertTurn = this.db.prepare(
        "INSERT INTO session_turns (session_id, seq, role, timestamp, content) VALUES (?, ?, ?, ?, ?)"
      );
      for (const turn of turns) {
        insertTurn.run(record.id, turn.seq, turn.role, turn.timestamp, turn.content);
      }
      const ftsBody = turns.map((t2) => t2.content).join("\n").slice(0, 4e4);
      this.db.prepare("DELETE FROM sessions_fts WHERE session_id = ?").run(record.id);
      this.db.prepare("INSERT INTO sessions_fts (session_id, harness, title, cwd, body) VALUES (?, ?, ?, ?, ?)").run(record.id, record.harness, record.title, record.cwd, ftsBody);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  listSessions(options = {}) {
    const clauses = [];
    const params = [];
    if (options.harness && options.harness !== "all") {
      clauses.push("harness = ?");
      params.push(options.harness);
    }
    if (options.cwd) {
      clauses.push("LOWER(cwd) = LOWER(?)");
      params.push(options.cwd);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = options.limit ?? 80;
    params.push(limit);
    const rows = this.db.prepare(`SELECT * FROM sessions ${where} ORDER BY updated_at DESC LIMIT ?`).all(...params);
    return rows.map(mapSessionRow);
  }
  getSessionDetail(sessionId) {
    const row = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId);
    if (!row) return null;
    const turns = this.db.prepare("SELECT id, session_id, seq, role, timestamp, content FROM session_turns WHERE session_id = ? ORDER BY seq ASC").all(sessionId);
    return {
      session: mapSessionRow(row),
      turns: turns.map((t2) => ({
        id: Number(t2.id),
        sessionId: String(t2.session_id),
        seq: Number(t2.seq),
        role: t2.role,
        timestamp: String(t2.timestamp),
        content: String(t2.content)
      }))
    };
  }
  searchSessions(query, limit = 25) {
    const trimmed = query.trim();
    if (!trimmed) {
      return this.listSessions({ limit }).map((session) => ({ session, snippet: session.lastUserPrompt }));
    }
    const tokens = trimmed.replace(/["'()*:^]/g, " ").split(/\s+/).filter(Boolean).slice(0, 8);
    if (!tokens.length) return [];
    const ftsQuery = tokens.map((t2) => `"${t2}"*`).join(" AND ");
    try {
      const hits = this.db.prepare(
        `SELECT s.*, snippet(sessions_fts, 4, '[', ']', '\u2026', 20) AS hit_snippet
           FROM sessions_fts
           JOIN sessions s ON s.id = sessions_fts.session_id
           WHERE sessions_fts MATCH ?
           ORDER BY s.updated_at DESC
           LIMIT ?`
      ).all(ftsQuery, limit);
      if (hits.length > 0) {
        return hits.map((r) => ({ session: mapSessionRow(r), snippet: String(r.hit_snippet ?? r.last_user_prompt) }));
      }
    } catch {
    }
    const like = `%${trimmed}%`;
    const fallback = this.db.prepare(
      `SELECT * FROM sessions
         WHERE title LIKE ? OR last_user_prompt LIKE ? OR last_assistant_summary LIKE ? OR cwd LIKE ? OR repos_json LIKE ?
         ORDER BY updated_at DESC LIMIT ?`
    ).all(like, like, like, like, like, limit);
    return fallback.map((r) => ({ session: mapSessionRow(r), snippet: String(r.last_user_prompt) }));
  }
  replaceEcosystemSignals(ecosystem, items) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM signals WHERE ecosystem = ?").run(ecosystem);
      const stmt = this.db.prepare(
        `INSERT INTO signals (
          id, ecosystem, kind, priority, title, summary, url, source_ref, anchor_key, cwd, repo, timestamp, due_at, raw_meta_json, seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of items) {
        stmt.run(
          item.id,
          item.ecosystem,
          item.kind,
          item.priority,
          item.title,
          item.summary,
          item.url,
          item.sourceRef,
          item.anchorKey,
          item.cwd,
          item.repo,
          item.timestamp,
          item.dueAt,
          JSON.stringify(item.rawMeta ?? {}),
          now
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  upsertSignals(items) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.db.exec("BEGIN");
    try {
      const stmt = this.db.prepare(
        `INSERT INTO signals (
          id, ecosystem, kind, priority, title, summary, url, source_ref, anchor_key, cwd, repo, timestamp, due_at, raw_meta_json, seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          kind = excluded.kind,
          priority = excluded.priority,
          title = excluded.title,
          summary = excluded.summary,
          url = excluded.url,
          source_ref = excluded.source_ref,
          anchor_key = excluded.anchor_key,
          cwd = excluded.cwd,
          repo = excluded.repo,
          timestamp = excluded.timestamp,
          due_at = excluded.due_at,
          raw_meta_json = excluded.raw_meta_json,
          seen_at = excluded.seen_at`
      );
      for (const item of items) {
        stmt.run(
          item.id,
          item.ecosystem,
          item.kind,
          item.priority,
          item.title,
          item.summary,
          item.url,
          item.sourceRef,
          item.anchorKey,
          item.cwd,
          item.repo,
          item.timestamp,
          item.dueAt,
          JSON.stringify(item.rawMeta ?? {}),
          now
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  listSignals(options = {}) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const where = options.ecosystem ? "WHERE s.ecosystem = ?" : "";
    const params = options.ecosystem ? [options.ecosystem] : [];
    const rows = this.db.prepare(
      `SELECT s.*, st.status AS st_status, st.pinned AS st_pinned, st.snoozed_until AS st_snoozed
         FROM signals s
         LEFT JOIN item_states st ON st.target_key = s.id
         ${where}
         ORDER BY s.timestamp DESC`
    ).all(...params);
    const mapped = rows.map((r) => {
      const rawStatus = r.st_status ?? "active";
      const snoozedUntil = String(r.st_snoozed ?? "");
      const effectiveStatus = rawStatus === "snoozed" && snoozedUntil && snoozedUntil <= nowIso ? "active" : rawStatus;
      return {
        id: String(r.id),
        ecosystem: r.ecosystem,
        kind: r.kind,
        priority: r.priority,
        title: String(r.title),
        summary: String(r.summary),
        url: String(r.url),
        sourceRef: String(r.source_ref),
        anchorKey: String(r.anchor_key),
        cwd: String(r.cwd),
        repo: String(r.repo),
        timestamp: String(r.timestamp),
        dueAt: String(r.due_at),
        status: effectiveStatus,
        pinned: Boolean(r.st_pinned),
        snoozedUntil,
        rawMeta: safeJsonObj(r.raw_meta_json)
      };
    });
    if (options.includeDone) return mapped;
    return mapped.filter((m) => m.status === "active");
  }
  setItemState(targetKey, patch) {
    const existing = this.db.prepare("SELECT * FROM item_states WHERE target_key = ?").get(targetKey);
    const status = patch.status ?? existing?.status ?? "active";
    const pinned = patch.pinned !== void 0 ? patch.pinned ? 1 : 0 : Number(existing?.pinned ?? 0);
    const snoozedUntil = patch.snoozedUntil !== void 0 ? patch.snoozedUntil : String(existing?.snoozed_until ?? "");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.db.prepare(
      `INSERT INTO item_states (target_key, status, pinned, snoozed_until, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(target_key) DO UPDATE SET
           status = excluded.status,
           pinned = excluded.pinned,
           snoozed_until = excluded.snoozed_until,
           updated_at = excluded.updated_at`
    ).run(targetKey, status, pinned, snoozedUntil, now);
  }
  getAllItemStates() {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const map = /* @__PURE__ */ new Map();
    const rows = this.db.prepare("SELECT * FROM item_states").all();
    for (const r of rows) {
      const snoozedUntil = String(r.snoozed_until ?? "");
      let status = String(r.status ?? "active");
      if (status === "snoozed" && snoozedUntil && snoozedUntil <= nowIso) status = "active";
      map.set(String(r.target_key), { status, pinned: Boolean(r.pinned), snoozedUntil });
    }
    return map;
  }
  upsertConnector(health) {
    this.db.prepare(
      `INSERT INTO connectors (id, label, state, detail, item_count, last_sync_at, setup_hint)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           label = excluded.label,
           state = excluded.state,
           detail = excluded.detail,
           item_count = excluded.item_count,
           last_sync_at = excluded.last_sync_at,
           setup_hint = excluded.setup_hint`
    ).run(health.id, health.label, health.state, health.detail, health.itemCount, health.lastSyncAt, health.setupHint);
  }
  listConnectors() {
    const rows = this.db.prepare("SELECT * FROM connectors ORDER BY id ASC").all();
    return rows.map((r) => ({
      id: r.id,
      label: String(r.label),
      state: r.state,
      detail: String(r.detail),
      itemCount: Number(r.item_count),
      lastSyncAt: String(r.last_sync_at),
      setupHint: String(r.setup_hint)
    }));
  }
  upsertMission(mission) {
    this.db.prepare(
      `INSERT INTO missions (
          id, anchor_key, title, tier, status, origin, source_tag, source_tags_json,
          did_summary, stopped_at, aligned_goal, alignment_score, cwd, repo, url,
          external_action_json, iterations_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          anchor_key = excluded.anchor_key,
          title = excluded.title,
          tier = excluded.tier,
          status = excluded.status,
          origin = excluded.origin,
          source_tag = excluded.source_tag,
          source_tags_json = excluded.source_tags_json,
          did_summary = excluded.did_summary,
          stopped_at = excluded.stopped_at,
          aligned_goal = excluded.aligned_goal,
          alignment_score = excluded.alignment_score,
          cwd = excluded.cwd,
          repo = excluded.repo,
          url = excluded.url,
          external_action_json = excluded.external_action_json,
          iterations_json = excluded.iterations_json,
          updated_at = excluded.updated_at`
    ).run(
      mission.id,
      mission.anchorKey,
      mission.title,
      mission.tier,
      mission.status,
      mission.origin,
      mission.sourceTag,
      JSON.stringify(mission.sourceTags),
      mission.didSummary,
      mission.stoppedAt,
      mission.alignedGoal,
      mission.alignmentScore,
      mission.cwd,
      mission.repo,
      mission.url,
      JSON.stringify(mission.externalAction ?? null),
      JSON.stringify(mission.iterations ?? []),
      mission.createdAt,
      mission.updatedAt
    );
  }
  getMission(id) {
    const row = this.db.prepare("SELECT * FROM missions WHERE id = ?").get(id);
    return row ? mapMissionRow(row) : null;
  }
  getMissionByAnchor(anchorKey) {
    const row = this.db.prepare("SELECT * FROM missions WHERE anchor_key = ? ORDER BY updated_at DESC LIMIT 1").get(anchorKey);
    return row ? mapMissionRow(row) : null;
  }
  listMissions(options = {}) {
    let where = "";
    const params = [];
    if (options.statuses && options.statuses.length > 0) {
      where = `WHERE status IN (${options.statuses.map(() => "?").join(", ")})`;
      params.push(...options.statuses);
    }
    params.push(options.limit ?? 60);
    const rows = this.db.prepare(`SELECT * FROM missions ${where} ORDER BY updated_at DESC LIMIT ?`).all(...params);
    return rows.map(mapMissionRow);
  }
  appendMissionIteration(missionId, iteration, updates = {}) {
    const existing = this.getMission(missionId);
    if (!existing) return null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const nextRound = existing.iterations.length + 1;
    const iterations = [
      ...existing.iterations,
      {
        round: nextRound,
        timestamp: now,
        hypothesis: iteration.hypothesis,
        action: iteration.action,
        finding: iteration.finding,
        decision: iteration.decision
      }
    ].slice(-20);
    const updated = {
      ...existing,
      iterations,
      didSummary: updates.didSummary ?? existing.didSummary,
      stoppedAt: updates.stoppedAt !== void 0 ? updates.stoppedAt : existing.stoppedAt,
      status: updates.status ?? existing.status,
      tier: updates.tier ?? existing.tier,
      externalAction: updates.externalAction !== void 0 ? updates.externalAction : existing.externalAction,
      updatedAt: now
    };
    this.upsertMission(updated);
    return updated;
  }
  savePersonaSnapshot(persona) {
    this.db.prepare("INSERT INTO persona_snapshots (generated_at, payload_json) VALUES (?, ?)").run(persona.generatedAt, JSON.stringify(persona));
    this.db.exec(
      "DELETE FROM persona_snapshots WHERE id NOT IN (SELECT id FROM persona_snapshots ORDER BY id DESC LIMIT 15)"
    );
  }
  getLatestPersonaSnapshot() {
    const row = this.db.prepare("SELECT payload_json FROM persona_snapshots ORDER BY id DESC LIMIT 1").get();
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json);
    } catch {
      return null;
    }
  }
  countSessions() {
    const total = Number(this.db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n);
    const cutoff = new Date(Date.now() - 7 * 864e5).toISOString();
    const recent7d = Number(
      this.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE updated_at >= ?").get(cutoff).n
    );
    return { total, recent7d };
  }
};
function safeJsonArray(raw) {
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function safeJsonObj(raw) {
  try {
    const parsed = JSON.parse(String(raw ?? "{}"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function safeJsonNullable(raw) {
  try {
    const parsed = JSON.parse(String(raw ?? "null"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function mapSessionRow(row) {
  return {
    id: String(row.id),
    harness: row.harness,
    filePath: String(row.file_path),
    title: String(row.title),
    cwd: String(row.cwd),
    gitBranch: String(row.git_branch),
    startedAt: String(row.started_at),
    updatedAt: String(row.updated_at),
    messageCount: Number(row.message_count),
    lastUserPrompt: String(row.last_user_prompt),
    lastAssistantSummary: String(row.last_assistant_summary),
    urls: safeJsonArray(row.urls_json),
    repos: safeJsonArray(row.repos_json),
    fileSize: Number(row.file_size),
    fileMtimeMs: Number(row.file_mtime_ms)
  };
}
function mapMissionRow(row) {
  return {
    id: String(row.id),
    anchorKey: String(row.anchor_key),
    title: String(row.title),
    tier: row.tier,
    status: row.status,
    origin: row.origin,
    sourceTag: String(row.source_tag),
    sourceTags: safeJsonArray(row.source_tags_json),
    didSummary: String(row.did_summary),
    stoppedAt: String(row.stopped_at),
    alignedGoal: String(row.aligned_goal),
    alignmentScore: Number(row.alignment_score),
    cwd: String(row.cwd),
    repo: String(row.repo),
    url: String(row.url),
    externalAction: safeJsonNullable(row.external_action_json),
    iterations: safeJsonArray(row.iterations_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

// src/hooks/session-stop.ts
function readStdin() {
  try {
    return readFileSync3(0, "utf8");
  } catch {
    return "";
  }
}
function detectHarness(transcriptPath) {
  const lower = transcriptPath.toLowerCase().replace(/\\/g, "/");
  if (lower.includes("/antigravity-cli/")) return "antigravity-cli";
  if (lower.includes("/.codex/")) return "codex";
  if (lower.includes("/.claude/")) return "claude";
  if (lower.includes("/.clawdbot/")) return "openclaw";
  return "antigravity";
}
function main() {
  const raw = readStdin().trim();
  let input = {};
  if (raw) {
    try {
      input = JSON.parse(raw);
    } catch {
      input = {};
    }
  }
  const convId = String(input.conversationId ?? "");
  const rootConvId = String(input.rootConversationId ?? "");
  const isSubagent = Boolean(rootConvId && convId && rootConvId !== convId);
  const fullyIdle = input.fullyIdle !== false;
  const transcriptPath = String(input.transcriptPath ?? "").trim();
  if (!isSubagent && fullyIdle && transcriptPath && existsSync4(transcriptPath)) {
    const dataDir = resolveDataDir();
    const config = loadConfig(dataDir);
    const db = new RadarDB(dataDir);
    try {
      const cwd = String(input.cwd ?? "") || (Array.isArray(input.workspacePaths) && input.workspacePaths.length > 0 ? String(input.workspacePaths[0]) : "");
      indexSingleTranscript(db, transcriptPath, detectHarness(transcriptPath), config.workspaceRoots, cwd || void 0);
    } finally {
      db.close();
    }
  }
  process.stdout.write("{}");
}
try {
  main();
} catch {
  process.stdout.write("{}");
}
