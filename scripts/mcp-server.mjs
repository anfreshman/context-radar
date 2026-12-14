// src/mcp-server.ts
import { existsSync as existsSync9, readFileSync as readFileSync6 } from "node:fs";
import path10 from "node:path";

// src/autonomy.ts
import { spawn } from "node:child_process";
import { existsSync as existsSync4, mkdirSync as mkdirSync2, readFileSync as readFileSync3 } from "node:fs";
import os2 from "node:os";
import path5 from "node:path";

// src/i18n.ts
function detectSystemLocale() {
  try {
    const envLocale = process.env.CONTEXT_RADAR_LANG || process.env.LC_ALL || process.env.LANG || "";
    if (envLocale) {
      return envLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
    }
    const intl = Intl.DateTimeFormat().resolvedOptions().locale || "";
    return intl.toLowerCase().startsWith("zh") ? "zh" : "en";
  } catch {
    return "en";
  }
}
function resolveLocale(setting, hintLocale) {
  if (setting === "zh" || setting === "en") return setting;
  if (hintLocale) return hintLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
  return detectSystemLocale();
}
function t(lang, zh, en) {
  return lang === "zh" ? zh : en;
}
function formatRelativeLocale(isoTime, lang, now = Date.now()) {
  const ts = Date.parse(isoTime);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.round((now - ts) / 6e4);
  if (diffMin < 0) {
    const ahead = -diffMin;
    if (ahead < 60) return lang === "zh" ? `${ahead}\u5206\u949F\u540E` : `in ${ahead}m`;
    if (ahead < 1440) return lang === "zh" ? `${Math.round(ahead / 60)}\u5C0F\u65F6\u540E` : `in ${Math.round(ahead / 60)}h`;
    return lang === "zh" ? `${Math.round(ahead / 1440)}\u5929\u540E` : `in ${Math.round(ahead / 1440)}d`;
  }
  if (diffMin < 2) return lang === "zh" ? "\u521A\u521A" : "just now";
  if (diffMin < 60) return lang === "zh" ? `${diffMin}\u5206\u949F\u524D` : `${diffMin}m ago`;
  if (diffMin < 1440) return lang === "zh" ? `${Math.round(diffMin / 60)}\u5C0F\u65F6\u524D` : `${Math.round(diffMin / 60)}h ago`;
  return lang === "zh" ? `${Math.round(diffMin / 1440)}\u5929\u524D` : `${Math.round(diffMin / 1440)}d ago`;
}
function ecoLabel(id, lang) {
  const map = {
    sessions: ["\u8DE8 Agent \u4F1A\u8BDD", "Cross-Agent Sessions"],
    workspace: ["\u672C\u5730 Git \u5DE5\u4F5C\u533A", "Local Git Workspaces"],
    github: ["GitHub\uFF08PR / Issue\uFF09", "GitHub (PR / Issue)"],
    feishu: ["\u98DE\u4E66\uFF08\u65E5\u7A0B/\u4EFB\u52A1/\u6D88\u606F\uFF09", "Feishu / Lark"],
    google: ["Google\uFF08Gmail/\u65E5\u5386/Drive\uFF09", "Google Workspace"],
    soulfish: ["\u672C\u5730\u6536\u85CF\u5E93", "Local Bookmarks"]
  };
  const pair = map[id];
  return pair ? lang === "zh" ? pair[0] : pair[1] : id;
}
function sourceTagLabel(id, lang) {
  const map = {
    antigravity: ["Antigravity", "Antigravity"],
    "antigravity-cli": ["AGY CLI", "AGY CLI"],
    codex: ["Codex", "Codex"],
    claude: ["Claude", "Claude"],
    openclaw: ["OpenClaw", "OpenClaw"],
    github: ["GitHub", "GitHub"],
    workspace: ["\u672C\u5730\u5DE5\u4F5C\u533A", "Workspace"],
    feishu: ["\u98DE\u4E66", "Feishu"],
    google: ["Google", "Google"],
    soulfish: ["\u6536\u85CF\u5E93", "Bookmarks"],
    sessions: ["\u8DE8\u4F1A\u8BDD", "Sessions"]
  };
  const pair = map[id];
  return pair ? lang === "zh" ? pair[0] : pair[1] : id;
}

// src/persona.ts
import { existsSync as existsSync3, readFileSync as readFileSync2, readdirSync, statSync } from "node:fs";
import path4 from "node:path";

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
function configPath(dataDir2) {
  return path.join(dataDir2, "config.json");
}
function googleTokenPath(dataDir2) {
  return path.join(dataDir2, "google-tokens.json");
}
function personaOverridesPath(dataDir2) {
  return path.join(dataDir2, "persona-overrides.json");
}
function loadConfig(dataDir2) {
  const defaults = defaultConfig();
  const file = configPath(dataDir2);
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
function saveConfig(dataDir2, patch) {
  const current = loadConfig(dataDir2);
  const next = {
    ...current,
    ...patch,
    workspaceRoots: patch.workspaceRoots ? patch.workspaceRoots.map((s) => s.trim()).filter(Boolean) : current.workspaceRoots,
    ignoredRepos: patch.ignoredRepos ? patch.ignoredRepos.map((s) => s.trim()).filter(Boolean) : current.ignoredRepos
  };
  mkdirSync(dataDir2, { recursive: true });
  writeFileSync(configPath(dataDir2), JSON.stringify(next, null, 2), "utf8");
  return next;
}
function defaultExternalBoundaries(lang) {
  return [
    t(lang, "\u4E0D\u64C5\u81EA\u63D0\u4EA4 / \u5408\u5E76 / \u8BC4\u8BBA PR \u6216\u6267\u884C git push", "Never submit/merge/comment on PRs or run git push without approval"),
    t(lang, "\u4E0D\u64C5\u81EA\u5BF9\u5916\u53D1\u9001\u98DE\u4E66\u6D88\u606F\u3001\u90AE\u4EF6\u6216\u65E5\u7A0B\u9080\u8BF7", "Never send Feishu messages, emails, or calendar invites automatically"),
    t(lang, "\u4E0D\u64C5\u81EA\u4E0A\u4F20\u53D1\u5E03\u4F5C\u54C1\u3001\u53D1\u5305\u6216\u4FEE\u6539\u8FDC\u7AEF\u751F\u4EA7\u72B6\u6001", "Never publish artifacts/packages or mutate remote production state"),
    t(lang, "\u4E0D\u64C5\u81EA\u4E0B\u5355\u3001\u652F\u4ED8\u6216\u89E6\u53D1\u4EFB\u4F55\u5916\u90E8\u4E0D\u53EF\u9006\u64CD\u4F5C", "Never place orders, make payments, or trigger irreversible external actions")
  ];
}
function defaultPersonaOverrides() {
  return {
    customGoals: [],
    antiGoals: [],
    workingStyleNotes: [],
    customBoundaries: []
  };
}
function loadPersonaOverrides(dataDir2) {
  const defaults = defaultPersonaOverrides();
  const file = personaOverridesPath(dataDir2);
  if (!existsSync(file)) return defaults;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    return {
      customGoals: Array.isArray(parsed.customGoals) ? parsed.customGoals : defaults.customGoals,
      antiGoals: Array.isArray(parsed.antiGoals) ? parsed.antiGoals : defaults.antiGoals,
      workingStyleNotes: Array.isArray(parsed.workingStyleNotes) ? parsed.workingStyleNotes : defaults.workingStyleNotes,
      customBoundaries: Array.isArray(parsed.customBoundaries) ? parsed.customBoundaries : defaults.customBoundaries
    };
  } catch {
    return defaults;
  }
}
function savePersonaOverrides(dataDir2, patch) {
  const current = loadPersonaOverrides(dataDir2);
  const next = {
    customGoals: patch.customGoals !== void 0 ? patch.customGoals : current.customGoals,
    antiGoals: patch.antiGoals !== void 0 ? patch.antiGoals.map((s) => s.trim()).filter(Boolean) : current.antiGoals,
    workingStyleNotes: patch.workingStyleNotes !== void 0 ? patch.workingStyleNotes.map((s) => s.trim()).filter(Boolean) : current.workingStyleNotes,
    customBoundaries: patch.customBoundaries !== void 0 ? patch.customBoundaries.map((s) => s.trim()).filter(Boolean) : current.customBoundaries
  };
  mkdirSync(dataDir2, { recursive: true });
  writeFileSync(personaOverridesPath(dataDir2), JSON.stringify(next, null, 2), "utf8");
  return next;
}

// src/privacy.ts
import path2 from "node:path";
var EXCLUDED_SENSITIVE_PATTERNS = [
  ".env",
  ".env.*",
  "secrets.json",
  "credentials*.json",
  "google-tokens.json",
  "*.pem",
  "*.key",
  "*.p12",
  "id_rsa*",
  "id_ed25519*"
];
var SENSITIVE_NAME_RX = /(^\.env($|\.))|(secrets?\.json$)|(credentials.*\.json$)|(google-tokens\.json$)|(\.(pem|key|p12|pfx|jks)$)|(^id_(rsa|ed25519|ecdsa))/i;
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
function isSensitivePath(filePath) {
  if (!filePath) return false;
  const base = path2.basename(filePath);
  if (SENSITIVE_NAME_RX.test(base)) return true;
  const lower = filePath.toLowerCase().replace(/\\/g, "/");
  return lower.includes("/.ssh/") || lower.includes("/.aws/") || lower.includes("/.gnupg/");
}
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
function assertOutboundAllowed(config, explicitUserApproval, actionName, lang = "zh") {
  if (!explicitUserApproval) {
    return {
      allowed: false,
      reason: t(
        lang,
        `\u9690\u79C1\u4E0E\u5916\u90E8\u8FB9\u754C\u5B88\u62A4\u5DF2\u62E6\u622A\u300C${actionName}\u300D\uFF1A\u6240\u6709\u5BF9\u5916\u4EA7\u751F\u5F71\u54CD\u7684\u64CD\u4F5C\uFF08\u63D0\u4EA4 PR\u3001\u53D1\u9001\u98DE\u4E66/\u90AE\u4EF6\u3001\u53D1\u5E03\u4E0A\u4F20\u3001\u4E0B\u5355\u7B49\uFF09\u5FC5\u987B\u7ECF\u4F60\u663E\u5F0F\u786E\u8BA4\u540E\u624D\u53EF\u6267\u884C\u3002`,
        `Privacy & External-Action Gate blocked "${actionName}": all external side effects (submitting PRs, sending Feishu/emails, publishing, ordering) require explicit user approval.`
      )
    };
  }
  if (config.strictPrivacyMode && !explicitUserApproval) {
    return {
      allowed: false,
      reason: t(
        lang,
        "\u4E25\u683C\u672C\u5730\u9690\u79C1\u6A21\u5F0F\u5DF2\u5F00\u542F\uFF0C\u7981\u6B62\u81EA\u52A8\u5411\u4EFB\u4F55\u5916\u90E8\u7AEF\u70B9\u4E0A\u4F20\u9690\u79C1\u4E0A\u4E0B\u6587\u3002",
        "Strict Local Privacy Mode is active: automatic external uploads are blocked."
      )
    };
  }
  return { allowed: true };
}
function buildPrivacyAudit(config, dataDir2, dbRedactedCount = 0) {
  return {
    strictPrivacyMode: config.strictPrivacyMode,
    localDataDir: dataDir2,
    outboundUploadBlocked: config.strictPrivacyMode,
    secretRedactionEnabled: true,
    externalTelemetryEndpoints: 0,
    excludedSensitivePatterns: EXCLUDED_SENSITIVE_PATTERNS,
    totalSecretsRedacted: Math.max(sessionRedactedTotal, dbRedactedCount)
  };
}

