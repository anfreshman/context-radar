import type { RadarDB } from "../db.ts";
import { ecoLabel, t, type Locale } from "../i18n.ts";
import type { ConnectorHealth, Priority, SignalItem } from "../types.ts";
import { cleanText, extractFeishuDocAnchor, parseJsonSafe, resolveCommand, runCli, stableId } from "../utils.ts";

function extractArray(raw: unknown): Record<string, any>[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, any>;
  for (const key of ["items", "events", "tasks", "messages", "chats", "docs", "records", "list"]) {
    if (Array.isArray(obj[key])) return obj[key];
    if (obj.data && Array.isArray(obj.data[key])) return obj.data[key];
  }
  if (Array.isArray(obj.data)) return obj.data;
  return [];
}

function toIso(val: unknown, fallback: string): string {
  if (!val) return fallback;
  if (typeof val === "number") {
    const ms = val > 1e12 ? val : val * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : fallback;
  }
  if (typeof val === "string") {
    if (/^\d{10,13}$/.test(val.trim())) {
      const n = Number(val.trim());
      return new Date(n > 1e12 ? n : n * 1000).toISOString();
    }
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  if (typeof val === "object") {
    const o = val as Record<string, unknown>;
    return toIso(o.timestamp ?? o.date ?? o.iso ?? o.start_time, fallback);
  }
  return fallback;
}

export async function collectFeishu(
  db: RadarDB,
  lang: Locale = "zh",
): Promise<{ health: ConnectorHealth; signalCount: number }> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  if (!resolveCommand("lark-cli")) {
    const existing = db.listSignals({ ecosystem: "feishu", includeDone: false });
    const health: ConnectorHealth = {
      id: "feishu",
      label: ecoLabel("feishu", lang),
      state: existing.length > 0 ? "partial" : "unavailable",
      detail:
        existing.length > 0
          ? t(lang, `未检测到 lark-cli，保留已桥接 ${existing.length} 条记录`, `lark-cli not found; keeping ${existing.length} bridged item(s)`)
          : t(lang, "未检测到官方 lark-cli", "Official lark-cli not detected"),
      itemCount: existing.length,
      lastSyncAt: nowIso,
      setupHint: t(
        lang,
        "安装官方 @larksuite/cli (lark-cli) 并执行 lark-cli auth login",
        "Install `@larksuite/cli` (`lark-cli`) and run `lark-cli auth login`",
      ),
    };
    db.upsertConnector(health);
    return { health, signalCount: existing.length };
  }

  const statusRes = await runCli("lark-cli", ["auth", "status"], { timeoutMs: 8000 });
  const authJson = parseJsonSafe<Record<string, any>>(statusRes.stdout);
  const userAvailable = Boolean(authJson?.identities?.user?.available);
  const appId = String(authJson?.appId ?? "");
  const userName = String(authJson?.identities?.user?.userName ?? "");

  if (!userAvailable) {
    const existing = db.listSignals({ ecosystem: "feishu", includeDone: false });
    const detail = appId
      ? t(
          lang,
          `已配置飞书应用 ${appId}${userName ? `（${userName}）` : ""}，用户登录态待刷新`,
          `Feishu app ${appId}${userName ? ` (${userName})` : ""} configured; user session needs sign-in`,
        )
      : t(lang, "lark-cli 尚未完成用户登录授权", "lark-cli user sign-in not completed yet");
    const health: ConnectorHealth = {
      id: "feishu",
      label: ecoLabel("feishu", lang),
      state: "needs_auth",
      detail:
        existing.length > 0
          ? `${detail} · ${t(lang, `当前保留 ${existing.length} 条记录`, `${existing.length} cached item(s)`)}`
          : detail,
      itemCount: existing.length,
      lastSyncAt: nowIso,
      setupHint: t(
        lang,
        "在终端运行 lark-cli auth login 完成浏览器授权，即可自动拉取飞书日程、待办、收藏消息与云文档",
        "Run `lark-cli auth login` in terminal to sync Feishu calendar, tasks, flagged messages, and docs",
      ),
    };
    db.upsertConnector(health);
    return { health, signalCount: existing.length };
  }

  const endIso = new Date(now + 72 * 3_600_000).toISOString();
  const [agendaRes, tasksRes, flagsRes, chatsRes] = await Promise.all([
    runCli("lark-cli", ["calendar", "+agenda", "--as", "user", "--start", nowIso, "--end", endIso, "--format", "json"], {
      timeoutMs: 12_000,
    }),
    runCli("lark-cli", ["task", "+get-my-tasks", "--as", "user", "--complete=false", "--format", "json"], {
      timeoutMs: 12_000,
    }),
    runCli("lark-cli", ["im", "+flag-list", "--as", "user", "--format", "json"], { timeoutMs: 12_000 }),
    runCli(
      "lark-cli",
      ["im", "+chat-list", "--as", "user", "--types", "p2p,group", "--exclude-muted", "--format", "json"],
      { timeoutMs: 12_000 },
    ),
  ]);

  const signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];
  const stats = { calendar: 0, task: 0, message: 0 };

  if (agendaRes.ok) {
    const events = extractArray(parseJsonSafe(agendaRes.stdout));
    for (const ev of events.slice(0, 20)) {
      const startIso = toIso(ev.start_time ?? ev.startTime ?? ev.start, nowIso);
      const startsInHours = (Date.parse(startIso) - now) / 3_600_000;
      const priority: Priority = startsInHours <= 2 && startsInHours >= -0.5 ? "P0" : "P1";
      const title = cleanText(String(ev.summary ?? ev.title ?? "飞书日程"), 100);
      const url = String(ev.app_link ?? ev.url ?? ev.vchat?.meeting_url ?? "");
      const docAnchor = extractFeishuDocAnchor(url);
      stats.calendar += 1;
      signals.push({
        id: stableId("feishu-cal", String(ev.event_id ?? ev.id ?? `${title}:${startIso}`)),
        ecosystem: "feishu",
        kind: "calendar",
        priority,
        title,
        summary: cleanText(String(ev.description ?? ev.location?.name ?? "飞书日历日程"), 180),
        url,
        sourceRef: `feishu-calendar:${ev.event_id ?? stats.calendar}`,
        anchorKey: docAnchor ?? stableId("feishu-event", String(ev.event_id ?? title)),
        cwd: "",
        repo: "",
        timestamp: startIso,
        dueAt: startIso,
        rawMeta: { source: "lark-cli-calendar" },
      });
    }
  }

  if (tasksRes.ok) {
    const tasks = extractArray(parseJsonSafe(tasksRes.stdout));
    for (const task of tasks.slice(0, 25)) {
      const dueIso = task.due ? toIso(task.due, "") : "";
      const dueInHours = dueIso ? (Date.parse(dueIso) - now) / 3_600_000 : 999;
      const priority: Priority = dueIso && dueInHours <= 24 ? "P0" : "P1";
      const title = cleanText(String(task.summary ?? task.title ?? "飞书任务"), 100);
      const url = String(task.url ?? task.origin?.href?.url ?? "");
      stats.task += 1;
      signals.push({
        id: stableId("feishu-task", String(task.guid ?? task.id ?? title)),
        ecosystem: "feishu",
        kind: "task",
        priority,
        title,
        summary: cleanText(String(task.description ?? (dueIso ? `截止 ${dueIso.slice(0, 16).replace("T", " ")}` : "未完成飞书任务")), 180),
        url,
        sourceRef: `feishu-task:${task.guid ?? stats.task}`,
        anchorKey: extractFeishuDocAnchor(url) ?? stableId("feishu-task-anchor", String(task.guid ?? title)),
        cwd: "",
        repo: "",
        timestamp: toIso(task.updated_at ?? task.created_at, nowIso),
        dueAt: dueIso,
        rawMeta: { source: "lark-cli-task" },
      });
    }
  }

  if (flagsRes.ok) {
    const flags = extractArray(parseJsonSafe(flagsRes.stdout));
    for (const msg of flags.slice(0, 20)) {
      const body = cleanText(String(msg.content ?? msg.text ?? msg.summary ?? "飞书收藏/稍后处理消息"), 180);
      const url = String(msg.url ?? msg.link ?? "");
      stats.message += 1;
      signals.push({
        id: stableId("feishu-flag", String(msg.message_id ?? msg.id ?? body)),
        ecosystem: "feishu",
        kind: "message",
        priority: "P1",
        title: `[飞书标记] ${cleanText(body, 76)}`,
        summary: cleanText(String(msg.chat_name ?? msg.sender_name ?? body), 180),
        url,
        sourceRef: `feishu-im:${msg.message_id ?? stats.message}`,
        anchorKey: extractFeishuDocAnchor(url) ?? stableId("feishu-msg", String(msg.chat_id ?? msg.message_id ?? body)),
        cwd: "",
        repo: "",
        timestamp: toIso(msg.create_time ?? msg.timestamp, nowIso),
        dueAt: "",
        rawMeta: { source: "lark-cli-im-flag" },
      });
    }
  }

  if (chatsRes.ok) {
    const chats = extractArray(parseJsonSafe(chatsRes.stdout));
    for (const chat of chats.slice(0, 12)) {
      const unread = Number(chat.unread_count ?? chat.unread ?? 0);
      if (unread <= 0) continue;
      const name = cleanText(String(chat.name ?? chat.chat_name ?? "飞书会话"), 80);
      stats.message += 1;
      signals.push({
        id: stableId("feishu-chat", String(chat.chat_id ?? name)),
        ecosystem: "feishu",
        kind: "message",
        priority: unread >= 5 ? "P0" : "P1",
        title: `[飞书未读 ${unread}] ${name}`,
        summary: cleanText(String(chat.last_message ?? chat.description ?? "有未读群聊/私聊消息"), 160),
        url: String(chat.url ?? ""),
        sourceRef: `feishu-chat:${chat.chat_id ?? name}`,
        anchorKey: stableId("feishu-chat-anchor", String(chat.chat_id ?? name)),
        cwd: "",
        repo: "",
        timestamp: toIso(chat.update_time ?? chat.last_message_time, nowIso),
        dueAt: "",
        rawMeta: { source: "lark-cli-im-chat", unread },
      });
    }
  }

  // Merge fresh live signals with any recently manually-ingested Feishu doc signals (<48h).
  const bridgedDocs = db
    .listSignals({ ecosystem: "feishu", includeDone: true })
    .filter((s) => s.rawMeta?.bridged === true && now - Date.parse(s.timestamp) < 48 * 3_600_000)
    .map(({ status: _s, pinned: _p, snoozedUntil: _sn, ...rest }) => rest);

  db.replaceEcosystemSignals("feishu", [...signals, ...bridgedDocs]);

  const total = signals.length + bridgedDocs.length;
  const health: ConnectorHealth = {
    id: "feishu",
    label: ecoLabel("feishu", lang),
    state: "connected",
    detail: t(
      lang,
      `${userName || "已登录"} · 日程 ${stats.calendar} · 任务 ${stats.task} · 消息 ${stats.message}`,
      `${userName || "Signed in"} · Events ${stats.calendar} · Tasks ${stats.task} · Messages ${stats.message}`,
    ),
    itemCount: total,
    lastSyncAt: nowIso,
    setupHint: t(lang, "已通过官方 lark-cli (--as user) 实时连接", "Connected locally via official lark-cli (--as user)"),
  };
  db.upsertConnector(health);
  return { health, signalCount: total };
}

