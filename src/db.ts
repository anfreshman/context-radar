import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  ConnectorHealth,
  Ecosystem,
  MissionExternalAction,
  MissionIteration,
  MissionRecord,
  MissionStatus,
  Priority,
  SessionHarness,
  SessionRecord,
  SessionTurn,
  SignalItem,
  UserPersona,
} from "./types.ts";

export class RadarDB {
  readonly db: DatabaseSync;
  readonly dbPath: string;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.dbPath = path.join(dataDir, "radar.db");
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  private migrate() {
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

  getKv(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  setKv(key: string, value: string) {
    this.db
      .prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  getSessionFileState(filePath: string): { id: string; fileSize: number; fileMtimeMs: number } | null {
    const row = this.db
      .prepare("SELECT id, file_size, file_mtime_ms FROM sessions WHERE file_path = ?")
      .get(filePath) as { id: string; file_size: number; file_mtime_ms: number } | undefined;
    return row ? { id: row.id, fileSize: row.file_size, fileMtimeMs: row.file_mtime_ms } : null;
  }

  upsertSession(record: SessionRecord, turns: SessionTurn[]) {
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(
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
            file_mtime_ms = excluded.file_mtime_ms`,
        )
        .run(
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
          record.fileMtimeMs,
        );

      this.db.prepare("DELETE FROM session_turns WHERE session_id = ?").run(record.id);
      const insertTurn = this.db.prepare(
        "INSERT INTO session_turns (session_id, seq, role, timestamp, content) VALUES (?, ?, ?, ?, ?)",
      );
      for (const turn of turns) {
        insertTurn.run(record.id, turn.seq, turn.role, turn.timestamp, turn.content);
      }

      const ftsBody = turns.map((t) => t.content).join("\n").slice(0, 40_000);
      this.db.prepare("DELETE FROM sessions_fts WHERE session_id = ?").run(record.id);
      this.db
        .prepare("INSERT INTO sessions_fts (session_id, harness, title, cwd, body) VALUES (?, ?, ?, ?, ?)")
        .run(record.id, record.harness, record.title, record.cwd, ftsBody);

      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  listSessions(options: { limit?: number; harness?: string; cwd?: string } = {}): SessionRecord[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];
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
    const rows = this.db
      .prepare(`SELECT * FROM sessions ${where} ORDER BY updated_at DESC LIMIT ?`)
      .all(...params) as Record<string, any>[];
    return rows.map(mapSessionRow);
  }

  getSessionDetail(sessionId: string): { session: SessionRecord; turns: SessionTurn[] } | null {
    const row = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as
      | Record<string, any>
      | undefined;
    if (!row) return null;
    const turns = this.db
      .prepare("SELECT id, session_id, seq, role, timestamp, content FROM session_turns WHERE session_id = ? ORDER BY seq ASC")
      .all(sessionId) as Record<string, any>[];
    return {
      session: mapSessionRow(row),
      turns: turns.map((t) => ({
        id: Number(t.id),
        sessionId: String(t.session_id),
        seq: Number(t.seq),
        role: t.role as "user" | "assistant",
        timestamp: String(t.timestamp),
        content: String(t.content),
      })),
    };
  }

  searchSessions(query: string, limit = 25): { session: SessionRecord; snippet: string }[] {
    const trimmed = query.trim();
    if (!trimmed) {
      return this.listSessions({ limit }).map((session) => ({ session, snippet: session.lastUserPrompt }));
    }
    const tokens = trimmed
      .replace(/["'()*:^]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    if (!tokens.length) return [];
    const ftsQuery = tokens.map((t) => `"${t}"*`).join(" AND ");
    try {
      const hits = this.db
        .prepare(
          `SELECT s.*, snippet(sessions_fts, 4, '[', ']', '…', 20) AS hit_snippet
           FROM sessions_fts
           JOIN sessions s ON s.id = sessions_fts.session_id
           WHERE sessions_fts MATCH ?
           ORDER BY s.updated_at DESC
           LIMIT ?`,
        )
        .all(ftsQuery, limit) as Record<string, any>[];
      if (hits.length > 0) {
        return hits.map((r) => ({ session: mapSessionRow(r), snippet: String(r.hit_snippet ?? r.last_user_prompt) }));
      }
    } catch {
      // Fall back to LIKE search for CJK/punctuation queries.
    }
    const like = `%${trimmed}%`;
    const fallback = this.db
      .prepare(
        `SELECT * FROM sessions
         WHERE title LIKE ? OR last_user_prompt LIKE ? OR last_assistant_summary LIKE ? OR cwd LIKE ? OR repos_json LIKE ?
         ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(like, like, like, like, like, limit) as Record<string, any>[];
    return fallback.map((r) => ({ session: mapSessionRow(r), snippet: String(r.last_user_prompt) }));
  }

  replaceEcosystemSignals(ecosystem: Ecosystem, items: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[]) {
    const now = new Date().toISOString();
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM signals WHERE ecosystem = ?").run(ecosystem);
      const stmt = this.db.prepare(
        `INSERT INTO signals (
          id, ecosystem, kind, priority, title, summary, url, source_ref, anchor_key, cwd, repo, timestamp, due_at, raw_meta_json, seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          now,
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  upsertSignals(items: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[]) {
    const now = new Date().toISOString();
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
          seen_at = excluded.seen_at`,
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
          now,
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  listSignals(options: { ecosystem?: Ecosystem; includeDone?: boolean } = {}): SignalItem[] {
    const nowIso = new Date().toISOString();
    const where = options.ecosystem ? "WHERE s.ecosystem = ?" : "";
    const params = options.ecosystem ? [options.ecosystem] : [];
    const rows = this.db
      .prepare(
        `SELECT s.*, st.status AS st_status, st.pinned AS st_pinned, st.snoozed_until AS st_snoozed
         FROM signals s
         LEFT JOIN item_states st ON st.target_key = s.id
         ${where}
         ORDER BY s.timestamp DESC`,
      )
      .all(...params) as Record<string, any>[];

    const mapped = rows.map((r): SignalItem => {
      const rawStatus = (r.st_status ?? "active") as SignalItem["status"];
      const snoozedUntil = String(r.st_snoozed ?? "");
      const effectiveStatus =
        rawStatus === "snoozed" && snoozedUntil && snoozedUntil <= nowIso ? "active" : rawStatus;
      return {
        id: String(r.id),
        ecosystem: r.ecosystem as Ecosystem,
        kind: r.kind,
        priority: r.priority as Priority,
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
        rawMeta: safeJsonObj(r.raw_meta_json),
      };
    });

    if (options.includeDone) return mapped;
    return mapped.filter((m) => m.status === "active");
  }

  setItemState(
    targetKey: string,
    patch: { status?: "active" | "done" | "snoozed" | "dismissed"; pinned?: boolean; snoozedUntil?: string },
  ) {
    const existing = this.db.prepare("SELECT * FROM item_states WHERE target_key = ?").get(targetKey) as
      | Record<string, any>
      | undefined;
    const status = patch.status ?? (existing?.status as string) ?? "active";
    const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : Number(existing?.pinned ?? 0);
    const snoozedUntil = patch.snoozedUntil !== undefined ? patch.snoozedUntil : String(existing?.snoozed_until ?? "");
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO item_states (target_key, status, pinned, snoozed_until, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(target_key) DO UPDATE SET
           status = excluded.status,
           pinned = excluded.pinned,
           snoozed_until = excluded.snoozed_until,
           updated_at = excluded.updated_at`,
      )
      .run(targetKey, status, pinned, snoozedUntil, now);
  }

  getAllItemStates(): Map<string, { status: SignalItem["status"]; pinned: boolean; snoozedUntil: string }> {
    const nowIso = new Date().toISOString();
    const map = new Map<string, { status: SignalItem["status"]; pinned: boolean; snoozedUntil: string }>();
    const rows = this.db.prepare("SELECT * FROM item_states").all() as Record<string, any>[];
    for (const r of rows) {
      const snoozedUntil = String(r.snoozed_until ?? "");
      let status = String(r.status ?? "active") as SignalItem["status"];
      if (status === "snoozed" && snoozedUntil && snoozedUntil <= nowIso) status = "active";
      map.set(String(r.target_key), { status, pinned: Boolean(r.pinned), snoozedUntil });
    }
    return map;
  }

  upsertConnector(health: ConnectorHealth) {
    this.db
      .prepare(
        `INSERT INTO connectors (id, label, state, detail, item_count, last_sync_at, setup_hint)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           label = excluded.label,
           state = excluded.state,
           detail = excluded.detail,
           item_count = excluded.item_count,
           last_sync_at = excluded.last_sync_at,
           setup_hint = excluded.setup_hint`,
      )
      .run(health.id, health.label, health.state, health.detail, health.itemCount, health.lastSyncAt, health.setupHint);
  }

  listConnectors(): ConnectorHealth[] {
    const rows = this.db.prepare("SELECT * FROM connectors ORDER BY id ASC").all() as Record<string, any>[];
    return rows.map((r) => ({
      id: r.id as Ecosystem,
      label: String(r.label),
      state: r.state as ConnectorHealth["state"],
      detail: String(r.detail),
      itemCount: Number(r.item_count),
      lastSyncAt: String(r.last_sync_at),
      setupHint: String(r.setup_hint),
    }));
  }

  upsertMission(mission: MissionRecord) {
    this.db
      .prepare(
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
          updated_at = excluded.updated_at`,
      )
      .run(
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
        mission.updatedAt,
      );
  }

  getMission(id: string): MissionRecord | null {
    const row = this.db.prepare("SELECT * FROM missions WHERE id = ?").get(id) as Record<string, any> | undefined;
    return row ? mapMissionRow(row) : null;
  }

  getMissionByAnchor(anchorKey: string): MissionRecord | null {
    const row = this.db
      .prepare("SELECT * FROM missions WHERE anchor_key = ? ORDER BY updated_at DESC LIMIT 1")
      .get(anchorKey) as Record<string, any> | undefined;
    return row ? mapMissionRow(row) : null;
  }

  listMissions(options: { statuses?: MissionStatus[]; limit?: number } = {}): MissionRecord[] {
    let where = "";
    const params: (string | number)[] = [];
    if (options.statuses && options.statuses.length > 0) {
      where = `WHERE status IN (${options.statuses.map(() => "?").join(", ")})`;
      params.push(...options.statuses);
    }
    params.push(options.limit ?? 60);
    const rows = this.db
      .prepare(`SELECT * FROM missions ${where} ORDER BY updated_at DESC LIMIT ?`)
      .all(...params) as Record<string, any>[];
    return rows.map(mapMissionRow);
  }

  appendMissionIteration(
    missionId: string,
    iteration: Omit<MissionIteration, "round" | "timestamp">,
    updates: {
      didSummary?: string;
      stoppedAt?: string;
      status?: MissionStatus;
      tier?: Priority;
      externalAction?: MissionExternalAction | null;
    } = {},
  ): MissionRecord | null {
    const existing = this.getMission(missionId);
    if (!existing) return null;
    const now = new Date().toISOString();
    const nextRound = existing.iterations.length + 1;
    const iterations = [
      ...existing.iterations,
      {
        round: nextRound,
        timestamp: now,
        hypothesis: iteration.hypothesis,
        action: iteration.action,
        finding: iteration.finding,
        decision: iteration.decision,
      },
    ].slice(-20);

    const updated: MissionRecord = {
      ...existing,
      iterations,
      didSummary: updates.didSummary ?? existing.didSummary,
      stoppedAt: updates.stoppedAt !== undefined ? updates.stoppedAt : existing.stoppedAt,
      status: updates.status ?? existing.status,
      tier: updates.tier ?? existing.tier,
      externalAction: updates.externalAction !== undefined ? updates.externalAction : existing.externalAction,
      updatedAt: now,
    };
    this.upsertMission(updated);
    return updated;
  }

  savePersonaSnapshot(persona: UserPersona) {
    this.db
      .prepare("INSERT INTO persona_snapshots (generated_at, payload_json) VALUES (?, ?)")
      .run(persona.generatedAt, JSON.stringify(persona));
    // Retain latest 15 snapshots locally to keep DB compact.
    this.db.exec(
      "DELETE FROM persona_snapshots WHERE id NOT IN (SELECT id FROM persona_snapshots ORDER BY id DESC LIMIT 15)",
    );
  }

  getLatestPersonaSnapshot(): UserPersona | null {
    const row = this.db
      .prepare("SELECT payload_json FROM persona_snapshots ORDER BY id DESC LIMIT 1")
      .get() as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload_json) as UserPersona;
    } catch {
      return null;
    }
  }

  countSessions(): { total: number; recent7d: number } {
    const total = Number((this.db.prepare("SELECT COUNT(*) AS n FROM sessions").get() as { n: number }).n);
    const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const recent7d = Number(
      (this.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE updated_at >= ?").get(cutoff) as { n: number }).n,
    );
    return { total, recent7d };
  }
}

function safeJsonArray<T = string>(raw: unknown): T[] {
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function safeJsonObj(raw: unknown): Record<string, unknown> {
  try {
    const parsed = JSON.parse(String(raw ?? "{}"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function safeJsonNullable<T>(raw: unknown): T | null {
  try {
    const parsed = JSON.parse(String(raw ?? "null"));
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function mapSessionRow(row: Record<string, any>): SessionRecord {
  return {
    id: String(row.id),
    harness: row.harness as SessionHarness,
    filePath: String(row.file_path),
    title: String(row.title),
    cwd: String(row.cwd),
    gitBranch: String(row.git_branch),
    startedAt: String(row.started_at),
    updatedAt: String(row.updated_at),
    messageCount: Number(row.message_count),
    lastUserPrompt: String(row.last_user_prompt),
    lastAssistantSummary: String(row.last_assistant_summary),
    urls: safeJsonArray<string>(row.urls_json),
    repos: safeJsonArray<string>(row.repos_json),
    fileSize: Number(row.file_size),
    fileMtimeMs: Number(row.file_mtime_ms),
  };
}

function mapMissionRow(row: Record<string, any>): MissionRecord {
  return {
    id: String(row.id),
    anchorKey: String(row.anchor_key),
    title: String(row.title),
    tier: row.tier as Priority,
    status: row.status as MissionStatus,
    origin: row.origin as MissionRecord["origin"],
    sourceTag: String(row.source_tag),
    sourceTags: safeJsonArray<string>(row.source_tags_json),
    didSummary: String(row.did_summary),
    stoppedAt: String(row.stopped_at),
    alignedGoal: String(row.aligned_goal),
    alignmentScore: Number(row.alignment_score),
    cwd: String(row.cwd),
    repo: String(row.repo),
    url: String(row.url),
    externalAction: safeJsonNullable<MissionExternalAction>(row.external_action_json),
    iterations: safeJsonArray<MissionIteration>(row.iterations_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
