import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import type { DashboardSnapshot, FeedCard, Locale, SessionRecord, SessionTurn } from "../src/types.ts";

type TabId = "feed" | "persona" | "memory";
type FeedFilter = "all" | "needs_human" | "autonomous" | "silent";

const HARNESS_LABELS: Record<string, string> = {
  antigravity: "Antigravity",
  "antigravity-cli": "AGY CLI",
  codex: "Codex",
  claude: "Claude",
  openclaw: "OpenClaw",
};

const COPY = {
  zh: {
    tabs: { feed: "动态", persona: "画像", memory: "记忆" },
    sync: "同步",
    syncing: "巡检中",
    langToggle: "EN",
    strictPrivacy: "严格本地隐私",
    localMode: "本地模式",
    whisper: (h: number, a: number, priv: string) => `${h} 待拍板 · ${a} 自主推进 · ${priv}`,
    filters: {
      all: (n: number) => `全部 ${n}`,
      needsHuman: (n: number) => `需拍板 ${n}`,
      autonomous: (n: number) => `自主推进 ${n}`,
      silent: (n: number) => `已静默完成 ${n}`,
    },
    emptySilent: "尚无静默自治收尾的历史任务。助手在本地彻底解决的问题会自动收纳在这里，不打扰你的主列表。",
    emptyFeed: "当前视图一片清爽，没有需要分心的事项。",
    loading: "正在加载本地上下文…",
    badges: {
      silent: "✓ 已自治完成",
      needsHuman: (tier: string) => `${tier} 需拍板`,
      autonomous: (tier: string) => `${tier} 推进中`,
      tracking: (tier: string) => `${tier} 追踪`,
    },
    didKey: "做了什么",
    stoppedKey: "停在哪里",
    gatePrefix: "对外边界把关",
    goalAlign: (score: number, goal: string) => `◎ 目标对齐 ${score}% · ${goal}`,
    actions: {
      approve: "确认并带入处理",
      localCheck: "本地排查",
      checking: "排查中…",
      autoAdvance: "自主推进",
      advancing: "推进中…",
      toChat: "带入对话",
      deepLoop: "深度自主闭环（本地沙箱）",
      snooze: "延后24h",
      collapse: "收起",
      collapseTrail: "收起轨迹",
      viewSilentTrail: "查看自治轨迹",
      trail: (n: number) => (n ? `轨迹(${n})` : "轨迹"),
      detail: "详情",
      pin: "置顶",
      unpin: "取消置顶",
      done: "✓",
    },
    noIters: "尚未运行多轮本地排查，点击下方「深度自主闭环」可让助手在本地沙箱自主思考、排查与验证。",
    round: (r: number, act: string) => `第 ${r} 轮 · ${act}`,
    persona: {
      badge: "本地画像引擎",
      updatedAt: (t: string) => `更新于 ${t}`,
      stats: ["本地仓库", "7天活跃", "跨端会话", "多Agent项目"],
      proposeBtn: "基于画像规划新任务",
      addGoalBtn: "+ 锁定目标",
      goalTitleLbl: "锁定北极星目标（防止自主规划偏离）",
      goalTitlePh: "例如：把个人助手打磨成极简高自主的本地工作台",
      goalDescLbl: "补充标准或偏好（可选）",
      goalDescPh: "例如：重视本地隐私、不自动对外发送、强调闭环质量",
      saveAlign: "保存并重新对齐",
      cancel: "取消",
      goalsSection: "北极星目标（防偏离锚点）",
      emptyGoals: "尚未提取到目标，点击「+ 锁定目标」手动添加。",
      basis: "依据",
      domainsSection: "工作区投入分布与技术栈",
      noDomains: "暂无工作区分布数据",
      driftSection: "防偏离洞察",
      driftTags: { aligned: "目标一致", stalled: "主线回落", emerging: "节奏提醒" },
      styleSection: "工作偏好与对外操作红线",
    },
    memory: {
      searchPh: "检索跨 Agent 记忆（关键字 / 仓库 / PR / 结论）…",
      allHarnesses: "全部",
      turns: (n: number) => `${n} 轮`,
      resume: "在当前对话续接",
      viewTurns: "查看轮次",
      hideTurns: "收起记录",
      reading: "读取中…",
      you: "你",
      emptySessions: "未找到匹配的跨端会话记录。",
      agendaSection: (n: number) => `日程与收件（${n}）`,
      privacySection: "本地隐私盾牌与数据源",
      configure: "配置",
      hideConfig: "收起设置",
      shieldBadge: "🛡 严格本地隐私保护已激活",
      telemetryZero: (n: number) => `外部上传端点：${n}`,
      shieldDesc:
        "所有会话索引、工作区画像与任务轨迹仅存于本机 SQLite，自动跳过 .env / secrets / *.key 并脱敏凭据；除你主动调用的 LLM 外不向任何第三方上传。",
      cfgPrivacyTitle: "严格本地隐私模式",
      cfgPrivacySub: "除本地对话 LLM 外，阻止一切自动外发与上传",
      cfgHeadlessTitle: "允许后台沙箱自主闭环",
      cfgHeadlessSub: "仅限本地只读排查、测试与试错，严禁对外操作",
      cfgLangLbl: "界面语言（Language）",
      cfgRootsLbl: "本地工作区扫描目录（每行一个）",
      cfgDaysLbl: "跨会话索引窗口（天）",
      cfgGoogleLbl: "Google OAuth Client ID（可选，后台只读拉取）",
      cfgGooglePh: "使用官方插件桥接则留空即可",
      saveCfg: "保存本地设置",
    },
    connState: {
      connected: "已连接",
      partial: "部分就绪",
      needs_auth: "待授权",
      unavailable: "未检测到",
      error: "异常",
    },
    toasts: {
      synced: (n: number) => `已更新画像与卡片（本地自检 ${n} 轮）`,
      syncDone: "同步完成",
      proposed: (n: number) => `画像已重绘，新增 ${n} 项对齐任务`,
      sent: "已发送到当前对话",
      copied: "已复制内容到剪贴板",
      goalAdded: "已锁定北极星目标并更新对齐度",
      goalRemoved: "已移除自定义目标并重绘画像",
      cfgSaved: "本地设置已保存",
      langSwitched: "已切换至中文",
      itemAction: { pin: "已置顶", unpin: "已取消置顶", snooze: "已延后 24 小时", done: "已归档完成", dismiss: "已隐藏" },
    },
  },
  en: {
    tabs: { feed: "Feed", persona: "Persona", memory: "Memory" },
    sync: "Sync",
    syncing: "Syncing",
    langToggle: "中",
    strictPrivacy: "Strict Local Privacy",
    localMode: "Local Mode",
    whisper: (h: number, a: number, priv: string) => `${h} awaiting approval · ${a} autonomous · ${priv}`,
    filters: {
      all: (n: number) => `All ${n}`,
      needsHuman: (n: number) => `Approval ${n}`,
      autonomous: (n: number) => `Autonomous ${n}`,
      silent: (n: number) => `Auto-Resolved ${n}`,
    },
    emptySilent: "No silently resolved missions yet. Local issues solved completely without needing you will be archived here.",
    emptyFeed: "All clear — nothing needs your attention in this view.",
    loading: "Loading local context…",
    badges: {
      silent: "✓ Auto-Resolved",
      needsHuman: (tier: string) => `${tier} Approval`,
      autonomous: (tier: string) => `${tier} Active`,
      tracking: (tier: string) => `${tier} Tracking`,
    },
    didKey: "Done",
    stoppedKey: "Paused At",
    gatePrefix: "External Action Gate",
    goalAlign: (score: number, goal: string) => `◎ Goal Alignment ${score}% · ${goal}`,
    actions: {
      approve: "Review & Approve",
      localCheck: "Inspect Locally",
      checking: "Inspecting…",
      autoAdvance: "Run Locally",
      advancing: "Running…",
      toChat: "Send to Chat",
      deepLoop: "Deep Autonomous Loop (Sandbox)",
      snooze: "Snooze 24h",
      collapse: "Hide",
      collapseTrail: "Hide Trail",
      viewSilentTrail: "View Trail",
      trail: (n: number) => (n ? `Trail (${n})` : "Trail"),
      detail: "Details",
      pin: "Pin",
      unpin: "Unpin",
      done: "✓",
    },
    noIters: 'No local investigation rounds recorded yet. Use "Deep Autonomous Loop" to iterate safely inside a local sandbox.',
    round: (r: number, act: string) => `Round ${r} · ${act}`,
    persona: {
      badge: "Local Persona Engine",
      updatedAt: (t: string) => `Updated ${t}`,
      stats: ["Repos", "Active 7d", "Sessions", "Multi-Agent"],
      proposeBtn: "Propose Aligned Missions",
      addGoalBtn: "+ Pin Goal",
      goalTitleLbl: "Pin a North Star Goal (keeps autonomous tasks aligned)",
      goalTitlePh: "e.g. Ship a calm, privacy-first local AI assistant",
      goalDescLbl: "Success criteria or guardrails (optional)",
      goalDescPh: "e.g. Zero external uploads, clean UX, full test coverage",
      saveAlign: "Save & Re-align",
      cancel: "Cancel",
      goalsSection: "North Star Goals",
      emptyGoals: 'No goals pinned yet. Click "+ Pin Goal" to anchor your direction.',
      basis: "Evidence",
      domainsSection: "Workspace Focus & Tech Stack",
      noDomains: "No workspace domain telemetry yet.",
      driftSection: "Alignment & Drift Insights",
      driftTags: { aligned: "Aligned", stalled: "Cooling Off", emerging: "Pacing Note" },
      styleSection: "Working Style & External Red Lines",
    },
    memory: {
      searchPh: "Search cross-agent memory (keywords, repo, PR, decisions)…",
      allHarnesses: "All",
      turns: (n: number) => `${n} turns`,
      resume: "Resume in Chat",
      viewTurns: "Inspect",
      hideTurns: "Hide",
      reading: "Loading…",
      you: "You",
      emptySessions: "No matching cross-agent sessions found.",
      agendaSection: (n: number) => `Agenda & Inbox (${n})`,
      privacySection: "Local Privacy Shield & Connectors",
      configure: "Settings",
      hideConfig: "Close",
      shieldBadge: "🛡 Strict Local Privacy Active",
      telemetryZero: (n: number) => `External upload endpoints: ${n}`,
      shieldDesc:
        "All session indexes, persona snapshots, and mission logs stay strictly in local SQLite. Automatically excludes .env / secrets / *.key and redacts tokens before storage. Nothing is uploaded outside your active LLM.",
      cfgPrivacyTitle: "Strict Local Privacy Mode",
      cfgPrivacySub: "Block all automatic external uploads and pushes",
      cfgHeadlessTitle: "Allow Sandboxed Autonomous Loops",
      cfgHeadlessSub: "Local read/test/iterate only — external mutations strictly forbidden",
      cfgLangLbl: "Interface Language",
      cfgRootsLbl: "Local Workspace Roots (one path per line)",
      cfgDaysLbl: "Session Index Window (days)",
      cfgGoogleLbl: "Google OAuth Client ID (optional headless read-only)",
      cfgGooglePh: "Leave blank if bridging via official Google plugins",
      saveCfg: "Save Settings",
    },
    connState: {
      connected: "Connected",
      partial: "Partial",
      needs_auth: "Needs Auth",
      unavailable: "Not Found",
      error: "Error",
    },
    toasts: {
      synced: (n: number) => `Synced & refreshed persona (${n} local rounds)`,
      syncDone: "Sync complete",
      proposed: (n: number) => `Persona refreshed · ${n} new aligned mission(s)`,
      sent: "Sent to active chat",
      copied: "Copied to clipboard",
      goalAdded: "North Star Goal pinned & alignment updated",
      goalRemoved: "Custom goal removed",
      cfgSaved: "Local settings saved",
      langSwitched: "Switched to English",
      itemAction: { pin: "Pinned", unpin: "Unpinned", snooze: "Snoozed for 24h", done: "Archived", dismiss: "Dismissed" },
    },
  },
} as const;

