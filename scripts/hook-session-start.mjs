// src/hooks/session-start.ts
import { existsSync as existsSync9, readFileSync as readFileSync5 } from "node:fs";
import path10 from "node:path";

// src/autonomy.ts
import { spawn } from "node:child_process";
import { existsSync as existsSync4 } from "node:fs";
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
function configPath(dataDir) {
  return path.join(dataDir, "config.json");
}
function personaOverridesPath(dataDir) {
  return path.join(dataDir, "persona-overrides.json");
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
function loadPersonaOverrides(dataDir) {
  const defaults = defaultPersonaOverrides();
  const file = personaOverridesPath(dataDir);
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

// src/privacy.ts
import path2 from "node:path";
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
function analyzeUserPersona(db, config, overrides, langOverride) {
  const lang = langOverride ?? resolveLocale(config.language);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sessions = db.listSessions({ limit: 150 });
  const signals = db.listSignals({ includeDone: false });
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
  db.savePersonaSnapshot(persona);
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
function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}
function reconcileStaleRunningMissions(db, lang = "zh") {
  const running = db.listMissions({ statuses: ["running"], limit: 30 });
  const now = Date.now();
  let recovered = 0;
  for (const m of running) {
    const pidRaw = db.getKv(`worker_pid:${m.id}`) ?? "";
    const pid = Number(pidRaw);
    const ageMin = (now - Date.parse(m.updatedAt)) / 6e4;
    const alive = pid > 0 && isProcessAlive(pid);
    const expired = !Number.isFinite(ageMin) || ageMin > 20 || !alive && ageMin > 0.25;
    if (!alive || expired) {
      db.setKv(`worker_pid:${m.id}`, "");
      db.upsertMission({
        ...m,
        status: "proposed",
        stoppedAt: t(
          lang,
          "\u4E0A\u4E00\u8F6E\u540E\u53F0\u6C99\u7BB1\u8FDB\u7A0B\u5DF2\u7ED3\u675F\u6216\u4E2D\u65AD\uFF0C\u5F85\u4E0B\u4E00\u8F6E\u81EA\u52A8\u7EED\u8DD1\uFF08\u6216\u70B9\u51FB\u300C\u81EA\u4E3B\u4FEE\u590D/\u63A8\u8FDB\u300D\u7ACB\u5373\u6267\u884C\uFF09",
          'Previous sandbox run ended/interrupted \u2014 queued to resume (or click "Fix / Run Locally")'
        ),
        updatedAt: new Date(now).toISOString()
      });
      recovered += 1;
    }
  }
  return recovered;
}
function tierRank(p) {
  return p === "P0" ? 3 : p === "P1" ? 2 : 1;
}
function buildFeedCards(db, threads, persona, lang = "zh") {
  reconcileStaleRunningMissions(db, lang);
  const states = db.getAllItemStates();
  const missions = db.listMissions({ limit: 80 });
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

// src/collectors/google.ts
import { existsSync as existsSync5, readFileSync as readFileSync3, writeFileSync as writeFileSync2 } from "node:fs";

// src/collectors/sessions.ts
import { existsSync as existsSync6, openSync, readFileSync as readFileSync4, readSync, readdirSync as readdirSync2, statSync as statSync2, closeSync } from "node:fs";
import os3 from "node:os";
import path6 from "node:path";
var MAX_BYTES_FULL_READ = 12 * 1024 * 1024;

// src/collectors/soulfish.ts
import { existsSync as existsSync7 } from "node:fs";
import os4 from "node:os";
import path7 from "node:path";
import { DatabaseSync } from "node:sqlite";

// src/collectors/workspace.ts
import { existsSync as existsSync8, readdirSync as readdirSync3 } from "node:fs";
import path8 from "node:path";

// src/collectors/index.ts
function priorityRank(p) {
  return p === "P0" ? 3 : p === "P1" ? 2 : 1;
}
function computeThreads(db, options = {}) {
  const lang = options.lang ?? "zh";
  const now = Date.now();
  const signals = db.listSignals({ includeDone: false });
  const sessions = db.listSessions({ limit: 120 });
  const states = db.getAllItemStates();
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

// src/db.ts
import { mkdirSync as mkdirSync2 } from "node:fs";
import path9 from "node:path";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
var RadarDB = class {
  db;
  dbPath;
  constructor(dataDir) {
    mkdirSync2(dataDir, { recursive: true });
    this.dbPath = path9.join(dataDir, "radar.db");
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

// src/hooks/session-start.ts
function readStdin() {
  try {
    return readFileSync5(0, "utf8");
  } catch {
    return "";
  }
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
  if (rootConvId && convId && rootConvId !== convId) {
    process.stdout.write("{}");
    return;
  }
  const dataDir = resolveDataDir();
  if (!existsSync9(path10.join(dataDir, "radar.db"))) {
    process.stdout.write("{}");
    return;
  }
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  const cwd = String(input.cwd ?? "") || (Array.isArray(input.workspacePaths) && input.workspacePaths.length > 0 ? String(input.workspacePaths[0]) : "");
  const db = new RadarDB(dataDir);
  try {
    const threads = computeThreads(db, { focusCwd: cwd, limit: 16, lang });
    const cachedPersona = db.getLatestPersonaSnapshot();
    const cacheAgeHours = cachedPersona ? (Date.now() - Date.parse(cachedPersona.generatedAt)) / 36e5 : Infinity;
    const cacheHasCjk = cachedPersona ? /[\u4e00-\u9fff]/.test(cachedPersona.summary) : false;
    const cacheMatchesLocale = cachedPersona && (lang === "zh" ? cacheHasCjk : !cacheHasCjk);
    const persona = cachedPersona && cacheAgeHours < 6 && cacheMatchesLocale ? cachedPersona : analyzeUserPersona(db, config, loadPersonaOverrides(dataDir), lang);
    const { activeCards } = buildFeedCards(db, threads, persona, lang);
    const now = Date.now();
    const normCwd = cwd ? normalizePath(cwd) : "";
    const workspaceCards = normCwd ? activeCards.filter((c) => c.cwd && normalizePath(c.cwd) === normCwd).slice(0, 2) : [];
    const needsHumanCards = activeCards.filter((c) => (c.stage === "needs_human" || c.pinned) && !workspaceCards.some((w) => w.id === c.id)).slice(0, Math.max(1, config.sessionStartMaxItems - workspaceCards.length));
    const upcomingSoon = db.listSignals({ includeDone: false }).filter((s) => s.kind === "calendar" && s.dueAt).filter((s) => {
      const hrs = (Date.parse(s.dueAt) - now) / 36e5;
      return hrs >= -0.25 && hrs <= 4;
    }).slice(0, 2);
    if (workspaceCards.length === 0 && needsHumanCards.length === 0 && upcomingSoon.length === 0) {
      process.stdout.write("{}");
      return;
    }
    const topGoals = persona.northStarGoals.slice(0, 2).map((g) => g.title).join(" / ");
    const lines = [
      t(
        lang,
        "[Context Radar \u672C\u5730\u4E3B\u52A8\u4E0A\u4E0B\u6587\uFF08\u4E25\u683C\u672C\u5730\u5B58\u50A8\uFF0C\u96F6\u7B2C\u4E09\u65B9\u4E0A\u4F20\uFF09]",
        "[Context Radar Local Proactive Context (strictly local SQLite, zero third-party upload)]"
      ),
      t(
        lang,
        "\u534F\u4F5C\u539F\u5219\uFF1A\u65E0\u5BF9\u5916\u5F71\u54CD\u7684\u672C\u5730\u6392\u67E5/\u9A8C\u8BC1\u7531\u4F60\u81EA\u884C\u95ED\u73AF\u5230\u5E95\uFF1B\u6D89\u53CA\u5BF9\u5916\u64CD\u4F5C\uFF08\u63D0\u4EA4 PR\u3001git push\u3001\u53D1\u98DE\u4E66/\u90AE\u4EF6\u3001\u53D1\u5E03\u4E0A\u4F20\u3001\u4E0B\u5355\uFF09\u5FC5\u987B\u505C\u5728\u6700\u540E\u4E00\u6B65\u8BF7\u7528\u6237\u62CD\u677F\u3002\u53EA\u5728\u4E0E\u5F53\u524D\u95EE\u9898\u76F8\u5173\u6216\u7D27\u6025\u65F6\u81EA\u7136\u63D0\u9192\u3002",
        "Operating rule: execute safe local investigations/verifications autonomously end-to-end; pause before any external side effect (PR submit/push, Feishu/email send, publish, order) for explicit user approval. Mention only when relevant or urgent."
      )
    ];
    if (topGoals) {
      lines.push(`${t(lang, "\u5F53\u524D\u5317\u6781\u661F\u76EE\u6807", "North Star Goals")}: ${topGoals}`);
    }
    if (upcomingSoon.length > 0) {
      lines.push(t(lang, "\u4E34\u8FD1\u65E5\u7A0B\uFF084\u5C0F\u65F6\u5185\uFF09\uFF1A", "Upcoming events (within 4h):"));
      for (const ev of upcomingSoon) {
        lines.push(`- [${ev.ecosystem}] ${ev.title} (${formatRelativeLocale(ev.dueAt, lang, now)})`);
      }
    }
    if (workspaceCards.length > 0) {
      lines.push(t(lang, "\u5F53\u524D\u5DE5\u4F5C\u533A\u5361\u7247\uFF1A", "Active workspace cards:"));
      for (const c of workspaceCards) {
        lines.push(
          t(
            lang,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | \u505A\u4E86\u4EC0\u4E48\uFF1A${c.didSummary} | \u505C\u5728\u54EA\u91CC\uFF1A${c.stoppedAt}`,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | Done: ${c.didSummary} | Paused At: ${c.stoppedAt}`
          )
        );
      }
    }
    if (needsHumanCards.length > 0) {
      lines.push(t(lang, "\u5F85\u62CD\u677F\u5361\u7247\uFF08P0/\u7F6E\u9876\uFF09\uFF1A", "Cards awaiting approval (P0/Pinned):"));
      for (const c of needsHumanCards) {
        lines.push(
          t(
            lang,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | \u505C\u5728\u54EA\u91CC\uFF1A${c.stoppedAt}`,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | Paused At: ${c.stoppedAt}`
          )
        );
      }
    }
    const safeMessage = sanitizeForStorage(lines.join("\n"));
    process.stdout.write(JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: safeMessage } }] }));
  } finally {
    db.close();
  }
}
try {
  main();
} catch {
  process.stdout.write("{}");
}
