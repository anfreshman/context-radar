import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { googleTokenPath } from "../config.ts";
import type { RadarDB } from "../db.ts";
import { ecoLabel, resolveLocale, t, type Locale } from "../i18n.ts";
import type { ConnectorHealth, Priority, RadarConfig, SignalItem } from "../types.ts";
import { cleanText, extractGoogleDocAnchor, parseJsonSafe, resolveCommand, runCli, stableId } from "../utils.ts";

interface StoredGoogleTokens {
  access_token: string;
  refresh_token?: string;
  expires_at: number;
  email?: string;
  client_id?: string;
  client_secret?: string;
}

async function getValidGoogleToken(dataDir: string, config: RadarConfig): Promise<StoredGoogleTokens | null> {
  const file = googleTokenPath(dataDir);
  if (!existsSync(file)) return null;
  let tokens: StoredGoogleTokens;
  try {
    tokens = JSON.parse(readFileSync(file, "utf8")) as StoredGoogleTokens;
  } catch {
    return null;
  }

  const now = Date.now();
  if (tokens.access_token && tokens.expires_at > now + 60_000) {
    return tokens;
  }
  const clientId = tokens.client_id || config.googleClientId;
  const clientSecret = tokens.client_secret || config.googleClientSecret;
  if (!tokens.refresh_token || !clientId) return null;

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: clientId,
  });
  if (clientSecret) body.set("client_secret", clientSecret);

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!resp.ok) return null;
  const refreshed = (await resp.json()) as Record<string, any>;
  if (!refreshed.access_token) return null;

  const updated: StoredGoogleTokens = {
    ...tokens,
    access_token: String(refreshed.access_token),
    expires_at: now + Number(refreshed.expires_in ?? 3600) * 1000,
  };
  writeFileSync(file, JSON.stringify(updated, null, 2), { encoding: "utf8", mode: 0o600 });
  return updated;
}

async function fetchGoogleJson<T>(url: string, accessToken: string): Promise<T | null> {
  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

async function collectViaOAuth(
  tokens: StoredGoogleTokens,
  now: number,
  nowIso: string,
): Promise<{ signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[]; stats: Record<string, number> }> {
  const signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];
  const stats = { calendar: 0, email: 0, drive: 0, tasks: 0 };
  const token = tokens.access_token;

  const timeMin = encodeURIComponent(nowIso);
  const timeMax = encodeURIComponent(new Date(now + 72 * 3_600_000).toISOString());
  const driveCutoff = new Date(now - 7 * 86_400_000).toISOString();

  const [calData, gmailList, driveData, tasksData] = await Promise.all([
    fetchGoogleJson<{ items?: any[] }>(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=20&timeMin=${timeMin}&timeMax=${timeMax}`,
      token,
    ),
    fetchGoogleJson<{ messages?: { id: string }[] }>(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent("is:unread newer_than:7d")}&maxResults=12`,
      token,
    ),
    fetchGoogleJson<{ files?: any[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`trashed=false and modifiedTime > '${driveCutoff}'`)}&orderBy=modifiedTime desc&pageSize=12&fields=files(id,name,mimeType,modifiedTime,webViewLink,lastModifyingUser)`,
      token,
    ),
    fetchGoogleJson<{ items?: any[] }>(
      `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=20`,
      token,
    ),
  ]);

  for (const ev of calData?.items ?? []) {
    const startIso = String(ev.start?.dateTime ?? ev.start?.date ?? nowIso);
    const startsInHours = (Date.parse(startIso) - now) / 3_600_000;
    const priority: Priority = startsInHours <= 2 && startsInHours >= -0.5 ? "P0" : "P1";
    const title = cleanText(String(ev.summary ?? "Google Calendar 日程"), 100);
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
      rawMeta: { source: "google-oauth-calendar" },
    });
  }

  const msgIds = (gmailList?.messages ?? []).slice(0, 10).map((m) => m.id);
  const msgDetails = await Promise.all(
    msgIds.map((id) =>
      fetchGoogleJson<any>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token,
      ),
    ),
  );
  for (const msg of msgDetails) {
    if (!msg) continue;
    const headers: { name: string; value: string }[] = msg.payload?.headers ?? [];
    const getH = (name: string) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
    const subject = cleanText(getH("Subject") || "(无主题)", 100);
    const from = cleanText(getH("From"), 60);
    const internalMs = Number(msg.internalDate ?? now);
    const ts = Number.isFinite(internalMs) ? new Date(internalMs).toISOString() : nowIso;
    const labelIds: string[] = Array.isArray(msg.labelIds) ? msg.labelIds : [];
    const priority: Priority = labelIds.includes("IMPORTANT") || labelIds.includes("STARRED") ? "P0" : "P1";
    stats.email += 1;
    signals.push({
      id: stableId("gmail", String(msg.id)),
      ecosystem: "google",
      kind: "email",
      priority,
      title: subject,
      summary: `${from} · ${cleanText(String(msg.snippet ?? ""), 150)}`,
      url: `https://mail.google.com/mail/u/0/#inbox/${msg.id}`,
      sourceRef: `gmail:${msg.id}`,
      anchorKey: stableId("gmail-thread", String(msg.threadId ?? msg.id)),
      cwd: "",
      repo: "",
      timestamp: ts,
      dueAt: "",
      rawMeta: { source: "google-oauth-gmail", from, labelIds },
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
      title: cleanText(String(file.name ?? "Google Drive 文档"), 100),
      summary: `最近修改：${file.lastModifyingUser?.displayName ?? "协作文档"}`,
      url,
      sourceRef: `gdrive:${file.id}`,
      anchorKey: extractGoogleDocAnchor(url) ?? stableId("gdrive-file", String(file.id)),
      cwd: "",
      repo: "",
      timestamp: String(file.modifiedTime ?? nowIso),
      dueAt: "",
      rawMeta: { source: "google-oauth-drive", mimeType: file.mimeType ?? "" },
    });
  }

  for (const task of tasksData?.items ?? []) {
    const dueIso = String(task.due ?? "");
    const dueHours = dueIso ? (Date.parse(dueIso) - now) / 3_600_000 : 999;
    stats.tasks += 1;
    signals.push({
      id: stableId("gtask", String(task.id)),
      ecosystem: "google",
      kind: "task",
      priority: dueIso && dueHours <= 24 ? "P0" : "P1",
      title: cleanText(String(task.title ?? "Google Task"), 100),
      summary: cleanText(String(task.notes ?? (dueIso ? `截止 ${dueIso.slice(0, 10)}` : "Google Tasks 未完成")), 160),
      url: "https://tasks.google.com/",
      sourceRef: `gtask:${task.id}`,
      anchorKey: stableId("gtask-anchor", String(task.id)),
      cwd: "",
      repo: "",
      timestamp: String(task.updated ?? nowIso),
      dueAt: dueIso,
      rawMeta: { source: "google-oauth-tasks" },
    });
  }

  return { signals, stats };
}