const state: {
  snapshot: DashboardSnapshot | null;
  locale: Locale;
  hostLocale: string;
  tab: TabId;
  feedFilter: FeedFilter;
  expandedCards: Set<string>;
  showAddGoal: boolean;
  showSettings: boolean;
  sessionQuery: string;
  sessionHarness: string;
  sessionHits: { session: SessionRecord; snippet: string }[] | null;
  expandedSession: { session: SessionRecord; turns: SessionTurn[] } | null;
  loadingSessionId: string | null;
  syncing: boolean;
  runningCardId: string | null;
  canMessage: boolean;
  canModelContext: boolean;
  canOpenLink: boolean;
} = {
  snapshot: null,
  locale: navigator.language?.toLowerCase().startsWith("zh") ? "zh" : "en",
  hostLocale: navigator.language || "en",
  tab: "feed",
  feedFilter: "all",
  expandedCards: new Set(),
  showAddGoal: false,
  showSettings: false,
  sessionQuery: "",
  sessionHarness: "all",
  sessionHits: null,
  expandedSession: null,
  loadingSessionId: null,
  syncing: false,
  runningCardId: null,
  canMessage: false,
  canModelContext: false,
  canOpenLink: false,
};

const app = new App({ name: "Context Radar", version: "2.1.0" }, {}, { autoResize: false });