// src/utils.ts
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync as existsSync2 } from "node:fs";
import path3 from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
function stableId(prefix, seed) {
  return `${prefix}:${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}
function normalizePath(input) {
  if (!input) return "";
  const cleaned = input.trim().replace(/^file:\/\/\/?/i, "");
  const normalized = path3.normalize(cleaned);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}
function prettyPath(input) {
  if (!input) return "";
  return input.replace(/\\/g, "/");
}
function repoNameFromCwd(cwd) {
  if (!cwd) return "";
  const clean = cwd.replace(/[\\/]+$/, "");
  return path3.basename(clean);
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
function extractFeishuDocAnchor(text) {
  const m = /(?:feishu\.cn|larkoffice\.com)\/(?:docx|wiki|docs|sheets|base)\/([A-Za-z0-9_-]+)/i.exec(text);
  return m ? `feishu-doc:${m[1]}` : null;
}
function extractGoogleDocAnchor(text) {
  const m = /docs\.google\.com\/(?:document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)/i.exec(text);
  return m ? `gdoc:${m[1]}` : null;
}
function anchorForRepo(repo) {
  return `repo:${repo.trim().toLowerCase()}`;
}
function anchorForCwd(cwd) {
  const base = repoNameFromCwd(cwd).toLowerCase();
  return base ? `workspace:${base}` : `path:${normalizePath(cwd)}`;
}
function resolveCommand(bin) {
  const pathEnv = process.env.PATH ?? "";
  const dirs = pathEnv.split(path3.delimiter).filter(Boolean);
  if (process.platform === "win32") {
    const exts = [".exe", ".cmd", ".bat"];
    for (const dir of dirs) {
      for (const ext of exts) {
        const full = path3.join(dir, bin.endsWith(ext) ? bin : `${bin}${ext}`);
        if (existsSync2(full)) {
          if (ext === ".cmd" || ext === ".bat") {
            return { file: process.env.ComSpec || "cmd.exe", prefixArgs: ["/d", "/s", "/c", full] };
          }
          return { file: full, prefixArgs: [] };
        }
      }
    }
    return null;
  }
  for (const dir of dirs) {
    const full = path3.join(dir, bin);
    if (existsSync2(full)) return { file: full, prefixArgs: [] };
  }
  return null;
}
async function runCli(bin, args, options = {}) {
  const resolved = resolveCommand(bin);
  if (!resolved) {
    return { ok: false, stdout: "", stderr: `${bin} not found on PATH`, code: 127 };
  }
  try {
    const { stdout, stderr } = await execFileAsync(resolved.file, [...resolved.prefixArgs, ...args], {
      cwd: options.cwd,
      timeout: options.timeoutMs ?? 15e3,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      env: options.env ? { ...process.env, ...options.env } : process.env
    });
    return { ok: true, stdout: stdout ?? "", stderr: stderr ?? "", code: 0 };
  } catch (err) {
    return {
      ok: false,
      stdout: String(err?.stdout ?? ""),
      stderr: String(err?.stderr ?? err?.message ?? ""),
      code: typeof err?.code === "number" ? err.code : 1
    };
  }
}
function parseJsonSafe(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
function hoursSince(isoTime, now = Date.now()) {
  const t2 = Date.parse(isoTime);
  if (!Number.isFinite(t2)) return 9999;
  return Math.max(0, (now - t2) / 36e5);
}

// src/persona.ts
var DOMAIN_RULES = [
  {
    id: "ai-agents",
    nameZh: "AI Agent \u4E0E\u63D2\u4EF6\u5DE5\u7A0B",
    nameEn: "AI Agents & Plugins",
    goalTitleZh: "\u6784\u5EFA\u9AD8\u81EA\u4E3B\u6027\u7684 AI Agent\u3001MCP \u4E0E\u81EA\u52A8\u5316\u5DE5\u4F5C\u6D41",
    goalTitleEn: "Build autonomous AI agents, MCP apps, and developer workflows",
    goalDescZh: "\u805A\u7126 Agent \u7F16\u6392\u3001\u5DE5\u5177\u534F\u8BAE\u3001\u8DE8\u4F1A\u8BDD\u8BB0\u5FC6\u4E0E\u4E3B\u52A8\u5F0F\u52A9\u624B\u4F53\u9A8C",
    goalDescEn: "Focus on agent harnesses, MCP tooling, cross-session context, and proactive UX",
    patterns: [
      /\bagent\b/i,
      /\bmcp\b/i,
      /\bplugin\b/i,
      /\bharness\b/i,
      /\bskill\b/i,
      /\bllm\b/i,
      /\bprompt\b/i,
      /\brag\b/i,
      /\bworkflow\b/i,
      /\bopenai\b/i,
      /\bgemini\b/i,
      /\bclaude\b/i,
      /\bcodex\b/i
    ]
  },
  {
    id: "data-ml-quant",
    nameZh: "\u6570\u636E\u79D1\u5B66\u3001ML \u4E0E\u91CF\u5316\u7814\u7A76",
    nameEn: "Data Science, ML & Quant",
    goalTitleZh: "\u63A8\u8FDB\u53EF\u9A8C\u8BC1\u7684\u6570\u636E\u5206\u6790\u3001\u673A\u5668\u5B66\u4E60\u4E0E\u7B56\u7565\u56DE\u6D4B\u4F53\u7CFB",
    goalTitleEn: "Advance reproducible data, ML, and quantitative backtesting pipelines",
    goalDescZh: "\u6CE8\u91CD\u5B9E\u9A8C\u590D\u73B0\u3001\u6307\u6807\u5F52\u56E0\u3001\u98CE\u63A7\u9C81\u68D2\u6027\u4E0E\u81EA\u52A8\u5316\u8BC4\u4F30",
    goalDescEn: "Emphasize reproducible experiments, robust metrics, and systematic validation",
    patterns: [
      /\bquant\b/i,
      /\bbacktest\b/i,
      /\betf\b/i,
      /\bpytorch\b/i,
      /\btensorflow\b/i,
      /\bpandas\b/i,
      /\bnumpy\b/i,
      /\bdataset\b/i,
      /\btraining\b/i,
      /\bmodel\b/i,
      /量化|回测|因子|策略|训练|数据/
    ]
  },
  {
    id: "research-formal",
    nameZh: "\u5F62\u5F0F\u5316\u65B9\u6CD5\u4E0E\u5B66\u672F\u7814\u7A76",
    nameEn: "Formal Methods & Research",
    goalTitleZh: "\u63A8\u8FDB\u5F62\u5F0F\u5316\u8BC1\u660E\u3001\u7B97\u6CD5\u7406\u8BBA\u4E0E\u5F00\u6E90\u5B66\u672F\u534F\u4F5C",
    goalTitleEn: "Advance formal verification, mathematical proofs, and research contributions",
    goalDescZh: "\u4FDD\u6301\u4E25\u8C28\u8BC1\u660E\u3001\u5E72\u51C0\u5BA1\u7A3F\u95ED\u73AF\u4E0E\u9AD8\u8D28\u91CF\u5B66\u672F\u4EA7\u51FA",
    goalDescEn: "Maintain rigorous proofs, clean review loops, and scholarly rigor",
    patterns: [
      /\blean4?\b/i,
      /\bcoq\b/i,
      /\bisabelle\b/i,
      /\bproof\b/i,
      /\btheorem\b/i,
      /\bpaper\b/i,
      /\barxiv\b/i,
      /\blatex\b/i,
      /\bformal\b/i,
      /形式化|定理|论文|证明/
    ]
  },
  {
    id: "frontend-product",
    nameZh: "\u524D\u7AEF\u4E0E\u4EA4\u4E92\u4EA7\u54C1",
    nameEn: "Frontend & Interactive UI",
    goalTitleZh: "\u6253\u78E8\u9AD8\u8D28\u611F\u3001\u52A8\u7EBF\u7B80\u6D01\u7684\u4EA7\u54C1\u754C\u9762\u4E0E\u4EA4\u4E92\u4F53\u9A8C",
    goalTitleEn: "Craft polished, responsive user interfaces and seamless product flows",
    goalDescZh: "\u5173\u6CE8\u89C6\u89C9\u514B\u5236\u3001\u7EC4\u4EF6\u590D\u7528\u3001\u54CD\u5E94\u5F0F\u5E03\u5C40\u4E0E\u7AEF\u5230\u7AEF\u4F53\u9A8C",
    goalDescEn: "Prioritize visual clarity, clean UX flows, and production frontend craft",
    patterns: [
      /\breact\b/i,
      /\bnext\.?js\b/i,
      /\bvue\b/i,
      /\bsvelte\b/i,
      /\btailwind\b/i,
      /\bfrontend\b/i,
      /\bdashboard\b/i,
      /\bwebview\b/i,
      /\bui\/ux\b/i,
      /前端|界面|看板|交互/
    ]
  },
  {
    id: "backend-systems",
    nameZh: "\u540E\u7AEF\u670D\u52A1\u4E0E\u7CFB\u7EDF\u57FA\u7840\u8BBE\u65BD",
    nameEn: "Backend & Systems Infrastructure",
    goalTitleZh: "\u5EFA\u8BBE\u9AD8\u6027\u80FD\u540E\u7AEF\u670D\u52A1\u3001\u534F\u8BAE\u5F15\u64CE\u4E0E\u53EF\u9760\u57FA\u7840\u8BBE\u65BD",
    goalTitleEn: "Engineer reliable backend services, protocols, and core infrastructure",
    goalDescZh: "\u5F3A\u8C03\u6E05\u6670\u67B6\u6784\u8FB9\u754C\u3001\u96F6\u5197\u4F59\u4F9D\u8D56\u4E0E\u53EF\u9760\u6D4B\u8BD5\u8986\u76D6",
    goalDescEn: "Focus on clean architecture boundaries, low overhead, and strong test suites",
    patterns: [
      /\brouter\b/i,
      /\bserver\b/i,
      /\bapi\b/i,
      /\bdatabase\b/i,
      /\bsqlite\b/i,
      /\bpostgres\b/i,
      /\bredis\b/i,
      /\bdocker\b/i,
      /\bkubernetes\b/i,
      /\bgrpc\b/i,
      /\bcli\b/i
    ]
  },
  {
    id: "knowledge-tools",
    nameZh: "\u77E5\u8BC6\u7BA1\u7406\u4E0E\u4E2A\u4EBA\u6548\u7387\u5DE5\u5177",
    nameEn: "Knowledge & Productivity Tools",
    goalTitleZh: "\u6C89\u6DC0\u672C\u5730\u4F18\u5148\u7684\u4E2A\u4EBA\u77E5\u8BC6\u5E93\u4E0E\u8DE8\u751F\u6001\u534F\u4F5C\u5DE5\u5177",
    goalTitleEn: "Build local-first knowledge tools and cross-ecosystem personal automation",
    goalDescZh: "\u6253\u901A\u6587\u6863\u3001\u65E5\u7A0B\u3001\u6536\u85CF\u4E0E\u672C\u5730\u8BB0\u5FC6\uFF0C\u5B88\u62A4\u4E2A\u4EBA\u9690\u79C1\u8FB9\u754C",
    goalDescEn: "Connect notes, calendars, bookmarks, and local memory with strict privacy",
    patterns: [
      /\bobsidian\b/i,
      /\bnotion\b/i,
      /\bbookmark\b/i,
      /\bwiki\b/i,
      /\bfeishu\b/i,
      /\blark\b/i,
      /\bcalendar\b/i,
      /\bmemory\b/i,
      /知识库|收藏|笔记|日程|飞书/
    ]
  }
];
function readSafeSnippet(filePath, maxBytes = 2048) {
  if (!existsSync3(filePath) || isSensitivePath(filePath)) return "";
  try {
    const raw = readFileSync2(filePath, "utf8").slice(0, maxBytes);
    return sanitizeForStorage(raw);
  } catch {
    return "";
  }
}
function scanWorkspaceFingerprints(roots, sessionCwds) {
  const results = [];
  const seen = /* @__PURE__ */ new Set();
  const inspectDir = (dir, name) => {
    if (!dir || !existsSync3(dir)) return;
    const key = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (seen.has(key)) return;
    seen.add(key);
    const techs = [];
    const descParts = [name];
    const pkgPath = path4.join(dir, "package.json");
    if (existsSync3(pkgPath) && !isSensitivePath(pkgPath)) {
      techs.push("TypeScript/Node.js");
      try {
        const pkg = JSON.parse(readFileSync2(pkgPath, "utf8"));
        if (typeof pkg.description === "string") descParts.push(pkg.description);
        const allDeps = { ...pkg.dependencies ?? {}, ...pkg.devDependencies ?? {} };
        if (allDeps.react || allDeps.next) techs.push("React/Next.js");
        if (allDeps.vue) techs.push("Vue");
        if (allDeps["@modelcontextprotocol/ext-apps"] || allDeps["@modelcontextprotocol/sdk"]) techs.push("MCP");
      } catch {
      }
    }
    if (existsSync3(path4.join(dir, "pyproject.toml")) || existsSync3(path4.join(dir, "requirements.txt"))) {
      techs.push("Python");
      descParts.push(readSafeSnippet(path4.join(dir, "pyproject.toml"), 600));
    }
    if (existsSync3(path4.join(dir, "go.mod"))) techs.push("Go");
    if (existsSync3(path4.join(dir, "Cargo.toml"))) techs.push("Rust");
    if (existsSync3(path4.join(dir, "lakefile.lean")) || existsSync3(path4.join(dir, "lakefile.toml"))) {
      techs.push("Lean 4");
    }
    const readme = readSafeSnippet(path4.join(dir, "README.md"), 1200);
    if (readme) descParts.push(readme);
    let mtimeMs = 0;
    try {
      mtimeMs = statSync(dir).mtimeMs;
    } catch {
      mtimeMs = 0;
    }
    results.push({
      name,
      dir,
      techs: [...new Set(techs)],
      description: cleanText(descParts.join(" "), 500),
      mtimeMs
    });
  };
  for (const root of roots) {
    if (!existsSync3(root)) continue;
    let entries;
    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
      inspectDir(path4.join(root, entry.name), entry.name);
    }
  }
  for (const cwd of sessionCwds) {
    if (cwd) inspectDir(cwd, repoNameFromCwd(cwd));
  }
  return results.slice(0, 50);
}
function inferWorkingStyle(sessions, overrides, lang) {
  const styles = /* @__PURE__ */ new Set();
  const joinedPrompts = sessions.slice(0, 60).map((s) => `${s.title} ${s.lastUserPrompt}`).join("\n");
  if (/不要\s*mvp|完整|production|end[- ]to[- ]end/i.test(joinedPrompts)) {
    styles.add(t(lang, "\u504F\u7231\u5B8C\u6574\u53EF\u843D\u5730\u7684\u7AEF\u5230\u7AEF\u5B9E\u73B0\uFF0C\u4E0D\u6EE1\u8DB3\u4E8E\u73A9\u5177\u7EA7 MVP", "Prefers complete, production-ready end-to-end delivery over bare MVPs"));
  }
  if (/不要加无效|简洁|优雅|动线|clean|minimal|concise/i.test(joinedPrompts)) {
    styles.add(t(lang, "\u6CE8\u91CD\u6781\u7B80\u4F18\u96C5\u4E0E\u4EE3\u7801\u514B\u5236\uFF0C\u53CD\u611F\u5197\u4F59\u6CE8\u91CA\u4E0E\u566A\u97F3\u754C\u9762", "Values clean, minimal code and calm, low-noise UX"));
  }
  if (/主动|自主|自行完成|闭环|autonomous|proactive/i.test(joinedPrompts)) {
    styles.add(t(lang, "\u671F\u671B\u52A9\u624B\u5BF9\u5185\u90E8\u4F4E\u98CE\u9669\u4E8B\u9879\u81EA\u4E3B\u6392\u67E5\u5230\u5E95\uFF0C\u53EA\u5728\u5173\u952E\u51B3\u7B56\u70B9\u6C47\u62A5", "Expects deep local autonomy with concise reporting only at real decision gates"));
  }
  if (/隐私|本地|不上传|privacy|local[- ]first/i.test(joinedPrompts)) {
    styles.add(t(lang, "\u5F3A\u9690\u79C1\u610F\u8BC6\uFF1A\u4E2A\u4EBA\u6570\u636E\u4E0E\u5DE5\u4F5C\u4E0A\u4E0B\u6587\u4E25\u683C\u4FDD\u7559\u5728\u672C\u5730", "Strong local-first privacy stance: zero third-party telemetry or uploads"));
  }
  const distinctHarnesses = new Set(sessions.map((s) => s.harness));
  if (distinctHarnesses.size >= 2) {
    styles.add(
      t(
        lang,
        `\u591A Agent \u534F\u540C\u5DE5\u4F5C\u6D41\uFF08\u9AD8\u9891\u5207\u6362 ${[...distinctHarnesses].slice(0, 4).join(" / ")}\uFF09`,
        `Multi-agent workflow across ${[...distinctHarnesses].slice(0, 4).join(" / ")}`
      )
    );
  }
  if (styles.size === 0) {
    styles.add(t(lang, "\u7ED3\u679C\u5BFC\u5411\u3001\u8BC1\u636E\u9A71\u52A8\u7684\u5DE5\u7A0B\u534F\u4F5C\u98CE\u683C", "Outcome-driven, evidence-backed engineering workflow"));
    styles.add(t(lang, "\u5BF9\u5916\u9AD8\u5F71\u54CD\u64CD\u4F5C\u575A\u6301\u4EBA\u5DE5\u628A\u5173\uFF0C\u5185\u90E8\u6392\u67E5\u9F13\u52B1\u81EA\u4E3B\u63A8\u8FDB", "Autonomous local investigation with strict human approval on external side effects"));
  }
  for (const note of overrides.workingStyleNotes) styles.add(note);
  return [...styles].slice(0, 6);
}
function analyzeUserPersona(db2, config, overrides, langOverride) {
  const lang = langOverride ?? resolveLocale(config.language);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sessions = db2.listSessions({ limit: 150 });
  const signals = db2.listSignals({ includeDone: false });
  const sessionCwds = sessions.map((s) => s.cwd).filter(Boolean);
  const repos = scanWorkspaceFingerprints(config.workspaceRoots, sessionCwds);
  const techCounts = /* @__PURE__ */ new Map();
  for (const r of repos) {
    for (const tech of r.techs) techCounts.set(tech, (techCounts.get(tech) ?? 0) + 1);
  }
  const techStack = [...techCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  const domainAccum = /* @__PURE__ */ new Map();
  for (const rule of DOMAIN_RULES) {
    domainAccum.set(rule.id, {
      rule,
      score: 0,
      recent7dScore: 0,
      olderScore: 0,
      repos: /* @__PURE__ */ new Set(),
      keywords: /* @__PURE__ */ new Set()
    });
  }
  const matchAndAdd = (text, weight, repoName, isRecent7d) => {
    if (!text) return;
    for (const rule of DOMAIN_RULES) {
      let matchedKw = "";
      for (const rx of rule.patterns) {
        const m = rx.exec(text);
        if (m) {
          matchedKw = m[0];
          break;
        }
      }
      if (matchedKw) {
        const bucket = domainAccum.get(rule.id);
        bucket.score += weight;
        if (isRecent7d) bucket.recent7dScore += weight;
        else bucket.olderScore += weight;
        if (repoName) bucket.repos.add(repoName);
        bucket.keywords.add(matchedKw);
      }
    }
  };
  for (const r of repos) {
    const recent = now - r.mtimeMs <= 7 * 864e5;
    matchAndAdd(r.description, recent ? 8 : 3, r.name, recent);
  }
  for (const s of sessions) {
    const recent = hoursSince(s.updatedAt, now) <= 7 * 24;
    const repo = s.repos[0] || repoNameFromCwd(s.cwd);
    matchAndAdd(`${s.title} ${s.lastUserPrompt} ${s.repos.join(" ")} ${s.cwd}`, recent ? 6 : 2, repo, recent);
  }
  for (const sig of signals) {
    const recent = hoursSince(sig.timestamp, now) <= 7 * 24;
    const w = sig.ecosystem === "github" ? 9 : sig.ecosystem === "soulfish" ? 3 : 5;
    matchAndAdd(`${sig.title} ${sig.summary} ${sig.repo}`, w, sig.repo || repoNameFromCwd(sig.cwd), recent);
  }
  const activeDomains = [...domainAccum.values()].filter((d) => d.score > 0).sort((a, b) => b.score - a.score);
  const totalDomainScore = activeDomains.reduce((acc, d) => acc + d.score, 0) || 1;
  const domainName = (r) => lang === "zh" ? r.nameZh : r.nameEn;
  const goalTitle = (r) => lang === "zh" ? r.goalTitleZh : r.goalTitleEn;
  const goalDesc = (r) => lang === "zh" ? r.goalDescZh : r.goalDescEn;
  const domains = activeDomains.slice(0, 5).map((d) => ({
    name: domainName(d.rule),
    score: Math.round(d.score),
    sharePct: Math.max(5, Math.round(d.score / totalDomainScore * 100)),
    repos: [...d.repos].slice(0, 5),
    keywords: [...d.keywords].slice(0, 6)
  }));
  const goals = [];
  for (const cg of overrides.customGoals) {
    goals.push({
      id: cg.id || stableId("goal", cg.title),
      title: cg.title,
      description: cg.description || t(lang, "\u4F60\u624B\u52A8\u9501\u5B9A\u7684\u5317\u6781\u661F\u76EE\u6807\uFF0C\u6240\u6709\u81EA\u4E3B\u4EFB\u52A1\u4F18\u5148\u5BF9\u9F50\u6B64\u65B9\u5411", "User-pinned North Star Goal guiding autonomous mission prioritization"),
      weight: 100,
      evidence: [t(lang, "\u7528\u6237\u624B\u52A8\u9501\u5B9A", "Pinned by user")],
      pinnedByUser: true
    });
  }
  for (const d of activeDomains.slice(0, Math.max(0, 4 - goals.length))) {
    goals.push({
      id: stableId("goal-auto", d.rule.id),
      title: goalTitle(d.rule),
      description: goalDesc(d.rule),
      weight: Math.min(95, Math.max(45, Math.round(d.score / totalDomainScore * 140))),
      evidence: [...d.repos].slice(0, 3),
      pinnedByUser: false
    });
  }
  const driftInsights = [];
  const topRecent = [...activeDomains].sort((a, b) => b.recent7dScore - a.recent7dScore)[0];
  if (topRecent && topRecent.recent7dScore > 0) {
    const repoList = [...topRecent.repos].slice(0, 3).join(lang === "zh" ? "\u3001" : ", ");
    driftInsights.push({
      type: "aligned",
      label: t(lang, `\u8FD1 7 \u5929\u6838\u5FC3\u4E3B\u7EBF\u805A\u7126\u4E8E\u300C${domainName(topRecent.rule)}\u300D`, `Last 7d focus centered on "${domainName(topRecent.rule)}"`),
      detail: t(lang, `\u6D3B\u8DC3\u4ED3\u5E93\uFF1A${repoList || "\u8FD1\u671F\u8DE8\u7AEF\u4F1A\u8BDD"}`, `Active repos: ${repoList || "recent cross-agent sessions"}`)
    });
  }
  const stalled = activeDomains.find((d) => d.olderScore >= 8 && d.recent7dScore === 0);
  if (stalled) {
    const repoList = [...stalled.repos].slice(0, 2).join(lang === "zh" ? "\u3001" : ", ");
    driftInsights.push({
      type: "stalled",
      label: t(lang, `\u300C${domainName(stalled.rule)}\u300D\u8FD1\u671F\u70ED\u5EA6\u56DE\u843D`, `Momentum cooled on "${domainName(stalled.rule)}"`),
      detail: t(
        lang,
        `\u6B64\u524D\u5728 ${repoList} \u6295\u5165\u8F83\u9AD8\uFF0C\u8FD1 7 \u5929\u672A\u89C1\u63A8\u8FDB\uFF0C\u53EF\u786E\u8BA4\u662F\u5426\u6682\u7F13`,
        `Previously active in ${repoList}, no updates in the last 7d \u2014 confirm if intentionally paused`
      )
    });
  }
  const openPrSignals = signals.filter((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
  const dirtyWorkspaceSignals = signals.filter((s) => s.kind === "git_dirty");
  if (dirtyWorkspaceSignals.length >= 4) {
    driftInsights.push({
      type: "emerging",
      label: t(
        lang,
        `\u591A\u7EBF\u5E76\u884C\u63D0\u9192\uFF1A\u672C\u673A\u6709 ${dirtyWorkspaceSignals.length} \u4E2A\u4ED3\u5E93\u5B58\u5728\u672A\u63D0\u4EA4\u6539\u52A8`,
        `Parallelism alert: ${dirtyWorkspaceSignals.length} local repos have uncommitted changes`
      ),
      detail: t(
        lang,
        "\u5EFA\u8BAE\u5148\u5728\u672C\u5730\u68B3\u7406\u6536\u5C3E\uFF0C\u907F\u514D\u7CBE\u529B\u8FC7\u5EA6\u5206\u6563\u504F\u79BB\u5317\u6781\u661F\u76EE\u6807",
        "Consider letting the assistant triage locally so focus stays aligned with your North Star Goals"
      )
    });
  } else if (openPrSignals.length > 0) {
    driftInsights.push({
      type: "aligned",
      label: t(lang, `\u5F00\u6E90\u534F\u4F5C\u6D3B\u8DC3\uFF1A\u5F53\u524D\u6709 ${openPrSignals.length} \u4E2A\u5F00\u653E PR \u5F85\u6536\u53E3`, `Active collaboration: ${openPrSignals.length} open PRs in flight`),
      detail: openPrSignals.slice(0, 2).map((s) => s.sourceRef).join(", ")
    });
  }
  const harnessesByRepo = /* @__PURE__ */ new Map();
  for (const s of sessions) {
    const key = (s.repos[0] || repoNameFromCwd(s.cwd)).toLowerCase();
    if (!key) continue;
    let set = harnessesByRepo.get(key);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      harnessesByRepo.set(key, set);
    }
    set.add(s.harness);
  }
  const crossAgentRepoCount = [...harnessesByRepo.values()].filter((set) => set.size >= 2).length;
  const active7dCount = repos.filter((r) => now - r.mtimeMs <= 7 * 864e5).length;
  const topDomainNames = domains.slice(0, 3).map((d) => d.name).join(lang === "zh" ? "\u3001" : ", ");
  const topTechs = techStack.slice(0, 3).map((x) => x.name).join(" / ");
  const summary = domains.length > 0 ? t(
    lang,
    `\u57FA\u4E8E\u672C\u5730 ${repos.length} \u4E2A\u5DE5\u4F5C\u533A\u4E0E ${sessions.length} \u6761\u8DE8 Agent \u4F1A\u8BDD\u7ED8\u5236\uFF1A\u5F53\u524D\u6838\u5FC3\u65B9\u5411\u96C6\u4E2D\u5728\u300C${topDomainNames}\u300D\uFF0C\u9AD8\u9891\u4F7F\u7528 ${topTechs || "\u591A\u8BED\u8A00\u5DE5\u5177\u94FE"}\u3002`,
    `Built locally from ${repos.length} workspaces and ${sessions.length} cross-agent sessions: core focus centers on ${topDomainNames}${topTechs ? ` using ${topTechs}` : ""}.`
  ) : t(
    lang,
    "\u5DF2\u626B\u63CF\u672C\u5730\u5DE5\u4F5C\u533A\u4E0E\u4F1A\u8BDD\uFF0C\u70B9\u51FB\u300C+ \u9501\u5B9A\u76EE\u6807\u300D\u5373\u53EF\u8FDB\u4E00\u6B65\u951A\u5B9A\u957F\u671F\u65B9\u5411\u3002",
    "Local workspaces and sessions scanned. Pin a North Star Goal to anchor autonomous prioritization."
  );
  const boundaries = overrides.customBoundaries.length > 0 ? overrides.customBoundaries : defaultExternalBoundaries(lang);
  const persona = {
    generatedAt: nowIso,
    summary,
    northStarGoals: goals,
    domains,
    techStack,
    workingStyle: inferWorkingStyle(sessions, overrides, lang),
    externalBoundaries: boundaries,
    antiGoals: overrides.antiGoals,
    driftInsights: driftInsights.slice(0, 3),
    workspaceStats: {
      repoCount: repos.length,
      active7dCount,
      sessionCount: sessions.length,
      crossAgentRepoCount
    }
  };
  db2.savePersonaSnapshot(persona);
  return persona;
}
function scoreGoalAlignment(contextText, repo, cwd, persona, lang = "zh") {
  const haystack = `${contextText} ${repo} ${cwd}`.toLowerCase();
  for (const anti of persona.antiGoals) {
    if (anti && haystack.includes(anti.toLowerCase())) {
      return {
        score: 15,
        alignedGoal: t(lang, `\u4E0E\u6392\u9664\u65B9\u5411\u300C${anti}\u300D\u51B2\u7A81`, `Conflicts with excluded direction "${anti}"`)
      };
    }
  }
  let bestScore = 52;
  let bestGoal = persona.northStarGoals[0]?.title ?? t(lang, "\u4FDD\u6301\u5DE5\u4F5C\u533A\u5065\u5EB7\u4E0E\u9AD8\u4F18\u5148\u7EA7\u4E3B\u7EBF\u63A8\u8FDB", "Keep active workspaces and priority threads on track");
  for (const goal of persona.northStarGoals) {
    let score = goal.pinnedByUser ? 62 : 52;
    const tokens = `${goal.title} ${goal.description} ${goal.evidence.join(" ")}`.toLowerCase().split(/[\s/,，。、·:：()（）]+/).filter((tok) => tok.length >= 2);
    let hits = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) hits += 1;
    }
    if (hits > 0) score += Math.min(35, hits * 11);
    if (score > bestScore) {
      bestScore = score;
      bestGoal = goal.title;
    }
  }
  for (const rule of DOMAIN_RULES) {
    if (rule.patterns.some((rx) => rx.test(haystack))) {
      const matchedGoal = persona.northStarGoals.find((g) => g.title === rule.goalTitleZh || g.title === rule.goalTitleEn) ?? persona.northStarGoals.find((g) => g.pinnedByUser && rule.patterns.some((rx) => rx.test(g.title + g.description)));
      if (matchedGoal) {
        const boosted = matchedGoal.pinnedByUser ? 96 : 86;
        if (boosted > bestScore) {
          bestScore = boosted;
          bestGoal = matchedGoal.title;
        }
      }
    }
  }
  return { score: Math.min(99, bestScore), alignedGoal: bestGoal };
}

// src/autonomy.ts
function deriveThreadSourceTags(thread, lang = "zh") {
  const tags = [];
  for (const h of thread.harnesses) {
    tags.push(sourceTagLabel(h, lang));
  }
  for (const e of thread.ecosystems) {
    if (e === "sessions") continue;
    const label = sourceTagLabel(e, lang);
    if (!tags.includes(label)) tags.push(label);
  }
  return tags.length > 0 ? tags.slice(0, 4) : [sourceTagLabel("workspace", lang)];
}
function stripMarkdownNoise(raw, maxLen = 120) {
  const cleaned = String(raw ?? "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<!--[\s\S]*$/g, " ").replace(/```[\s\S]*?```/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/(?:^|[\s「"'(])#{1,6}\s+/g, (m) => m.startsWith("#") ? " " : m[0]).replace(/[*_~`>|]/g, " ").replace(/^\s*[-+]\s+/gm, "").replace(/\s+/g, " ").trim();
  return cleanText(cleaned, maxLen);
}
function formatPrStatusFromMeta(meta, lang) {
  const hints = [];
  if (meta.reviewDecision === "CHANGES_REQUESTED") hints.push(t(lang, "\u9700\u6309 Review \u4FEE\u6539", "Changes requested"));
  if (meta.reviewDecision === "APPROVED") hints.push(t(lang, "\u5DF2 Approved", "Approved"));
  if (meta.mergeStateStatus === "DIRTY") hints.push(t(lang, "\u5B58\u5728\u5408\u5E76\u51B2\u7A81", "Merge conflict"));
  const failed = Number(meta.failedCheckCount ?? 0);
  if (failed > 0) hints.push(t(lang, `CI \u5931\u8D25 ${failed} \u9879`, `${failed} failing CI check(s)`));
  if (meta.isDraft) hints.push("Draft");
  const labels = Array.isArray(meta.labels) ? meta.labels.map(String).filter(Boolean) : [];
  if (labels.length > 0 && hints.length < 2) {
    hints.push(`${t(lang, "\u6807\u7B7E", "Labels")}: ${labels.slice(0, 2).join(", ")}`);
  }
  return hints.length > 0 ? hints.join(" \xB7 ") : t(lang, "\u7B49\u5F85\u8BC4\u5BA1", "Awaiting review");
}
function deriveDidAndStopped(thread, lang = "zh") {
  const now = Date.now();
  const topPr = thread.signals.find((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
  const dirty = thread.signals.find((s) => s.kind === "git_dirty");
  const branch = thread.signals.find((s) => s.kind === "git_branch");
  const cal = thread.signals.find((s) => s.kind === "calendar");
  const taskOrMsg = thread.signals.find((s) => s.kind === "task" || s.kind === "email" || s.kind === "message");
  const latestSess = thread.sessions[0];
  let didSummary = "";
  let stoppedAt = "";
  if (cal) {
    const eco = sourceTagLabel(cal.ecosystem, lang);
    didSummary = t(lang, `\u5DF2\u540C\u6B65 ${eco} \u65E5\u7A0B\u300C${cleanText(cal.title, 54)}\u300D`, `Synced ${eco} event "${cleanText(cal.title, 54)}"`);
    stoppedAt = cal.dueAt ? t(
      lang,
      `\u8DDD\u79BB\u5F00\u59CB ${formatRelativeLocale(cal.dueAt, lang, now)}\uFF0C\u7B49\u5F85\u4F1A\u524D\u51C6\u5907\u6216\u53C2\u4F1A`,
      `Starts ${formatRelativeLocale(cal.dueAt, lang, now)} \u2014 ready for prep or attendance`
    ) : t(lang, "\u65E5\u7A0B\u5F85\u786E\u8BA4\u65F6\u95F4\u4E0E\u8BAE\u7A0B", "Event time/agenda awaiting confirmation");
  } else if (topPr) {
    const meta = topPr.rawMeta ?? {};
    const prRef = topPr.sourceRef || thread.repo;
    const hName = latestSess ? sourceTagLabel(latestSess.harness, lang) : "";
    const prStatusText = formatPrStatusFromMeta(meta, lang);
    didSummary = latestSess ? t(
      lang,
      `\u5DF2\u5728 ${hName} \u63A8\u8FDB ${prRef}\uFF1A${cleanText(latestSess.lastUserPrompt || latestSess.title, 76)}`,
      `Worked on ${prRef} in ${hName}: ${cleanText(latestSess.lastUserPrompt || latestSess.title, 76)}`
    ) : t(
      lang,
      `\u5DF2\u63D0\u4EA4\u5E76\u8FFD\u8E2A ${prRef}\uFF08${prStatusText}\uFF09`,
      `Tracking ${prRef} (${prStatusText})`
    );
    const labelsList = Array.isArray(meta.labels) ? meta.labels.map((l) => String(l).toLowerCase()) : [];
    const awaitingAuthor = meta.reviewDecision === "CHANGES_REQUESTED" || labelsList.some((l) => l.includes("awaiting-author") || l.includes("changes"));
    if (meta.mergeStateStatus === "DIRTY") {
      stoppedAt = t(
        lang,
        "\u68C0\u6D4B\u5230\u4E0E\u4E3B\u5E72\u5B58\u5728\u5408\u5E76\u51B2\u7A81\uFF0C\u5F85\u81EA\u4E3B\u5728\u672C\u5730\u62C9\u53D6\u89E3\u51B3\u51B2\u7A81\u5E76\u8DD1\u901A\u9A8C\u8BC1\uFF08\u5B8C\u6210\u540E\u518D\u63D0\u8BF7\u786E\u8BA4\u63A8\u9001\uFF09",
        "Merge conflict detected \u2014 queued for autonomous local resolution & verification before push approval"
      );
    } else if (awaitingAuthor) {
      stoppedAt = t(
        lang,
        "\u6536\u5230\u5BA1\u7A3F\u4EBA\u4FEE\u6539\u610F\u89C1\uFF0C\u5F85\u81EA\u4E3B\u5728\u672C\u5730\u5B8C\u6210\u4FEE\u6539/\u8349\u7A3F\u4E0E\u6D4B\u8BD5\u9A8C\u8BC1\uFF08\u5B8C\u6210\u540E\u518D\u63D0\u8BF7\u786E\u8BA4\u66F4\u65B0 PR\uFF09",
        "Review feedback received \u2014 queued for autonomous local fix/draft & verification before PR update"
      );
    } else if (Number(meta.failedCheckCount ?? 0) > 0) {
      stoppedAt = t(
        lang,
        `CI \u68C0\u67E5\u5931\u8D25\uFF08${meta.failedCheckCount} \u9879\uFF09\uFF0C\u5F85\u81EA\u4E3B\u5728\u672C\u5730\u590D\u73B0\u4FEE\u590D\u5E76\u9A8C\u8BC1\u901A\u8FC7\uFF08\u5B8C\u6210\u540E\u518D\u63D0\u8BF7\u786E\u8BA4\u63A8\u9001\uFF09`,
        `${meta.failedCheckCount} failing CI check(s) \u2014 queued for autonomous local fix & test pass before push`
      );
    } else if (topPr.kind === "review") {
      stoppedAt = t(
        lang,
        "\u7B49\u5F85\u4F60\u5B8C\u6210\u4EE3\u7801\u8BC4\u5BA1\uFF08\u53EF\u5148\u7531\u52A9\u624B\u672C\u5730\u901A\u8BFB diff \u6574\u7406\u8BC4\u5BA1\u8981\u70B9\uFF0C\u5916\u90E8\u63D0\u4EA4 Review \u9700\u4F60\u62CD\u677F\uFF09",
        "Waiting for your code review (assistant can prepare local diff notes; submitting review awaits approval)"
      );
    } else {
      stoppedAt = t(lang, "PR \u68C0\u67E5\u6B63\u5E38\uFF0C\u7B49\u5F85\u4E0A\u6E38 Maintainer \u8BC4\u5BA1\u53CD\u9988", "PR checks healthy \u2014 waiting for upstream maintainer review");
    }
  } else if (dirty) {
    const modCount = Number(dirty.rawMeta?.modifiedCount ?? 0);
    const br = String(dirty.rawMeta?.branch ?? "");
    const lastSubj = String(dirty.rawMeta?.lastCommitSubject ?? "");
    const hName = latestSess ? sourceTagLabel(latestSess.harness, lang) : "";
    didSummary = latestSess ? t(
      lang,
      `${hName} \u6700\u8FD1\u5728\u300C${br || "\u5F53\u524D\u5206\u652F"}\u300D\u63A8\u8FDB\uFF1A${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`,
      `Recent ${hName} work on "${br || "current branch"}": ${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`
    ) : t(
      lang,
      `\u5728\u5206\u652F\u300C${br || "\u5F53\u524D\u5206\u652F"}\u300D\u7D2F\u8BA1\u4EA7\u751F ${modCount} \u9879\u672C\u5730\u6539\u52A8${lastSubj ? `\uFF08\u4E0A\u6B21\u63D0\u4EA4\uFF1A${cleanText(lastSubj, 42)}\uFF09` : ""}`,
      `${modCount} uncommitted local changes on "${br || "current branch"}"${lastSubj ? ` (last commit: ${cleanText(lastSubj, 42)})` : ""}`
    );
    stoppedAt = t(
      lang,
      `\u505C\u5728\u672C\u5730\u672A\u63D0\u4EA4\u72B6\u6001\uFF08${modCount} \u9879\u53D8\u66F4\uFF1A${cleanText(dirty.summary, 68)}\uFF09\uFF0C\u5F85\u6574\u7406\u9A8C\u8BC1\u6216\u51B3\u5B9A\u662F\u5426\u63D0\u4EA4`,
      `Paused with ${modCount} uncommitted files (${cleanText(dirty.summary, 68)}) \u2014 awaiting local triage or commit decision`
    );
  } else if (branch) {
    const ahead = Number(branch.rawMeta?.ahead ?? 0);
    const br = String(branch.rawMeta?.branch ?? "");
    const hName = latestSess ? sourceTagLabel(latestSess.harness, lang) : "";
    didSummary = latestSess ? t(
      lang,
      `${hName} \u5728\u5206\u652F\u300C${br}\u300D\u5B8C\u6210\u9636\u6BB5\u6027\u6539\u52A8\uFF1A${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`,
      `${hName} completed changes on "${br}": ${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`
    ) : t(
      lang,
      `\u5206\u652F\u300C${br}\u300D\u6700\u65B0\u63D0\u4EA4\uFF1A${cleanText(String(branch.rawMeta?.lastCommitSubject ?? branch.summary), 72)}`,
      `Latest commit on "${br}": ${cleanText(String(branch.rawMeta?.lastCommitSubject ?? branch.summary), 72)}`
    );
    stoppedAt = ahead > 0 ? t(
      lang,
      `\u505C\u5728\u672C\u5730\u9886\u5148\u8FDC\u7AEF ${ahead} \u6B21\u63D0\u4EA4\uFF08git push \u5C5E\u4E8E\u5BF9\u5916\u64CD\u4F5C\uFF0C\u5F85\u4F60\u786E\u8BA4\u63A8\u9001\uFF09`,
      `Paused ${ahead} commit(s) ahead of remote (git push is external and awaits your approval)`
    ) : t(
      lang,
      `\u505C\u5728\u672C\u5730\u6D3B\u8DC3\u5206\u652F\u300C${br}\u300D\uFF0C\u5DE5\u4F5C\u533A\u5E72\u51C0\uFF0C\u7B49\u5F85\u4E0B\u4E00\u6B65\u6307\u4EE4\u6216\u5408\u5E76\u6536\u53E3`,
      `Clean active branch "${br}" \u2014 waiting for next step or merge wrap-up`
    );
  } else if (taskOrMsg) {
    const eco = sourceTagLabel(taskOrMsg.ecosystem, lang);
    didSummary = t(
      lang,
      `\u5DF2\u91C7\u96C6\u6765\u81EA ${eco} \u7684\u4E8B\u9879\uFF1A${cleanText(taskOrMsg.title, 68)}`,
      `Collected from ${eco}: ${cleanText(taskOrMsg.title, 68)}`
    );
    stoppedAt = taskOrMsg.dueAt ? t(
      lang,
      `\u505C\u5728\u5F85\u529E/\u5F85\u56DE\u590D\u72B6\u6001\uFF0C\u622A\u6B62 ${formatRelativeLocale(taskOrMsg.dueAt, lang, now)}\uFF08\u5BF9\u5916\u56DE\u590D\u9700\u4F60\u786E\u8BA4\uFF09`,
      `Pending action, due ${formatRelativeLocale(taskOrMsg.dueAt, lang, now)} (external replies require your confirmation)`
    ) : t(lang, "\u505C\u5728\u5F85\u9605\u8BFB/\u5F85\u786E\u8BA4\u72B6\u6001\uFF0C\u5C1A\u672A\u5BF9\u5916\u56DE\u590D\u6216\u6807\u8BB0\u5B8C\u6210", "Awaiting your review before replying or closing");
  } else if (latestSess) {
    const hName = sourceTagLabel(latestSess.harness, lang);
    didSummary = t(
      lang,
      `${hName} \u4F1A\u8BDD\u5DF2\u63A8\u8FDB\uFF1A${cleanText(latestSess.title, 72)}`,
      `${hName} session progressed: ${cleanText(latestSess.title, 72)}`
    );
    stoppedAt = t(
      lang,
      `\u505C\u5728 ${formatRelativeLocale(latestSess.updatedAt, lang, now)} \u7684\u6700\u540E\u6307\u4EE4\u300C${cleanText(latestSess.lastUserPrompt || "\u7B49\u5F85\u7EE7\u7EED", 68)}\u300D`,
      `Paused ${formatRelativeLocale(latestSess.updatedAt, lang, now)} at "${cleanText(latestSess.lastUserPrompt || "awaiting follow-up", 68)}"`
    );
  } else {
    didSummary = cleanText(thread.whyNow || thread.title, 84);
    stoppedAt = t(lang, "\u6B63\u5728\u540E\u53F0\u6301\u7EED\u76D1\u6D4B\u53D8\u5316", "Actively monitored in background");
  }
  return { didSummary, stoppedAt };
}
function proposeAutonomousMissions(db2, persona, threads, lang = "zh") {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  let created = 0;
  for (const thread of threads.slice(0, 14)) {
    const existing = db2.getMissionByAnchor(thread.anchorKey);
    if (existing && (existing.status === "completed_silent" || existing.status === "dismissed" || existing.status === "running")) {
      continue;
    }
    const align = scoreGoalAlignment(`${thread.title} ${thread.whyNow}`, thread.repo, thread.cwd, persona, lang);
    if (align.score < 50 && thread.priority !== "P0") continue;
    const topPr = thread.signals.find((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
    const dirty = thread.signals.find((s) => s.kind === "git_dirty");
    const aheadBranch = thread.signals.find((s) => s.kind === "git_branch" && Number(s.rawMeta?.ahead ?? 0) > 0);
    const recentCrossSession = thread.sessions.find(
      (s) => s.harness !== "antigravity" && hoursSince(s.updatedAt) <= 96
    );
    const shouldManage = thread.priority === "P0" || Boolean(topPr) || Boolean(dirty && hoursSince(thread.updatedAt) <= 72) || Boolean(aheadBranch) || Boolean(recentCrossSession);
    if (!shouldManage) continue;
    const { didSummary, stoppedAt } = deriveDidAndStopped(thread, lang);
    const sourceTags = deriveThreadSourceTags(thread, lang);
    const autoTrackTag = t(lang, "\u81EA\u4E3B\u8FFD\u8E2A", "Auto-Tracked");
    if (!sourceTags.includes(autoTrackTag) && !existing) sourceTags.push(autoTrackTag);
    let externalAction = existing?.externalAction ?? null;
    const isCleanUnpushed = Boolean(aheadBranch && !dirty);
    const isIncomingReview = Boolean(topPr && topPr.kind === "review");
    if (!externalAction && isCleanUnpushed && aheadBranch) {
      externalAction = {
        type: "git_push",
        label: t(lang, "\u786E\u8BA4\u63A8\u9001\u672C\u5730\u63D0\u4EA4", "Approve git push"),
        preview: t(
          lang,
          `${repoNameFromCwd(thread.cwd) || thread.title} \u5DE5\u4F5C\u533A\u5E72\u51C0\u4E14\u9886\u5148\u8FDC\u7AEF ${aheadBranch.rawMeta?.ahead ?? 1} \u6B21\u63D0\u4EA4\uFF0C\u4EC5\u5269 git push \u5F85\u4F60\u62CD\u677F`,
          `${repoNameFromCwd(thread.cwd) || thread.title} is clean and ${aheadBranch.rawMeta?.ahead ?? 1} commit(s) ahead \u2014 ready for git push approval`
        )
      };
    } else if (!externalAction && isIncomingReview && topPr) {
      externalAction = {
        type: "submit_pr",
        label: t(lang, "\u786E\u8BA4\u63D0\u4EA4\u4EE3\u7801\u8BC4\u5BA1", "Approve PR Review Submission"),
        preview: t(
          lang,
          `${topPr.sourceRef} \u8BF7\u6C42\u4F60\u8BC4\u5BA1\uFF0C\u5916\u90E8\u63D0\u4EA4 Review \u610F\u89C1\u9700\u4F60\u6700\u7EC8\u786E\u8BA4`,
          `Review requested on ${topPr.sourceRef}; submitting external review awaits your confirmation`
        ),
        commandHint: topPr.url
      };
    }
    if (!existing) {
      const mission = {
        id: stableId("mission", thread.anchorKey),
        anchorKey: thread.anchorKey,
        title: thread.title,
        tier: thread.priority,
        status: externalAction ? "needs_human" : "proposed",
        origin: topPr || dirty ? "thread_derived" : "auto_proposed",
        sourceTag: sourceTags[0] ?? t(lang, "\u81EA\u4E3B\u89C4\u5212", "Auto-Planned"),
        sourceTags,
        didSummary,
        stoppedAt,
        alignedGoal: align.alignedGoal,
        alignmentScore: align.score,
        cwd: thread.cwd,
        repo: thread.repo,
        url: topPr?.url || thread.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
        externalAction,
        iterations: [],
        createdAt: nowIso,
        updatedAt: nowIso
      };
      db2.upsertMission(mission);
      created += 1;
    } else if (existing.iterations.length === 0) {
      const nextTier = existing.status === "needs_human" && thread.priority === "P2" ? "P1" : thread.priority;
      db2.upsertMission({
        ...existing,
        tier: nextTier,
        didSummary,
        stoppedAt,
        alignedGoal: align.alignedGoal,
        alignmentScore: align.score,
        sourceTags,
        sourceTag: sourceTags[0] ?? existing.sourceTag,
        externalAction: existing.externalAction ?? externalAction,
        updatedAt: nowIso
      });
    }
  }
  for (const goal of persona.northStarGoals.filter((g) => g.pinnedByUser).slice(0, 2)) {
    const anchor = stableId("goal-mission", goal.id);
    if (db2.getMissionByAnchor(anchor)) continue;
    const tag = t(lang, "\u753B\u50CF\u89C4\u5212", "Goal-Aligned");
    const mission = {
      id: stableId("mission", anchor),
      anchorKey: anchor,
      title: t(lang, `\u81EA\u4E3B\u63A8\u8FDB\u76EE\u6807\uFF1A${cleanText(goal.title, 64)}`, `Advance Goal: ${cleanText(goal.title, 64)}`),
      tier: "P1",
      status: "proposed",
      origin: "auto_proposed",
      sourceTag: tag,
      sourceTags: [tag, t(lang, "\u81EA\u4E3B\u4EFB\u52A1", "Autonomous")],
      didSummary: t(
        lang,
        `\u6839\u636E\u4F60\u9501\u5B9A\u7684\u5317\u6781\u661F\u76EE\u6807\u300C${goal.title}\u300D\u81EA\u52A8\u89C4\u5212\u672C\u5730\u8C03\u7814\u4E0E\u53EF\u6267\u884C\u6539\u8FDB\u65B9\u6848`,
        `Auto-planned local research and actionable next steps for your pinned goal "${goal.title}"`
      ),
      stoppedAt: t(
        lang,
        "\u5DF2\u6392\u5165\u81EA\u4E3B\u961F\u5217\uFF0C\u70B9\u51FB\u300C\u81EA\u4E3B\u63A8\u8FDB\u300D\u5373\u53EF\u5728\u672C\u5730\u5B8C\u6210\u591A\u8F6E\u6392\u67E5\u4E0E\u65B9\u6848\u6C89\u6DC0",
        'Queued for local autonomy \u2014 click "Run Locally" to investigate and iterate'
      ),
      alignedGoal: goal.title,
      alignmentScore: 99,
      cwd: "",
      repo: "",
      url: "",
      externalAction: null,
      iterations: [],
      createdAt: nowIso,
      updatedAt: nowIso
    };
    db2.upsertMission(mission);
    created += 1;
  }
  return created;
}
async function runLocalAutonomousPass(db2, missionId, lang = "zh") {
  const candidates = missionId ? [db2.getMission(missionId)].filter(Boolean) : db2.listMissions({ statuses: ["proposed", "needs_human"], limit: 12 }).filter((m) => m.iterations.length === 0 || hoursSince(m.updatedAt) >= 6).slice(0, 3);
  const updatedMissions = [];
  let roundsExecuted = 0;
  for (const mission of candidates) {
    if (mission.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(mission.url) && resolveCommand("gh")) {
      const view = await runCli(
        "gh",
        [
          "pr",
          "view",
          mission.url,
          "--json",
          "state,mergeStateStatus,reviewDecision,headRefName,baseRefName,comments,reviews,statusCheckRollup"
        ],
        { timeoutMs: 1e4 }
      );
      if (view.ok) {
        const pr = parseJsonSafe(view.stdout);
        if (pr) {
          roundsExecuted += 1;
          const prState = String(pr.state ?? "OPEN").toUpperCase();
          if (prState === "MERGED" || prState === "CLOSED") {
            const done = db2.appendMissionIteration(
              mission.id,
              {
                hypothesis: t(lang, "\u6838\u9A8C PR \u5F53\u524D\u8FDC\u7AEF\u72B6\u6001\u662F\u5426\u4ECD\u9700\u4F5C\u8005\u8DDF\u8FDB", "Check whether remote PR still requires author action"),
                action: t(lang, "\u53EA\u8BFB\u67E5\u8BE2 gh pr view \u8FDC\u7AEF\u72B6\u6001", "Read-only `gh pr view` check"),
                finding: t(lang, `PR \u5DF2\u5904\u4E8E ${prState} \u72B6\u6001\uFF0C\u65E0\u9700\u7EE7\u7EED\u5904\u7406`, `PR is already ${prState}; no further action needed`),
                decision: "completed_silent"
              },
              {
                status: "completed_silent",
                tier: "P2",
                didSummary: t(
                  lang,
                  `\u5DF2\u81EA\u52A8\u6838\u9A8C ${mission.repo || mission.title}\uFF0C\u8FDC\u7AEF\u5DF2${prState === "MERGED" ? "\u6210\u529F\u5408\u5165" : "\u5173\u95ED"}`,
                  `Verified ${mission.repo || mission.title}: already ${prState.toLowerCase()} upstream`
                ),
                stoppedAt: t(lang, "\u5DF2\u5B8C\u6574\u95ED\u73AF\uFF0C\u65E0\u9700\u4EBA\u5DE5\u8DDF\u8FDB", "Resolved completely \u2014 archived silently"),
                externalAction: null
              }
            );
            if (done) updatedMissions.push(done);
            continue;
          }
          const comments = Array.isArray(pr.comments) ? pr.comments : [];
          const reviews = Array.isArray(pr.reviews) ? pr.reviews : [];
          const latestReview = [...reviews].reverse().find((r) => stripMarkdownNoise(String(r.body ?? ""), 110).length > 4);
          const latestComment = [...comments].reverse().find((c) => stripMarkdownNoise(String(c.body ?? ""), 110).length > 4);
          const latestFeedback = sanitizeForStorage(
            stripMarkdownNoise(String(latestReview?.body ?? latestComment?.body ?? ""), 96)
          );
          const failedChecks = (Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : []).filter((c) => ["FAILURE", "ERROR", "TIMED_OUT"].includes(String(c.conclusion || c.state || "").toUpperCase())).map((c) => String(c.name ?? "check"));
          const findings = [];
          if (pr.mergeStateStatus === "DIRTY") {
            findings.push(t(lang, `\u5B58\u5728\u4E0E ${pr.baseRefName || "main"} \u7684\u5408\u5E76\u51B2\u7A81`, `Merge conflict against ${pr.baseRefName || "main"}`));
          }
          if (pr.reviewDecision === "CHANGES_REQUESTED") {
            findings.push(t(lang, "\u5BA1\u7A3F\u4EBA\u8981\u6C42\u4FEE\u6539", "Reviewer requested changes"));
          }
          if (failedChecks.length > 0) {
            findings.push(t(lang, `CI \u5931\u8D25\uFF1A${failedChecks.slice(0, 3).join(", ")}`, `Failing CI: ${failedChecks.slice(0, 3).join(", ")}`));
          }
          if (latestFeedback) {
            findings.push(t(lang, `\u6700\u65B0\u53CD\u9988\uFF1A\u300C${latestFeedback}\u300D`, `Latest comment: "${latestFeedback}"`));
          }
          if (findings.length === 0) {
            findings.push(
              t(lang, `\u5206\u652F ${pr.headRefName || ""} \u5F53\u524D\u65E0\u62A5\u9519\uFF0C\u7B49\u5F85\u8BC4\u5BA1`, `Branch ${pr.headRefName || ""} has no failing checks; awaiting review`)
            );
          }
          let localNote = "";
          if (mission.cwd && existsSync4(mission.cwd)) {
            const st = await runCli("git", ["status", "--porcelain=v1", "-b"], { cwd: mission.cwd, timeoutMs: 5e3 });
            if (st.ok) {
              const lines = st.stdout.split(/\r?\n/).filter(Boolean);
              const dirtyCount = Math.max(0, lines.length - 1);
              localNote = dirtyCount > 0 ? t(lang, `\u672C\u5730\u5DE5\u4F5C\u533A\u6709 ${dirtyCount} \u9879\u672A\u63D0\u4EA4\u6539\u52A8`, `${dirtyCount} uncommitted local file(s)`) : t(lang, "\u672C\u5730\u5DE5\u4F5C\u533A\u5E72\u51C0", "local working tree clean");
            }
          }
          const hasReviewActionFeedback = pr.reviewDecision === "CHANGES_REQUESTED" || /\b(please|issue found|fix|conflict|de-noise|change|nit|update)\b/i.test(latestFeedback);
          const needsLocalFix = pr.mergeStateStatus === "DIRTY" || failedChecks.length > 0 || hasReviewActionFeedback || mission.tier === "P0";
          const stoppedSpecific = pr.mergeStateStatus === "DIRTY" ? t(
            lang,
            `\u4E0E ${pr.baseRefName || "main"} \u5B58\u5728\u5408\u5E76\u51B2\u7A81\uFF0C\u5F85\u52A9\u624B\u5728\u672C\u5730\u62C9\u53D6\u89E3\u51B3\u5E76\u8DD1\u901A\u6D4B\u8BD5\uFF08\u5B8C\u6210\u540E\u518D\u4EA4\u7531\u4F60\u786E\u8BA4\u63A8\u9001\uFF09`,
            `Merge conflict against ${pr.baseRefName || "main"} \u2014 ready for autonomous local resolution & tests before push approval`
          ) : failedChecks.length > 0 ? t(
            lang,
            `CI \u5931\u8D25\uFF08${failedChecks.slice(0, 2).join(", ")}\uFF09\uFF0C\u5F85\u52A9\u624B\u5728\u672C\u5730\u590D\u73B0\u4FEE\u590D\u5E76\u9A8C\u8BC1\u901A\u8FC7\u540E\u518D\u4EA4\u7531\u4F60\u786E\u8BA4\u63A8\u9001`,
            `Failing CI (${failedChecks.slice(0, 2).join(", ")}) \u2014 ready for autonomous local fix & verification before push approval`
          ) : hasReviewActionFeedback ? t(
            lang,
            "\u6536\u5230\u5BA1\u7A3F/\u8BC4\u8BBA\u53CD\u9988\uFF0C\u5F85\u52A9\u624B\u5728\u672C\u5730\u5B8C\u6210\u4FEE\u6539\u6216\u8D77\u8349\u66F4\u65B0\u65B9\u6848\u5E76\u9A8C\u8BC1\uFF08\u5B8C\u6210\u540E\u518D\u4EA4\u7531\u4F60\u786E\u8BA4\u66F4\u65B0 PR\uFF09",
            "Review feedback received \u2014 ready for autonomous local fix/draft & verification before PR update approval"
          ) : t(lang, "\u8FDC\u7AEF\u68C0\u67E5\u6B63\u5E38\uFF0C\u7B49\u5F85\u4E0A\u6E38 Maintainer \u8BC4\u5BA1", "Remote checks healthy \u2014 waiting for upstream maintainer review");
          const sep = lang === "zh" ? "\uFF1B" : "; ";
          const updated = db2.appendMissionIteration(
            mission.id,
            {
              hypothesis: t(lang, "\u53EA\u8BFB\u62C9\u53D6 PR \u6700\u65B0\u8BC4\u8BBA\u3001CI \u5931\u8D25\u9879\u4E0E\u51B2\u7A81\u72B6\u6001\uFF0C\u5B9A\u4F4D\u5177\u4F53\u5361\u70B9", "Fetch latest PR comments, CI checks, and merge status to pinpoint blockers"),
              action: t(lang, "\u6267\u884C\u53EA\u8BFB gh pr view + \u672C\u5730 git status \u5BF9\u8D26", "Read-only `gh pr view` + local `git status` check"),
              finding: `${findings.join(sep)}${localNote ? `${sep}${localNote}` : ""}`,
              decision: "continue"
            },
            {
              status: "proposed",
              tier: needsLocalFix ? "P0" : "P1",
              didSummary: t(
                lang,
                `\u5DF2\u6392\u67E5 PR\uFF1A${cleanText(findings.join("\uFF1B"), 104)}${localNote ? `\uFF08${localNote}\uFF09` : ""}`,
                `Inspected PR: ${cleanText(findings.join("; "), 104)}${localNote ? ` (${localNote})` : ""}`
              ),
              stoppedAt: stoppedSpecific,
              externalAction: null
            }
          );
          if (updated) updatedMissions.push(updated);
          continue;
        }
      }
    }
    if (mission.cwd && existsSync4(mission.cwd)) {
      const st = await runCli("git", ["status", "--porcelain=v1", "-b"], { cwd: mission.cwd, timeoutMs: 6e3 });
      if (st.ok) {
        roundsExecuted += 1;
        const lines = st.stdout.split(/\r?\n/).filter(Boolean);
        const branchLine = lines[0] ?? "";
        const files = lines.slice(1);
        const aheadMatch = /ahead\s+(\d+)/i.exec(branchLine);
        const ahead = aheadMatch ? Number(aheadMatch[1]) : 0;
        if (files.length === 0 && ahead === 0 && mission.origin !== "user_created") {
          const done = db2.appendMissionIteration(
            mission.id,
            {
              hypothesis: t(lang, "\u590D\u6838\u672C\u5730\u5DE5\u4F5C\u533A\u662F\u5426\u4ECD\u6709\u672A\u63D0\u4EA4\u6539\u52A8\u6216\u672A\u63A8\u9001\u63D0\u4EA4", "Re-verify whether local workspace still has uncommitted or unpushed work"),
              action: t(lang, "\u6267\u884C\u53EA\u8BFB git status -b \u590D\u68C0", "Read-only `git status -b` check"),
              finding: t(lang, "\u5DE5\u4F5C\u533A\u5DF2\u5E72\u51C0\u4E14\u4E0E\u8FDC\u7AEF\u540C\u6B65\uFF0C\u65E0\u9057\u7559\u98CE\u9669", "Working tree is clean and in sync with remote"),
              decision: "completed_silent"
            },
            {
              status: "completed_silent",
              tier: "P2",
              didSummary: t(
                lang,
                `\u5DF2\u590D\u68C0 ${repoNameFromCwd(mission.cwd)} \u672C\u5730\u5206\u652F\uFF0C\u5DE5\u4F5C\u533A\u5E72\u51C0\u4E14\u65E0\u672A\u63A8\u9001\u63D0\u4EA4`,
                `Re-checked ${repoNameFromCwd(mission.cwd)}: working tree clean with zero unpushed commits`
              ),
              stoppedAt: t(lang, "\u5DF2\u81EA\u52A8\u786E\u8BA4\u65E0\u9057\u7559\u9879\uFF0C\u9759\u9ED8\u5F52\u6863", "Confirmed clean \u2014 archived silently"),
              externalAction: null
            }
          );
          if (done) updatedMissions.push(done);
          continue;
        }
        const byFolder = /* @__PURE__ */ new Map();
        for (const line of files) {
          const rel = line.slice(3).trim().replace(/^"|"$/g, "");
          const top = rel.includes("/") ? `${rel.split("/")[0]}/` : t(lang, "(\u6839\u76EE\u5F55)", "(root)");
          byFolder.set(top, (byFolder.get(top) ?? 0) + 1);
        }
        const topDirs = [...byFolder.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([d, n]) => `${d} ${n}`).join(lang === "zh" ? "\u3001" : ", ");
        const finding = files.length > 0 ? t(
          lang,
          `\u5171 ${files.length} \u9879\u672A\u63D0\u4EA4\u6539\u52A8\uFF0C\u96C6\u4E2D\u5728 ${topDirs}${ahead > 0 ? `\uFF1B\u53E6\u6709 ${ahead} \u6B21\u63D0\u4EA4\u672A\u63A8\u9001` : ""}`,
          `${files.length} uncommitted file(s) across ${topDirs}${ahead > 0 ? `; plus ${ahead} unpushed commit(s)` : ""}`
        ) : t(lang, `\u5DE5\u4F5C\u533A\u5E72\u51C0\uFF0C\u6709 ${ahead} \u6B21\u672C\u5730\u63D0\u4EA4\u9886\u5148\u8FDC\u7AEF`, `Clean tree, ${ahead} local commit(s) ahead of remote`);
        const readyToPushOnly = ahead > 0 && files.length === 0;
        const updated = db2.appendMissionIteration(
          mission.id,
          {
            hypothesis: t(lang, "\u76D8\u70B9\u672C\u5730\u6539\u52A8\u5206\u5E03\u4E0E\u8FDC\u7AEF\u540C\u6B65\u5DEE\u5F02\uFF0C\u5224\u65AD\u662F\u5426\u53EF\u76F4\u63A5\u81EA\u4E3B\u63A8\u8FDB\u6216\u5DF2\u53EF\u63A8\u9001", "Group dirty files by module and check remote divergence"),
            action: t(lang, "\u6267\u884C\u53EA\u8BFB git status \u6A21\u5757\u5F52\u7C7B\u5206\u6790", "Read-only `git status` module grouping"),
            finding,
            decision: readyToPushOnly ? "needs_human" : "continue"
          },
          {
            status: readyToPushOnly ? "needs_human" : "proposed",
            didSummary: t(
              lang,
              `\u5DF2\u76D8\u70B9 ${repoNameFromCwd(mission.cwd)}\uFF1A${finding}`,
              `Triaged ${repoNameFromCwd(mission.cwd)}: ${finding}`
            ),
            stoppedAt: readyToPushOnly ? t(
              lang,
              `\u672C\u5730\u5DE5\u4F5C\u533A\u5DF2\u5E72\u51C0\u4E14\u9886\u5148\u8FDC\u7AEF ${ahead} \u6B21\u63D0\u4EA4\uFF0C\u4EC5\u5269 git push \u5F85\u4F60\u62CD\u677F`,
              `Working tree clean & ${ahead} commit(s) ahead \u2014 only git push awaits your approval`
            ) : t(
              lang,
              "\u672C\u5730\u6709\u8FDB\u884C\u4E2D\u6539\u52A8\uFF0C\u5F85\u81EA\u4E3B\u5B8C\u6210\u4EE3\u7801\u5BA1\u67E5\u3001\u8865\u5168\u8FED\u4EE3\u4E0E\u6D4B\u8BD5\u9A8C\u8BC1\u540E\u518D\u6574\u7406\u4EA4\u4ED8",
              "Active local changes \u2014 ready for autonomous code review, iteration & test verification"
            ),
            externalAction: readyToPushOnly ? {
              type: "git_push",
              label: t(lang, "\u786E\u8BA4 git push \u5230\u8FDC\u7AEF", "Approve git push"),
              preview: t(
                lang,
                `${repoNameFromCwd(mission.cwd)} \u5DE5\u4F5C\u533A\u5E72\u51C0\uFF0C\u6709 ${ahead} \u6B21\u672C\u5730\u63D0\u4EA4\u5F85\u63A8\u9001`,
                `${repoNameFromCwd(mission.cwd)} is clean with ${ahead} local commit(s) ready to push`
              )
            } : null
          }
        );
        if (updated) updatedMissions.push(updated);
      }
    }
  }
  return { updatedMissions, roundsExecuted };
}
function launchDeepAutonomousAgent(db2, dataDir2, config, missionId) {
  const lang = resolveLocale(config.language);
  const mission = db2.getMission(missionId);
  if (!mission) return { started: false, message: t(lang, `\u672A\u627E\u5230\u4EFB\u52A1 ${missionId}`, `Mission not found: ${missionId}`) };
  if (!config.autonomousHeadlessEnabled) {
    return {
      started: false,
      message: t(
        lang,
        "\u672C\u5730\u914D\u7F6E\u5DF2\u5173\u95ED\u540E\u53F0\u81EA\u4E3B\u8FD0\u884C\uFF0C\u53EF\u5728\u300C\u8BB0\u5FC6 \u2192 \u914D\u7F6E\u300D\u4E2D\u5F00\u542F\u3002",
        "Sandboxed headless autonomy is disabled in local settings."
      )
    };
  }
  const agy = resolveCommand("agy");
  if (!agy) {
    return {
      started: false,
      message: t(lang, "\u672A\u68C0\u6D4B\u5230 agy CLI\uFF0C\u5DF2\u6539\u7528\u5BF9\u8BDD\u5185\u81EA\u4E3B\u6267\u884C\u3002", "agy CLI not found on PATH; use in-chat autonomy instead.")
    };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  db2.upsertMission({
    ...mission,
    status: "running",
    stoppedAt: t(
      lang,
      "\u6B63\u5728\u672C\u5730\u6C99\u7BB1\u81EA\u4E3B\u6267\u884C\u6392\u67E5\u3001\u4FEE\u590D\u4E0E\u6D4B\u8BD5\u9A8C\u8BC1\u2026",
      "Autonomously diagnosing, fixing, and verifying in local sandbox\u2026"
    ),
    externalAction: null,
    updatedAt: nowIso
  });
  db2.setKv(`last_auto_dispatch:${mission.id}`, nowIso);
  const logsDir = path5.join(dataDir2, "logs");
  try {
    mkdirSync2(logsDir, { recursive: true });
  } catch {
  }
  const safeFile = mission.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  const logFile = path5.join(logsDir, `${safeFile}.log`);
  const isPrMission = Boolean(mission.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(mission.url));
  const taskDirective = isPrMission ? [
    `TASK EXECUTION PLAYBOOK (GitHub PR \u2014 DO THE REAL LOCAL WORK FIRST):`,
    `- Inspect full PR comments, reviews, checks, and diff using read-only \`gh pr view\` / \`gh pr diff\`.`,
    `- If the PR has merge conflicts, failing CI, or requested code changes and a local checkout exists (${mission.cwd || "check workspace"}), ACTUALLY fix the code / resolve conflicts locally and run the repo's build/typecheck/tests across multiple rounds until passing.`,
    `- If the reviewer asked to improve/de-noise the PR description or reply to a review comment, ACTUALLY read the diff and draft the concise, crisp, human-written PR body or reply locally, saving the exact ready-to-apply preview in \`externalAction.preview\` (and the exact \`gh pr edit\` / \`git push\` command in \`commandHint\`).`,
    `- ONLY call \`radar_mission_finish(status="needs_human", ...)\` AFTER local fixes/drafts/tests are genuinely completed and ready for final 1-click push or PR edit.`,
    `- If the PR turns out to need zero action (e.g., bot false positive, already merged, or purely waiting on upstream maintainer), call \`radar_mission_finish(status="completed_silent", ...)\`.`
  ] : [
    `TASK EXECUTION PLAYBOOK (Local Workspace / Feature Iteration \u2014 DO THE REAL LOCAL WORK):`,
    `- Inspect the repository (${mission.cwd || "(no cwd)"}) git diff, status, tests, and recent context.`,
    `- Autonomously perform safe local work: fix failing tests/type errors, resolve bugs, refine code/docs, or iterate on the aligned feature locally.`,
    `- Run typecheck / build / unit tests and iterate across multiple rounds until local verification is clean.`,
    `- If the task is 100% resolved locally with no external side-effect needed, call \`radar_mission_finish(status="completed_silent", ...)\`.`,
    `- ONLY call \`radar_mission_finish(status="needs_human", ...)\` when local implementation & verification are finished and ready for an external step (git push / submit PR / publish / send message), with the concrete diff/summary preview.`
  ];
  const prompt = [
    `You are Context Radar's local-only autonomous execution engine (output language: ${lang === "zh" ? "\u7B80\u4F53\u4E2D\u6587" : "English"}).`,
    `DO NOT stop prematurely after merely identifying a problem \u2014 ACTUALLY solve, fix, draft, and verify everything locally first!`,
    ``,
    `MISSION:`,
    `- Mission ID: ${mission.id}`,
    `- Title: ${mission.title}`,
    `- Aligned North Star Goal: ${mission.alignedGoal} (${mission.alignmentScore}%)`,
    `- Working Directory: ${mission.cwd || "(none)"}`,
    `- Repo / Link: ${mission.repo || mission.url || "(none)"}`,
    `- Done so far: ${mission.didSummary}`,
    `- Previous state: ${mission.stoppedAt}`,
    ``,
    ...taskDirective,
    ``,
    `STRICT RED LINES (NEVER VIOLATE):`,
    `1. NEVER execute external side effects: NO \`git push\`, NO \`gh pr edit\` / \`gh pr comment\` / \`gh pr create\` / \`gh pr merge\`, NO sending Feishu/emails, NO publishing packages/artifacts, NO placing orders/payments.`,
    `2. NEVER upload any user code, transcripts, or personal data to external services.`,
    ``,
    `REPORTING PROTOCOL:`,
    `1. Log each real investigation/fix/test round via \`radar_mission_log_step(missionId="${mission.id}", ...)\`.`,
    `2. Always finish by calling \`radar_mission_finish(missionId="${mission.id}", ...)\` with a concrete \`didSummary\` (what you ACTUALLY fixed/verified/drafted) and \`stoppedAt\` (either silently resolved, or ready for the final external approval step).`
  ].join("\n");
  const args = [
    ...agy.prefixArgs,
    "-p",
    prompt,
    "--sandbox",
    "--mode",
    "accept-edits",
    "--effort",
    "medium",
    "--print-timeout",
    "10m",
    "--log-file",
    logFile
  ];
  if (mission.cwd && existsSync4(mission.cwd)) {
    args.push("--add-dir", mission.cwd);
  }
  const child = spawn(agy.file, args, {
    cwd: mission.cwd && existsSync4(mission.cwd) ? mission.cwd : void 0,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      CONTEXT_RADAR_DATA_DIR: dataDir2,
      CONTEXT_RADAR_INSIDE_WORKER: "1"
    }
  });
  child.on("exit", (code) => {
    try {
      const latest = db2.getMission(mission.id);
      if (!latest || latest.status !== "running") return;
      let tailNote = "";
      if (existsSync4(logFile)) {
        const rawLog = readFileSync3(logFile, "utf8");
        const lastLine = rawLog.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-3).join(" ");
        tailNote = sanitizeForStorage(stripMarkdownNoise(lastLine, 120));
      }
      db2.appendMissionIteration(
        mission.id,
        {
          hypothesis: t(lang, "\u786E\u8BA4\u540E\u53F0\u6C99\u7BB1\u81EA\u4E3B\u6267\u884C\u9000\u51FA\u72B6\u6001", "Verify sandboxed autonomous worker completion"),
          action: t(lang, "\u672C\u5730\u6C99\u7BB1\u81EA\u4E3B\u6267\u884C\u7ED3\u675F", "Sandboxed autonomous run exited"),
          finding: tailNote || t(
            lang,
            `\u540E\u53F0\u6C99\u7BB1\u8FDB\u7A0B\u5DF2\u9000\u51FA\uFF08exit=${code ?? "unknown"}\uFF09\uFF0C\u672A\u5199\u5165\u6700\u7EC8\u5B8C\u6210\u72B6\u6001`,
            `Sandboxed worker exited (code=${code ?? "unknown"}) without calling radar_mission_finish`
          ),
          decision: "continue"
        },
        {
          status: "proposed",
          stoppedAt: t(
            lang,
            "\u672C\u8F6E\u6C99\u7BB1\u6267\u884C\u5DF2\u7ED3\u675F\uFF0C\u53EF\u70B9\u300C\u81EA\u4E3B\u4FEE\u590D\u300D\u7EE7\u7EED\u4E0B\u4E00\u8F6E\u6216\u70B9\u300C\u5BF9\u8BDD\u300D\u5207\u5165\u534F\u540C",
            'Sandbox round ended \u2014 click "Fix Locally" to retry or "Chat" to collaborate'
          )
        }
      );
    } catch {
    }
  });
  child.unref();
  return {
    started: true,
    message: t(
      lang,
      `\u5DF2\u542F\u52A8\u672C\u5730\u6C99\u7BB1\u81EA\u4E3B\u4FEE\u590D/\u63A8\u8FDB\u300C${cleanText(mission.title, 34)}\u300D\uFF0C\u5C06\u81EA\u52A8\u6267\u884C\u5E76\u66F4\u65B0\u5361\u7247\u3002`,
      `Started autonomous sandbox execution for "${cleanText(mission.title, 34)}"; card updates automatically.`
    )
  };
}
function dispatchAutonomousWorkers(db2, dataDir2, config, options = {}) {
  if (!config.autonomousHeadlessEnabled) return 0;
  if (process.env.CONTEXT_RADAR_INSIDE_WORKER === "1" || process.env.CONTEXT_RADAR_DISABLE_AUTO_DISPATCH === "1" || process.env.NODE_TEST_CONTEXT) {
    return 0;
  }
  const normTmp = path5.resolve(os2.tmpdir()).toLowerCase();
  const normData = path5.resolve(dataDir2).toLowerCase();
  if (normData.startsWith(normTmp)) return 0;
  if (!resolveCommand("agy")) return 0;
  const maxConcurrent = options.maxConcurrent ?? 2;
  const cooldownHours = options.cooldownHours ?? 6;
  const allMissions = db2.listMissions({ limit: 40 });
  const now = Date.now();
  let activeRunning = 0;
  for (const m of allMissions) {
    if (m.status === "running") {
      const mins = (now - Date.parse(m.updatedAt)) / 6e4;
      if (Number.isFinite(mins) && mins > 15) {
        db2.upsertMission({ ...m, status: "proposed", updatedAt: new Date(now).toISOString() });
      } else {
        activeRunning += 1;
      }
    }
  }
  const slots = Math.max(0, maxConcurrent - activeRunning);
  if (slots === 0) return 0;
  const candidates = allMissions.filter((m) => m.status === "proposed").filter((m) => {
    const lastDispatch = db2.getKv(`last_auto_dispatch:${m.id}`);
    if (lastDispatch && hoursSince(lastDispatch, now) < cooldownHours) return false;
    const isActionablePr = Boolean(m.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(m.url) && m.tier === "P0");
    const isPinnedGoal = m.anchorKey.startsWith("goal-mission:");
    return isActionablePr || isPinnedGoal;
  }).sort((a, b) => tierRank(b.tier) - tierRank(a.tier) || b.alignmentScore - a.alignmentScore).slice(0, slots);
  let launched = 0;
  for (const m of candidates) {
    const res = launchDeepAutonomousAgent(db2, dataDir2, config, m.id);
    if (res.started) launched += 1;
  }
  return launched;
}
function tierRank(p) {
  return p === "P0" ? 3 : p === "P1" ? 2 : 1;
}
function buildFeedCards(db2, threads, persona, lang = "zh") {
  const states = db2.getAllItemStates();
  const missions = db2.listMissions({ limit: 80 });
  const threadByAnchor = new Map(threads.map((t2) => [t2.anchorKey, t2]));
  const usedAnchors = /* @__PURE__ */ new Set();
  const activeCards = [];
  const silentCompleted = [];
  for (const m of missions) {
    if (m.status === "dismissed") continue;
    const itemState = states.get(m.anchorKey);
    if (itemState && (itemState.status === "done" || itemState.status === "dismissed" || itemState.status === "snoozed")) {
      continue;
    }
    const linkedThread = threadByAnchor.get(m.anchorKey);
    usedAnchors.add(m.anchorKey);
    const pinned = Boolean(itemState?.pinned);
    const runningAgeMin = (Date.now() - Date.parse(m.updatedAt)) / 6e4;
    const isRunning = m.status === "running" && (!Number.isFinite(runningAgeMin) || runningAgeMin <= 15);
    const stage = m.status === "completed_silent" ? "completed_silent" : m.status === "needs_human" || Boolean(m.externalAction) ? "needs_human" : "autonomous";
    const hasCjk = /[\u4e00-\u9fff]/.test(`${m.didSummary} ${m.stoppedAt}`);
    const langMismatch = lang === "en" && hasCjk || lang === "zh" && !hasCjk && /[A-Za-z]/.test(m.didSummary);
    const reAlign = scoreGoalAlignment(`${m.title} ${m.didSummary}`, m.repo, m.cwd, persona, lang);
    const localizedDid = langMismatch && linkedThread ? linkedThread.didSummary : langMismatch && stage === "completed_silent" ? t(lang, `\u5DF2\u81EA\u52A8\u6838\u9A8C ${m.repo || m.title} \u5E76\u786E\u8BA4\u672C\u5730\u65E0\u9057\u7559\u98CE\u9669`, `Verified ${m.repo || m.title} locally with zero remaining issues`) : m.didSummary;
    const localizedStopped = langMismatch && linkedThread ? linkedThread.stoppedAt : langMismatch && stage === "completed_silent" ? t(lang, "\u5DF2\u5B8C\u6574\u95ED\u73AF\uFF0C\u9759\u9ED8\u5F52\u6863", "Resolved completely \u2014 archived silently") : m.stoppedAt;
    const localizedTags = langMismatch && linkedThread ? [...linkedThread.sourceTags, t(lang, "\u81EA\u4E3B\u8FFD\u8E2A", "Auto-Tracked")].slice(0, 4) : m.sourceTags.map((tag) => {
      if (lang === "en") {
        if (tag === "\u672C\u5730\u5DE5\u4F5C\u533A") return "Workspace";
        if (tag === "\u81EA\u4E3B\u8FFD\u8E2A") return "Auto-Tracked";
        if (tag === "\u81EA\u4E3B\u89C4\u5212" || tag === "\u81EA\u4E3B\u4EFB\u52A1") return "Autonomous";
        if (tag === "\u753B\u50CF\u89C4\u5212") return "Goal-Aligned";
        if (tag === "\u98DE\u4E66") return "Feishu";
      } else {
        if (tag === "Workspace") return "\u672C\u5730\u5DE5\u4F5C\u533A";
        if (tag === "Auto-Tracked") return "\u81EA\u4E3B\u8FFD\u8E2A";
        if (tag === "Autonomous" || tag === "Auto-Planned") return "\u81EA\u4E3B\u89C4\u5212";
        if (tag === "Goal-Aligned") return "\u753B\u50CF\u89C4\u5212";
      }
      return tag;
    });
    const localizedExt = m.externalAction && langMismatch ? {
      ...m.externalAction,
      label: m.externalAction.type === "submit_pr" ? t(lang, "\u786E\u8BA4\u63A8\u9001\u5E76\u66F4\u65B0 PR", "Approve Push & Update PR") : m.externalAction.type === "git_push" ? t(lang, "\u786E\u8BA4 git push \u5230\u8FDC\u7AEF", "Approve git push") : t(lang, "\u5F85\u4F60\u786E\u8BA4\u5916\u90E8\u64CD\u4F5C", "Approve External Action"),
      preview: t(
        lang,
        `\u672C\u5730\u5DF2\u5B8C\u6210\u6392\u67E5\uFF0C\u5916\u90E8\u52A8\u4F5C\uFF08${m.repo || m.title}\uFF09\u7B49\u5F85\u4F60\u6700\u7EC8\u786E\u8BA4`,
        `Local inspection complete; external action on ${m.repo || m.title} awaits your confirmation`
      )
    } : m.externalAction;
    const cardTier = stage === "needs_human" && m.tier === "P2" ? "P1" : m.tier;
    const defaultAutoTag = t(lang, "\u81EA\u4E3B\u89C4\u5212", "Autonomous");
    const card = {
      id: m.id,
      anchorKey: m.anchorKey,
      missionId: m.id,
      tier: cardTier,
      stage,
      title: linkedThread && langMismatch ? linkedThread.title : m.title,
      didSummary: stripMarkdownNoise(localizedDid, 140),
      stoppedAt: stripMarkdownNoise(localizedStopped, 140),
      sourceTag: localizedTags[0] || defaultAutoTag,
      sourceTags: localizedTags.length > 0 ? localizedTags : [defaultAutoTag],
      alignedGoal: reAlign.alignedGoal,
      alignmentScore: reAlign.score,
      pinned,
      isRunning,
      updatedAt: m.updatedAt,
      cwd: m.cwd || linkedThread?.cwd || "",
      repo: m.repo || linkedThread?.repo || "",
      url: m.url || linkedThread?.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
      externalAction: localizedExt,
      iterations: m.iterations.map((it) => ({
        ...it,
        finding: stripMarkdownNoise(it.finding, 220)
      })),
      evidence: linkedThread?.evidence ?? (m.url ? [{ label: m.repo || t(lang, "\u67E5\u770B\u6765\u6E90", "Source"), kind: "link", url: m.url, timestamp: m.updatedAt, source: m.sourceTag }] : []),
      sessionIds: linkedThread?.sessions.map((s) => s.id) ?? [],
      score: (pinned ? 300 : 0) + (m.status === "running" ? 150 : 0) + (stage === "needs_human" ? 120 : stage === "autonomous" ? 70 : 10) + tierRank(cardTier) * 40 + Math.round(reAlign.score * 0.35)
    };
    if (stage === "completed_silent") {
      silentCompleted.push(card);
    } else {
      activeCards.push(card);
    }
  }
  for (const tThread of threads) {
    if (usedAnchors.has(tThread.anchorKey)) continue;
    const align = scoreGoalAlignment(`${tThread.title} ${tThread.whyNow}`, tThread.repo, tThread.cwd, persona, lang);
    const sourceTags = tThread.sourceTags.length > 0 ? tThread.sourceTags : deriveThreadSourceTags(tThread, lang);
    const { didSummary, stoppedAt } = tThread.didSummary ? { didSummary: tThread.didSummary, stoppedAt: tThread.stoppedAt } : deriveDidAndStopped(tThread, lang);
    const hasIncomingReview = tThread.signals.some((s) => s.kind === "review");
    const stage = hasIncomingReview ? "needs_human" : tThread.priority === "P0" ? "autonomous" : "tracking";
    activeCards.push({
      id: `thread:${tThread.anchorKey}`,
      anchorKey: tThread.anchorKey,
      missionId: null,
      tier: tThread.priority,
      stage,
      title: tThread.title,
      didSummary: stripMarkdownNoise(didSummary, 140),
      stoppedAt: stripMarkdownNoise(stoppedAt, 140),
      sourceTag: sourceTags[0] ?? sourceTagLabel("workspace", lang),
      sourceTags,
      alignedGoal: align.alignedGoal,
      alignmentScore: align.score,
      pinned: tThread.pinned,
      updatedAt: tThread.updatedAt,
      cwd: tThread.cwd,
      repo: tThread.repo,
      url: tThread.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
      externalAction: null,
      iterations: [],
      evidence: tThread.evidence,
      sessionIds: tThread.sessions.map((s) => s.id),
      score: tThread.score + Math.round(align.score * 0.25)
    });
  }
  activeCards.sort((a, b) => b.score - a.score || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  silentCompleted.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return {
    activeCards: activeCards.slice(0, 32),
    silentCompleted: silentCompleted.slice(0, 20)
  };
}

// src/collectors/feishu.ts
function extractArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "object") return [];
  const obj = raw;
  for (const key of ["items", "events", "tasks", "messages", "chats", "docs", "records", "list"]) {
    if (Array.isArray(obj[key])) return obj[key];
    if (obj.data && Array.isArray(obj.data[key])) return obj.data[key];
  }
  if (Array.isArray(obj.data)) return obj.data;
  return [];
}
function toIso(val, fallback) {
  if (!val) return fallback;
  if (typeof val === "number") {
    const ms = val > 1e12 ? val : val * 1e3;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : fallback;
  }
  if (typeof val === "string") {
    if (/^\d{10,13}$/.test(val.trim())) {
      const n = Number(val.trim());
      return new Date(n > 1e12 ? n : n * 1e3).toISOString();
    }
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  if (typeof val === "object") {
    const o = val;
    return toIso(o.timestamp ?? o.date ?? o.iso ?? o.start_time, fallback);
  }
  return fallback;
}
async function collectFeishu(db2, lang = "zh") {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  if (!resolveCommand("lark-cli")) {
    const existing = db2.listSignals({ ecosystem: "feishu", includeDone: false });
    const health2 = {
      id: "feishu",
      label: ecoLabel("feishu", lang),
      state: existing.length > 0 ? "partial" : "unavailable",
      detail: existing.length > 0 ? t(lang, `\u672A\u68C0\u6D4B\u5230 lark-cli\uFF0C\u4FDD\u7559\u5DF2\u6865\u63A5 ${existing.length} \u6761\u8BB0\u5F55`, `lark-cli not found; keeping ${existing.length} bridged item(s)`) : t(lang, "\u672A\u68C0\u6D4B\u5230\u5B98\u65B9 lark-cli", "Official lark-cli not detected"),
      itemCount: existing.length,
      lastSyncAt: nowIso,
      setupHint: t(
        lang,
        "\u5B89\u88C5\u5B98\u65B9 @larksuite/cli (lark-cli) \u5E76\u6267\u884C lark-cli auth login",
        "Install `@larksuite/cli` (`lark-cli`) and run `lark-cli auth login`"
      )
    };
    db2.upsertConnector(health2);
    return { health: health2, signalCount: existing.length };
  }
  const statusRes = await runCli("lark-cli", ["auth", "status"], { timeoutMs: 8e3 });
  const authJson = parseJsonSafe(statusRes.stdout);
  const userAvailable = Boolean(authJson?.identities?.user?.available);
  const appId = String(authJson?.appId ?? "");
  const userName = String(authJson?.identities?.user?.userName ?? "");
  if (!userAvailable) {
    const existing = db2.listSignals({ ecosystem: "feishu", includeDone: false });
    const detail = appId ? t(
      lang,
      `\u5DF2\u914D\u7F6E\u98DE\u4E66\u5E94\u7528 ${appId}${userName ? `\uFF08${userName}\uFF09` : ""}\uFF0C\u7528\u6237\u767B\u5F55\u6001\u5F85\u5237\u65B0`,
      `Feishu app ${appId}${userName ? ` (${userName})` : ""} configured; user session needs sign-in`
    ) : t(lang, "lark-cli \u5C1A\u672A\u5B8C\u6210\u7528\u6237\u767B\u5F55\u6388\u6743", "lark-cli user sign-in not completed yet");
    const health2 = {
      id: "feishu",
      label: ecoLabel("feishu", lang),
      state: "needs_auth",
      detail: existing.length > 0 ? `${detail} \xB7 ${t(lang, `\u5F53\u524D\u4FDD\u7559 ${existing.length} \u6761\u8BB0\u5F55`, `${existing.length} cached item(s)`)}` : detail,
      itemCount: existing.length,
      lastSyncAt: nowIso,
      setupHint: t(
        lang,
        "\u5728\u7EC8\u7AEF\u8FD0\u884C lark-cli auth login \u5B8C\u6210\u6D4F\u89C8\u5668\u6388\u6743\uFF0C\u5373\u53EF\u81EA\u52A8\u62C9\u53D6\u98DE\u4E66\u65E5\u7A0B\u3001\u5F85\u529E\u3001\u6536\u85CF\u6D88\u606F\u4E0E\u4E91\u6587\u6863",
        "Run `lark-cli auth login` in terminal to sync Feishu calendar, tasks, flagged messages, and docs"
      )
    };
    db2.upsertConnector(health2);
    return { health: health2, signalCount: existing.length };
  }
  const endIso = new Date(now + 72 * 36e5).toISOString();
  const [agendaRes, tasksRes, flagsRes, chatsRes] = await Promise.all([
    runCli("lark-cli", ["calendar", "+agenda", "--as", "user", "--start", nowIso, "--end", endIso, "--format", "json"], {
      timeoutMs: 12e3
    }),
    runCli("lark-cli", ["task", "+get-my-tasks", "--as", "user", "--complete=false", "--format", "json"], {
      timeoutMs: 12e3
    }),
    runCli("lark-cli", ["im", "+flag-list", "--as", "user", "--format", "json"], { timeoutMs: 12e3 }),
    runCli(
      "lark-cli",
      ["im", "+chat-list", "--as", "user", "--types", "p2p,group", "--exclude-muted", "--format", "json"],
      { timeoutMs: 12e3 }
    )
  ]);
  const signals = [];
  const stats = { calendar: 0, task: 0, message: 0 };
  if (agendaRes.ok) {
    const events = extractArray(parseJsonSafe(agendaRes.stdout));
    for (const ev of events.slice(0, 20)) {
      const startIso = toIso(ev.start_time ?? ev.startTime ?? ev.start, nowIso);
      const startsInHours = (Date.parse(startIso) - now) / 36e5;
      const priority = startsInHours <= 2 && startsInHours >= -0.5 ? "P0" : "P1";
      const title = cleanText(String(ev.summary ?? ev.title ?? "\u98DE\u4E66\u65E5\u7A0B"), 100);
      const url = String(ev.app_link ?? ev.url ?? ev.vchat?.meeting_url ?? "");
      const docAnchor = extractFeishuDocAnchor(url);
      stats.calendar += 1;
      signals.push({
        id: stableId("feishu-cal", String(ev.event_id ?? ev.id ?? `${title}:${startIso}`)),
        ecosystem: "feishu",
        kind: "calendar",
        priority,
        title,
        summary: cleanText(String(ev.description ?? ev.location?.name ?? "\u98DE\u4E66\u65E5\u5386\u65E5\u7A0B"), 180),
        url,
        sourceRef: `feishu-calendar:${ev.event_id ?? stats.calendar}`,
        anchorKey: docAnchor ?? stableId("feishu-event", String(ev.event_id ?? title)),
        cwd: "",
        repo: "",
        timestamp: startIso,
        dueAt: startIso,
        rawMeta: { source: "lark-cli-calendar" }
      });
    }
  }
  if (tasksRes.ok) {
    const tasks = extractArray(parseJsonSafe(tasksRes.stdout));
    for (const task of tasks.slice(0, 25)) {
      const dueIso = task.due ? toIso(task.due, "") : "";
      const dueInHours = dueIso ? (Date.parse(dueIso) - now) / 36e5 : 999;
      const priority = dueIso && dueInHours <= 24 ? "P0" : "P1";
      const title = cleanText(String(task.summary ?? task.title ?? "\u98DE\u4E66\u4EFB\u52A1"), 100);
      const url = String(task.url ?? task.origin?.href?.url ?? "");
      stats.task += 1;
      signals.push({
        id: stableId("feishu-task", String(task.guid ?? task.id ?? title)),
        ecosystem: "feishu",
        kind: "task",
        priority,
        title,
        summary: cleanText(String(task.description ?? (dueIso ? `\u622A\u6B62 ${dueIso.slice(0, 16).replace("T", " ")}` : "\u672A\u5B8C\u6210\u98DE\u4E66\u4EFB\u52A1")), 180),
        url,
        sourceRef: `feishu-task:${task.guid ?? stats.task}`,
        anchorKey: extractFeishuDocAnchor(url) ?? stableId("feishu-task-anchor", String(task.guid ?? title)),
        cwd: "",
        repo: "",
        timestamp: toIso(task.updated_at ?? task.created_at, nowIso),
        dueAt: dueIso,
        rawMeta: { source: "lark-cli-task" }
      });
    }
  }
  if (flagsRes.ok) {
    const flags = extractArray(parseJsonSafe(flagsRes.stdout));
    for (const msg of flags.slice(0, 20)) {
      const body = cleanText(String(msg.content ?? msg.text ?? msg.summary ?? "\u98DE\u4E66\u6536\u85CF/\u7A0D\u540E\u5904\u7406\u6D88\u606F"), 180);
      const url = String(msg.url ?? msg.link ?? "");
      stats.message += 1;
      signals.push({
        id: stableId("feishu-flag", String(msg.message_id ?? msg.id ?? body)),
        ecosystem: "feishu",
        kind: "message",
        priority: "P1",
        title: `[\u98DE\u4E66\u6807\u8BB0] ${cleanText(body, 76)}`,
        summary: cleanText(String(msg.chat_name ?? msg.sender_name ?? body), 180),
        url,
        sourceRef: `feishu-im:${msg.message_id ?? stats.message}`,
        anchorKey: extractFeishuDocAnchor(url) ?? stableId("feishu-msg", String(msg.chat_id ?? msg.message_id ?? body)),
        cwd: "",
        repo: "",
        timestamp: toIso(msg.create_time ?? msg.timestamp, nowIso),
        dueAt: "",
        rawMeta: { source: "lark-cli-im-flag" }
      });
    }
  }
  if (chatsRes.ok) {
    const chats = extractArray(parseJsonSafe(chatsRes.stdout));
    for (const chat of chats.slice(0, 12)) {
      const unread = Number(chat.unread_count ?? chat.unread ?? 0);
      if (unread <= 0) continue;
      const name = cleanText(String(chat.name ?? chat.chat_name ?? "\u98DE\u4E66\u4F1A\u8BDD"), 80);
      stats.message += 1;
      signals.push({
        id: stableId("feishu-chat", String(chat.chat_id ?? name)),
        ecosystem: "feishu",
        kind: "message",
        priority: unread >= 5 ? "P0" : "P1",
        title: `[\u98DE\u4E66\u672A\u8BFB ${unread}] ${name}`,
        summary: cleanText(String(chat.last_message ?? chat.description ?? "\u6709\u672A\u8BFB\u7FA4\u804A/\u79C1\u804A\u6D88\u606F"), 160),
        url: String(chat.url ?? ""),
        sourceRef: `feishu-chat:${chat.chat_id ?? name}`,
        anchorKey: stableId("feishu-chat-anchor", String(chat.chat_id ?? name)),
        cwd: "",
        repo: "",
        timestamp: toIso(chat.update_time ?? chat.last_message_time, nowIso),
        dueAt: "",
        rawMeta: { source: "lark-cli-im-chat", unread }
      });
    }
  }
  const bridgedDocs = db2.listSignals({ ecosystem: "feishu", includeDone: true }).filter((s) => s.rawMeta?.bridged === true && now - Date.parse(s.timestamp) < 48 * 36e5).map(({ status: _s, pinned: _p, snoozedUntil: _sn, ...rest }) => rest);
  db2.replaceEcosystemSignals("feishu", [...signals, ...bridgedDocs]);
  const total = signals.length + bridgedDocs.length;
  const health = {
    id: "feishu",
    label: ecoLabel("feishu", lang),
    state: "connected",
    detail: t(
      lang,
      `${userName || "\u5DF2\u767B\u5F55"} \xB7 \u65E5\u7A0B ${stats.calendar} \xB7 \u4EFB\u52A1 ${stats.task} \xB7 \u6D88\u606F ${stats.message}`,
      `${userName || "Signed in"} \xB7 Events ${stats.calendar} \xB7 Tasks ${stats.task} \xB7 Messages ${stats.message}`
    ),
    itemCount: total,
    lastSyncAt: nowIso,
    setupHint: t(lang, "\u5DF2\u901A\u8FC7\u5B98\u65B9 lark-cli (--as user) \u5B9E\u65F6\u8FDE\u63A5", "Connected locally via official lark-cli (--as user)")
  };
  db2.upsertConnector(health);
  return { health, signalCount: total };
}
async function pushFeishuWebhook(webhookUrl, title, markdownBody, linkUrl, lang = "zh") {
  const url = webhookUrl.trim();
  if (!url) {
    return {
      ok: false,
      error: t(lang, "\u672A\u914D\u7F6E\u98DE\u4E66 Webhook URL", "Feishu Webhook URL is not configured")
    };
  }
  if (!/^https:\/\/open\.(feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\//i.test(url)) {
    return {
      ok: false,
      error: t(
        lang,
        "Webhook URL \u683C\u5F0F\u5E94\u4E3A https://open.feishu.cn/open-apis/bot/v2/hook/...",
        "Webhook URL must match https://open.feishu.cn/open-apis/bot/v2/hook/..."
      )
    };
  }
  const elements = [{ tag: "markdown", content: markdownBody }];
  if (linkUrl) {
    elements.push({
      tag: "markdown",
      content: `[${t(lang, "\u6253\u5F00\u76F8\u5173\u94FE\u63A5", "Open Link")}](${linkUrl})`
    });
  }
  const payload = {
    msg_type: "interactive",
    card: {
      schema: "2.0",
      header: {
        template: "blue",
        title: { tag: "plain_text", content: title }
      },
      body: { elements }
    }
  };
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const text = await resp.text();
    const json = parseJsonSafe(text);
    if (!resp.ok || json && typeof json.code === "number" && json.code !== 0) {
      return { ok: false, error: json?.msg || `HTTP ${resp.status}: ${text.slice(0, 160)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}

// src/collectors/github.ts
async function collectGithub(db2, config, langOverride) {
  const lang = langOverride ?? resolveLocale(config.language);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (!resolveCommand("gh")) {
    const health2 = {
      id: "github",
      label: ecoLabel("github", lang),
      state: "unavailable",
      detail: t(lang, "\u672A\u68C0\u6D4B\u5230 gh CLI", "gh CLI not detected on PATH"),
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u5B89\u88C5 GitHub CLI (gh) \u5E76\u8FD0\u884C gh auth login", "Install GitHub CLI (`gh`) and run `gh auth login`")
    };
    db2.upsertConnector(health2);
    return { health: health2, signalCount: 0 };
  }
  const authCheck = await runCli("gh", ["auth", "status"], { timeoutMs: 8e3 });
  if (!authCheck.ok) {
    const health2 = {
      id: "github",
      label: ecoLabel("github", lang),
      state: "needs_auth",
      detail: t(lang, "gh CLI \u672A\u767B\u5F55", "gh CLI is not authenticated"),
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u5728\u7EC8\u7AEF\u8FD0\u884C gh auth login \u5B8C\u6210 GitHub \u6388\u6743", "Run `gh auth login` in your terminal to connect GitHub")
    };
    db2.upsertConnector(health2);
    return { health: health2, signalCount: 0 };
  }
  const [loginRes, myPrsRes, reviewPrsRes, myIssuesRes] = await Promise.all([
    runCli("gh", ["api", "user", "--jq", ".login"], { timeoutMs: 8e3 }),
    runCli(
      "gh",
      [
        "search",
        "prs",
        "--author",
        "@me",
        "--state",
        "open",
        "--limit",
        "25",
        "--json",
        "number,title,url,repository,updatedAt,createdAt,isDraft,labels,commentsCount"
      ],
      { timeoutMs: 14e3 }
    ),
    runCli(
      "gh",
      [
        "search",
        "prs",
        "--review-requested",
        "@me",
        "--state",
        "open",
        "--limit",
        "15",
        "--json",
        "number,title,url,repository,updatedAt,createdAt,isDraft,labels,author"
      ],
      { timeoutMs: 14e3 }
    ),
    runCli(
      "gh",
      [
        "search",
        "issues",
        "--assignee",
        "@me",
        "--state",
        "open",
        "--limit",
        "15",
        "--json",
        "number,title,url,repository,updatedAt,createdAt,labels"
      ],
      { timeoutMs: 14e3 }
    )
  ]);
  const login = loginRes.ok ? loginRes.stdout.trim() : "@me";
  const myPrs = (myPrsRes.ok ? parseJsonSafe(myPrsRes.stdout) : null) ?? [];
  const reviewPrs = (reviewPrsRes.ok ? parseJsonSafe(reviewPrsRes.stdout) : null) ?? [];
  const myIssues = (myIssuesRes.ok ? parseJsonSafe(myIssuesRes.stdout) : null) ?? [];
  const ignored = new Set(config.ignoredRepos.map((r) => r.toLowerCase()));
  const topMyPrs = [...myPrs].sort((a, b) => Date.parse(b.updatedAt ?? "") - Date.parse(a.updatedAt ?? "")).slice(0, 6);
  const detailsByUrl = /* @__PURE__ */ new Map();
  await Promise.all(
    topMyPrs.map(async (pr) => {
      const view = await runCli(
        "gh",
        ["pr", "view", pr.url, "--json", "reviewDecision,mergeStateStatus,statusCheckRollup,headRefName"],
        { timeoutMs: 8e3 }
      );
      if (view.ok) {
        const parsed = parseJsonSafe(view.stdout);
        if (parsed) detailsByUrl.set(pr.url, parsed);
      }
    })
  );
  const signals = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const pr of myPrs) {
    const repo = pr.repository?.nameWithOwner ?? "";
    if (ignored.has(repo.toLowerCase())) continue;
    const labels = (pr.labels ?? []).map((l) => l.name ?? "").filter(Boolean);
    const labelLower = labels.map((l) => l.toLowerCase());
    const detail = detailsByUrl.get(pr.url);
    const failedChecks = (detail?.statusCheckRollup ?? []).filter((c) => {
      const v = String(c.conclusion || c.state || "").toUpperCase();
      return v === "FAILURE" || v === "ERROR" || v === "TIMED_OUT";
    });
    const needsAuthor = detail?.reviewDecision === "CHANGES_REQUESTED" || detail?.mergeStateStatus === "DIRTY" || failedChecks.length > 0 || labelLower.some((l) => l.includes("awaiting-author") || l.includes("changes") || l.includes("conflict"));
    const priority = needsAuthor ? "P0" : pr.isDraft ? "P2" : "P1";
    const statusHints = [];
    if (detail?.reviewDecision === "CHANGES_REQUESTED") statusHints.push(t(lang, "\u9700\u6309 Review \u4FEE\u6539", "Changes requested"));
    if (detail?.reviewDecision === "APPROVED") statusHints.push(t(lang, "\u5DF2 Approved", "Approved"));
    if (detail?.mergeStateStatus === "DIRTY") statusHints.push(t(lang, "\u5B58\u5728\u5408\u5E76\u51B2\u7A81", "Merge conflict"));
    if (failedChecks.length > 0) statusHints.push(t(lang, `CI \u5931\u8D25 ${failedChecks.length} \u9879`, `${failedChecks.length} failing CI check(s)`));
    if (pr.isDraft) statusHints.push("Draft");
    if (labels.length > 0) statusHints.push(`${t(lang, "\u6807\u7B7E", "Labels")}: ${labels.slice(0, 3).join(", ")}`);
    if (!statusHints.length) statusHints.push(t(lang, "Open \xB7 \u7B49\u5F85\u8BC4\u5BA1", "Open \xB7 awaiting review"));
    const id = stableId("gh-pr", pr.url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    signals.push({
      id,
      ecosystem: "github",
      kind: "pr",
      priority,
      title: `${repo}#${pr.number} ${cleanText(pr.title, 96)}`,
      summary: statusHints.join(" \xB7 "),
      url: pr.url,
      sourceRef: `${repo}#${pr.number}`,
      anchorKey: `github:${repo.toLowerCase()}#${pr.number}`,
      cwd: "",
      repo,
      timestamp: pr.updatedAt || pr.createdAt || nowIso,
      dueAt: "",
      rawMeta: {
        number: pr.number,
        isDraft: Boolean(pr.isDraft),
        labels,
        reviewDecision: detail?.reviewDecision ?? "",
        mergeStateStatus: detail?.mergeStateStatus ?? "",
        failedCheckCount: failedChecks.length,
        headRefName: detail?.headRefName ?? ""
      }
    });
  }
  for (const pr of reviewPrs) {
    const repo = pr.repository?.nameWithOwner ?? "";
    if (ignored.has(repo.toLowerCase())) continue;
    const id = stableId("gh-review", pr.url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    signals.push({
      id,
      ecosystem: "github",
      kind: "review",
      priority: "P0",
      title: `${t(lang, "[\u5F85\u6211 Review]", "[Review Requested]")} ${repo}#${pr.number} ${cleanText(pr.title, 88)}`,
      summary: t(
        lang,
        `\u4F5C\u8005 @${pr.author?.login ?? "unknown"} \u8BF7\u6C42\u4F60\u8BC4\u5BA1`,
        `Author @${pr.author?.login ?? "unknown"} requested your review`
      ),
      url: pr.url,
      sourceRef: `${repo}#${pr.number}`,
      anchorKey: `github:${repo.toLowerCase()}#${pr.number}`,
      cwd: "",
      repo,
      timestamp: pr.updatedAt || pr.createdAt || nowIso,
      dueAt: "",
      rawMeta: { number: pr.number, author: pr.author?.login ?? "" }
    });
  }
  for (const issue of myIssues) {
    const repo = issue.repository?.nameWithOwner ?? "";
    if (ignored.has(repo.toLowerCase())) continue;
    const labels = (issue.labels ?? []).map((l) => l.name ?? "").filter(Boolean);
    const id = stableId("gh-issue", issue.url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    signals.push({
      id,
      ecosystem: "github",
      kind: "issue",
      priority: labels.some((l) => /p0|urgent|bug|blocker/i.test(l)) ? "P0" : "P1",
      title: `[Issue] ${repo}#${issue.number} ${cleanText(issue.title, 90)}`,
      summary: labels.length ? `${t(lang, "\u6807\u7B7E", "Labels")}: ${labels.slice(0, 4).join(", ")}` : t(lang, "\u6307\u6D3E\u7ED9\u6211\u7684\u5F00\u653E Issue", "Open issue assigned to me"),
      url: issue.url,
      sourceRef: `${repo}#${issue.number}`,
      anchorKey: `github:${repo.toLowerCase()}#${issue.number}`,
      cwd: "",
      repo,
      timestamp: issue.updatedAt || issue.createdAt || nowIso,
      dueAt: "",
      rawMeta: { number: issue.number, labels }
    });
  }
  db2.replaceEcosystemSignals("github", signals);
  const health = {
    id: "github",
    label: ecoLabel("github", lang),
    state: "connected",
    detail: t(
      lang,
      `@${login} \xB7 \u6211\u7684 PR ${myPrs.length} \xB7 \u5F85 Review ${reviewPrs.length} \xB7 Issue ${myIssues.length}`,
      `@${login} \xB7 Authored PRs ${myPrs.length} \xB7 Review reqs ${reviewPrs.length} \xB7 Issues ${myIssues.length}`
    ),
    itemCount: signals.length,
    lastSyncAt: nowIso,
    setupHint: t(lang, "\u5DF2\u901A\u8FC7\u672C\u673A gh CLI \u5B9E\u65F6\u8FDE\u63A5", "Connected locally via gh CLI")
  };
  db2.upsertConnector(health);
  return { health, signalCount: signals.length };
}

// src/collectors/google.ts
import { existsSync as existsSync5, readFileSync as readFileSync4, writeFileSync as writeFileSync2 } from "node:fs";
async function getValidGoogleToken(dataDir2, config) {
  const file = googleTokenPath(dataDir2);
  if (!existsSync5(file)) return null;
  let tokens;
  try {
    tokens = JSON.parse(readFileSync4(file, "utf8"));
  } catch {
    return null;
  }
  const now = Date.now();
  if (tokens.access_token && tokens.expires_at > now + 6e4) {
    return tokens;
  }
  const clientId = tokens.client_id || config.googleClientId;
  const clientSecret = tokens.client_secret || config.googleClientSecret;
  if (!tokens.refresh_token || !clientId) return null;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: clientId
  });
  if (clientSecret) body.set("client_secret", clientSecret);
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  if (!resp.ok) return null;
  const refreshed = await resp.json();
  if (!refreshed.access_token) return null;
  const updated = {
    ...tokens,
    access_token: String(refreshed.access_token),
    expires_at: now + Number(refreshed.expires_in ?? 3600) * 1e3
  };
  writeFileSync2(file, JSON.stringify(updated, null, 2), { encoding: "utf8", mode: 384 });
  return updated;
}
async function fetchGoogleJson(url, accessToken) {
  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12e3)
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}
async function collectViaOAuth(tokens, now, nowIso) {
  const signals = [];
  const stats = { calendar: 0, email: 0, drive: 0, tasks: 0 };
  const token = tokens.access_token;
  const timeMin = encodeURIComponent(nowIso);
  const timeMax = encodeURIComponent(new Date(now + 72 * 36e5).toISOString());
  const driveCutoff = new Date(now - 7 * 864e5).toISOString();
  const [calData, gmailList, driveData, tasksData] = await Promise.all([
    fetchGoogleJson(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=20&timeMin=${timeMin}&timeMax=${timeMax}`,
      token
    ),
    fetchGoogleJson(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent("is:unread newer_than:7d")}&maxResults=12`,
      token
    ),
    fetchGoogleJson(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`trashed=false and modifiedTime > '${driveCutoff}'`)}&orderBy=modifiedTime desc&pageSize=12&fields=files(id,name,mimeType,modifiedTime,webViewLink,lastModifyingUser)`,
      token
    ),
    fetchGoogleJson(
      `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=20`,
      token
    )
  ]);
  for (const ev of calData?.items ?? []) {
    const startIso = String(ev.start?.dateTime ?? ev.start?.date ?? nowIso);
    const startsInHours = (Date.parse(startIso) - now) / 36e5;
    const priority = startsInHours <= 2 && startsInHours >= -0.5 ? "P0" : "P1";
    const title = cleanText(String(ev.summary ?? "Google Calendar \u65E5\u7A0B"), 100);
    stats.calendar += 1;
    signals.push({
      id: stableId("gcal", String(ev.id ?? `${title}:${startIso}`)),
      ecosystem: "google",
      kind: "calendar",
      priority,
      title,
      summary: cleanText(String(ev.description ?? ev.location ?? "Google Calendar"), 180),
      url: String(ev.htmlLink ?? ev.hangoutLink ?? ""),
      sourceRef: `gcal:${ev.id ?? stats.calendar}`,
      anchorKey: stableId("gcal-event", String(ev.id ?? title)),
      cwd: "",
      repo: "",
      timestamp: startIso,
      dueAt: startIso,
      rawMeta: { source: "google-oauth-calendar" }
    });
  }
  const msgIds = (gmailList?.messages ?? []).slice(0, 10).map((m) => m.id);
  const msgDetails = await Promise.all(
    msgIds.map(
      (id) => fetchGoogleJson(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token
      )
    )
  );
  for (const msg of msgDetails) {
    if (!msg) continue;
    const headers = msg.payload?.headers ?? [];
    const getH = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
    const subject = cleanText(getH("Subject") || "(\u65E0\u4E3B\u9898)", 100);
    const from = cleanText(getH("From"), 60);
    const internalMs = Number(msg.internalDate ?? now);
    const ts = Number.isFinite(internalMs) ? new Date(internalMs).toISOString() : nowIso;
    const labelIds = Array.isArray(msg.labelIds) ? msg.labelIds : [];
    const priority = labelIds.includes("IMPORTANT") || labelIds.includes("STARRED") ? "P0" : "P1";
    stats.email += 1;
    signals.push({
      id: stableId("gmail", String(msg.id)),
      ecosystem: "google",
      kind: "email",
      priority,
      title: subject,
      summary: `${from} \xB7 ${cleanText(String(msg.snippet ?? ""), 150)}`,
      url: `https://mail.google.com/mail/u/0/#inbox/${msg.id}`,
      sourceRef: `gmail:${msg.id}`,
      anchorKey: stableId("gmail-thread", String(msg.threadId ?? msg.id)),
      cwd: "",
      repo: "",
      timestamp: ts,
      dueAt: "",
      rawMeta: { source: "google-oauth-gmail", from, labelIds }
    });
  }
  for (const file of driveData?.files ?? []) {
    const url = String(file.webViewLink ?? "");
    stats.drive += 1;
    signals.push({
      id: stableId("gdrive", String(file.id)),
      ecosystem: "google",
      kind: "doc",
      priority: "P2",
      title: cleanText(String(file.name ?? "Google Drive \u6587\u6863"), 100),
      summary: `\u6700\u8FD1\u4FEE\u6539\uFF1A${file.lastModifyingUser?.displayName ?? "\u534F\u4F5C\u6587\u6863"}`,
      url,
      sourceRef: `gdrive:${file.id}`,
      anchorKey: extractGoogleDocAnchor(url) ?? stableId("gdrive-file", String(file.id)),
      cwd: "",
      repo: "",
      timestamp: String(file.modifiedTime ?? nowIso),
      dueAt: "",
      rawMeta: { source: "google-oauth-drive", mimeType: file.mimeType ?? "" }
    });
  }
  for (const task of tasksData?.items ?? []) {
    const dueIso = String(task.due ?? "");
    const dueHours = dueIso ? (Date.parse(dueIso) - now) / 36e5 : 999;
    stats.tasks += 1;
    signals.push({
      id: stableId("gtask", String(task.id)),
      ecosystem: "google",
      kind: "task",
      priority: dueIso && dueHours <= 24 ? "P0" : "P1",
      title: cleanText(String(task.title ?? "Google Task"), 100),
      summary: cleanText(String(task.notes ?? (dueIso ? `\u622A\u6B62 ${dueIso.slice(0, 10)}` : "Google Tasks \u672A\u5B8C\u6210")), 160),
      url: "https://tasks.google.com/",
      sourceRef: `gtask:${task.id}`,
      anchorKey: stableId("gtask-anchor", String(task.id)),
      cwd: "",
      repo: "",
      timestamp: String(task.updated ?? nowIso),
      dueAt: dueIso,
      rawMeta: { source: "google-oauth-tasks" }
    });
  }
  return { signals, stats };
}
async function tryCollectViaGws(now, nowIso) {
  if (!resolveCommand("gws")) return null;
  const check = await runCli("gws", ["auth", "status"], { timeoutMs: 7e3 });
  if (!check.ok) return null;
  const endIso = new Date(now + 72 * 36e5).toISOString();
  const [calRes, driveRes] = await Promise.all([
    runCli(
      "gws",
      [
        "calendar",
        "events",
        "list",
        "--params",
        JSON.stringify({ calendarId: "primary", singleEvents: true, orderBy: "startTime", timeMin: nowIso, timeMax: endIso, maxResults: 15 })
      ],
      { timeoutMs: 12e3 }
    ),
    runCli(
      "gws",
      ["drive", "files", "list", "--params", JSON.stringify({ pageSize: 10, orderBy: "modifiedTime desc" })],
      { timeoutMs: 12e3 }
    )
  ]);
  const signals = [];
  if (calRes.ok) {
    const cal = parseJsonSafe(calRes.stdout);
    for (const ev of cal?.items ?? []) {
      const startIso = String(ev.start?.dateTime ?? ev.start?.date ?? nowIso);
      const startsInHours = (Date.parse(startIso) - now) / 36e5;
      signals.push({
        id: stableId("gws-cal", String(ev.id ?? startIso)),
        ecosystem: "google",
        kind: "calendar",
        priority: startsInHours <= 2 ? "P0" : "P1",
        title: cleanText(String(ev.summary ?? "Google \u65E5\u7A0B"), 100),
        summary: cleanText(String(ev.description ?? "Google Calendar (gws)"), 160),
        url: String(ev.htmlLink ?? ""),
        sourceRef: `gws-cal:${ev.id ?? ""}`,
        anchorKey: stableId("gcal-event", String(ev.id ?? ev.summary ?? "")),
        cwd: "",
        repo: "",
        timestamp: startIso,
        dueAt: startIso,
        rawMeta: { source: "gws-calendar" }
      });
    }
  }
  if (driveRes.ok) {
    const drive = parseJsonSafe(driveRes.stdout);
    for (const f of drive?.files ?? []) {
      signals.push({
        id: stableId("gws-drive", String(f.id ?? f.name)),
        ecosystem: "google",
        kind: "doc",
        priority: "P2",
        title: cleanText(String(f.name ?? "Google Drive \u6587\u4EF6"), 100),
        summary: "Google Drive \u6700\u8FD1\u53D8\u66F4 (gws)",
        url: String(f.webViewLink ?? ""),
        sourceRef: `gws-drive:${f.id ?? ""}`,
        anchorKey: extractGoogleDocAnchor(String(f.webViewLink ?? "")) ?? stableId("gdrive-file", String(f.id ?? "")),
        cwd: "",
        repo: "",
        timestamp: String(f.modifiedTime ?? nowIso),
        dueAt: "",
        rawMeta: { source: "gws-drive" }
      });
    }
  }
  return signals;
}
async function collectGoogle(db2, dataDir2, config, langOverride) {
  const lang = langOverride ?? resolveLocale(config.language);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const bridged = db2.listSignals({ ecosystem: "google", includeDone: true }).filter((s) => s.rawMeta?.bridged === true && now - Date.parse(s.timestamp) < 72 * 36e5).map(({ status: _s, pinned: _p, snoozedUntil: _sn, ...rest }) => rest);
  const tokens = await getValidGoogleToken(dataDir2, config);
  if (tokens) {
    const { signals, stats } = await collectViaOAuth(tokens, now, nowIso);
    const merged = dedupeById([...signals, ...bridged]);
    db2.replaceEcosystemSignals("google", merged);
    const health2 = {
      id: "google",
      label: ecoLabel("google", lang),
      state: "connected",
      detail: t(
        lang,
        `${tokens.email || "OAuth \u5DF2\u8FDE\u63A5"} \xB7 \u65E5\u5386 ${stats.calendar} \xB7 \u90AE\u4EF6 ${stats.email} \xB7 Drive ${stats.drive} \xB7 \u4EFB\u52A1 ${stats.tasks}`,
        `${tokens.email || "OAuth connected"} \xB7 Events ${stats.calendar} \xB7 Mail ${stats.email} \xB7 Drive ${stats.drive} \xB7 Tasks ${stats.tasks}`
      ),
      itemCount: merged.length,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u5DF2\u901A\u8FC7\u672C\u5730 Google OAuth2 \u76F4\u8FDE", "Connected locally via Google OAuth2")
    };
    db2.upsertConnector(health2);
    return { health: health2, signalCount: merged.length };
  }
  const gwsSignals = await tryCollectViaGws(now, nowIso);
  if (gwsSignals) {
    const merged = dedupeById([...gwsSignals, ...bridged]);
    db2.replaceEcosystemSignals("google", merged);
    const health2 = {
      id: "google",
      label: ecoLabel("google", lang),
      state: "connected",
      detail: t(lang, `\u5DF2\u901A\u8FC7 gws CLI \u540C\u6B65 ${merged.length} \u6761\u8BB0\u5F55`, `Synced ${merged.length} item(s) via gws CLI`),
      itemCount: merged.length,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u5DF2\u901A\u8FC7 gws CLI \u81EA\u52A8\u8FDE\u63A5", "Connected automatically via gws CLI")
    };
    db2.upsertConnector(health2);
    return { health: health2, signalCount: merged.length };
  }
  const health = {
    id: "google",
    label: ecoLabel("google", lang),
    state: bridged.length > 0 ? "partial" : "needs_auth",
    detail: bridged.length > 0 ? t(lang, `\u5DF2\u901A\u8FC7\u5B98\u65B9 Google \u63D2\u4EF6\u6865\u63A5 ${bridged.length} \u6761\u8BB0\u5F55`, `Bridged ${bridged.length} item(s) via official Google Workspace plugins`) : t(
      lang,
      "\u652F\u6301 3 \u79CD\u63A5\u5165\uFF1A\u5B98\u65B9 Gmail/Calendar/Drive \u63D2\u4EF6\u6865\u63A5\u3001\u672C\u5730 OAuth \u76F4\u8FDE\u3001\u6216 gws CLI",
      "Supports 3 paths: official Gmail/Calendar/Drive plugin bridge, local OAuth2, or gws CLI"
    ),
    itemCount: bridged.length,
    lastSyncAt: nowIso,
    setupHint: t(
      lang,
      "\u63A8\u8350\uFF1A\u5728\u63D2\u4EF6\u5E02\u573A\u542F\u7528\u5B98\u65B9 Gmail / Google Calendar / Google Drive \u63D2\u4EF6\u540E\u8FD0\u884C /radar-briefing\uFF1B\u6216\u5728\u8BBE\u7F6E\u586B\u5165 Client ID \u8FD0\u884C scripts/google-login.mjs",
      "Recommended: enable official Gmail / Google Calendar / Drive plugins in Marketplace and run /radar-briefing; or set Client ID & run scripts/google-login.mjs"
    )
  };
  db2.upsertConnector(health);
  return { health, signalCount: bridged.length };
}
function dedupeById(items) {
  const map = /* @__PURE__ */ new Map();
  for (const item of items) map.set(item.id, item);
  return [...map.values()];
}