async function tryCollectViaGws(
  now: number,
  nowIso: string,
): Promise<Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] | null> {
  if (!resolveCommand("gws")) return null;
  const check = await runCli("gws", ["auth", "status"], { timeoutMs: 7000 });
  if (!check.ok) return null;

  const endIso = new Date(now + 72 * 3_600_000).toISOString();
  const [calRes, driveRes] = await Promise.all([
    runCli(
      "gws",
      [
        "calendar",
        "events",
        "list",
        "--params",
        JSON.stringify({ calendarId: "primary", singleEvents: true, orderBy: "startTime", timeMin: nowIso, timeMax: endIso, maxResults: 15 }),
      ],
      { timeoutMs: 12_000 },
    ),
    runCli(
      "gws",
      ["drive", "files", "list", "--params", JSON.stringify({ pageSize: 10, orderBy: "modifiedTime desc" })],
      { timeoutMs: 12_000 },
    ),
  ]);

  const signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];
  if (calRes.ok) {
    const cal = parseJsonSafe<{ items?: any[] }>(calRes.stdout);
    for (const ev of cal?.items ?? []) {
      const startIso = String(ev.start?.dateTime ?? ev.start?.date ?? nowIso);
      const startsInHours = (Date.parse(startIso) - now) / 3_600_000;
      signals.push({
        id: stableId("gws-cal", String(ev.id ?? startIso)),
        ecosystem: "google",
        kind: "calendar",
        priority: startsInHours <= 2 ? "P0" : "P1",
        title: cleanText(String(ev.summary ?? "Google 日程"), 100),
        summary: cleanText(String(ev.description ?? "Google Calendar (gws)"), 160),
        url: String(ev.htmlLink ?? ""),
        sourceRef: `gws-cal:${ev.id ?? ""}`,
        anchorKey: stableId("gcal-event", String(ev.id ?? ev.summary ?? "")),
        cwd: "",
        repo: "",
        timestamp: startIso,
        dueAt: startIso,
        rawMeta: { source: "gws-calendar" },
      });
    }
  }
  if (driveRes.ok) {
    const drive = parseJsonSafe<{ files?: any[] }>(driveRes.stdout);
    for (const f of drive?.files ?? []) {
      signals.push({
        id: stableId("gws-drive", String(f.id ?? f.name)),
        ecosystem: "google",
        kind: "doc",
        priority: "P2",
        title: cleanText(String(f.name ?? "Google Drive 文件"), 100),
        summary: "Google Drive 最近变更 (gws)",
        url: String(f.webViewLink ?? ""),
        sourceRef: `gws-drive:${f.id ?? ""}`,
        anchorKey: extractGoogleDocAnchor(String(f.webViewLink ?? "")) ?? stableId("gdrive-file", String(f.id ?? "")),
        cwd: "",
        repo: "",
        timestamp: String(f.modifiedTime ?? nowIso),
        dueAt: "",
        rawMeta: { source: "gws-drive" },
      });
    }
  }
  return signals;
}