const $whisper = document.getElementById("status-whisper")!;
const $content = document.getElementById("content")!;
const $btnSync = document.getElementById("btn-sync") as HTMLButtonElement;
const $btnLang = document.getElementById("btn-lang") as HTMLButtonElement;
const $toast = document.getElementById("toast")!;

function C() {
  return COPY[state.locale];
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
function showToast(msg: string) {
  $toast.textContent = msg;
  $toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $toast.classList.add("hidden"), 2800);
}

function esc(val: unknown): string {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function relTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.round((Date.now() - ts) / 60_000);
  const zh = state.locale === "zh";
  if (diffMin < 0) {
    const ahead = -diffMin;
    if (ahead < 60) return zh ? `${ahead}分钟后` : `in ${ahead}m`;
    if (ahead < 1440) return zh ? `${Math.round(ahead / 60)}小时后` : `in ${Math.round(ahead / 60)}h`;
    return zh ? `${Math.round(ahead / 1440)}天后` : `in ${Math.round(ahead / 1440)}d`;
  }
  if (diffMin < 2) return zh ? "刚刚" : "just now";
  if (diffMin < 60) return zh ? `${diffMin}分钟前` : `${diffMin}m ago`;
  if (diffMin < 1440) return zh ? `${Math.round(diffMin / 60)}小时前` : `${Math.round(diffMin / 60)}h ago`;
  return zh ? `${Math.round(diffMin / 1440)}天前` : `${Math.round(diffMin / 1440)}d ago`;
}

function applyHostTheme(ctx: any) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (typeof ctx.locale === "string" && ctx.locale) {
    state.hostLocale = ctx.locale;
    if (!state.snapshot || state.snapshot.config.language === "auto") {
      state.locale = ctx.locale.toLowerCase().startsWith("zh") ? "zh" : "en";
    }
  }
}

function ingestSnapshot(data: any) {
  if (!data) return;
  const snap = data.snapshot ?? data;
  if (!snap || !snap.counts) return;
  state.snapshot = snap as DashboardSnapshot;
  if (snap.config?.language === "zh" || snap.config?.language === "en") {
    state.locale = snap.config.language;
  } else if (snap.locale === "zh" || snap.locale === "en") {
    state.locale = snap.locale;
  }
  document.documentElement.lang = state.locale === "zh" ? "zh-CN" : "en";

  if (data.initialTab) {
    if (data.initialTab === "persona") state.tab = "persona";
    else if (data.initialTab === "sessions" || data.initialTab === "memory" || data.initialTab === "connectors") {
      state.tab = "memory";
    } else {
      state.tab = "feed";
    }
  }
  if (typeof data.initialQuery === "string" && data.initialQuery) {
    state.sessionQuery = data.initialQuery;
  }
  renderAll();
}

function setSyncing(active: boolean) {
  state.syncing = active;
  $btnSync.disabled = active;
  $btnSync.classList.toggle("spinning", active);
  const lbl = $btnSync.querySelector(".btn-label");
  if (lbl) lbl.textContent = active ? C().syncing : C().sync;
}

async function toggleLanguage() {
  const next: Locale = state.locale === "zh" ? "en" : "zh";
  state.locale = next;
  try {
    const res = await app.callServerTool({ name: "radar_ui_save_config", arguments: { language: next } });
    ingestSnapshot(res.structuredContent);
    showToast(C().toasts.langSwitched);
  } catch (err: any) {
    renderAll();
    showToast(String(err?.message ?? err));
  }
}

async function runSync() {
  if (state.syncing) return;
  setSyncing(true);
  try {
    const res = await app.callServerTool({ name: "radar_ui_sync", arguments: {} });
    ingestSnapshot(res.structuredContent);
    const rep = (res.structuredContent as any)?.report;
    showToast(rep ? C().toasts.synced(rep.localRoundsExecuted ?? 0) : C().toasts.syncDone);
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  } finally {
    setSyncing(false);
  }
}

async function runAutonomous(missionId: string | null, anchorKey: string, deep: boolean) {
  state.runningCardId = missionId || anchorKey;
  renderContent();
  try {
    const res = await app.callServerTool({
      name: "radar_ui_run_mission",
      arguments: { missionId: missionId ?? undefined, anchorKey, mode: deep ? "deep" : "local" },
    });
    const out = res.structuredContent as any;
    ingestSnapshot(out);
    showToast(out?.message || C().toasts.syncDone);
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  } finally {
    state.runningCardId = null;
    renderContent();
  }
}

async function refreshPersonaAndPropose() {
  setSyncing(true);
  try {
    const res = await app.callServerTool({ name: "radar_ui_refresh_persona", arguments: { proposeMissions: true } });
    ingestSnapshot(res.structuredContent);
    const out = res.structuredContent as any;
    showToast(C().toasts.proposed(out?.proposed ?? 0));
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  } finally {
    setSyncing(false);
  }
}

async function sendToChat(prompt: string) {
  if (!state.canMessage) {
    try {
      await navigator.clipboard.writeText(prompt);
      showToast(C().toasts.copied);
    } catch {
      showToast("Host does not support direct chat messages");
    }
    return;
  }
  try {
    await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
    showToast(C().toasts.sent);
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  }
}