// src/collectors/sessions.ts
import { existsSync as existsSync6, openSync, readFileSync as readFileSync5, readSync, readdirSync as readdirSync2, statSync as statSync2, closeSync } from "node:fs";
import os3 from "node:os";
import path6 from "node:path";
var MAX_BYTES_FULL_READ = 12 * 1024 * 1024;
var MAX_TURNS_STORED = 48;
var MAX_TURN_LEN = 1800;
function readBoundedUtf8(filePath, size) {
  if (size <= MAX_BYTES_FULL_READ) {
    return readFileSync5(filePath, "utf8");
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
function walkJsonl(dir, harness, out, maxDepth = 5, depth = 0) {
  if (depth > maxDepth || !existsSync6(dir)) return;
  let entries;
  try {
    entries = readdirSync2(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path6.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      walkJsonl(full, harness, out, maxDepth, depth + 1);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      try {
        const st = statSync2(full);
        if (st.size > 0) {
          out.push({ harness, filePath: full, size: st.size, mtimeMs: st.mtimeMs });
        }
      } catch {
      }
    }
  }
}
function discoverAntigravityBrain(baseDir, harness, out) {
  if (!existsSync6(baseDir)) return;
  let entries;
  try {
    entries = readdirSync2(baseDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const compact = path6.join(baseDir, entry.name, ".system_generated", "logs", "transcript.jsonl");
    if (!existsSync6(compact)) continue;
    try {
      const st = statSync2(compact);
      if (st.size > 0) {
        out.push({ harness, filePath: compact, size: st.size, mtimeMs: st.mtimeMs });
      }
    } catch {
    }
  }
}
function discoverSessionFiles(maxAgeDays) {
  const home = os3.homedir();
  const discovered = [];
  discoverAntigravityBrain(path6.join(home, ".gemini", "antigravity", "brain"), "antigravity", discovered);
  discoverAntigravityBrain(path6.join(home, ".gemini", "antigravity-cli", "brain"), "antigravity-cli", discovered);
  walkJsonl(path6.join(home, ".codex", "sessions"), "codex", discovered, 5);
  walkJsonl(path6.join(home, ".claude", "projects"), "claude", discovered, 4);
  walkJsonl(path6.join(home, ".clawdbot", "agents"), "openclaw", discovered, 4);
  const cutoffMs = Date.now() - Math.max(1, maxAgeDays) * 864e5;
  return discovered.filter((f) => f.mtimeMs >= cutoffMs).sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 320);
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
        const diskPath = path6.join(root, sub);
        if (existsSync6(diskPath)) return diskPath;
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
  const convId = path6.basename(path6.resolve(path6.dirname(filePath), "../.."));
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
  let rawId = path6.basename(filePath, ".jsonl");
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
  let rawId = path6.basename(filePath, ".jsonl");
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
  const rawId = path6.basename(filePath, ".jsonl");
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
  if (!existsSync6(filePath)) return null;
  const st = statSync2(filePath);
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
async function collectSessions(db2, config, langOverride) {
  const lang = langOverride ?? resolveLocale(config.language);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const files = discoverSessionFiles(config.maxSessionAgeDays);
  let indexedCount = 0;
  for (const file of files) {
    const existing = db2.getSessionFileState(file.filePath);
    if (existing && existing.fileSize === file.size && Math.abs(existing.fileMtimeMs - file.mtimeMs) < 1) {
      continue;
    }
    try {
      const parsed = parseSessionFile(file.filePath, file.harness, config.workspaceRoots);
      if (parsed) {
        db2.upsertSession(parsed.record, parsed.turns);
        indexedCount += 1;
      }
    } catch {
    }
  }
  const counts = db2.countSessions();
  const byHarness = db2.db.prepare("SELECT harness, COUNT(*) AS n FROM sessions GROUP BY harness ORDER BY n DESC").all();
  const breakdown = byHarness.map((r) => `${r.harness} ${r.n}`).join(" \xB7 ");
  const health = {
    id: "sessions",
    label: ecoLabel("sessions", lang),
    state: counts.total > 0 ? "connected" : "partial",
    detail: counts.total > 0 ? t(lang, `${breakdown}\uFF08\u8FD17\u5929 ${counts.recent7d} \u6761\uFF09`, `${breakdown} (${counts.recent7d} in last 7d)`) : t(lang, "\u5C1A\u672A\u626B\u63CF\u5230\u8FD1\u671F\u4F1A\u8BDD\u65E5\u5FD7", "No recent local session transcripts found yet"),
    itemCount: counts.total,
    lastSyncAt: nowIso,
    setupHint: t(
      lang,
      "\u81EA\u52A8\u8BFB\u53D6 Antigravity / Antigravity CLI / Codex / Claude Code / OpenClaw \u672C\u5730\u4F1A\u8BDD\u65E5\u5FD7",
      "Auto-reads local Antigravity / AGY CLI / Codex / Claude Code / OpenClaw transcripts"
    )
  };
  db2.upsertConnector(health);
  return { health, indexedCount };
}

// src/collectors/soulfish.ts
import { existsSync as existsSync7 } from "node:fs";
import os4 from "node:os";
import path7 from "node:path";
import { DatabaseSync } from "node:sqlite";
async function collectSoulfish(db2, lang = "zh") {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sfHome = process.env.DSH_SOUL_FISH_HOME || path7.join(os4.homedir(), ".soul-fish");
  const sfDbPath = path7.join(sfHome, "soulfish.sqlite");
  if (!existsSync7(sfDbPath)) {
    const health = {
      id: "soulfish",
      label: ecoLabel("soulfish", lang),
      state: "unavailable",
      detail: t(lang, "\u672A\u68C0\u6D4B\u5230\u672C\u5730\u6536\u85CF\u6570\u636E\u5E93", "Optional local bookmark vault not found"),
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u68C0\u6D4B\u5230\u672C\u5730\u6536\u85CF\u5E93\u65F6\u81EA\u52A8\u53EA\u8BFB\u6C47\u805A", "Auto-connected read-only when present on disk")
    };
    db2.upsertConnector(health);
    return { health, signalCount: 0 };
  }
  let sf = null;
  try {
    sf = new DatabaseSync(sfDbPath, { open: true, readOnly: true });
    const recentRows = sf.prepare(
      `SELECT id, platform, title, author, url, folder, summary, saved_at, revisited_count
         FROM items WHERE hidden = 0 ORDER BY saved_at DESC LIMIT 12`
    ).all();
    const dustyCutoff = now - 14 * 864e5;
    const dustyRows = sf.prepare(
      `SELECT id, platform, title, author, url, folder, summary, saved_at, revisited_count
         FROM items WHERE hidden = 0 AND revisited_count = 0 AND saved_at < ? ORDER BY saved_at DESC LIMIT 6`
    ).all(dustyCutoff);
    const totalCount = Number(
      sf.prepare("SELECT COUNT(*) AS n FROM items WHERE hidden = 0").get()?.n ?? 0
    );
    const byId = /* @__PURE__ */ new Map();
    for (const r of recentRows) byId.set(String(r.id), { row: r, isDusty: false });
    for (const r of dustyRows) {
      if (!byId.has(String(r.id))) byId.set(String(r.id), { row: r, isDusty: true });
    }
    const signals = [];
    for (const { row, isDusty } of byId.values()) {
      const url = String(row.url ?? "");
      const ghRepos = extractGithubRepos(url);
      const repo = ghRepos[0] ?? "";
      const anchorKey = (repo ? anchorForRepo(repo) : null) ?? extractFeishuDocAnchor(url) ?? extractGoogleDocAnchor(url) ?? stableId("soulfish-item", String(row.id));
      const savedMs = Number(row.saved_at ?? now);
      const ts = Number.isFinite(savedMs) ? new Date(savedMs > 1e12 ? savedMs : savedMs * 1e3).toISOString() : nowIso;
      signals.push({
        id: stableId("soulfish", String(row.id)),
        ecosystem: "soulfish",
        kind: "bookmark",
        priority: "P2",
        title: `${isDusty ? t(lang, "[\u5F85\u56DE\u770B] ", "[Revisit] ") : ""}${cleanText(String(row.title ?? t(lang, "\u672C\u5730\u6536\u85CF", "Bookmark")), 96)}`,
        summary: cleanText(
          `${row.platform ? `[${row.platform}] ` : ""}${row.summary || row.folder || row.author || t(lang, "\u4E2A\u4EBA\u6536\u85CF", "Saved item")}`,
          180
        ),
        url,
        sourceRef: `soulfish:${row.id}`,
        anchorKey,
        cwd: "",
        repo,
        timestamp: ts,
        dueAt: "",
        rawMeta: { platform: row.platform ?? "", folder: row.folder ?? "", isDusty }
      });
    }
    db2.replaceEcosystemSignals("soulfish", signals);
    const health = {
      id: "soulfish",
      label: ecoLabel("soulfish", lang),
      state: "connected",
      detail: t(
        lang,
        `\u77E5\u8BC6\u5E93\u5171 ${totalCount} \u6761\u6536\u85CF\uFF0C\u672C\u6B21\u6C47\u805A ${signals.length} \u6761\u8FD1\u671F/\u5F85\u56DE\u770B\u6761\u76EE`,
        `${totalCount} total bookmarks \xB7 ${signals.length} recent/revisit item(s) synced`
      ),
      itemCount: signals.length,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u5DF2\u53EA\u8BFB\u76F4\u8FDE\u672C\u5730\u6536\u85CF\u6570\u636E\u5E93", "Connected read-only to local bookmark SQLite vault")
    };
    db2.upsertConnector(health);
    return { health, signalCount: signals.length };
  } catch (err) {
    const health = {
      id: "soulfish",
      label: ecoLabel("soulfish", lang),
      state: "error",
      detail: `${t(lang, "\u8BFB\u53D6\u5931\u8D25", "Read error")}: ${cleanText(String(err?.message ?? err), 120)}`,
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "\u68C0\u67E5\u672C\u5730\u6536\u85CF\u5E93\u6587\u4EF6\u662F\u5426\u53EF\u8BBF\u95EE", "Verify local bookmark SQLite file permissions")
    };
    db2.upsertConnector(health);
    return { health, signalCount: 0 };
  } finally {
    sf?.close();
  }
}

// src/collectors/workspace.ts
import { existsSync as existsSync8, readdirSync as readdirSync3 } from "node:fs";
import path8 from "node:path";
function parseGithubRepoFromRemote(remoteUrl) {
  const trimmed = remoteUrl.trim();
  const httpsMatch = /github\.com[:/]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i.exec(trimmed);
  return httpsMatch ? httpsMatch[1] : "";
}
function discoverGitRepos(roots, extraCwds) {
  const seen = /* @__PURE__ */ new Set();
  const repos = [];
  const addIfRepo = (dir) => {
    if (!dir || !existsSync8(path8.join(dir, ".git"))) return;
    const key = normalizePath(dir);
    if (seen.has(key)) return;
    seen.add(key);
    repos.push(dir);
  };
  for (const root of roots) {
    if (!existsSync8(root)) continue;
    addIfRepo(root);
    let entries;
    try {
      entries = readdirSync3(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const child = path8.join(root, entry.name);
      addIfRepo(child);
    }
  }
  for (const cwd of extraCwds) {
    addIfRepo(cwd);
  }
  return repos.slice(0, 60);
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      out[current] = await fn(items[current]);
    }
  });
  await Promise.all(workers);
  return out;
}
async function collectWorkspace(db2, config, langOverride) {
  const lang = langOverride ?? resolveLocale(config.language);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const recentSessionCwds = db2.listSessions({ limit: 40 }).map((s) => s.cwd).filter(Boolean);
  const repoDirs = discoverGitRepos(config.workspaceRoots, recentSessionCwds);
  const ignored = new Set(config.ignoredRepos.map((s) => s.toLowerCase()));
  const signals = [];
  await mapLimit(repoDirs, 6, async (repoDir) => {
    const baseName = repoNameFromCwd(repoDir);
    if (ignored.has(baseName.toLowerCase())) return;
    const [statusRes, logRes, remoteRes] = await Promise.all([
      runCli("git", ["status", "--porcelain=v1", "-b"], { cwd: repoDir, timeoutMs: 6e3 }),
      runCli("git", ["log", "-1", "--format=%cI%x1f%s"], { cwd: repoDir, timeoutMs: 6e3 }),
      runCli("git", ["remote", "get-url", "origin"], { cwd: repoDir, timeoutMs: 5e3 })
    ]);
    if (!statusRes.ok) return;
    const lines = statusRes.stdout.split(/\r?\n/).filter(Boolean);
    const branchLine = lines[0] ?? "";
    const fileLines = lines.slice(1);
    const noCommitsMatch = /^##\s+No commits yet on\s+([^\s.]+)/i.exec(branchLine);
    const detachedMatch = /^##\s+HEAD\s+\(no branch\)/i.exec(branchLine);
    const branchMatch = /^##\s+([^\s.]+)(?:\.\.\.([^\s]+))?(?:\s+\[(.+)\])?/.exec(branchLine);
    const branch = noCommitsMatch ? `${noCommitsMatch[1]} (${t(lang, "\u672A\u521D\u59CB\u63D0\u4EA4", "unborn")})` : detachedMatch ? "detached HEAD" : branchMatch?.[1] ?? "HEAD";
    const trackInfo = branchMatch?.[3] ?? "";
    const aheadMatch = /ahead\s+(\d+)/i.exec(trackInfo);
    const behindMatch = /behind\s+(\d+)/i.exec(trackInfo);
    const ahead = aheadMatch ? Number(aheadMatch[1]) : 0;
    const behind = behindMatch ? Number(behindMatch[1]) : 0;
    const [commitDateRaw, commitSubjectRaw] = (logRes.ok ? logRes.stdout.trim() : "").split("");
    const lastCommitAt = commitDateRaw || nowIso;
    const lastCommitSubject = cleanText(commitSubjectRaw || "", 120);
    const githubRepo = remoteRes.ok ? parseGithubRepoFromRemote(remoteRes.stdout) : "";
    if (githubRepo && ignored.has(githubRepo.toLowerCase())) return;
    const modifiedCount = fileLines.length;
    const ageHours = hoursSince(lastCommitAt);
    const isRecentlyActive = ageHours <= 14 * 24;
    const anchorKey = githubRepo ? anchorForRepo(githubRepo) : anchorForCwd(repoDir);
    if (modifiedCount > 0) {
      const sampleFiles = fileLines.slice(0, 4).map((l) => l.slice(3).trim()).join(", ");
      const priority = ageHours <= 72 ? "P1" : "P2";
      signals.push({
        id: stableId("git-dirty", repoDir),
        ecosystem: "workspace",
        kind: "git_dirty",
        priority,
        title: t(
          lang,
          `${baseName}\uFF08${branch}\uFF09\u6709 ${modifiedCount} \u4E2A\u672A\u63D0\u4EA4\u6539\u52A8`,
          `${baseName} (${branch}) has ${modifiedCount} uncommitted changes`
        ),
        summary: t(
          lang,
          `${sampleFiles}${modifiedCount > 4 ? ` \u7B49 ${modifiedCount} \u9879` : ""}${ahead > 0 ? ` \xB7 \u9886\u5148\u8FDC\u7AEF ${ahead} \u6B21\u63D0\u4EA4` : ""}`,
          `${sampleFiles}${modifiedCount > 4 ? ` (+${modifiedCount - 4} more)` : ""}${ahead > 0 ? ` \xB7 ahead ${ahead}` : ""}`
        ),
        url: `file:///${prettyPath(repoDir)}`,
        sourceRef: prettyPath(repoDir),
        anchorKey,
        cwd: repoDir,
        repo: githubRepo,
        timestamp: ageHours <= 24 ? nowIso : lastCommitAt,
        dueAt: "",
        rawMeta: { branch, modifiedCount, ahead, behind, lastCommitSubject }
      });
    } else if (ahead > 0 || isRecentlyActive && branch !== "main" && branch !== "master") {
      const priority = ahead > 0 ? "P1" : "P2";
      signals.push({
        id: stableId("git-branch", `${repoDir}:${branch}`),
        ecosystem: "workspace",
        kind: "git_branch",
        priority,
        title: ahead > 0 ? t(
          lang,
          `${baseName}\uFF08${branch}\uFF09\u6709 ${ahead} \u6B21\u63D0\u4EA4\u672A\u63A8\u9001`,
          `${baseName} (${branch}) is ${ahead} commit(s) ahead`
        ) : t(lang, `${baseName} \u6D3B\u8DC3\u5206\u652F ${branch}`, `${baseName} active branch ${branch}`),
        summary: t(
          lang,
          `\u6700\u8FD1\u63D0\u4EA4\uFF1A${lastCommitSubject || "\u65E0\u63D0\u4EA4\u8BB0\u5F55"}${behind > 0 ? ` \xB7 \u843D\u540E\u8FDC\u7AEF ${behind} \u6B21` : ""}`,
          `Latest commit: ${lastCommitSubject || "none"}${behind > 0 ? ` \xB7 behind ${behind}` : ""}`
        ),
        url: `file:///${prettyPath(repoDir)}`,
        sourceRef: prettyPath(repoDir),
        anchorKey,
        cwd: repoDir,
        repo: githubRepo,
        timestamp: lastCommitAt,
        dueAt: "",
        rawMeta: { branch, modifiedCount: 0, ahead, behind, lastCommitSubject }
      });
    }
  });
  db2.replaceEcosystemSignals("workspace", signals);
  const health = {
    id: "workspace",
    label: ecoLabel("workspace", lang),
    state: repoDirs.length > 0 ? "connected" : "partial",
    detail: t(
      lang,
      `\u626B\u63CF ${repoDirs.length} \u4E2A\u4ED3\u5E93\uFF0C\u53D1\u73B0 ${signals.length} \u6761\u672A\u63D0\u4EA4/\u6D3B\u8DC3\u5206\u652F\u72B6\u6001`,
      `Scanned ${repoDirs.length} repos \xB7 ${signals.length} dirty/active branch signal(s)`
    ),
    itemCount: signals.length,
    lastSyncAt: nowIso,
    setupHint: t(
      lang,
      "\u5728\u8BBE\u7F6E\u4E2D\u53EF\u589E\u51CF\u626B\u63CF\u76EE\u5F55\uFF08\u9ED8\u8BA4\u626B\u63CF\u672C\u5730\u4EE3\u7801\u76EE\u5F55\u4E0E\u8FD1\u671F\u4F1A\u8BDD\u76EE\u5F55\uFF09",
      "Configure workspace roots in Settings (scans configured directories + recent session cwds)"
    )
  };
  db2.upsertConnector(health);
  return { health, signalCount: signals.length };
}