export async function pushFeishuWebhook(
  webhookUrl: string,
  title: string,
  markdownBody: string,
  linkUrl?: string,
  lang: Locale = "zh",
): Promise<{ ok: boolean; error?: string }> {
  const url = webhookUrl.trim();
  if (!url) {
    return {
      ok: false,
      error: t(lang, "未配置飞书 Webhook URL", "Feishu Webhook URL is not configured"),
    };
  }
  if (!/^https:\/\/open\.(feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\//i.test(url)) {
    return {
      ok: false,
      error: t(
        lang,
        "Webhook URL 格式应为 https://open.feishu.cn/open-apis/bot/v2/hook/...",
        "Webhook URL must match https://open.feishu.cn/open-apis/bot/v2/hook/...",
      ),
    };
  }

  const elements: Record<string, unknown>[] = [{ tag: "markdown", content: markdownBody }];
  if (linkUrl) {
    elements.push({
      tag: "markdown",
      content: `[${t(lang, "打开相关链接", "Open Link")}](${linkUrl})`,
    });
  }

  const payload = {
    msg_type: "interactive",
    card: {
      schema: "2.0",
      header: {
        template: "blue",
        title: { tag: "plain_text", content: title },
      },
      body: { elements },
    },
  };

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await resp.text();
    const json = parseJsonSafe<Record<string, any>>(text);
    if (!resp.ok || (json && typeof json.code === "number" && json.code !== 0)) {
      return { ok: false, error: json?.msg || `HTTP ${resp.status}: ${text.slice(0, 160)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}