async function openExternal(url: string) {
  if (!url) return;
  if (/^https?:\/\//i.test(url) && state.canOpenLink) {
    try {
      await app.openLink({ url });
      return;
    } catch {
      // Fallback below.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast(C().toasts.copied);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

async function runItemAction(targetKey: string, action: string) {
  try {
    const res = await app.callServerTool({
      name: "radar_ui_action",
      arguments: { targetKey, action, snoozeHours: 24 },
    });
    ingestSnapshot(res.structuredContent);
    const map = C().toasts.itemAction as Record<string, string>;
    showToast(map[action] ?? "OK");
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  }
}

async function runSessionSearch() {
  try {
    const res = await app.callServerTool({
      name: "radar_ui_search",
      arguments: { query: state.sessionQuery, harness: state.sessionHarness, limit: 25 },
    });
    const out = res.structuredContent as any;
    state.sessionHits = Array.isArray(out?.results) ? out.results : [];
    renderContent();
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  }
}

async function toggleSessionDetail(sessionId: string) {
  if (state.expandedSession?.session.id === sessionId) {
    state.expandedSession = null;
    renderContent();
    return;
  }
  state.loadingSessionId = sessionId;
  renderContent();
  try {
    const res = await app.callServerTool({ name: "radar_ui_session_detail", arguments: { sessionId } });
    const out = res.structuredContent as any;
    if (out?.session) {
      state.expandedSession = { session: out.session, turns: out.turns ?? [] };
    }
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  } finally {
    state.loadingSessionId = null;
    renderContent();
  }
}

function renderAll() {
  const c = C();
  const snap = state.snapshot;
  $btnLang.textContent = c.langToggle;
  const syncLbl = $btnSync.querySelector(".btn-label");
  if (syncLbl) syncLbl.textContent = state.syncing ? c.syncing : c.sync;

  for (const btn of document.querySelectorAll<HTMLButtonElement>(".seg-btn")) {
    const tabKey = btn.dataset.tab as TabId;
    btn.textContent = c.tabs[tabKey];
    const active = tabKey === state.tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  }

  if (!snap) return;
  const privLabel = snap.privacy?.strictPrivacyMode ? c.strictPrivacy : c.localMode;
  $whisper.textContent = c.whisper(snap.counts.needsHuman, snap.counts.autonomousActive, privLabel);

  renderContent();
}

function renderContent() {
  if (!state.snapshot) {
    $content.innerHTML = `<div class="empty-state">${esc(C().loading)}</div>`;
    return;
  }
  if (state.tab === "feed") renderFeedTab(state.snapshot);
  else if (state.tab === "persona") renderPersonaTab(state.snapshot);
  else renderMemoryTab(state.snapshot);
}

function renderFeedTab(snap: DashboardSnapshot) {
  const c = C();
  const filters: { id: FeedFilter; label: string }[] = [
    { id: "all", label: c.filters.all(snap.feedCards.length) },
    { id: "needs_human", label: c.filters.needsHuman(snap.counts.needsHuman) },
    { id: "autonomous", label: c.filters.autonomous(snap.counts.autonomousActive) },
    { id: "silent", label: c.filters.silent(snap.counts.completedSilent) },
  ];

  const filterBar = `<div class="filter-row">${filters
    .map(
      (f) =>
        `<button class="pill-filter ${state.feedFilter === f.id ? "active" : ""}" data-filter="${f.id}">${esc(f.label)}</button>`,
    )
    .join("")}</div>`;

  let cards: FeedCard[] = [];
  if (state.feedFilter === "silent") cards = snap.silentCompleted;
  else if (state.feedFilter === "needs_human") cards = snap.feedCards.filter((x) => x.stage === "needs_human");
  else if (state.feedFilter === "autonomous") cards = snap.feedCards.filter((x) => x.stage === "autonomous");
  else cards = snap.feedCards;

  if (cards.length === 0) {
    const msg = state.feedFilter === "silent" ? c.emptySilent : c.emptyFeed;
    $content.innerHTML = `${filterBar}<div class="empty-state">${esc(msg)}</div>`;
    return;
  }

  $content.innerHTML = `${filterBar}<div class="stack">${cards.map(renderCard).join("")}</div>`;
}

function renderCard(card: FeedCard): string {
  const c = C();
  const isSilent = card.stage === "completed_silent";
  const isHuman = card.stage === "needs_human";
  const tierCls = isSilent ? "tier-silent" : card.tier === "P0" ? "tier-p0" : card.tier === "P1" ? "tier-p1" : "tier-p2";
  const badgeCls = isSilent ? "tag-ok" : card.tier === "P0" ? "tag-p0" : card.tier === "P1" ? "tag-p1" : "tag-p2";
  const badgeLabel = isSilent
    ? c.badges.silent
    : isHuman
      ? c.badges.needsHuman(card.tier)
      : card.stage === "autonomous"
        ? c.badges.autonomous(card.tier)
        : c.badges.tracking(card.tier);

  const sourceTagsHtml = card.sourceTags
    .slice(0, 3)
    .map((s) => `<span class="tag tag-source">${esc(s)}</span>`)
    .join("");

  const expanded = state.expandedCards.has(card.id);
  const isBusy = state.runningCardId === (card.missionId || card.anchorKey);
  const hasDrawerContent = card.iterations.length > 0 || card.evidence.length > 0;

  let drawerHtml = "";
  if (expanded) {
    const iterHtml =
      card.iterations.length > 0
        ? card.iterations
            .slice(-5)
            .map(
              (it) => `
              <div class="iter-item">
                <div class="iter-head">
                  <strong>${esc(c.round(it.round, it.action))}</strong>
                  <span>${esc(relTime(it.timestamp))}</span>
                </div>
                <div>${esc(it.finding)}</div>
              </div>
            `,
            )
            .join("")
        : `<div class="whisper" style="white-space:normal">${esc(c.noIters)}</div>`;

    const evHtml =
      card.evidence.length > 0
        ? `<div class="evidence-pills">${card.evidence
            .slice(0, 4)
            .map((e) => `<button class="ev-link" data-open-url="${esc(e.url)}">${esc(e.label)}</button>`)
            .join("")}</div>`
        : "";

    const deepBtn = !isSilent
      ? `<div class="action-group">
           <button class="btn" data-deep-run="${esc(card.missionId || "")}" data-anchor="${esc(card.anchorKey)}" ${isBusy ? "disabled" : ""}>${esc(c.actions.deepLoop)}</button>
           <button class="btn btn-quiet" data-item-action="snooze" data-key="${esc(card.anchorKey)}">${esc(c.actions.snooze)}</button>
         </div>`
      : "";

    drawerHtml = `<div class="drawer">${iterHtml}${evHtml}${deepBtn}</div>`;
  }

  return `
    <article class="card ${tierCls}">
      <div class="card-top">
        <div class="tag-row">
          <span class="tag ${badgeCls}">${esc(badgeLabel)}</span>
          ${sourceTagsHtml}
        </div>
        <span class="time-label">${esc(relTime(card.updatedAt))}</span>
      </div>

      <h2 class="card-title">${card.pinned ? "📌 " : ""}${esc(card.title)}</h2>

      <div class="kv-block">
        <div class="kv-row">
          <span class="kv-key">${esc(c.didKey)}</span>
          <span class="kv-val">${esc(card.didSummary)}</span>
        </div>
        <div class="kv-row stopped ${isHuman ? "urgent" : ""}">
          <span class="kv-key">${esc(c.stoppedKey)}</span>
          <span class="kv-val">${esc(card.stoppedAt)}</span>
        </div>
      </div>

      ${
        card.externalAction && !isSilent
          ? `<div class="gate-banner"><strong>${esc(c.gatePrefix)} · ${esc(card.externalAction.label)}: </strong>${esc(card.externalAction.preview)}</div>`
          : ""
      }

      ${
        card.alignedGoal && card.alignmentScore >= 65
          ? `<div class="goal-whisper" title="${esc(card.alignedGoal)}">${esc(c.goalAlign(card.alignmentScore, card.alignedGoal))}</div>`
          : ""
      }

      <div class="card-footer">
        <div class="action-group">
          ${
            isSilent
              ? `<button class="btn btn-quiet" data-toggle-card="${esc(card.id)}">${esc(expanded ? c.actions.collapseTrail : c.actions.viewSilentTrail)}</button>`
              : card.externalAction
                ? `
                  <button class="btn btn-primary" data-approve-card="${esc(card.id)}">${esc(c.actions.approve)}</button>
                  <button class="btn" data-local-run="${esc(card.missionId || "")}" data-anchor="${esc(card.anchorKey)}" ${isBusy ? "disabled" : ""}>${esc(isBusy ? c.actions.checking : c.actions.localCheck)}</button>
                `
                : `
                  <button class="btn btn-primary" data-local-run="${esc(card.missionId || "")}" data-anchor="${esc(card.anchorKey)}" ${isBusy ? "disabled" : ""}>${esc(isBusy ? c.actions.advancing : c.actions.autoAdvance)}</button>
                  <button class="btn" data-chat-card="${esc(card.id)}">${esc(c.actions.toChat)}</button>
                `
          }
        </div>
        <div class="action-group">
          ${
            !isSilent
              ? `<button class="btn btn-quiet" data-toggle-card="${esc(card.id)}">${esc(expanded ? c.actions.collapse : hasDrawerContent ? c.actions.trail(card.iterations.length) : c.actions.detail)}</button>
                 <button class="btn btn-quiet" data-item-action="${card.pinned ? "unpin" : "pin"}" data-key="${esc(card.anchorKey)}">${esc(card.pinned ? c.actions.unpin : c.actions.pin)}</button>
                 <button class="btn btn-quiet" data-item-action="done" data-key="${esc(card.anchorKey)}">${esc(c.actions.done)}</button>`
              : ""
          }
        </div>
      </div>

      ${drawerHtml}
    </article>
  `;
}

function renderPersonaTab(snap: DashboardSnapshot) {
  const c = C().persona;
  const p = snap.persona;
  const ov = snap.personaOverrides;

  const goalsHtml = p.northStarGoals
    .map(
      (g) => `
      <div class="goal-card">
        <div>
          <strong>${g.pinnedByUser ? "★ " : ""}${esc(g.title)}</strong>
          <p>${esc(g.description)}${g.evidence.length ? ` · ${esc(c.basis)}: ${esc(g.evidence.join(" / "))}` : ""}</p>
        </div>
        ${
          g.pinnedByUser
            ? `<button class="btn btn-quiet" data-remove-goal="${esc(g.id)}">×</button>`
            : `<span class="tag tag-source">${g.weight}%</span>`
        }
      </div>
    `,
    )
    .join("");

  const addGoalForm = state.showAddGoal
    ? `
      <form id="goal-form" class="card">
        <div class="field">
          <label for="new-goal-title">${esc(c.goalTitleLbl)}</label>
          <input id="new-goal-title" class="input" type="text" placeholder="${esc(c.goalTitlePh)}" required />
        </div>
        <div class="field">
          <label for="new-goal-desc">${esc(c.goalDescLbl)}</label>
          <input id="new-goal-desc" class="input" type="text" placeholder="${esc(c.goalDescPh)}" />
        </div>
        <div class="action-group">
          <button type="submit" class="btn btn-primary">${esc(c.saveAlign)}</button>
          <button type="button" class="btn btn-quiet" id="btn-cancel-goal">${esc(c.cancel)}</button>
        </div>
      </form>
    `
    : "";

  const domainsHtml = p.domains
    .map(
      (d) => `
      <div class="bar-row">
        <div class="bar-top">
          <strong>${esc(d.name)}</strong>
          <span class="whisper">${d.sharePct}% · ${esc(d.repos.slice(0, 2).join(" / "))}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, d.sharePct)}%"></div></div>
      </div>
    `,
    )
    .join("");

  const driftHtml = p.driftInsights
    .map((d) => {
      const cls = d.type === "aligned" ? "tag-ok" : d.type === "stalled" ? "tag-p1" : "tag-p2";
      const lbl = c.driftTags[d.type];
      return `
        <div class="goal-card">
          <div>
            <span class="tag ${cls}">${esc(lbl)}</span>
            <strong style="margin-top:4px">${esc(d.label)}</strong>
            <p>${esc(d.detail)}</p>
          </div>
        </div>
      `;
    })
    .join("");

  $content.innerHTML = `
    <div class="stack">
      <article class="card">
        <div class="card-top">
          <span class="tag tag-ok">${esc(c.badge)}</span>
          <span class="time-label">${esc(c.updatedAt(relTime(p.generatedAt)))}</span>
        </div>
        <p style="margin:0;font-size:12.5px">${esc(p.summary)}</p>
        <div class="stat-grid">
          <div class="stat-cell"><span class="stat-num">${p.workspaceStats.repoCount}</span><span class="stat-lbl">${esc(c.stats[0])}</span></div>
          <div class="stat-cell"><span class="stat-num">${p.workspaceStats.active7dCount}</span><span class="stat-lbl">${esc(c.stats[1])}</span></div>
          <div class="stat-cell"><span class="stat-num">${p.workspaceStats.sessionCount}</span><span class="stat-lbl">${esc(c.stats[2])}</span></div>
          <div class="stat-cell"><span class="stat-num">${p.workspaceStats.crossAgentRepoCount}</span><span class="stat-lbl">${esc(c.stats[3])}</span></div>
        </div>
        <div class="action-group">
          <button class="btn btn-primary" id="btn-propose-from-persona">${esc(c.proposeBtn)}</button>
          <button class="btn" id="btn-toggle-add-goal">${esc(c.addGoalBtn)}</button>
        </div>
      </article>

      ${addGoalForm}

      <div class="section-head"><h3 class="section-title">${esc(c.goalsSection)}</h3></div>
      <div class="stack">${goalsHtml || `<div class="empty-state">${esc(c.emptyGoals)}</div>`}</div>

      <div class="section-head"><h3 class="section-title">${esc(c.domainsSection)}</h3></div>
      <article class="card">
        <div class="stack">${domainsHtml || `<div class="whisper">${esc(c.noDomains)}</div>`}</div>
        <div class="tag-row" style="margin-top:4px">
          ${p.techStack.map((x) => `<span class="tag tag-source">${esc(x.name)} · ${x.count}</span>`).join("")}
        </div>
      </article>

      ${driftHtml ? `<div class="section-head"><h3 class="section-title">${esc(c.driftSection)}</h3></div><div class="stack">${driftHtml}</div>` : ""}

      <div class="section-head"><h3 class="section-title">${esc(c.styleSection)}</h3></div>
      <article class="card">
        <div class="tag-row">
          ${p.workingStyle.map((w) => `<span class="tag tag-source">${esc(w)}</span>`).join("")}
        </div>
        <ul class="redline-list">
          ${(ov.customBoundaries.length ? ov.customBoundaries : p.externalBoundaries)
            .map((b) => `<li>${esc(b)}</li>`)
            .join("")}
        </ul>
      </article>
    </div>
  `;
}

function renderMemoryTab(snap: DashboardSnapshot) {
  const c = C().memory;
  const stMap = C().connState as Record<string, string>;
  const harnesses = [
    { id: "all", label: c.allHarnesses },
    { id: "antigravity", label: "Antigravity" },
    { id: "antigravity-cli", label: "AGY CLI" },
    { id: "codex", label: "Codex" },
    { id: "claude", label: "Claude" },
  ];

  const rows =
    state.sessionHits ??
    snap.sessions
      .filter((s) => state.sessionHarness === "all" || s.harness === state.sessionHarness)
      .slice(0, 18)
      .map((session) => ({ session, snippet: session.lastUserPrompt }));

  const sessionsHtml = rows
    .map(({ session, snippet }) => {
      const isOpen = state.expandedSession?.session.id === session.id;
      const isLoading = state.loadingSessionId === session.id;
      return `
        <article class="card">
          <div class="card-top">
            <div class="tag-row">
              <span class="tag tag-source">${esc(HARNESS_LABELS[session.harness] ?? session.harness)}</span>
              ${session.cwd ? `<span class="tag tag-source">${esc(session.cwd.split(/[\\/]/).pop() ?? "")}</span>` : ""}
              <span class="tag tag-source">${esc(c.turns(session.messageCount))}</span>
            </div>
            <span class="time-label">${esc(relTime(session.updatedAt))}</span>
          </div>
          <h2 class="card-title">${esc(session.title)}</h2>
          ${snippet ? `<div class="whisper" style="white-space:normal">${esc(snippet)}</div>` : ""}
          <div class="card-footer">
            <div class="action-group">
              <button class="btn btn-primary" data-resume-session="${esc(session.id)}">${esc(c.resume)}</button>
              <button class="btn btn-quiet" data-inspect-session="${esc(session.id)}">${esc(isLoading ? c.reading : isOpen ? c.hideTurns : c.viewTurns)}</button>
            </div>
          </div>
          ${
            isOpen && state.expandedSession
              ? `<div class="drawer">${state.expandedSession.turns
                  .slice(-8)
                  .map(
                    (turn) => `
                    <div class="turn-box ${turn.role}">
                      <div class="iter-head"><strong>${turn.role === "user" ? esc(c.you) : "Agent"}</strong><span>${esc(relTime(turn.timestamp))}</span></div>
                      <div class="turn-body">${esc(turn.content)}</div>
                    </div>
                  `,
                  )
                  .join("")}</div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  const agendaInboxCount = snap.agenda.length + snap.inbox.length;
  const agendaSection =
    agendaInboxCount > 0
      ? `
        <div class="section-head"><h3 class="section-title">${esc(c.agendaSection(agendaInboxCount))}</h3></div>
        <div class="stack">
          ${[...snap.agenda.slice(0, 5), ...snap.inbox.slice(0, 6)]
            .map(
              (s) => `
              <article class="card">
                <div class="card-top">
                  <div class="tag-row">
                    <span class="tag tag-source">${esc(s.ecosystem)}</span>
                    <span class="tag tag-source">${esc(s.kind)}</span>
                  </div>
                  <span class="time-label">${esc(relTime(s.dueAt || s.timestamp))}</span>
                </div>
                <h2 class="card-title">${esc(s.title)}</h2>
                ${s.summary ? `<div class="whisper" style="white-space:normal">${esc(s.summary)}</div>` : ""}
              </article>
            `,
            )
            .join("")}
        </div>
      `
      : "";

  const priv = snap.privacy;
  const cfg = snap.config;

  const settingsForm = state.showSettings
    ? `
      <form id="cfg-form" class="card">
        <div class="toggle-row">
          <div>
            <strong style="font-size:12px">${esc(c.cfgPrivacyTitle)}</strong>
            <div class="whisper">${esc(c.cfgPrivacySub)}</div>
          </div>
          <input id="cfg-privacy" type="checkbox" ${cfg.strictPrivacyMode ? "checked" : ""} />
        </div>
        <div class="toggle-row">
          <div>
            <strong style="font-size:12px">${esc(c.cfgHeadlessTitle)}</strong>
            <div class="whisper">${esc(c.cfgHeadlessSub)}</div>
          </div>
          <input id="cfg-headless" type="checkbox" ${cfg.autonomousHeadlessEnabled ? "checked" : ""} />
        </div>
        <div class="field">
          <label for="cfg-lang">${esc(c.cfgLangLbl)}</label>
          <select id="cfg-lang" class="input">
            <option value="auto" ${cfg.language === "auto" ? "selected" : ""}>Auto (Follow Host)</option>
            <option value="zh" ${cfg.language === "zh" ? "selected" : ""}>简体中文</option>
            <option value="en" ${cfg.language === "en" ? "selected" : ""}>English</option>
          </select>
        </div>
        <div class="field">
          <label for="cfg-roots">${esc(c.cfgRootsLbl)}</label>
          <textarea id="cfg-roots" class="textarea mono" rows="3">${esc(cfg.workspaceRoots.join("\n"))}</textarea>
        </div>
        <div class="field">
          <label for="cfg-days">${esc(c.cfgDaysLbl)}</label>
          <input id="cfg-days" class="input mono" type="number" min="1" max="180" value="${cfg.maxSessionAgeDays}" />
        </div>
        <div class="field">
          <label for="cfg-google-id">${esc(c.cfgGoogleLbl)}</label>
          <input id="cfg-google-id" class="input mono" type="text" value="${esc(cfg.googleClientId)}" placeholder="${esc(c.cfgGooglePh)}" />
        </div>
        <div class="action-group">
          <button type="submit" class="btn btn-primary">${esc(c.saveCfg)}</button>
        </div>
      </form>
    `
    : "";

  $content.innerHTML = `
    <div class="stack">
      <input id="session-search" class="input" type="search" placeholder="${esc(c.searchPh)}" value="${esc(state.sessionQuery)}" />
      <div class="filter-row" style="margin-bottom:2px">
        ${harnesses
          .map(
            (h) =>
              `<button class="pill-filter ${state.sessionHarness === h.id ? "active" : ""}" data-harness="${h.id}">${esc(h.label)}</button>`,
          )
          .join("")}
      </div>

      ${sessionsHtml || `<div class="empty-state">${esc(c.emptySessions)}</div>`}

      ${agendaSection}

      <div class="section-head">
        <h3 class="section-title">${esc(c.privacySection)}</h3>
        <button class="btn btn-quiet" id="btn-toggle-settings">${esc(state.showSettings ? c.hideConfig : c.configure)}</button>
      </div>

      <article class="card privacy-card">
        <div class="card-top">
          <span class="tag tag-ok">${esc(c.shieldBadge)}</span>
          <span class="time-label">${esc(c.telemetryZero(priv.externalTelemetryEndpoints))}</span>
        </div>
        <p style="margin:0;font-size:12px;color:var(--fg-soft)">${esc(c.shieldDesc)}</p>
        <div class="whisper mono">${esc(priv.localDataDir)}</div>
      </article>

      ${settingsForm}

      <div class="stack">
        ${snap.connectors
          .map((conn) => {
            const cls = conn.state === "connected" ? "tag-ok" : conn.state === "error" ? "tag-p0" : conn.state === "unavailable" ? "tag-p2" : "tag-p1";
            return `
              <article class="card" style="padding:10px 12px;gap:4px">
                <div class="card-top">
                  <strong style="font-size:12.5px">${esc(conn.label)}</strong>
                  <span class="tag ${cls}">${esc(stMap[conn.state] ?? conn.state)}</span>
                </div>
                <div class="whisper" style="white-space:normal">${esc(conn.detail)}</div>
                ${conn.state === "needs_auth" ? `<div class="whisper mono" style="white-space:normal">${esc(conn.setupHint)}</div>` : ""}
              </article>
            `;
          })
          .join("")}
      </div>
    </div>
  `;
}

document.addEventListener("click", (ev) => {
  const el = (ev.target as HTMLElement)?.closest<HTMLElement>(
    "[data-tab],[data-filter],[data-harness],[data-toggle-card],[data-local-run],[data-deep-run],[data-chat-card],[data-approve-card],[data-item-action],[data-open-url],[data-inspect-session],[data-resume-session],[data-remove-goal],#btn-propose-from-persona,#btn-toggle-add-goal,#btn-cancel-goal,#btn-toggle-settings",
  );
  if (!el) return;

  if (el.dataset.tab) {
    state.tab = el.dataset.tab as TabId;
    renderAll();
    return;
  }
  if (el.dataset.filter) {
    state.feedFilter = el.dataset.filter as FeedFilter;
    renderContent();
    return;
  }
  if (el.dataset.harness) {
    state.sessionHarness = el.dataset.harness;
    void runSessionSearch();
    return;
  }
  if (el.dataset.toggleCard) {
    const id = el.dataset.toggleCard;
    if (state.expandedCards.has(id)) state.expandedCards.delete(id);
    else state.expandedCards.add(id);
    renderContent();
    return;
  }
  if (el.dataset.localRun !== undefined) {
    void runAutonomous(el.dataset.localRun || null, el.dataset.anchor || "", false);
    return;
  }
  if (el.dataset.deepRun !== undefined) {
    void runAutonomous(el.dataset.deepRun || null, el.dataset.anchor || "", true);
    return;
  }
  if (el.dataset.approveCard && state.snapshot) {
    const card = state.snapshot.feedCards.find((x) => x.id === el.dataset.approveCard);
    if (card) {
      const prompt =
        state.locale === "zh"
          ? `我已审阅 Context Radar 卡片「${card.title}」，请带我确认并推进这个对外操作节点：\n- 做了什么：${card.didSummary}\n- 停在哪里：${card.stoppedAt}\n- 待确认外部动作：${card.externalAction?.label ?? "需人工决策"}（${card.externalAction?.preview ?? ""}）\n请先向我展示最终预览，等我再次点头后再执行对外命令。`
          : `I reviewed the Context Radar card "${card.title}". Walk me through approving this external-action gate:\n- Done: ${card.didSummary}\n- Paused at: ${card.stoppedAt}\n- Pending external action: ${card.externalAction?.label ?? "Approval"} (${card.externalAction?.preview ?? ""})\nShow the final diff/preview and wait for my explicit confirmation before executing any external side effect.`;
      void sendToChat(prompt);
    }
    return;
  }
  if (el.dataset.chatCard && state.snapshot) {
    const card = state.snapshot.feedCards.find((x) => x.id === el.dataset.chatCard);
    if (card) {
      const prompt =
        state.locale === "zh"
          ? `请接手 Context Radar 卡片「${card.title}」（来源：${card.sourceTags.join(" / ")}）：\n- 做了什么：${card.didSummary}\n- 停在哪里：${card.stoppedAt}\n请自主完成本地无对外影响的排查与验证，触及对外操作时停下，并调用 radar_mission_finish 更新卡片。`
          : `Take over Context Radar card "${card.title}" (sources: ${card.sourceTags.join(" / ")}):\n- Done: ${card.didSummary}\n- Paused at: ${card.stoppedAt}\nAutonomously investigate and verify locally; pause before any external side effect and update the card via radar_mission_finish.`;
      void sendToChat(prompt);
    }
    return;
  }
  if (el.dataset.itemAction && el.dataset.key) {
    void runItemAction(el.dataset.key, el.dataset.itemAction);
    return;
  }
  if (el.dataset.openUrl !== undefined) {
    void openExternal(el.dataset.openUrl);
    return;
  }
  if (el.dataset.inspectSession) {
    void toggleSessionDetail(el.dataset.inspectSession);
    return;
  }
  if (el.dataset.resumeSession) {
    const sid = el.dataset.resumeSession;
    const sess = state.snapshot?.sessions.find((s) => s.id === sid);
    const prompt =
      state.locale === "zh"
        ? `请调用 radar_get_session(sessionId="${sid}") 回溯我在 ${sess ? HARNESS_LABELS[sess.harness] ?? sess.harness : "其他 Agent"} 中的会话「${sess?.title ?? sid}」，结合当前工作区自主排查未收尾事项并继续推进。`
        : `Call radar_get_session(sessionId="${sid}") to load my previous ${sess ? HARNESS_LABELS[sess.harness] ?? sess.harness : "agent"} session "${sess?.title ?? sid}", inspect the current local workspace, and seamlessly continue the work.`;
    void sendToChat(prompt);
    return;
  }
  if (el.id === "btn-propose-from-persona") {
    void refreshPersonaAndPropose();
    return;
  }
  if (el.id === "btn-toggle-add-goal") {
    state.showAddGoal = !state.showAddGoal;
    renderContent();
    return;
  }
  if (el.id === "btn-cancel-goal") {
    state.showAddGoal = false;
    renderContent();
    return;
  }
  if (el.dataset.removeGoal && state.snapshot) {
    const nextGoals = state.snapshot.personaOverrides.customGoals.filter((g) => g.id !== el.dataset.removeGoal);
    void app
      .callServerTool({ name: "radar_ui_save_persona", arguments: { customGoals: nextGoals } })
      .then((res) => {
        ingestSnapshot(res.structuredContent);
        showToast(C().toasts.goalRemoved);
      });
    return;
  }
  if (el.id === "btn-toggle-settings") {
    state.showSettings = !state.showSettings;
    renderContent();
  }
});

let searchDebounce: ReturnType<typeof setTimeout> | null = null;
document.addEventListener("input", (ev) => {
  const target = ev.target as HTMLInputElement;
  if (target?.id === "session-search") {
    state.sessionQuery = target.value;
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => void runSessionSearch(), 220);
  }
});

document.addEventListener("submit", async (ev) => {
  const form = ev.target as HTMLFormElement;
  if (form?.id === "goal-form" && state.snapshot) {
    ev.preventDefault();
    const title = (document.getElementById("new-goal-title") as HTMLInputElement)?.value.trim() ?? "";
    const description = (document.getElementById("new-goal-desc") as HTMLInputElement)?.value.trim() ?? "";
    if (!title) return;
    const nextGoals = [
      ...state.snapshot.personaOverrides.customGoals,
      { id: `goal-${Date.now()}`, title, description },
    ];
    const res = await app.callServerTool({
      name: "radar_ui_save_persona",
      arguments: { customGoals: nextGoals },
    });
    state.showAddGoal = false;
    ingestSnapshot(res.structuredContent);
    showToast(C().toasts.goalAdded);
    return;
  }

  if (form?.id === "cfg-form") {
    ev.preventDefault();
    const rootsRaw = (document.getElementById("cfg-roots") as HTMLTextAreaElement)?.value ?? "";
    const strictPrivacyMode = (document.getElementById("cfg-privacy") as HTMLInputElement)?.checked ?? true;
    const autonomousHeadlessEnabled = (document.getElementById("cfg-headless") as HTMLInputElement)?.checked ?? true;
    const language = (document.getElementById("cfg-lang") as HTMLSelectElement)?.value ?? "auto";
    const maxDays = Number((document.getElementById("cfg-days") as HTMLInputElement)?.value ?? 30);
    const googleClientId = (document.getElementById("cfg-google-id") as HTMLInputElement)?.value.trim() ?? "";

    const res = await app.callServerTool({
      name: "radar_ui_save_config",
      arguments: {
        workspaceRoots: rootsRaw
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        strictPrivacyMode,
        autonomousHeadlessEnabled,
        language,
        maxSessionAgeDays: Number.isFinite(maxDays) ? maxDays : 30,
        googleClientId,
      },
    });
    state.showSettings = false;
    ingestSnapshot(res.structuredContent);
    showToast(C().toasts.cfgSaved);
  }
});

$btnSync.addEventListener("click", () => void runSync());
$btnLang.addEventListener("click", () => void toggleLanguage());

app.ontoolinput = (params) => {
  const args = (params?.arguments ?? {}) as Record<string, any>;
  if (args.tab === "persona") state.tab = "persona";
  else if (args.tab === "memory" || args.tab === "sessions" || args.tab === "connectors") state.tab = "memory";
  else if (args.tab === "feed" || args.tab === "threads") state.tab = "feed";
};

app.ontoolresult = (result) => {
  ingestSnapshot(result?.structuredContent);
};

app.onhostcontextchanged = (ctx) => {
  applyHostTheme(ctx);
  renderAll();
};

app.onteardown = async () => ({});

async function boot() {
  try {
    await app.connect();
    applyHostTheme(app.getHostContext());
    const caps = app.getHostCapabilities() as Record<string, any> | undefined;
    state.canMessage = Boolean(caps?.message);
    state.canModelContext = Boolean(caps?.updateModelContext);
    state.canOpenLink = Boolean(caps?.openLinks);

    if (!state.snapshot) {
      const res = await app.callServerTool({
        name: "radar_ui_snapshot",
        arguments: { locale: state.hostLocale },
      });
      ingestSnapshot(res.structuredContent);
    }
  } catch (err: any) {
    $content.innerHTML = `<div class="empty-state">Host connection failed: ${esc(err?.message ?? err)}</div>`;
  }
}

void boot();
