import { existsSync, openSync, readFileSync, readSync, readdirSync, statSync, closeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RadarDB } from "../db.ts";
import { ecoLabel, resolveLocale, t, type Locale } from "../i18n.ts";
import { sanitizeForStorage } from "../privacy.ts";
import type { ConnectorHealth, RadarConfig, SessionHarness, SessionRecord, SessionTurn } from "../types.ts";
import { cleanText, extractGithubRepos, extractUrls, prettyPath } from "../utils.ts";

interface DiscoveredFile {
  harness: SessionHarness;
  filePath: string;
  size: number;
  mtimeMs: number;
}

const MAX_BYTES_FULL_READ = 12 * 1024 * 1024;
const MAX_TURNS_STORED = 48;
const MAX_TURN_LEN = 1800;

function readBoundedUtf8(filePath: string, size: number): string {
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
    return `${headText}\n${firstNewlineInTail >= 0 ? tailText.slice(firstNewlineInTail + 1) : tailText}`;
  } finally {
    closeSync(fd);
  }
}

function walkJsonl(dir: string, harness: SessionHarness, out: DiscoveredFile[], maxDepth = 5, depth = 0) {
  if (depth > maxDepth || !existsSync(dir)) return;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      walkJsonl(full, harness, out, maxDepth, depth + 1);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      try {
        const st = statSync(full);
        if (st.size > 0) {
          out.push({ harness, filePath: full, size: st.size, mtimeMs: st.mtimeMs });
        }
      } catch {
        // Ignore transient or unreadable files.
      }
    }
  }
}

function discoverAntigravityBrain(baseDir: string, harness: SessionHarness, out: DiscoveredFile[]) {
  if (!existsSync(baseDir)) return;
  let entries;
  try {
    entries = readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const compact = path.join(baseDir, entry.name, ".system_generated", "logs", "transcript.jsonl");
    if (!existsSync(compact)) continue;
    try {
      const st = statSync(compact);
      if (st.size > 0) {
        out.push({ harness, filePath: compact, size: st.size, mtimeMs: st.mtimeMs });
      }
    } catch {
      // Ignore unreadable files.
    }
  }
}

function discoverSessionFiles(maxAgeDays: number): DiscoveredFile[] {
  const home = os.homedir();
  const discovered: DiscoveredFile[] = [];

  discoverAntigravityBrain(path.join(home, ".gemini", "antigravity", "brain"), "antigravity", discovered);
  discoverAntigravityBrain(path.join(home, ".gemini", "antigravity-cli", "brain"), "antigravity-cli", discovered);
  walkJsonl(path.join(home, ".codex", "sessions"), "codex", discovered, 5);
  walkJsonl(path.join(home, ".claude", "projects"), "claude", discovered, 4);
  walkJsonl(path.join(home, ".clawdbot", "agents"), "openclaw", discovered, 4);

  const cutoffMs = Date.now() - Math.max(1, maxAgeDays) * 86_400_000;
  return discovered
    .filter((f) => f.mtimeMs >= cutoffMs)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, 320);
}

function stripNoiseWrappers(text: string): string {
  let out = text;
  const userReq = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(out);
  if (userReq?.[1]) {
    out = userReq[1];
  }
  out = out
    .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, " ")
    .replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, " ")
    .replace(/<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>/gi, " ")
    .replace(/<permissions instructions>[\s\S]*?<\/permissions instructions>/gi, " ")
    .replace(/<collaboration_mode>[\s\S]*?<\/collaboration_mode>/gi, " ")
    .replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, " ")
    .replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/gi, " ")
    .replace(/<command-name>[\s\S]*?<\/command-name>/gi, " ");
  return sanitizeForStorage(out.trim());
}

function inferWorkspaceCwd(text: string, workspaceRoots: string[]): string {
  const counts = new Map<string, number>();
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
  // Preserve real disk casing if present on Windows.
  if (process.platform === "win32") {
    for (const root of normalizedRoots) {
      if (best.startsWith(`${root.toLowerCase()}/`)) {
        const sub = best.slice(root.length + 1);
        const diskPath = path.join(root, sub);
        if (existsSync(diskPath)) return diskPath;
      }
    }
  }
  return best;
}

function extractTextBlocks(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const item of content) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (
      (rec.type === "text" || rec.type === "input_text" || rec.type === "output_text") &&
      typeof rec.text === "string"
    ) {
      parts.push(rec.text);
    }
  }
  return parts.join("\n");
}

function parseAntigravityTranscript(
  filePath: string,
  harness: SessionHarness,
  raw: string,
  size: number,
  mtimeMs: number,
  workspaceRoots: string[],
  cwdHint?: string,
): { record: SessionRecord; turns: SessionTurn[] } | null {
  const convId = path.basename(path.resolve(path.dirname(filePath), "../.."));
  const sessionId = `${harness}:${convId}`;
  const turns: SessionTurn[] = [];
  let startedAt = "";
  let updatedAt = "";
  const pathHints: string[] = [];
  const allTextParts: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec: Record<string, any>;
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
          content: cleanText(cleaned, MAX_TURN_LEN),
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
            content: cleanText(cleaned, MAX_TURN_LEN),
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
  const userTurns = turns.filter((t) => t.role === "user");
  const assistantTurns = turns.filter((t) => t.role === "assistant");
  const joinedText = `${allTextParts.join("\n")}\n${pathHints.join("\n")}`;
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
      fileMtimeMs: mtimeMs,
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t, idx) => ({ ...t, seq: idx + 1 })),
  };
}