// src/collectors/index.ts
async function runFullSync(db2, dataDir2, config, sources) {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const target = new Set(
    sources && sources.length > 0 ? sources : ["sessions", "workspace", "github", "feishu", "google", "soulfish"]
  );
  const lang = resolveLocale(config.language);
  let sessionsIndexed = 0;
  let signalsUpserted = 0;
  const connectors = [];
  if (target.has("sessions")) {
    const res = await safeCollect("sessions", ecoLabel("sessions", lang), db2, lang, () => collectSessions(db2, config, lang));
    sessionsIndexed = res.extraCount;
    connectors.push(res.health);
  }
  const parallelJobs = [];
  if (target.has("workspace")) {
    parallelJobs.push(
      safeCollect("workspace", ecoLabel("workspace", lang), db2, lang, () => collectWorkspace(db2, config, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      })
    );
  }
  if (target.has("github")) {
    parallelJobs.push(
      safeCollect("github", ecoLabel("github", lang), db2, lang, () => collectGithub(db2, config, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      })
    );
  }
  if (target.has("feishu")) {
    parallelJobs.push(
      safeCollect("feishu", ecoLabel("feishu", lang), db2, lang, () => collectFeishu(db2, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      })
    );
  }
  if (target.has("google")) {
    parallelJobs.push(
      safeCollect("google", ecoLabel("google", lang), db2, lang, () => collectGoogle(db2, dataDir2, config, lang)).then(
        (r) => {
          signalsUpserted += r.extraCount;
          connectors.push(r.health);
        }
      )
    );
  }
  if (target.has("soulfish")) {
    parallelJobs.push(
      safeCollect("soulfish", ecoLabel("soulfish", lang), db2, lang, () => collectSoulfish(db2, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      })
    );
  }
  await Promise.all(parallelJobs);
  const finishedMs = Date.now();
  const finishedAt = new Date(finishedMs).toISOString();
  db2.setKv("last_sync_at", finishedAt);
  const threads = computeThreads(db2, { lang });
  const overrides = loadPersonaOverrides(dataDir2);
  const persona = analyzeUserPersona(db2, config, overrides, lang);
  const missionsProposed = proposeAutonomousMissions(db2, persona, threads, lang);
  const { roundsExecuted } = await runLocalAutonomousPass(db2, void 0, lang);
  const workersLaunched = dispatchAutonomousWorkers(db2, dataDir2, config);
  return {
    startedAt,
    finishedAt,
    durationMs: Date.now() - startedMs,
    connectors: db2.listConnectors(),
    sessionsIndexed,
    signalsUpserted,
    threadsComputed: threads.length,
    missionsProposed,
    localRoundsExecuted: roundsExecuted + workersLaunched
  };
}
async function safeCollect(id, label, db2, lang, fn) {
  try {
    const res = await fn();
    return { health: res.health, extraCount: res.indexedCount ?? res.signalCount ?? 0 };
  } catch (err) {
    const health = {
      id,
      label,
      state: "error",
      detail: cleanText(String(err?.message ?? err), 160),
      itemCount: 0,
      lastSyncAt: (/* @__PURE__ */ new Date()).toISOString(),
      setupHint: t(lang, "\u8BF7\u68C0\u67E5\u672C\u5730 CLI \u6216\u7F51\u7EDC\u72B6\u6001\u540E\u91CD\u8BD5\u540C\u6B65", "Check local CLI or network connectivity and retry sync")
    };
    db2.upsertConnector(health);
    return { health, extraCount: 0 };
  }
}
function priorityRank(p) {
  return p === "P0" ? 3 : p === "P1" ? 2 : 1;
}
function computeThreads(db2, options = {}) {
  const lang = options.lang ?? "zh";
  const now = Date.now();
  const signals = db2.listSignals({ includeDone: false });
  const sessions = db2.listSessions({ limit: 120 });
  const states = db2.getAllItemStates();
  const repoByNormCwd = /* @__PURE__ */ new Map();
  const repoByBaseName = /* @__PURE__ */ new Map();
  const cwdByRepo = /* @__PURE__ */ new Map();
  for (const sig of signals) {
    if (sig.cwd && sig.repo) {
      repoByNormCwd.set(normalizePath(sig.cwd), sig.repo);
      const base = repoNameFromCwd(sig.cwd).toLowerCase();
      if (base) repoByBaseName.set(base, sig.repo);
      cwdByRepo.set(sig.repo.toLowerCase(), sig.cwd);
    }
  }
  const buckets = /* @__PURE__ */ new Map();
  const getBucket = (anchorKey) => {
    let b = buckets.get(anchorKey);
    if (!b) {
      b = { anchorKey, signals: [], sessions: [], cwds: [], repos: [] };
      buckets.set(anchorKey, b);
    }
    return b;
  };
  for (const sig of signals) {
    const resolvedRepo = sig.repo || (sig.cwd ? repoByNormCwd.get(normalizePath(sig.cwd)) || "" : "");
    const key = resolvedRepo ? anchorForRepo(resolvedRepo) : sig.anchorKey;
    const b = getBucket(key);
    b.signals.push(sig);
    if (sig.cwd) b.cwds.push(sig.cwd);
    if (resolvedRepo) b.repos.push(resolvedRepo);
  }
  for (const sess of sessions) {
    const ageH = hoursSince(sess.updatedAt, now);
    if (ageH > 14 * 24) continue;
    let key = "";
    const normCwd = sess.cwd ? normalizePath(sess.cwd) : "";
    const matchedRepo = sess.repos.find((r) => buckets.has(anchorForRepo(r)));
    if (normCwd && repoByNormCwd.has(normCwd)) {
      key = anchorForRepo(repoByNormCwd.get(normCwd));
    } else if (sess.cwd) {
      const base = repoNameFromCwd(sess.cwd).toLowerCase();
      if (base && repoByBaseName.has(base)) {
        key = anchorForRepo(repoByBaseName.get(base));
      } else if (matchedRepo) {
        key = anchorForRepo(matchedRepo);
      } else {
        key = anchorForCwd(sess.cwd);
      }
    } else if (sess.repos.length > 0) {
      key = anchorForRepo(matchedRepo ?? sess.repos[0]);
    } else {
      for (const url of sess.urls) {
        const docAnchor = extractFeishuDocAnchor(url) ?? extractGoogleDocAnchor(url);
        if (docAnchor && buckets.has(docAnchor)) {
          key = docAnchor;
          break;
        }
      }
    }
    if (!key) {
      if (ageH <= 48 && sess.messageCount >= 2) {
        key = `session:${sess.id}`;
      } else {
        continue;
      }
    }
    const b = getBucket(key);
    b.sessions.push(sess);
    if (sess.cwd) b.cwds.push(sess.cwd);
    for (const r of sess.repos) b.repos.push(r);
  }
  const focusNorm = options.focusCwd ? normalizePath(options.focusCwd) : "";
  const results = [];
  for (const b of buckets.values()) {
    const state = states.get(b.anchorKey) ?? { status: "active", pinned: false, snoozedUntil: "" };
    if (!options.includeDone && state.status !== "active") continue;
    b.signals.sort((x, y) => {
      const pr = priorityRank(y.priority) - priorityRank(x.priority);
      if (pr !== 0) return pr;
      return Date.parse(y.timestamp) - Date.parse(x.timestamp);
    });
    b.sessions.sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt));
    const repo = b.repos[0] ?? "";
    const cwd = b.cwds[0] ?? (repo ? cwdByRepo.get(repo.toLowerCase()) ?? "" : "");
    const ecosystems = [.../* @__PURE__ */ new Set([...b.signals.map((s) => s.ecosystem), ...b.sessions.length ? ["sessions"] : []])];
    const harnesses = [...new Set(b.sessions.map((s) => s.harness))];
    const latestTs = [
      ...b.signals.map((s) => s.timestamp),
      ...b.sessions.map((s) => s.updatedAt)
    ].filter(Boolean).sort((a, z) => Date.parse(z) - Date.parse(a))[0] ?? new Date(now).toISOString();
    let priority = "P2";
    for (const s of b.signals) {
      if (priorityRank(s.priority) > priorityRank(priority)) priority = s.priority;
    }
    if (priority === "P2" && b.sessions.length > 0 && hoursSince(latestTs, now) <= 24) {
      priority = "P1";
    }
    let urgentDueBoost = 0;
    let soonestDueSig = null;
    for (const s of b.signals) {
      if (!s.dueAt) continue;
      const hrs = (Date.parse(s.dueAt) - now) / 36e5;
      if (hrs >= -1 && hrs <= 2) {
        priority = "P0";
        urgentDueBoost = Math.max(urgentDueBoost, 90);
        soonestDueSig = s;
      } else if (hrs > 2 && hrs <= 24) {
        urgentDueBoost = Math.max(urgentDueBoost, 35);
        if (!soonestDueSig) soonestDueSig = s;
      }
    }
    const baseScore = priority === "P0" ? 160 : priority === "P1" ? 75 : 30;
    const pinnedBoost = state.pinned ? 220 : 0;
    const multiEcoBoost = Math.max(0, ecosystems.length - 1) * 14;
    const crossAgentBoost = harnesses.length >= 2 ? 18 : 0;
    const recencyBoost = Math.max(0, 36 - hoursSince(latestTs, now) * 0.45);
    const cwdMatchBoost = focusNorm && cwd && normalizePath(cwd) === focusNorm ? 55 : 0;
    const score = Math.round(
      baseScore + pinnedBoost + multiEcoBoost + crossAgentBoost + recencyBoost + urgentDueBoost + cwdMatchBoost
    );
    const title = pickThreadTitle(b, repo, cwd, lang);
    const whyNow = buildWhyNow(b, harnesses, soonestDueSig, title, now, lang);
    const evidence = [];
    for (const s of b.signals.slice(0, 5)) {
      evidence.push({
        label: s.sourceRef || s.title,
        kind: s.kind,
        url: s.url,
        timestamp: s.timestamp,
        source: s.ecosystem
      });
    }
    for (const sess of b.sessions.slice(0, 3)) {
      evidence.push({
        label: `[${sess.harness}] ${cleanText(sess.title, 44)}`,
        kind: "session",
        url: `file:///${prettyPath(sess.filePath)}`,
        timestamp: sess.updatedAt,
        source: sess.harness
      });
    }
    const draftThread = {
      anchorKey: b.anchorKey,
      title,
      priority,
      score,
      updatedAt: latestTs,
      cwd,
      repo,
      pinned: state.pinned,
      snoozedUntil: state.snoozedUntil,
      status: state.status,
      ecosystems,
      harnesses,
      evidence,
      sessions: b.sessions.slice(0, 6).map((s) => ({
        id: s.id,
        harness: s.harness,
        title: s.title,
        updatedAt: s.updatedAt,
        lastUserPrompt: s.lastUserPrompt,
        cwd: s.cwd,
        gitBranch: s.gitBranch
      })),
      signals: b.signals.slice(0, 8),
      whyNow,
      didSummary: "",
      stoppedAt: "",
      sourceTags: []
    };
    const { didSummary, stoppedAt } = deriveDidAndStopped(draftThread, lang);
    draftThread.didSummary = didSummary;
    draftThread.stoppedAt = stoppedAt;
    draftThread.sourceTags = deriveThreadSourceTags(draftThread, lang);
    results.push(draftThread);
  }
  results.sort((a, b) => b.score - a.score || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return options.limit ? results.slice(0, options.limit) : results;
}
function pickThreadTitle(b, repo, cwd, lang) {
  const topSig = b.signals[0];
  if (repo) {
    if (topSig && (topSig.kind === "pr" || topSig.kind === "review" || topSig.kind === "issue")) {
      const prCount = b.signals.filter((s) => s.kind === "pr" || s.kind === "review").length;
      if (prCount === 1) return cleanText(topSig.title, 96);
      return t(lang, `${repo}\uFF08${prCount} \u4E2A\u5F00\u653E PR / \u6D3B\u8DC3\u5DE5\u4F5C\u533A\uFF09`, `${repo} (${prCount} open PRs / active workspace)`);
    }
    return repo;
  }
  if (topSig) {
    if (lang === "en" && topSig.kind === "git_dirty" && /[\u4e00-\u9fff]/.test(topSig.title)) {
      const base = repoNameFromCwd(topSig.cwd) || "repo";
      const br = String(topSig.rawMeta?.branch ?? "HEAD").replace("\u672A\u521D\u59CB\u63D0\u4EA4", "unborn");
      const n = Number(topSig.rawMeta?.modifiedCount ?? 1);
      return `${base} (${br}) has ${n} uncommitted changes`;
    }
    if (lang === "zh" && topSig.kind === "git_dirty" && !/[\u4e00-\u9fff]/.test(topSig.title)) {
      const base = repoNameFromCwd(topSig.cwd) || "repo";
      const br = String(topSig.rawMeta?.branch ?? "HEAD").replace("unborn", "\u672A\u521D\u59CB\u63D0\u4EA4");
      const n = Number(topSig.rawMeta?.modifiedCount ?? 1);
      return `${base}\uFF08${br}\uFF09\u6709 ${n} \u4E2A\u672A\u63D0\u4EA4\u6539\u52A8`;
    }
    return cleanText(topSig.title, 96);
  }
  if (cwd) {
    const name = repoNameFromCwd(cwd);
    const latestSess = b.sessions[0];
    return latestSess ? `${name} \xB7 ${cleanText(latestSess.title, 56)}` : name;
  }
  return cleanText(b.sessions[0]?.title ?? b.anchorKey, 96);
}
function buildWhyNow(b, harnesses, soonestDueSig, threadTitle, now, lang) {
  const reasons = [];
  if (soonestDueSig?.dueAt) {
    const kindLbl = soonestDueSig.kind === "calendar" ? t(lang, "\u65E5\u7A0B", "Event") : t(lang, "\u622A\u6B62", "Due");
    reasons.push(`${kindLbl} ${formatRelativeLocale(soonestDueSig.dueAt, lang, now)}`);
  }
  const p0Github = b.signals.find((s) => s.ecosystem === "github" && s.priority === "P0");
  if (p0Github) {
    reasons.push(`${t(lang, "GitHub \u9700\u7ACB\u5373\u5904\u7406", "GitHub action needed")}: ${cleanText(p0Github.summary, 64)}`);
  } else {
    const openPrs = b.signals.filter((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
    if (openPrs.length > 0) {
      reasons.push(
        t(
          lang,
          `${openPrs.length} \u4E2A\u5F00\u653E PR\uFF08${cleanText(openPrs[0].summary, 48)}\uFF09`,
          `${openPrs.length} open PR(s) (${cleanText(openPrs[0].summary, 48)})`
        )
      );
    }
  }
  const dirty = b.signals.find((s) => s.kind === "git_dirty");
  if (dirty) {
    const desc = dirty.title === threadTitle ? `${t(lang, "\u6539\u52A8\u6587\u4EF6", "Changed files")}: ${dirty.summary}` : dirty.title;
    reasons.push(cleanText(desc, 72));
  } else {
    const branch = b.signals.find((s) => s.kind === "git_branch");
    if (branch) {
      const desc = branch.title === threadTitle ? branch.summary : branch.title;
      reasons.push(cleanText(desc, 72));
    }
  }
  const msgOrMail = b.signals.find((s) => s.kind === "email" || s.kind === "message" || s.kind === "task");
  if (msgOrMail && msgOrMail !== soonestDueSig) {
    reasons.push(cleanText(msgOrMail.summary || msgOrMail.title, 60));
  }
  if (b.sessions.length > 0) {
    const latest = b.sessions[0];
    const rel = formatRelativeLocale(latest.updatedAt, lang, now);
    if (harnesses.length >= 2) {
      reasons.push(
        t(
          lang,
          `\u8DE8 Agent \u6D3B\u8DC3\uFF08${harnesses.join(" + ")}\uFF0C\u6700\u8FD1 ${rel}\uFF09`,
          `Cross-agent active (${harnesses.join(" + ")}, ${rel})`
        )
      );
    } else {
      reasons.push(t(lang, `${latest.harness} \u4F1A\u8BDD ${rel} \u6D3B\u8DC3`, `${latest.harness} active ${rel}`));
    }
  }
  return reasons.slice(0, 3).join(" \xB7 ") || t(lang, "\u8FD1\u671F\u6D3B\u8DC3\u4E3B\u7EBF", "Recently active thread");
}
function buildDashboardSnapshot(db2, dataDir2, config, focusCwd, hintLocale) {
  const now = Date.now();
  const locale = resolveLocale(config.language, hintLocale);
  const threads = computeThreads(db2, { focusCwd, limit: 40, lang: locale });
  const sessions = db2.listSessions({ limit: 80 });
  const sessionCounts = db2.countSessions();
  const allSignals = db2.listSignals({ includeDone: false });
  const agenda = allSignals.filter((s) => s.kind === "calendar" || s.kind === "task" && Boolean(s.dueAt)).sort((a, b) => Date.parse(a.dueAt || a.timestamp) - Date.parse(b.dueAt || b.timestamp)).slice(0, 30);
  const inbox = allSignals.filter((s) => s.kind === "email" || s.kind === "message" || s.kind === "task" || s.kind === "doc" || s.kind === "bookmark").sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority) || Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 40);
  const upcomingEvents = agenda.filter((a) => {
    const ts = Date.parse(a.dueAt || a.timestamp);
    return Number.isFinite(ts) && ts >= now - 30 * 6e4 && ts <= now + 72 * 36e5;
  }).length;
  const unreadMessages = inbox.filter((i) => i.kind === "email" || i.kind === "message").length;
  const connectors = ensureAllConnectorsListed(db2.listConnectors(), locale);
  const personaOverrides = loadPersonaOverrides(dataDir2);
  const persona = analyzeUserPersona(db2, config, personaOverrides, locale);
  const { activeCards, silentCompleted } = buildFeedCards(db2, threads, persona, locale);
  const missions = db2.listMissions({ limit: 50 });
  const privacy = buildPrivacyAudit(config, dataDir2);
  const { googleClientSecret, ...publicConfig } = config;
  return {
    generatedAt: new Date(now).toISOString(),
    dataDir: dataDir2,
    locale,
    counts: {
      p0: activeCards.filter((c) => c.tier === "P0").length,
      p1: activeCards.filter((c) => c.tier === "P1").length,
      p2: activeCards.filter((c) => c.tier === "P2").length,
      needsHuman: activeCards.filter((c) => c.stage === "needs_human").length,
      autonomousActive: activeCards.filter((c) => c.stage === "autonomous").length,
      completedSilent: silentCompleted.length,
      activeThreads: threads.length,
      sessionsTotal: sessionCounts.total,
      sessionsRecent7d: sessionCounts.recent7d,
      upcomingEvents,
      unreadMessages
    },
    privacy,
    persona,
    personaOverrides,
    feedCards: activeCards,
    silentCompleted,
    missions,
    connectors,
    threads,
    sessions,
    agenda,
    inbox,
    config: {
      ...publicConfig,
      hasGoogleClientSecret: Boolean(googleClientSecret)
    }
  };
}
function ensureAllConnectorsListed(existing, lang) {
  const hints = {
    sessions: t(lang, "\u81EA\u52A8\u626B\u63CF\u672C\u673A Antigravity / Codex / Claude Code / OpenClaw \u4F1A\u8BDD", "Auto-indexes local Antigravity / Codex / Claude Code / OpenClaw sessions"),
    workspace: t(lang, "\u626B\u63CF\u672C\u5730\u4EE3\u7801\u76EE\u5F55\u7684\u672A\u63D0\u4EA4\u53D8\u66F4\u4E0E\u5206\u652F", "Scans local workspace roots for dirty trees & unpushed branches"),
    github: t(lang, "\u8FD0\u884C gh auth login \u767B\u5F55 GitHub CLI", "Run `gh auth login` to connect GitHub CLI"),
    feishu: t(lang, "\u8FD0\u884C lark-cli auth login \u5B8C\u6210\u98DE\u4E66\u6388\u6743", "Run `lark-cli auth login` to connect Feishu/Lark"),
    google: t(lang, "\u542F\u7528\u5B98\u65B9 Google \u63D2\u4EF6\u6865\u63A5\uFF0C\u6216\u8FD0\u884C google-login.mjs \u76F4\u8FDE", "Enable official Google Workspace plugins or run scripts/google-login.mjs"),
    soulfish: t(lang, "\u68C0\u6D4B\u5230\u672C\u5730\u6536\u85CF\u5E93\u65F6\u81EA\u52A8\u53EA\u8BFB\u63A5\u5165", "Optional local bookmark vault (auto-connected when present)")
  };
  const order = ["sessions", "workspace", "github", "feishu", "google", "soulfish"];
  const byId = new Map(existing.map((c) => [c.id, c]));
  const list = [];
  for (const id of order) {
    const found = byId.get(id);
    if (id === "soulfish" && (!found || found.state === "unavailable")) continue;
    if (found) {
      const hasCjk = /[\u4e00-\u9fff]/.test(found.detail);
      const mismatch = lang === "en" && hasCjk || lang === "zh" && !hasCjk && /[A-Za-z]/.test(found.detail);
      const detail = mismatch ? found.state === "needs_auth" ? hints[id] : t(lang, `\u5DF2\u540C\u6B65 ${found.itemCount} \u6761\u8BB0\u5F55`, `${found.itemCount} item(s) indexed locally`) : found.detail;
      list.push({
        ...found,
        label: ecoLabel(id, lang),
        detail,
        setupHint: mismatch ? hints[id] : found.setupHint
      });
    } else {
      list.push({
        id,
        label: ecoLabel(id, lang),
        state: "partial",
        detail: t(lang, "\u5C1A\u672A\u540C\u6B65\uFF0C\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u540C\u6B65\u300D\u521D\u59CB\u5316", 'Not synced yet \u2014 click "Sync" to initialize'),
        itemCount: 0,
        lastSyncAt: "",
        setupHint: hints[id]
      });
    }
  }
  return list;
}