export async function collectGoogle(
  db: RadarDB,
  dataDir: string,
  config: RadarConfig,
  langOverride?: Locale,
): Promise<{ health: ConnectorHealth; signalCount: number }> {
  const lang = langOverride ?? resolveLocale(config.language);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const bridged = db
    .listSignals({ ecosystem: "google", includeDone: true })
    .filter((s) => s.rawMeta?.bridged === true && now - Date.parse(s.timestamp) < 72 * 3_600_000)
    .map(({ status: _s, pinned: _p, snoozedUntil: _sn, ...rest }) => rest);

  const tokens = await getValidGoogleToken(dataDir, config);
  if (tokens) {
    const { signals, stats } = await collectViaOAuth(tokens, now, nowIso);
    const merged = dedupeById([...signals, ...bridged]);
    db.replaceEcosystemSignals("google", merged);
    const health: ConnectorHealth = {
      id: "google",
      label: ecoLabel("google", lang),
      state: "connected",
      detail: t(
        lang,
        `${tokens.email || "OAuth 已连接"} · 日历 ${stats.calendar} · 邮件 ${stats.email} · Drive ${stats.drive} · 任务 ${stats.tasks}`,
        `${tokens.email || "OAuth connected"} · Events ${stats.calendar} · Mail ${stats.email} · Drive ${stats.drive} · Tasks ${stats.tasks}`,
      ),
      itemCount: merged.length,
      lastSyncAt: nowIso,
      setupHint: t(lang, "已通过本地 Google OAuth2 直连", "Connected locally via Google OAuth2"),
    };
    db.upsertConnector(health);
    return { health, signalCount: merged.length };
  }

  const gwsSignals = await tryCollectViaGws(now, nowIso);
  if (gwsSignals) {
    const merged = dedupeById([...gwsSignals, ...bridged]);
    db.replaceEcosystemSignals("google", merged);
    const health: ConnectorHealth = {
      id: "google",
      label: ecoLabel("google", lang),
      state: "connected",
      detail: t(lang, `已通过 gws CLI 同步 ${merged.length} 条记录`, `Synced ${merged.length} item(s) via gws CLI`),
      itemCount: merged.length,
      lastSyncAt: nowIso,
      setupHint: t(lang, "已通过 gws CLI 自动连接", "Connected automatically via gws CLI"),
    };
    db.upsertConnector(health);
    return { health, signalCount: merged.length };
  }

  const health: ConnectorHealth = {
    id: "google",
    label: ecoLabel("google", lang),
    state: bridged.length > 0 ? "partial" : "needs_auth",
    detail:
      bridged.length > 0
        ? t(lang, `已通过官方 Google 插件桥接 ${bridged.length} 条记录`, `Bridged ${bridged.length} item(s) via official Google Workspace plugins`)
        : t(
            lang,
            "支持 3 种接入：官方 Gmail/Calendar/Drive 插件桥接、本地 OAuth 直连、或 gws CLI",
            "Supports 3 paths: official Gmail/Calendar/Drive plugin bridge, local OAuth2, or gws CLI",
          ),
    itemCount: bridged.length,
    lastSyncAt: nowIso,
    setupHint: t(
      lang,
      "推荐：在插件市场启用官方 Gmail / Google Calendar / Google Drive 插件后运行 /radar-briefing；或在设置填入 Client ID 运行 scripts/google-login.mjs",
      "Recommended: enable official Gmail / Google Calendar / Drive plugins in Marketplace and run /radar-briefing; or set Client ID & run scripts/google-login.mjs",
    ),
  };
  db.upsertConnector(health);
  return { health, signalCount: bridged.length };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) map.set(item.id, item);
  return [...map.values()];
}