function parseCodexTranscript(
  filePath: string,
  raw: string,
  size: number,
  mtimeMs: number,
  workspaceRoots: string[],
  cwdHint?: string,
): { record: SessionRecord; turns: SessionTurn[] } | null {
  let rawId = path.basename(filePath, ".jsonl");
  let cwd = cwdHint || "";
  let gitBranch = "";
  let startedAt = "";
  let updatedAt = "";
  const turns: SessionTurn[] = [];
  const allTextParts: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec: Record<string, any>;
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
        content: cleanText(text, MAX_TURN_LEN),
      });
      allTextParts.push(text);
    }
  }

  if (turns.length === 0) return null;
  const sessionId = `codex:${rawId}`;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t) => t.role === "user");
  const assistantTurns = turns.filter((t) => t.role === "assistant");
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
      fileMtimeMs: mtimeMs,
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t, idx) => ({ ...t, sessionId, seq: idx + 1 })),
  };
}

function parseClaudeTranscript(
  filePath: string,
  raw: string,
  size: number,
  mtimeMs: number,
  workspaceRoots: string[],
  cwdHint?: string,
): { record: SessionRecord; turns: SessionTurn[] } | null {
  let rawId = path.basename(filePath, ".jsonl");
  let customTitle = "";
  let cwd = cwdHint || "";
  let gitBranch = "";
  let startedAt = "";
  let updatedAt = "";
  const turns: SessionTurn[] = [];
  const allTextParts: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec: Record<string, any>;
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
        content: cleanText(text, MAX_TURN_LEN),
      });
      allTextParts.push(text);
    }
  }

  if (turns.length === 0) return null;
  const sessionId = `claude:${rawId}`;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t) => t.role === "user");
  const assistantTurns = turns.filter((t) => t.role === "assistant");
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
      fileMtimeMs: mtimeMs,
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t, idx) => ({ ...t, sessionId, seq: idx + 1 })),
  };
}

function parseOpenClawTranscript(
  filePath: string,
  raw: string,
  size: number,
  mtimeMs: number,
  workspaceRoots: string[],
  cwdHint?: string,
): { record: SessionRecord; turns: SessionTurn[] } | null {
  const rawId = path.basename(filePath, ".jsonl");
  const sessionId = `openclaw:${rawId}`;
  let startedAt = "";
  let updatedAt = "";
  const turns: SessionTurn[] = [];
  const allTextParts: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec: Record<string, any>;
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
        content: cleanText(text, MAX_TURN_LEN),
      });
      allTextParts.push(text);
    }
  }

  if (turns.length === 0) return null;
  const fallbackIso = new Date(mtimeMs).toISOString();
  const userTurns = turns.filter((t) => t.role === "user");
  const assistantTurns = turns.filter((t) => t.role === "assistant");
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
      fileMtimeMs: mtimeMs,
    },
    turns: turns.slice(-MAX_TURNS_STORED).map((t, idx) => ({ ...t, seq: idx + 1 })),
  };
}

export function parseSessionFile(
  filePath: string,
  harness: SessionHarness,
  workspaceRoots: string[],
  cwdHint?: string,
): { record: SessionRecord; turns: SessionTurn[] } | null {
  if (!existsSync(filePath)) return null;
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

export function indexSingleTranscript(
  db: RadarDB,
  filePath: string,
  harness: SessionHarness,
  workspaceRoots: string[],
  cwdHint?: string,
): SessionRecord | null {
  if (!existsSync(filePath)) return null;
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

export async function collectSessions(
  db: RadarDB,
  config: RadarConfig,
  langOverride?: Locale,
): Promise<{ health: ConnectorHealth; indexedCount: number }> {
  const lang = langOverride ?? resolveLocale(config.language);
  const nowIso = new Date().toISOString();
  const files = discoverSessionFiles(config.maxSessionAgeDays);
  let indexedCount = 0;

  for (const file of files) {
    const existing = db.getSessionFileState(file.filePath);
    if (existing && existing.fileSize === file.size && Math.abs(existing.fileMtimeMs - file.mtimeMs) < 1) {
      continue;
    }
    try {
      const parsed = parseSessionFile(file.filePath, file.harness, config.workspaceRoots);
      if (parsed) {
        db.upsertSession(parsed.record, parsed.turns);
        indexedCount += 1;
      }
    } catch {
      // Skip malformed individual transcript without blocking sync.
    }
  }

  const counts = db.countSessions();
  const byHarness = db.db
    .prepare("SELECT harness, COUNT(*) AS n FROM sessions GROUP BY harness ORDER BY n DESC")
    .all() as { harness: string; n: number }[];
  const breakdown = byHarness.map((r) => `${r.harness} ${r.n}`).join(" · ");

  const health: ConnectorHealth = {
    id: "sessions",
    label: ecoLabel("sessions", lang),
    state: counts.total > 0 ? "connected" : "partial",
    detail:
      counts.total > 0
        ? t(lang, `${breakdown}（近7天 ${counts.recent7d} 条）`, `${breakdown} (${counts.recent7d} in last 7d)`)
        : t(lang, "尚未扫描到近期会话日志", "No recent local session transcripts found yet"),
    itemCount: counts.total,
    lastSyncAt: nowIso,
    setupHint: t(
      lang,
      "自动读取 Antigravity / Antigravity CLI / Codex / Claude Code / OpenClaw 本地会话日志",
      "Auto-reads local Antigravity / AGY CLI / Codex / Claude Code / OpenClaw transcripts",
    ),
  };
  db.upsertConnector(health);
  return { health, indexedCount };
}
