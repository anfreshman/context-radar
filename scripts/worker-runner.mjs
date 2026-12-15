// src/worker-runner.ts
import { spawn as spawn2 } from "node:child_process";
import { existsSync as existsSync5, mkdirSync as mkdirSync3, writeFileSync as writeFileSync2 } from "node:fs";
import path7 from "node:path";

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

// src/privacy.ts
import path2 from "node:path";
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
import { existsSync as existsSync2 } from "node:fs";
import path3 from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
function cleanText(text, maxLen = 280) {
  const single = text.replace(/\s+/g, " ").trim();
  const chars = [...single];
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join("")}\u2026` : single;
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

// src/autonomy.ts
function stripMarkdownNoise(raw, maxLen = 120) {
  const cleaned = String(raw ?? "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<!--[\s\S]*$/g, " ").replace(/```[\s\S]*?```/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/(?:^|[\s「"'(])#{1,6}\s+/g, (m) => m.startsWith("#") ? " " : m[0]).replace(/[*_~`>|]/g, " ").replace(/^\s*[-+]\s+/gm, "").replace(/\s+/g, " ").trim();
  return cleanText(cleaned, maxLen);
}

// src/db.ts
import { mkdirSync as mkdirSync2 } from "node:fs";
import path6 from "node:path";
import { DatabaseSync } from "node:sqlite";
var RadarDB = class {
  db;
  dbPath;
  constructor(dataDir) {
    mkdirSync2(dataDir, { recursive: true });
    this.dbPath = path6.join(dataDir, "radar.db");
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

// src/worker-runner.ts
function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] ?? "" : "";
}
function buildWorkerSettingsFile(dataDir) {
  const file = path7.join(dataDir, "worker-permissions.json");
  const settings = {
    permissions: {
      allow: ["command(*)"],
      deny: [
        "command(git push)",
        "command(regex:.*\\bgit\\s+push\\b.*)",
        "command(gh pr edit)",
        "command(gh pr comment)",
        "command(gh pr merge)",
        "command(gh pr create)",
        "command(gh pr close)",
        "command(gh issue comment)",
        "command(gh issue create)",
        "command(gh issue close)",
        "command(gh release)",
        "command(regex:.*\\bgh\\s+(pr|issue)\\s+(edit|comment|merge|create|close|review)\\b.*)",
        "command(npm publish)",
        "command(twine upload)",
        "command(cargo publish)",
        "command(rm -rf)"
      ]
    }
  };
  writeFileSync2(file, JSON.stringify(settings, null, 2), "utf8");
  return file;
}
function parseWorkerResult(stdout) {
  const fenced = /```radar_result\s*([\s\S]*?)```/i.exec(stdout);
  const raw = fenced ? fenced[1].trim() : "";
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    const status = obj.status === "completed_silent" ? "completed_silent" : obj.status === "needs_human" ? "needs_human" : "proposed";
    const didSummary = typeof obj.didSummary === "string" ? obj.didSummary.trim() : "";
    const stoppedAt = typeof obj.stoppedAt === "string" ? obj.stoppedAt.trim() : "";
    if (!didSummary || !stoppedAt) return null;
    const tier = ["P0", "P1", "P2"].includes(String(obj.tier)) ? String(obj.tier) : void 0;
    const extRaw = obj.externalAction;
    let externalAction = null;
    if (status === "needs_human" && extRaw && typeof extRaw === "object") {
      externalAction = {
        type: String(extRaw.type || "human_decision"),
        label: cleanText(String(extRaw.label || "Approve External Action"), 60),
        preview: sanitizeForStorage(cleanText(String(extRaw.preview || stoppedAt), 240)),
        commandHint: extRaw.commandHint ? sanitizeForStorage(cleanText(String(extRaw.commandHint), 220)) : void 0
      };
    }
    return {
      status,
      didSummary: sanitizeForStorage(stripMarkdownNoise(didSummary, 160)),
      stoppedAt: sanitizeForStorage(stripMarkdownNoise(stoppedAt, 160)),
      tier,
      finding: typeof obj.finding === "string" ? sanitizeForStorage(stripMarkdownNoise(obj.finding, 260)) : void 0,
      externalAction
    };
  } catch {
    return null;
  }
}
function buildWorkerPrompt(mission, lang) {
  const isPrMission = Boolean(mission.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(mission.url));
  const playbook = isPrMission ? [
    `TASK EXECUTION PLAYBOOK (GitHub PR \u2014 DO THE REAL LOCAL WORK FIRST):`,
    `1. Run read-only \`gh pr view ${mission.url} --json title,body,state,mergeStateStatus,reviewDecision,headRefName,baseRefName,comments,reviews,statusCheckRollup\` and \`gh pr diff ${mission.url}\` (truncated if huge) to inspect the exact issue.`,
    `2. If the PR is already MERGED or CLOSED, finish with status="completed_silent".`,
    `3. If the reviewer asked to clean up / de-noise the PR description or reply to a comment, ACTUALLY read the diff & existing PR body, write a crisp, concise, human-written replacement PR description (zero LLM fluff!), save it cleanly into \`externalAction.preview\` (and provide the exact \`gh pr edit\` command in \`commandHint\`), and set status="needs_human".`,
    `4. If the PR has merge conflicts, failing CI, or requested code changes and the local checkout exists (${mission.cwd || "none"}), ACTUALLY fix the code / resolve conflicts locally and run local build/typecheck/tests across rounds until passing. Only after local tests pass, set status="needs_human" with the concrete diff summary & push command in \`externalAction\`.`,
    `5. If no local checkout exists for a code/conflict fix, inspect the diff & exact conflicting files via \`gh pr view\` / \`gh pr diff\`, diagnose the exact fix plan, and report concretely what was diagnosed and what local checkout is needed.`
  ] : [
    `TASK EXECUTION PLAYBOOK (Local Workspace / Feature Iteration \u2014 DO THE REAL LOCAL WORK):`,
    `1. Inspect ${mission.cwd || "(no cwd)"} via git status, git diff, package/project files, and tests.`,
    `2. Autonomously perform safe local improvements: fix failing tests/type errors, resolve bugs, refine code/docs, or advance the aligned North Star Goal locally.`,
    `3. Run typecheck / build / unit tests and iterate until local verification is clean.`,
    `4. If fully resolved locally with no external side effect required, set status="completed_silent". Otherwise, once verified locally and ready for git push / PR submission, set status="needs_human" with concrete preview.`
  ];
  return [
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
    ...playbook,
    ``,
    `STRICT RED LINES (ENFORCED BY SANDBOX & PERMISSIONS):`,
    `1. NEVER execute external side effects: NO \`git push\`, NO \`gh pr edit\` / \`gh pr comment\` / \`gh pr create\` / \`gh pr merge\`, NO sending Feishu/emails, NO publishing packages/artifacts.`,
    `2. NEVER read or leak .env, secrets, or private keys.`,
    ``,
    `MANDATORY FINAL OUTPUT FORMAT:`,
    `End your response with a single fenced JSON block labeled \`radar_result\` so Context Radar updates the side-pane card accurately:`,
    "```radar_result",
    `{`,
    `  "status": "needs_human" | "completed_silent" | "proposed",`,
    `  "tier": "P0" | "P1" | "P2",`,
    `  "didSummary": "Concrete summary of what you ACTUALLY fixed, drafted, or verified locally (<= 140 chars)",`,
    `  "stoppedAt": "Where it stopped now (<= 140 chars)",`,
    `  "finding": "Key concrete finding or drafted content summary (<= 240 chars)",`,
    `  "externalAction": null or { "type": "submit_pr" | "git_push" | "human_decision", "label": "Short label", "preview": "Actual drafted PR description / diff summary ready for 1-click approval", "commandHint": "Exact command" }`,
    `}`,
    "```"
  ].join("\n");
}
async function main() {
  const missionId = getArg("--mission-id").trim();
  const dataDir = resolveDataDir(getArg("--data-dir"));
  if (!missionId) process.exit(1);
  const db = new RadarDB(dataDir);
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  const pidKey = `worker_pid:${missionId}`;
  try {
    const mission = db.getMission(missionId);
    if (!mission) process.exit(0);
    const initialIterCount = mission.iterations.length;
    const startIso = (/* @__PURE__ */ new Date()).toISOString();
    db.setKv(pidKey, String(process.pid));
    db.upsertMission({
      ...mission,
      status: "running",
      stoppedAt: t(
        lang,
        "\u6B63\u5728\u672C\u5730\u6C99\u7BB1\u81EA\u4E3B\u6267\u884C\u6392\u67E5\u3001\u4FEE\u590D\u4E0E\u6D4B\u8BD5\u9A8C\u8BC1\u2026",
        "Autonomously diagnosing, fixing, and verifying in local sandbox\u2026"
      ),
      externalAction: null,
      updatedAt: startIso
    });
    const agy = resolveCommand("agy");
    if (!agy) {
      db.upsertMission({
        ...mission,
        status: "proposed",
        stoppedAt: t(lang, "\u672A\u68C0\u6D4B\u5230 agy CLI\uFF0C\u65E0\u6CD5\u542F\u52A8\u540E\u53F0\u6C99\u7BB1\u6267\u884C", "agy CLI not found on PATH"),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    }
    const logsDir = path7.join(dataDir, "logs");
    mkdirSync3(logsDir, { recursive: true });
    const safeFile = mission.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const agyLogFile = path7.join(logsDir, `${safeFile}.agy.log`);
    const outLogFile = path7.join(logsDir, `${safeFile}.out.log`);
    const settingsFile = buildWorkerSettingsFile(dataDir);
    const prompt = buildWorkerPrompt(mission, lang);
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
      "8m",
      "--settings",
      settingsFile,
      "--log-file",
      agyLogFile
    ];
    if (mission.cwd && existsSync5(mission.cwd)) {
      args.push("--add-dir", mission.cwd);
    }
    const result = await new Promise((resolve) => {
      const child = spawn2(agy.file, args, {
        cwd: mission.cwd && existsSync5(mission.cwd) ? mission.cwd : void 0,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: {
          ...process.env,
          CONTEXT_RADAR_DATA_DIR: dataDir,
          CONTEXT_RADAR_INSIDE_WORKER: "1"
        }
      });
      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (d) => {
        stdout += d.toString("utf8");
      });
      child.stderr?.on("data", (d) => {
        stderr += d.toString("utf8");
      });
      child.on("error", (err) => resolve({ code: 1, stdout, stderr: `${stderr}
${String(err)}` }));
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    });
    const combinedLog = sanitizeForStorage(
      `=== EXIT ${result.code} @ ${(/* @__PURE__ */ new Date()).toISOString()} ===
${result.stdout}
--- STDERR ---
${result.stderr}`
    );
    try {
      writeFileSync2(outLogFile, combinedLog.slice(-4e4), "utf8");
    } catch {
    }
    const latest = db.getMission(missionId);
    if (!latest || latest.status === "dismissed") return;
    if (latest.status !== "running" && latest.iterations.length > initialIterCount) return;
    const parsed = parseWorkerResult(result.stdout);
    if (parsed) {
      db.appendMissionIteration(
        missionId,
        {
          hypothesis: t(lang, "\u5728\u672C\u5730\u6C99\u7BB1\u81EA\u4E3B\u5B8C\u6210\u6392\u67E5\u3001\u4FEE\u590D/\u8349\u7A3F\u8D77\u8349\u4E0E\u9A8C\u8BC1", "Execute local investigation, fix/drafting, and verification in sandbox"),
          action: t(lang, "\u6C99\u7BB1\u81EA\u4E3B\u95ED\u73AF\u6267\u884C\u5B8C\u6210", "Completed sandboxed autonomous execution"),
          finding: parsed.finding || `${parsed.didSummary} | ${parsed.stoppedAt}`,
          decision: parsed.status === "completed_silent" ? "completed_silent" : parsed.status === "needs_human" ? "needs_human" : "continue"
        },
        {
          status: parsed.status,
          tier: parsed.tier ?? (parsed.status === "needs_human" ? "P0" : latest.tier),
          didSummary: parsed.didSummary,
          stoppedAt: parsed.stoppedAt,
          externalAction: parsed.status === "needs_human" ? parsed.externalAction ?? null : null
        }
      );
      return;
    }
    const cleanOut = sanitizeForStorage(stripMarkdownNoise(result.stdout || result.stderr, 220));
    const isDenied = /auto-denied|no output produced/i.test(result.stdout + result.stderr);
    db.appendMissionIteration(
      missionId,
      {
        hypothesis: t(lang, "\u5728\u672C\u5730\u6C99\u7BB1\u6267\u884C\u81EA\u4E3B\u4FEE\u590D\u4E0E\u9A8C\u8BC1", "Run local sandboxed autonomous fix & verification"),
        action: isDenied ? t(lang, "\u6C99\u7BB1\u6743\u9650\u62E6\u622A\uFF0C\u5F85\u8C03\u6574\u6216\u8F6C\u5BF9\u8BDD\u6267\u884C", "Sandbox permission blocked headless command") : t(lang, "\u6C99\u7BB1\u81EA\u4E3B\u6267\u884C\u7ED3\u675F", "Sandboxed autonomous execution finished"),
        finding: cleanOut || t(lang, `\u540E\u53F0\u6C99\u7BB1\u5DF2\u9000\u51FA\uFF08exit=${result.code ?? "unknown"}\uFF09`, `Sandbox exited (code=${result.code ?? "unknown"})`),
        decision: "continue"
      },
      {
        status: "proposed",
        didSummary: !isDenied && cleanOut.length > 20 ? cleanText(cleanOut, 130) : latest.didSummary,
        stoppedAt: isDenied ? t(lang, "\u540E\u53F0\u6C99\u7BB1\u90E8\u5206\u547D\u4EE4\u53D7\u6743\u9650\u7B56\u7565\u9650\u5236\uFF0C\u53EF\u70B9\u300C\u5BF9\u8BDD\u300D\u7531\u4E3B\u5BF9\u8BDD\u76F4\u63A5\u5B8C\u6210\u4FEE\u590D", 'Headless sandbox restricted a command \u2014 click "Chat" to complete in main session') : t(lang, "\u672C\u8F6E\u6C99\u7BB1\u5206\u6790\u5DF2\u5B8C\u6210\uFF0C\u53EF\u5C55\u5F00\u8F68\u8FF9\u67E5\u770B\u7ED3\u8BBA\u6216\u7EE7\u7EED\u4E0B\u4E00\u8F6E", "Sandbox round finished \u2014 expand trail for findings or run another round"),
        externalAction: null
      }
    );
  } finally {
    try {
      db.setKv(pidKey, "");
      db.close();
    } catch {
    }
  }
}
void main();