// src/db.ts
import { mkdirSync as mkdirSync3 } from "node:fs";
import path9 from "node:path";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
var RadarDB = class {
  db;
  dbPath;
  constructor(dataDir2) {
    mkdirSync3(dataDir2, { recursive: true });
    this.dbPath = path9.join(dataDir2, "radar.db");
    this.db = new DatabaseSync2(this.dbPath);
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

// src/mcp-server.ts
var DASHBOARD_URI = "ui://context-radar/dashboard.html";
var MCP_APP_MIME = "text/html;profile=mcp-app";
var SERVER_INFO = { name: "context-radar", version: "2.1.0" };
function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] ?? "" : "";
}
var dataDir = resolveDataDir(getArg("--data-dir"));
var db = new RadarDB(dataDir);
function loadDashboardHtml() {
  const candidates = [
    process.env.CONTEXT_RADAR_HTML,
    path10.join(import.meta.dirname, "dashboard.html"),
    path10.resolve(import.meta.dirname, "../scripts/dashboard.html")
  ].filter(Boolean);
  for (const file of candidates) {
    if (existsSync9(file)) return readFileSync6(file, "utf8");
  }
  return "<!doctype html><html><body><h3>Context Radar dashboard.html not built. Run npm run build.</h3></body></html>";
}
var TOOLS = [
  {
    name: "open_radar_dashboard",
    description: "Open the dedicated Context Radar side pane displaying tiered information cards (what was done, where it paused, source tags), local user persona & goal alignment, and cross-agent session memory.",
    inputSchema: {
      type: "object",
      properties: {
        tab: { type: "string", enum: ["feed", "persona", "memory"] },
        query: { type: "string", description: "Optional initial search filter" },
        refresh: { type: "boolean", description: "Run a fresh sync + persona refresh before rendering" },
        cwd: { type: "string", description: "Optional workspace path to prioritize" }
      }
    },
    _meta: {
      ui: { resourceUri: DASHBOARD_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Context Radar", hideFloatingComposer: true },
          { type: "global", title: "Context Radar" }
        ]
      }
    }
  },
  {
    name: "radar_pulse",
    description: "Get prioritized side-pane feed cards (with didSummary, stoppedAt, sourceTags, external-action gates), user persona summary, and upcoming agenda.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Current workspace path to boost matching cards" },
        limit: { type: "number", description: "Max cards to return (default 10)" },
        refresh: { type: "boolean", description: "Trigger live sync before computing pulse" }
      }
    }
  },
  {
    name: "radar_get_persona",
    description: "Read or recompute the user's local workspace persona (North Star Goals, domain radar, tech stack, working style, drift insights, and external-action red lines) to keep autonomous work aligned.",
    inputSchema: {
      type: "object",
      properties: {
        refresh: { type: "boolean", description: "Re-scan local workspaces and recompute persona" }
      }
    }
  },
  {
    name: "radar_update_persona",
    description: "Update user-pinned North Star Goals, anti-goals, working-style notes, or external-action boundaries locally.",
    inputSchema: {
      type: "object",
      properties: {
        customGoals: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              description: { type: "string" }
            },
            required: ["title"]
          }
        },
        antiGoals: { type: "array", items: { type: "string" } },
        workingStyleNotes: { type: "array", items: { type: "string" } },
        customBoundaries: { type: "array", items: { type: "string" } }
      }
    }
  },
  {
    name: "radar_mission_propose",
    description: "Create a new goal-aligned autonomous mission card based on user persona and workspace findings. All local-safe work should be executed autonomously; external side effects must pause for human approval.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        tier: { type: "string", enum: ["P0", "P1", "P2"] },
        sourceTag: { type: "string", description: "Primary origin tag e.g. \u753B\u50CF\u89C4\u5212, GitHub, Codex, \u672C\u5730\u5DE5\u4F5C\u533A" },
        sourceTags: { type: "array", items: { type: "string" } },
        didSummary: { type: "string", description: "Concise summary of what has been done so far" },
        stoppedAt: { type: "string", description: "Where work is currently paused or what is next" },
        cwd: { type: "string" },
        repo: { type: "string" },
        url: { type: "string" },
        anchorKey: { type: "string" }
      },
      required: ["title", "didSummary", "stoppedAt"]
    }
  },
  {
    name: "radar_mission_log_step",
    description: "Record one autonomous thinking/investigation/trial-and-error iteration on a mission and update its didSummary and stoppedAt on the side pane card.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        hypothesis: { type: "string" },
        action: { type: "string" },
        finding: { type: "string" },
        decision: { type: "string", enum: ["continue", "needs_human", "completed_silent"] },
        didSummary: { type: "string" },
        stoppedAt: { type: "string" }
      },
      required: ["missionId", "action", "finding"]
    }
  },
  {
    name: "radar_mission_finish",
    description: "Complete an autonomous loop on a mission: use status='completed_silent' if fully resolved locally with no need to disturb the user, or status='needs_human' if blocked on an external side-effect (submit PR, git push, send Feishu/email, publish, order) or human decision.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        status: { type: "string", enum: ["completed_silent", "needs_human"] },
        didSummary: { type: "string" },
        stoppedAt: { type: "string" },
        tier: { type: "string", enum: ["P0", "P1", "P2"] },
        externalAction: {
          type: "object",
          properties: {
            type: {
              type: "string",
              enum: [
                "submit_pr",
                "git_push",
                "send_feishu",
                "send_email",
                "publish_artifact",
                "place_order",
                "remote_mutation",
                "human_decision"
              ]
            },
            label: { type: "string" },
            preview: { type: "string" },
            commandHint: { type: "string" }
          },
          required: ["type", "label", "preview"]
        }
      },
      required: ["missionId", "status", "didSummary", "stoppedAt"]
    }
  },
  {
    name: "radar_run_autonomous_loop",
    description: "Run local safe autonomous diagnostic passes (mode='local') or launch a sandboxed headless autonomous loop (mode='deep') on a mission. Never executes external side effects.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        mode: { type: "string", enum: ["local", "deep"] }
      }
    }
  },
  {
    name: "radar_search_sessions",
    description: "Full-text search across local Antigravity App, Antigravity CLI, Codex, Claude Code, and OpenClaw transcripts.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        harness: {
          type: "string",
          enum: ["all", "antigravity", "antigravity-cli", "codex", "claude", "openclaw"]
        },
        limit: { type: "number" }
      }
    }
  },
  {
    name: "radar_get_session",
    description: "Read turn-by-turn conversation details of any indexed local session so you can resume work from another agent or session.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string" },
        maxTurns: { type: "number" }
      },
      required: ["sessionId"]
    }
  },
  {
    name: "radar_sync",
    description: "Synchronize Context Radar locally across sessions, workspaces, GitHub, Feishu, Google, Soulfish, refresh User Persona, propose goal-aligned missions, and run safe local diagnostics.",
    inputSchema: {
      type: "object",
      properties: {
        sources: {
          type: "array",
          items: { type: "string", enum: ["sessions", "workspace", "github", "feishu", "google", "soulfish"] }
        }
      }
    }
  },
  {
    name: "radar_ingest_items",
    description: "Ingest normalized Google Workspace or Feishu items fetched via official plugins into the local Context Radar SQLite database (zero external upload).",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              ecosystem: { type: "string", enum: ["google", "feishu", "github", "workspace", "soulfish"] },
              kind: {
                type: "string",
                enum: ["email", "calendar", "doc", "message", "task", "pr", "issue", "bookmark", "note"]
              },
              priority: { type: "string", enum: ["P0", "P1", "P2"] },
              title: { type: "string" },
              summary: { type: "string" },
              url: { type: "string" },
              sourceRef: { type: "string" },
              repo: { type: "string" },
              cwd: { type: "string" },
              timestamp: { type: "string" },
              dueAt: { type: "string" }
            },
            required: ["ecosystem", "kind", "title"]
          }
        }
      },
      required: ["items"]
    }
  },
  {
    name: "radar_push_feishu",
    description: "EXTERNAL SIDE-EFFECT TOOL: Push a card to Feishu webhook ONLY after explicit user approval (explicitUserApproval=true). Blocked automatically otherwise under strict local privacy mode.",
    inputSchema: {
      type: "object",
      properties: {
        explicitUserApproval: {
          type: "boolean",
          description: "MUST be true ONLY when the user explicitly asked to send this message to Feishu right now."
        },
        title: { type: "string" },
        anchorKey: { type: "string" },
        markdown: { type: "string" },
        webhookUrl: { type: "string" }
      },
      required: ["explicitUserApproval"]
    }
  },
  {
    name: "radar_set_item_state",
    description: "Pin, unpin, snooze, mark done, dismiss, or restore a card/thread in Context Radar.",
    inputSchema: {
      type: "object",
      properties: {
        targetKey: { type: "string" },
        action: { type: "string", enum: ["pin", "unpin", "snooze", "done", "dismiss", "restore"] },
        snoozeHours: { type: "number" }
      },
      required: ["targetKey", "action"]
    }
  },
  // App-only UI tools (hidden from LLM tool list)
  {
    name: "radar_ui_snapshot",
    description: "UI-only: fetch dashboard snapshot.",
    inputSchema: { type: "object", properties: { cwd: { type: "string" }, locale: { type: "string" } } },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_sync",
    description: "UI-only: run local sync + persona refresh + safe diagnostics.",
    inputSchema: { type: "object", properties: { sources: { type: "array", items: { type: "string" } } } },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_run_mission",
    description: "UI-only: execute local diagnostic pass or deep sandboxed autonomous loop on a card.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        anchorKey: { type: "string" },
        mode: { type: "string", enum: ["auto", "local", "deep"] }
      }
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_refresh_persona",
    description: "UI-only: recompute persona and optionally propose new aligned missions.",
    inputSchema: { type: "object", properties: { proposeMissions: { type: "boolean" } } },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_save_persona",
    description: "UI-only: save user persona goal overrides locally and recompute.",
    inputSchema: {
      type: "object",
      properties: {
        customGoals: { type: "array", items: { type: "object" } },
        antiGoals: { type: "array", items: { type: "string" } },
        customBoundaries: { type: "array", items: { type: "string" } }
      }
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_search",
    description: "UI-only: search cross-agent sessions.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, harness: { type: "string" }, limit: { type: "number" } }
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_session_detail",
    description: "UI-only: load session turns.",
    inputSchema: { type: "object", properties: { sessionId: { type: "string" } }, required: ["sessionId"] },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_action",
    description: "UI-only: pin/snooze/done/dismiss card.",
    inputSchema: {
      type: "object",
      properties: {
        targetKey: { type: "string" },
        action: { type: "string", enum: ["pin", "unpin", "snooze", "done", "dismiss", "restore"] },
        snoozeHours: { type: "number" }
      },
      required: ["targetKey", "action"]
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "radar_ui_save_config",
    description: "UI-only: update local privacy, language & workspace config.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceRoots: { type: "array", items: { type: "string" } },
        strictPrivacyMode: { type: "boolean" },
        autonomousHeadlessEnabled: { type: "boolean" },
        language: { type: "string", enum: ["auto", "zh", "en"] },
        googleClientId: { type: "string" },
        googleClientSecret: { type: "string" },
        maxSessionAgeDays: { type: "number" }
      }
    },
    _meta: { ui: { visibility: ["app"] } }
  }
];
function applyItemAction(targetKey, action, snoozeHours = 24) {
  const mission = db.getMission(targetKey) ?? db.getMissionByAnchor(targetKey);
  switch (action) {
    case "pin":
      db.setItemState(targetKey, { pinned: true, status: "active" });
      break;
    case "unpin":
      db.setItemState(targetKey, { pinned: false });
      break;
    case "snooze":
      db.setItemState(targetKey, {
        status: "snoozed",
        snoozedUntil: new Date(Date.now() + Math.max(1, snoozeHours) * 36e5).toISOString()
      });
      break;
    case "done":
      db.setItemState(targetKey, { status: "done", pinned: false });
      if (mission) db.upsertMission({ ...mission, status: "completed_silent", updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
      break;
    case "dismiss":
      db.setItemState(targetKey, { status: "dismissed", pinned: false });
      if (mission) db.upsertMission({ ...mission, status: "dismissed", updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
      break;
    case "restore":
      db.setItemState(targetKey, { status: "active", snoozedUntil: "" });
      if (mission) db.upsertMission({ ...mission, status: "proposed", updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
      break;
  }
}
function ensureMissionForCard(anchorKey) {
  const existing = db.getMissionByAnchor(anchorKey);
  if (existing) return existing;
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  const threads = computeThreads(db, { limit: 40, lang });
  const thread = threads.find((x) => x.anchorKey === anchorKey);
  if (!thread) return null;
  const persona = analyzeUserPersona(db, config, loadPersonaOverrides(dataDir), lang);
  const align = scoreGoalAlignment(`${thread.title} ${thread.whyNow}`, thread.repo, thread.cwd, persona, lang);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const wsTag = sourceTagLabel("workspace", lang);
  const created = {
    id: stableId("mission", thread.anchorKey),
    anchorKey: thread.anchorKey,
    title: thread.title,
    tier: thread.priority,
    status: "proposed",
    origin: "thread_derived",
    sourceTag: thread.sourceTags[0] ?? wsTag,
    sourceTags: thread.sourceTags.length ? thread.sourceTags : [wsTag],
    didSummary: thread.didSummary,
    stoppedAt: thread.stoppedAt,
    alignedGoal: align.alignedGoal,
    alignmentScore: align.score,
    cwd: thread.cwd,
    repo: thread.repo,
    url: thread.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
    externalAction: null,
    iterations: [],
    createdAt: nowIso,
    updatedAt: nowIso
  };
  db.upsertMission(created);
  return created;
}
function slimSnapshotForTransport(snapshot) {
  return {
    ...snapshot,
    missions: [],
    threads: [],
    sessions: snapshot.sessions.slice(0, 32)
  };
}
function summarizeSnapshotForModel(snapshot, limit = 8) {
  const lang = snapshot.locale;
  const lines = [
    t(
      lang,
      `Context Radar\uFF08\u9700\u62CD\u677F: ${snapshot.counts.needsHuman} | \u81EA\u4E3B\u63A8\u8FDB: ${snapshot.counts.autonomousActive} | \u5DF2\u9759\u9ED8\u81EA\u6CBB\u5B8C\u6210: ${snapshot.counts.completedSilent} | \u4E25\u683C\u672C\u5730\u9690\u79C1: ${snapshot.privacy.strictPrivacyMode ? "\u5F00\u542F" : "\u5173\u95ED"}\uFF09`,
      `Context Radar (Awaiting Approval: ${snapshot.counts.needsHuman} | Autonomous: ${snapshot.counts.autonomousActive} | Auto-Resolved: ${snapshot.counts.completedSilent} | Strict Local Privacy: ${snapshot.privacy.strictPrivacyMode ? "ON" : "OFF"})`
    ),
    `${t(lang, "\u7528\u6237\u753B\u50CF", "Persona")}: ${snapshot.persona.summary}`
  ];
  const top = snapshot.feedCards.slice(0, limit);
  if (top.length > 0) {
    lines.push("", t(lang, "\u5206\u7EA7\u4FE1\u606F\u5361\u7247\uFF1A", "Tiered Cards:"));
    for (const c of top) {
      lines.push(
        t(
          lang,
          `- [${c.tier}][${c.sourceTags.join("/")}] ${c.title}${c.missionId ? ` (missionId=${c.missionId})` : ""}
  \u505A\u4E86\u4EC0\u4E48\uFF1A${c.didSummary}
  \u505C\u5728\u54EA\u91CC\uFF1A${c.stoppedAt}`,
          `- [${c.tier}][${c.sourceTags.join("/")}] ${c.title}${c.missionId ? ` (missionId=${c.missionId})` : ""}
  Done: ${c.didSummary}
  Paused At: ${c.stoppedAt}`
        )
      );
    }
  }
  return lines.join("\n");
}
async function callTool(name, rawArgs) {
  const args = rawArgs ?? {};
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  switch (name) {
    case "open_radar_dashboard": {
      if (args.refresh === true || !db.getKv("last_sync_at")) {
        await runFullSync(db, dataDir, config);
      } else {
        dispatchAutonomousWorkers(db, dataDir, config);
      }
      const snapshot = buildDashboardSnapshot(db, dataDir, loadConfig(dataDir), args.cwd ? String(args.cwd) : void 0);
      return {
        content: [{ type: "text", text: summarizeSnapshotForModel(snapshot, 6) }],
        structuredContent: {
          ...slimSnapshotForTransport(snapshot),
          initialTab: typeof args.tab === "string" ? args.tab : "feed",
          initialQuery: typeof args.query === "string" ? args.query : ""
        }
      };
    }
    case "radar_pulse": {
      if (args.refresh === true || !db.getKv("last_sync_at")) {
        await runFullSync(db, dataDir, config);
      }
      const limit = typeof args.limit === "number" ? Math.max(1, Math.min(25, args.limit)) : 10;
      const snapshot = buildDashboardSnapshot(db, dataDir, loadConfig(dataDir), args.cwd ? String(args.cwd) : void 0);
      const trimmed = { ...slimSnapshotForTransport(snapshot), feedCards: snapshot.feedCards.slice(0, limit) };
      return {
        content: [{ type: "text", text: summarizeSnapshotForModel(snapshot, limit) }],
        structuredContent: trimmed
      };
    }
    case "radar_get_persona": {
      const overrides = loadPersonaOverrides(dataDir);
      const persona = analyzeUserPersona(db, config, overrides, lang);
      const pinnedTag = t(lang, "[\u7528\u6237\u9501\u5B9A] ", "[Pinned] ");
      const goalsText = persona.northStarGoals.map((g, i) => `${i + 1}. ${g.pinnedByUser ? pinnedTag : ""}${g.title} (${g.weight}%)`).join("\n");
      const sep = lang === "zh" ? "\uFF1B" : "; ";
      return {
        content: [
          {
            type: "text",
            text: `${persona.summary}

${t(lang, "\u5317\u6781\u661F\u76EE\u6807", "North Star Goals")}:
${goalsText}

${t(lang, "\u5DE5\u4F5C\u504F\u597D", "Working Style")}: ${persona.workingStyle.join(sep)}
${t(lang, "\u5BF9\u5916\u64CD\u4F5C\u7EA2\u7EBF", "External Red Lines")}: ${persona.externalBoundaries.join(sep)}`
          }
        ],
        structuredContent: { persona, overrides }
      };
    }
    case "radar_update_persona":
    case "radar_ui_save_persona": {
      const patch = {};
      if (Array.isArray(args.customGoals)) {
        patch.customGoals = args.customGoals.filter((g) => g && typeof g.title === "string" && g.title.trim()).map((g) => ({
          id: String(g.id || stableId("goal", g.title)),
          title: cleanText(String(g.title), 100),
          description: cleanText(String(g.description ?? ""), 180)
        }));
      }
      if (Array.isArray(args.antiGoals)) patch.antiGoals = args.antiGoals.map(String);
      if (Array.isArray(args.workingStyleNotes)) patch.workingStyleNotes = args.workingStyleNotes.map(String);
      if (Array.isArray(args.customBoundaries)) patch.customBoundaries = args.customBoundaries.map(String);
      const overrides = savePersonaOverrides(dataDir, patch);
      const persona = analyzeUserPersona(db, config, overrides, lang);
      const threads = computeThreads(db, { lang });
      proposeAutonomousMissions(db, persona, threads, lang);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `\u5DF2\u66F4\u65B0\u672C\u5730\u7528\u6237\u753B\u50CF\uFF0C\u5F53\u524D\u5171 ${persona.northStarGoals.length} \u4E2A\u5317\u6781\u661F\u76EE\u6807\u3002`,
              `Updated local persona (${persona.northStarGoals.length} North Star Goal(s)).`
            )
          }
        ],
        structuredContent: { ok: true, persona, snapshot }
      };
    }
    case "radar_ui_refresh_persona": {
      const overrides = loadPersonaOverrides(dataDir);
      const persona = analyzeUserPersona(db, config, overrides, lang);
      const threads = computeThreads(db, { lang });
      const proposed = args.proposeMissions !== false ? proposeAutonomousMissions(db, persona, threads, lang) : 0;
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      return {
        content: [
          {
            type: "text",
            text: t(lang, `\u5DF2\u91CD\u7ED8\u7528\u6237\u753B\u50CF\uFF0C\u65B0\u589E\u89C4\u5212\u4EFB\u52A1 ${proposed} \u9879\u3002`, `Persona refreshed; ${proposed} new aligned mission(s) proposed.`)
          }
        ],
        structuredContent: { ok: true, proposed, snapshot }
      };
    }
    case "radar_mission_propose": {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const title = sanitizeForStorage(cleanText(String(args.title ?? ""), 110));
      const didSummary = sanitizeForStorage(cleanText(String(args.didSummary ?? ""), 220));
      const stoppedAt = sanitizeForStorage(cleanText(String(args.stoppedAt ?? ""), 220));
      const cwd = String(args.cwd ?? "");
      const repo = String(args.repo ?? "");
      const url = String(args.url ?? "");
      const tier = ["P0", "P1", "P2"].includes(String(args.tier)) ? String(args.tier) : "P1";
      const anchorKey = String(args.anchorKey || (repo ? anchorForRepo(repo) : stableId("auto-mission", title)));
      const defaultTag = t(lang, "\u81EA\u4E3B\u89C4\u5212", "Autonomous");
      const sourceTags = Array.isArray(args.sourceTags) ? args.sourceTags.map(String).filter(Boolean) : [String(args.sourceTag || defaultTag)];
      const persona = analyzeUserPersona(db, config, loadPersonaOverrides(dataDir), lang);
      const align = scoreGoalAlignment(`${title} ${didSummary} ${stoppedAt}`, repo, cwd, persona, lang);
      const mission = {
        id: stableId("mission", anchorKey),
        anchorKey,
        title,
        tier,
        status: "proposed",
        origin: "auto_proposed",
        sourceTag: sourceTags[0] ?? defaultTag,
        sourceTags,
        didSummary,
        stoppedAt,
        alignedGoal: align.alignedGoal,
        alignmentScore: align.score,
        cwd,
        repo,
        url,
        externalAction: null,
        iterations: [],
        createdAt: nowIso,
        updatedAt: nowIso
      };
      db.upsertMission(mission);
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `\u5DF2\u521B\u5EFA\u81EA\u4E3B\u4EFB\u52A1\u5361\u7247 [${mission.tier}] ${mission.title}\uFF08missionId=${mission.id}\uFF0C\u76EE\u6807\u5BF9\u9F50\u5EA6 ${mission.alignmentScore}%\uFF09\u3002`,
              `Created autonomous mission card [${mission.tier}] ${mission.title} (missionId=${mission.id}, goal alignment ${mission.alignmentScore}%).`
            )
          }
        ],
        structuredContent: { mission }
      };
    }
    case "radar_mission_log_step": {
      const missionId = String(args.missionId ?? "").trim();
      const updated = db.appendMissionIteration(
        missionId,
        {
          hypothesis: sanitizeForStorage(
            cleanText(String(args.hypothesis ?? t(lang, "\u57FA\u4E8E\u4E0A\u4E00\u8F6E\u7ED3\u8BBA\u7EE7\u7EED\u9A8C\u8BC1", "Iterate on previous finding")), 160)
          ),
          action: sanitizeForStorage(cleanText(String(args.action ?? ""), 160)),
          finding: sanitizeForStorage(cleanText(String(args.finding ?? ""), 260)),
          decision: ["continue", "needs_human", "completed_silent"].includes(String(args.decision)) ? String(args.decision) : "continue"
        },
        {
          status: args.decision === "completed_silent" ? "completed_silent" : args.decision === "needs_human" ? "needs_human" : "running",
          didSummary: args.didSummary ? sanitizeForStorage(cleanText(String(args.didSummary), 220)) : void 0,
          stoppedAt: args.stoppedAt ? sanitizeForStorage(cleanText(String(args.stoppedAt), 220)) : void 0
        }
      );
      if (!updated) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, `\u672A\u627E\u5230\u4EFB\u52A1 ${missionId}`, `Mission not found: ${missionId}`) }]
        };
      }
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `\u5DF2\u8BB0\u5F55\u7B2C ${updated.iterations.length} \u8F6E\u81EA\u4E3B\u6392\u67E5\u7ED3\u8BBA\u5230\u5361\u7247\u300C${updated.title}\u300D\u3002`,
              `Logged round ${updated.iterations.length} onto mission "${updated.title}".`
            )
          }
        ],
        structuredContent: { mission: updated }
      };
    }
    case "radar_mission_finish": {
      const missionId = String(args.missionId ?? "").trim();
      const existing = db.getMission(missionId);
      if (!existing) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, `\u672A\u627E\u5230\u4EFB\u52A1 ${missionId}`, `Mission not found: ${missionId}`) }]
        };
      }
      const status = args.status === "completed_silent" ? "completed_silent" : "needs_human";
      const didSummary = sanitizeForStorage(cleanText(String(args.didSummary ?? existing.didSummary), 240));
      const stoppedAt = sanitizeForStorage(cleanText(String(args.stoppedAt ?? existing.stoppedAt), 240));
      const extRaw = args.externalAction;
      const externalAction = status === "needs_human" && extRaw && typeof extRaw === "object" ? {
        type: String(extRaw.type || "human_decision"),
        label: cleanText(String(extRaw.label || t(lang, "\u5F85\u4F60\u62CD\u677F", "Approval Required")), 60),
        preview: sanitizeForStorage(cleanText(String(extRaw.preview || stoppedAt), 220)),
        commandHint: extRaw.commandHint ? String(extRaw.commandHint) : void 0
      } : null;
      const updated = db.appendMissionIteration(
        missionId,
        {
          hypothesis: t(lang, "\u5224\u65AD\u5F53\u524D\u7ED3\u8BBA\u662F\u5426\u5DF2\u5B8C\u6574\u95ED\u73AF\u6216\u89E6\u53CA\u5BF9\u5916\u64CD\u4F5C\u8FB9\u754C", "Evaluate silent closure vs. external-action approval gate"),
          action: status === "completed_silent" ? t(lang, "\u672C\u5730\u81EA\u4E3B\u6536\u5C3E\u5E76\u9759\u9ED8\u5F52\u6863", "Resolved locally and archived silently") : t(lang, "\u505C\u9A7B\u4E8E\u5BF9\u5916\u8FB9\u754C\uFF0C\u6574\u7406\u6C47\u62A5\u5361\u7247\u4EA4\u7531\u4EBA\u7C7B\u786E\u8BA4", "Paused at external boundary for user approval"),
          finding: status === "completed_silent" ? didSummary : `${didSummary} | ${stoppedAt}`,
          decision: status
        },
        {
          status,
          tier: ["P0", "P1", "P2"].includes(String(args.tier)) ? String(args.tier) : status === "needs_human" ? "P0" : "P2",
          didSummary,
          stoppedAt,
          externalAction
        }
      );
      return {
        content: [
          {
            type: "text",
            text: status === "completed_silent" ? t(lang, `\u4EFB\u52A1\u300C${existing.title}\u300D\u5DF2\u5728\u672C\u5730\u5F7B\u5E95\u6536\u5C3E\u5E76\u9759\u9ED8\u5F52\u6863\u3002`, `Mission "${existing.title}" resolved locally and archived silently.`) : t(lang, `\u4EFB\u52A1\u300C${existing.title}\u300D\u5DF2\u63A8\u8FDB\u81F3\u5BF9\u5916\u786E\u8BA4\u8FB9\u754C\uFF0C\u66F4\u65B0\u4E3A\u300C\u9700\u62CD\u677F\u300D\u3002`, `Mission "${existing.title}" paused at external approval gate.`)
          }
        ],
        structuredContent: { mission: updated }
      };
    }
    case "radar_run_autonomous_loop":
    case "radar_ui_run_mission": {
      const mode = args.mode === "deep" ? "deep" : args.mode === "auto" ? "auto" : "local";
      let missionId = args.missionId ? String(args.missionId) : "";
      if (!missionId && args.anchorKey) {
        const ensured = ensureMissionForCard(String(args.anchorKey));
        if (ensured) missionId = ensured.id;
      }
      if ((mode === "deep" || mode === "auto") && missionId) {
        const launch = launchDeepAutonomousAgent(db, dataDir, config, missionId);
        if (launch.started || mode === "deep") {
          const snapshot2 = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
          return {
            content: [{ type: "text", text: launch.message }],
            structuredContent: { ok: launch.started, message: launch.message, snapshot: snapshot2 }
          };
        }
      }
      const { updatedMissions, roundsExecuted } = await runLocalAutonomousPass(db, missionId || void 0, lang);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      const message = roundsExecuted > 0 ? t(
        lang,
        `\u5DF2\u5B8C\u6210 ${roundsExecuted} \u8F6E\u672C\u5730\u81EA\u4E3B\u6392\u67E5\uFF0C\u66F4\u65B0\u4E86 ${updatedMissions.length} \u5F20\u5361\u7247\u8FDB\u5EA6\u3002`,
        `Completed ${roundsExecuted} local diagnostic round(s), updating ${updatedMissions.length} card(s).`
      ) : t(
        lang,
        "\u5F53\u524D\u65E0\u9700\u8981\u989D\u5916\u672C\u5730\u81EA\u68C0\u7684\u53D8\u66F4\uFF0C\u6240\u6709\u5361\u7247\u5747\u4E3A\u6700\u65B0\u7ED3\u8BBA\u3002",
        "All cards are up to date \u2014 no additional local diagnostic rounds needed."
      );
      return {
        content: [{ type: "text", text: message }],
        structuredContent: { ok: true, message, roundsExecuted, snapshot }
      };
    }
    case "radar_search_sessions":
    case "radar_ui_search": {
      const query = String(args.query ?? "").trim();
      const harness = String(args.harness ?? "all");
      const limit = typeof args.limit === "number" ? Math.max(1, Math.min(50, args.limit)) : 20;
      let hits = db.searchSessions(query, limit * 2);
      if (harness && harness !== "all") {
        hits = hits.filter((h) => h.session.harness === harness);
      }
      hits = hits.slice(0, limit);
      const summary = hits.length > 0 ? hits.map(
        (h) => `- [${h.session.harness}] ${h.session.title} (${formatRelativeLocale(h.session.updatedAt, lang)}) | id=${h.session.id}${h.session.cwd ? ` | cwd=${h.session.cwd}` : ""}
  ${t(lang, "\u7247\u6BB5", "Snippet")}: ${cleanText(h.snippet, 160)}`
      ).join("\n") : t(lang, `\u672A\u627E\u5230\u5339\u914D "${query}" \u7684\u8DE8 Agent \u4F1A\u8BDD\u3002`, `No cross-agent sessions matched "${query}".`);
      return {
        content: [{ type: "text", text: summary }],
        structuredContent: { query, harness, results: hits }
      };
    }
    case "radar_get_session":
    case "radar_ui_session_detail": {
      const sessionId = String(args.sessionId ?? "").trim();
      const detail = db.getSessionDetail(sessionId);
      if (!detail) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, `\u672A\u627E\u5230\u4F1A\u8BDD ${sessionId}`, `Session not found: ${sessionId}`) }]
        };
      }
      const maxTurns = typeof args.maxTurns === "number" ? Math.max(1, Math.min(48, args.maxTurns)) : 28;
      const turns = detail.turns.slice(-maxTurns);
      const transcript = turns.map((turn) => `### ${turn.role === "user" ? "User" : "Assistant"} (${turn.timestamp})
${turn.content}`).join("\n\n");
      return {
        content: [
          {
            type: "text",
            text: `[${detail.session.harness}] ${detail.session.title}
cwd: ${detail.session.cwd || "(unknown)"} | updated: ${detail.session.updatedAt}

${transcript}`
          }
        ],
        structuredContent: { session: detail.session, turns }
      };
    }
    case "radar_sync":
    case "radar_ui_sync": {
      const sources = Array.isArray(args.sources) ? args.sources : void 0;
      const report = await runFullSync(db, dataDir, config, sources);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, loadConfig(dataDir)));
      const text = t(
        lang,
        `\u540C\u6B65\u5B8C\u6210\uFF08${report.durationMs}ms\uFF09\uFF1A\u65B0\u7D22\u5F15\u4F1A\u8BDD ${report.sessionsIndexed} \u6761\uFF0C\u672C\u5730\u81EA\u4E3B\u81EA\u68C0 ${report.localRoundsExecuted} \u8F6E\uFF0C\u5361\u7247 ${snapshot.feedCards.length} \u5F20\uFF08\u9700\u62CD\u677F ${snapshot.counts.needsHuman}\uFF0C\u5DF2\u9759\u9ED8\u5B8C\u6210 ${snapshot.counts.completedSilent}\uFF09\u3002`,
        `Sync complete (${report.durationMs}ms): indexed ${report.sessionsIndexed} new session(s), ran ${report.localRoundsExecuted} local round(s), ${snapshot.feedCards.length} card(s) (${snapshot.counts.needsHuman} awaiting approval, ${snapshot.counts.completedSilent} auto-resolved).`
      );
      return {
        content: [{ type: "text", text }],
        structuredContent: { report, snapshot }
      };
    }
    case "radar_ingest_items": {
      const rawItems = Array.isArray(args.items) ? args.items : [];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const normalized = [];
      for (const item of rawItems) {
        if (!item || typeof item !== "object" || !item.title) continue;
        const eco = String(item.ecosystem || "google");
        const kind = String(item.kind || "note");
        const priority = ["P0", "P1", "P2"].includes(String(item.priority)) ? String(item.priority) : "P1";
        const title = sanitizeForStorage(cleanText(String(item.title), 120));
        const url = String(item.url ?? "");
        const repo = String(item.repo ?? "");
        const sourceRef = String(item.sourceRef || `${eco}:${title.slice(0, 32)}`);
        const anchorKey = (repo ? anchorForRepo(repo) : null) ?? extractFeishuDocAnchor(url) ?? extractGoogleDocAnchor(url) ?? stableId(`bridged-${eco}`, sourceRef || url || title);
        normalized.push({
          id: stableId(`ing-${eco}`, `${kind}:${url || sourceRef || title}`),
          ecosystem: eco,
          kind,
          priority,
          title,
          summary: sanitizeForStorage(cleanText(String(item.summary ?? ""), 240)),
          url,
          sourceRef,
          anchorKey,
          cwd: String(item.cwd ?? ""),
          repo,
          timestamp: String(item.timestamp || nowIso),
          dueAt: String(item.dueAt ?? ""),
          rawMeta: { bridged: true, ingestedAt: nowIso }
        });
      }
      if (normalized.length > 0) {
        db.upsertSignals(normalized);
        const byEco = /* @__PURE__ */ new Map();
        for (const n of normalized) byEco.set(n.ecosystem, (byEco.get(n.ecosystem) ?? 0) + 1);
        for (const [eco, count] of byEco.entries()) {
          const totalForEco = db.listSignals({ ecosystem: eco, includeDone: false }).length;
          db.upsertConnector({
            id: eco,
            label: ecoLabel(eco, lang),
            state: "connected",
            detail: t(
              lang,
              `\u5DF2\u901A\u8FC7\u672C\u5730\u63D2\u4EF6\u6865\u63A5\u6C47\u805A ${totalForEco} \u6761\u8BB0\u5F55\uFF08\u672C\u6B21\u66F4\u65B0 ${count} \u6761\uFF09`,
              `Bridged ${totalForEco} item(s) locally (${count} updated)`
            ),
            itemCount: totalForEco,
            lastSyncAt: nowIso,
            setupHint: t(lang, "\u5DF2\u901A\u8FC7 Antigravity \u5B98\u65B9\u63D2\u4EF6\u672C\u5730\u6865\u63A5", "Bridged locally via official Antigravity plugins")
          });
        }
      }
      const threads = computeThreads(db, { limit: 15, lang });
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `\u5DF2\u5C06 ${normalized.length} \u6761\u8BB0\u5F55\u5199\u5165\u672C\u5730 SQLite\uFF08\u96F6\u5916\u4F20\uFF09\u3002`,
              `Stored ${normalized.length} item(s) in local SQLite (zero external upload).`
            )
          }
        ],
        structuredContent: { ingested: normalized.length, activeThreads: threads.length }
      };
    }
    case "radar_push_feishu": {
      const explicitApproval = args.explicitUserApproval === true;
      const gate = assertOutboundAllowed(config, explicitApproval, t(lang, "\u5411\u98DE\u4E66\u53D1\u9001\u5361\u7247", "Send Feishu card"), lang);
      if (!gate.allowed) {
        return {
          isError: true,
          content: [{ type: "text", text: gate.reason }],
          structuredContent: { ok: false, blockedByPrivacyGate: true, error: gate.reason }
        };
      }
      const webhookUrl = String(args.webhookUrl || config.feishuWebhookUrl || "").trim();
      const snapshot = buildDashboardSnapshot(db, dataDir, config);
      let title = String(args.title || "").trim();
      let markdown = String(args.markdown || "").trim();
      let linkUrl = "";
      if (!markdown && args.anchorKey) {
        const card = snapshot.feedCards.find((c) => c.anchorKey === String(args.anchorKey));
        if (card) {
          title = title || `[${card.tier}] ${card.title}`;
          markdown = t(
            lang,
            `**\u505A\u4E86\u4EC0\u4E48**\uFF1A${card.didSummary}
**\u505C\u5728\u54EA\u91CC**\uFF1A${card.stoppedAt}
**\u6765\u6E90**\uFF1A${card.sourceTags.join(" \xB7 ")}`,
            `**Done**: ${card.didSummary}
**Paused At**: ${card.stoppedAt}
**Sources**: ${card.sourceTags.join(" \xB7 ")}`
          );
          linkUrl = card.url;
        }
      }
      if (!markdown) {
        title = title || t(
          lang,
          `Context Radar \u4E3B\u52A8\u7B80\u62A5\uFF08\u9700\u62CD\u677F: ${snapshot.counts.needsHuman}\uFF09`,
          `Context Radar Briefing (Approval needed: ${snapshot.counts.needsHuman})`
        );
        markdown = snapshot.feedCards.slice(0, 5).map(
          (c, i) => t(
            lang,
            `${i + 1}. **[${c.tier}] ${c.title}**
   \u505A\u4E86\u4EC0\u4E48\uFF1A${c.didSummary}
   \u505C\u5728\u54EA\u91CC\uFF1A${c.stoppedAt}`,
            `${i + 1}. **[${c.tier}] ${c.title}**
   Done: ${c.didSummary}
   Paused At: ${c.stoppedAt}`
          )
        ).join("\n\n") || t(lang, "\u5F53\u524D\u65E0\u7D27\u6025\u5F85\u5904\u7406\u4E8B\u9879\u3002", "No urgent items right now.");
      }
      const pushed = await pushFeishuWebhook(webhookUrl, title, markdown, linkUrl || void 0, lang);
      if (!pushed.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: `${t(lang, "\u98DE\u4E66\u63A8\u9001\u5931\u8D25", "Feishu push failed")}: ${pushed.error}` }],
          structuredContent: { ok: false, error: pushed.error }
        };
      }
      return {
        content: [
          {
            type: "text",
            text: t(lang, "\u5DF2\u6309\u4F60\u7684\u660E\u786E\u6279\u51C6\u5C06\u5361\u7247\u63A8\u9001\u81F3\u98DE\u4E66\u3002", "Card sent to Feishu per your explicit approval.")
          }
        ],
        structuredContent: { ok: true }
      };
    }
    case "radar_set_item_state":
    case "radar_ui_action": {
      const targetKey = String(args.targetKey ?? "").trim();
      const action = String(args.action ?? "").trim();
      if (!targetKey || !action) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, "\u7F3A\u5C11 targetKey \u6216 action", "Missing targetKey or action") }]
        };
      }
      applyItemAction(targetKey, action, typeof args.snoozeHours === "number" ? args.snoozeHours : 24);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      return {
        content: [{ type: "text", text: t(lang, `\u5DF2\u5BF9 ${targetKey} \u6267\u884C ${action}\u3002`, `Applied ${action} on ${targetKey}.`) }],
        structuredContent: { ok: true, snapshot }
      };
    }
    case "radar_ui_snapshot": {
      dispatchAutonomousWorkers(db, dataDir, config);
      const snapshot = buildDashboardSnapshot(
        db,
        dataDir,
        config,
        args.cwd ? String(args.cwd) : void 0,
        args.locale ? String(args.locale) : void 0
      );
      return {
        content: [{ type: "text", text: summarizeSnapshotForModel(snapshot, 5) }],
        structuredContent: slimSnapshotForTransport(snapshot)
      };
    }
    case "radar_ui_save_config": {
      const patch = {};
      if (Array.isArray(args.workspaceRoots)) patch.workspaceRoots = args.workspaceRoots.map(String);
      if (typeof args.strictPrivacyMode === "boolean") patch.strictPrivacyMode = args.strictPrivacyMode;
      if (typeof args.autonomousHeadlessEnabled === "boolean") {
        patch.autonomousHeadlessEnabled = args.autonomousHeadlessEnabled;
      }
      if (args.language === "auto" || args.language === "zh" || args.language === "en") {
        patch.language = args.language;
      }
      if (typeof args.googleClientId === "string") patch.googleClientId = args.googleClientId.trim();
      if (typeof args.googleClientSecret === "string" && args.googleClientSecret.trim()) {
        patch.googleClientSecret = args.googleClientSecret.trim();
      }
      if (typeof args.maxSessionAgeDays === "number" && args.maxSessionAgeDays >= 1) {
        patch.maxSessionAgeDays = Math.min(180, Math.round(args.maxSessionAgeDays));
      }
      const next = saveConfig(dataDir, patch);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, next));
      return {
        content: [{ type: "text", text: "Local configuration saved." }],
        structuredContent: { ok: true, snapshot }
      };
    }
    default:
      return { isError: true, content: [{ type: "text", text: `\u672A\u77E5\u5DE5\u5177: ${name}` }] };
  }
}
async function handleRequest(msg) {
  const id = msg.id;
  const method = String(msg.method ?? "");
  const params = msg.params && typeof msg.params === "object" ? msg.params : {};
  if (id === void 0 || id === null) return null;
  try {
    switch (method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : "2025-03-26",
            capabilities: { tools: {}, resources: {} },
            serverInfo: SERVER_INFO
          }
        };
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
      case "tools/call":
        return { jsonrpc: "2.0", id, result: await callTool(String(params.name ?? ""), params.arguments) };
      case "resources/list":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              {
                uri: DASHBOARD_URI,
                name: "Context Radar Side Pane",
                description: "Local-first proactive side pane with tiered cards, user persona, and autonomous loop",
                mimeType: MCP_APP_MIME,
                _meta: { ui: { prefersBorder: false } }
              }
            ]
          }
        };
      case "resources/read": {
        const uri = String(params.uri ?? "");
        if (uri !== DASHBOARD_URI) {
          return { jsonrpc: "2.0", id, error: { code: -32602, message: `Resource not found: ${uri}` } };
        }
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri: DASHBOARD_URI,
                mimeType: MCP_APP_MIME,
                text: loadDashboardHtml(),
                _meta: { ui: { prefersBorder: false } }
              }
            ]
          }
        };
      }
      default:
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
  } catch (err) {
    return { jsonrpc: "2.0", id, error: { code: -32603, message: String(err?.message ?? err) } };
  }
}
var buffer = Buffer.alloc(0);
var useContentLength = false;
function writeMessage(resp) {
  const payload = JSON.stringify(resp);
  if (useContentLength) {
    const byteLen = Buffer.byteLength(payload, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r
\r
${payload}`);
  } else {
    process.stdout.write(`${payload}
`);
  }
}
async function dispatchRaw(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  const resp = await handleRequest(msg);
  if (resp) writeMessage(resp);
}
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length > 0) {
    const probe = buffer.subarray(0, Math.min(64, buffer.length)).toString("utf8");
    if (/^Content-Length:/i.test(probe)) {
      useContentLength = true;
      const sepIdx = buffer.indexOf("\r\n\r\n");
      if (sepIdx === -1) return;
      const header = buffer.subarray(0, sepIdx).toString("utf8");
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      const len = m ? Number(m[1]) : 0;
      const bodyStart = sepIdx + 4;
      if (buffer.length < bodyStart + len) return;
      const body = buffer.subarray(bodyStart, bodyStart + len).toString("utf8");
      buffer = buffer.subarray(bodyStart + len);
      void dispatchRaw(body);
    } else {
      const nlIdx = buffer.indexOf("\n");
      if (nlIdx === -1) return;
      const line = buffer.subarray(0, nlIdx).toString("utf8");
      buffer = buffer.subarray(nlIdx + 1);
      void dispatchRaw(line);
    }
  }
});
process.stdin.on("end", () => {
  db.close();
  process.exit(0);
});
process.on("SIGINT", () => {
  db.close();
  process.exit(0);
});
var bootDispatchTimer = setTimeout(() => {
  try {
    dispatchAutonomousWorkers(db, dataDir, loadConfig(dataDir));
  } catch {
  }
}, 4e3);
bootDispatchTimer.unref();
var periodicDispatchTimer = setInterval(() => {
  try {
    dispatchAutonomousWorkers(db, dataDir, loadConfig(dataDir));
  } catch {
  }
}, 5 * 6e4);
periodicDispatchTimer.unref();
