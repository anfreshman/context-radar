import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";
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

const SVG = {
  shield: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
  lock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  pin: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`,
  pinFilled: `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`,
  check: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
  chevronDown: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`,
  chevronUp: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`,
  spark: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>`,
  clock: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  external: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  target: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>`,
  star: `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  search: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  close: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  sliders: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>`,
  github: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/></svg>`,
  folder: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
  chat: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>`,
  alert: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y2="16"/></svg>`,
};

function iconForSource(tag: string): string {
  const lower = tag.toLowerCase();
  if (lower.includes("github")) return SVG.github;
  if (lower.includes("workspace") || tag.includes("工作区")) return SVG.folder;
  if (lower.includes("auto") || tag.includes("自主") || tag.includes("画像")) return SVG.spark;
  return SVG.chat;
}

const COPY = {
  zh: {
    tabs: { feed: "动态", persona: "画像", memory: "记忆" },
    syncTip: "同步多源并运行本地自检",
    privacyTip: "严格本地隐私保护 · 0 外部上传",
    langToggle: "EN",
    whisper: (h: number, a: number) => (h > 0 ? `${h} 待拍板 · ${a} 自主` : `${a} 自主推进中`),
    filters: {
      all: "全部",
      needsHuman: "需拍板",
      autonomous: "自主推进",
      silent: "已静默",
    },
    emptySilent: "尚无静默收尾的任务。助手在本地完整解决的问题会收纳在这里，不打扰你的主列表。",
    emptyFeed: "当前视图很清爽，没有需要分心的事项。",
    loading: "正在加载本地上下文…",
    badges: {
      silent: "已自治完成",
      running: "沙箱运行中",
      needsHuman: (tier: string) => `${tier} 需拍板`,
      autonomous: (tier: string) => `${tier} 自主中`,
      tracking: (tier: string) => `${tier} 追踪`,
    },
    didKey: "做了什么",
    stoppedKey: "停在哪里",
    goalTip: (score: number, goal: string) => `目标对齐 ${score}% · ${goal}`,
    actions: {
      approve: "确认并执行",
      localCheck: "只读快检",
      checking: "检查中…",
      autoAdvance: "自主修复/推进",
      advancing: "沙箱执行中…",
      toChat: "对话",
      deepLoop: "只读快检状态",
      snooze: "延后 24h",
      trailTip: "展开 / 收起自主轨迹",
      pinTip: "置顶卡片",
      unpinTip: "取消置顶",
      doneTip: "标记完成并归档",
      undo: "撤销",
    },
    noIters: "尚未记录多轮排查。点击下方「深度自主闭环」可在本地沙箱持续排查并自动更新卡片。",
    round: (r: number, act: string) => `第 ${r} 轮 · ${act}`,
    persona: {
      updatedAt: (t: string) => `更新于 ${t}`,
      stats: ["本地仓库", "7天活跃", "跨端会话", "多Agent"],
      proposeBtn: "基于画像规划任务",
      addGoalBtn: "+ 锁定目标",
      goalTitleLbl: "锁定北极星目标",
      goalTitlePh: "例如：把个人助手打磨成极简高自主的本地工作台",
      goalDescLbl: "验收标准或偏好（可选）",
      goalDescPh: "例如：严格本地隐私、不自动对外发送、强调体验打磨",
      saveAlign: "保存并对齐",
      cancel: "取消",
      goalsSection: "北极星目标",
      emptyGoals: "尚未锁定目标，点击「+ 锁定目标」锚定方向。",
      basis: "依据",
      domainsSection: "投入分布与技术栈",
      noDomains: "暂无工作区分布数据",
      driftSection: "防偏离洞察",
      driftTags: { aligned: "一致", stalled: "回落", emerging: "提醒" },
      styleSection: "偏好与对外红线",
    },
    memory: {
      searchPh: "检索跨 Agent 记忆（仓库 / PR / 关键字）…",
      allHarnesses: "全部",
      turns: (n: number) => `${n} 轮`,
      resume: "在对话续接",
      viewTurns: "查看轮次",
      hideTurns: "收起",
      reading: "读取中…",
      you: "你",
      emptySessions: "未找到匹配的跨端会话记录。",
      agendaSection: (n: number) => `日程与收件 · ${n}`,
      privacySection: "本地隐私与数据源",
      configure: "设置",
      hideConfig: "收起",
      shieldBadge: "严格本地隐私已激活",
      telemetryZero: (n: number) => `外传端点 ${n}`,
      shieldDesc: "索引、画像与任务轨迹仅存于本机 SQLite，自动排除 .env / 密钥并脱敏凭据；除当前 LLM 外零外传。",
      cfgPrivacyTitle: "严格本地隐私模式",
      cfgPrivacySub: "阻止一切未经确认的外部发送与上传",
      cfgHeadlessTitle: "后台沙箱自主闭环",
      cfgHeadlessSub: "仅限本地排查、测试与试错，严禁对外操作",
      cfgLangLbl: "界面语言",
      cfgRootsLbl: "工作区扫描目录（每行一个）",
      cfgDaysLbl: "跨会话索引天数",
      cfgGoogleLbl: "Google OAuth Client ID（可选）",
      cfgGooglePh: "已启用官方 Google 插件则留空",
      saveCfg: "保存设置",
    },
    connState: {
      connected: "已连接",
      partial: "部分就绪",
      needs_auth: "待授权",
      unavailable: "未检测到",
      error: "异常",
    },
    toasts: {
      synced: (n: number) => `已更新画像与卡片（自检 ${n} 轮）`,
      syncDone: "同步完成",
      proposed: (n: number) => `画像已更新，新增 ${n} 项任务`,
      sent: "已带入当前对话",
      copied: "已复制到剪贴板",
      goalAdded: "已锁定目标并更新对齐度",
      goalRemoved: "已移除自定义目标",
      cfgSaved: "本地设置已保存",
      langSwitched: "已切换至中文",
      restored: "已恢复卡片",
      itemAction: { pin: "已置顶", unpin: "已取消置顶", snooze: "已延后 24 小时", done: "已归档完成", dismiss: "已隐藏", restore: "已恢复" },
    },
  },
  en: {
    tabs: { feed: "Feed", persona: "Persona", memory: "Memory" },
    syncTip: "Sync sources & run local triage",
    privacyTip: "Strict Local Privacy · 0 external uploads",
    langToggle: "中",
    whisper: (h: number, a: number) => (h > 0 ? `${h} approval · ${a} active` : `${a} autonomous`),
    filters: {
      all: "All",
      needsHuman: "Approval",
      autonomous: "Autonomous",
      silent: "Resolved",
    },
    emptySilent: "No auto-resolved missions yet. Issues solved locally without needing you appear here.",
    emptyFeed: "All clear — nothing needs your attention right now.",
    loading: "Loading local context…",
    badges: {
      silent: "Auto-Resolved",
      running: "Running in Sandbox",
      needsHuman: (tier: string) => `${tier} Approval`,
      autonomous: (tier: string) => `${tier} Active`,
      tracking: (tier: string) => `${tier} Tracking`,
    },
    didKey: "Done",
    stoppedKey: "Paused At",
    goalTip: (score: number, goal: string) => `Goal alignment ${score}% · ${goal}`,
    actions: {
      approve: "Approve & Run",
      localCheck: "Quick Check",
      checking: "Checking…",
      autoAdvance: "Fix / Run Locally",
      advancing: "Running in Sandbox…",
      toChat: "Chat",
      deepLoop: "Quick Read-Only Check",
      snooze: "Snooze 24h",
      trailTip: "Toggle autonomous trail",
      pinTip: "Pin card",
      unpinTip: "Unpin card",
      doneTip: "Archive as done",
      undo: "Undo",
    },
    noIters: 'No diagnostic rounds yet. Use "Deep Autonomous Loop" to iterate safely inside a local sandbox.',
    round: (r: number, act: string) => `Round ${r} · ${act}`,
    persona: {
      updatedAt: (t: string) => `Updated ${t}`,
      stats: ["Repos", "Active 7d", "Sessions", "Multi-Agent"],
      proposeBtn: "Propose Missions",
      addGoalBtn: "+ Pin Goal",
      goalTitleLbl: "Pin a North Star Goal",
      goalTitlePh: "e.g. Craft a calm, privacy-first local AI workbench",
      goalDescLbl: "Guardrails or criteria (optional)",
      goalDescPh: "e.g. Zero external uploads, clean UX, full test coverage",
      saveAlign: "Save & Align",
      cancel: "Cancel",
      goalsSection: "North Star Goals",
      emptyGoals: 'No goals pinned yet. Click "+ Pin Goal" to anchor direction.',
      basis: "Evidence",
      domainsSection: "Focus & Tech Stack",
      noDomains: "No workspace telemetry yet.",
      driftSection: "Alignment Insights",
      driftTags: { aligned: "Aligned", stalled: "Cooling", emerging: "Note" },
      styleSection: "Style & External Red Lines",
    },
    memory: {
      searchPh: "Search cross-agent memory (repo, PR, keyword)…",
      allHarnesses: "All",
      turns: (n: number) => `${n} turns`,
      resume: "Resume in Chat",
      viewTurns: "Inspect",
      hideTurns: "Hide",
      reading: "Loading…",
      you: "You",
      emptySessions: "No matching cross-agent sessions found.",
      agendaSection: (n: number) => `Agenda & Inbox · ${n}`,
      privacySection: "Local Privacy & Sources",
      configure: "Settings",
      hideConfig: "Close",
      shieldBadge: "Strict Local Privacy Active",
      telemetryZero: (n: number) => `Uploads ${n}`,
      shieldDesc: "Indexes, persona, and trails live strictly in local SQLite. Excludes .env / secrets and redacts tokens; zero third-party upload.",
      cfgPrivacyTitle: "Strict Local Privacy Mode",
      cfgPrivacySub: "Block all unapproved external sends & uploads",
      cfgHeadlessTitle: "Sandboxed Autonomous Loops",
      cfgHeadlessSub: "Local inspect/test/iterate only — external mutations forbidden",
      cfgLangLbl: "Interface Language",
      cfgRootsLbl: "Workspace Roots (one path per line)",
      cfgDaysLbl: "Session Index Window (days)",
      cfgGoogleLbl: "Google OAuth Client ID (optional)",
      cfgGooglePh: "Leave blank when using official Google plugins",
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
      synced: (n: number) => `Synced & refreshed (${n} local rounds)`,
      syncDone: "Sync complete",
      proposed: (n: number) => `Persona refreshed · ${n} new mission(s)`,
      sent: "Sent to active chat",
      copied: "Copied to clipboard",
      goalAdded: "Goal pinned & alignment updated",
      goalRemoved: "Custom goal removed",
      cfgSaved: "Settings saved",
      langSwitched: "Switched to English",
      restored: "Card restored",
      itemAction: { pin: "Pinned", unpin: "Unpinned", snooze: "Snoozed 24h", done: "Archived", dismiss: "Dismissed", restore: "Restored" },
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
  pendingActionKey: string | null;
  lastUndoKey: string | null;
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
  pendingActionKey: null,
  lastUndoKey: null,
  canMessage: false,
  canModelContext: false,
  canOpenLink: false,
};

const app = new App({ name: "Context Radar", version: "2.2.0" }, {}, { autoResize: false });

const $whisper = document.getElementById("status-whisper")!;
const $tabBadgeFeed = document.getElementById("tab-badge-feed")!;
const $privacyIndicator = document.getElementById("privacy-indicator")!;
const $content = document.getElementById("content")!;
const $btnSync = document.getElementById("btn-sync") as HTMLButtonElement;
const $btnLang = document.getElementById("btn-lang") as HTMLButtonElement;
const $toast = document.getElementById("toast")!;
const $toastMsg = document.getElementById("toast-msg")!;
const $toastUndo = document.getElementById("toast-undo") as HTMLButtonElement;

function C() {
  return COPY[state.locale];
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
function showToast(msg: string, undoKey?: string) {
  $toastMsg.textContent = msg;
  if (undoKey) {
    state.lastUndoKey = undoKey;
    $toastUndo.textContent = C().actions.undo;
    $toastUndo.classList.remove("hidden");
  } else {
    state.lastUndoKey = null;
    $toastUndo.classList.add("hidden");
  }
  $toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $toast.classList.add("hidden");
    state.lastUndoKey = null;
  }, undoKey ? 4600 : 2800);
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
    if (ahead < 60) return zh ? `${ahead}分后` : `in ${ahead}m`;
    if (ahead < 1440) return zh ? `${Math.round(ahead / 60)}h后` : `in ${Math.round(ahead / 60)}h`;
    return zh ? `${Math.round(ahead / 1440)}天后` : `in ${Math.round(ahead / 1440)}d`;
  }
  if (diffMin < 2) return zh ? "刚刚" : "now";
  if (diffMin < 60) return zh ? `${diffMin}m` : `${diffMin}m`;
  if (diffMin < 1440) return zh ? `${Math.round(diffMin / 60)}h` : `${Math.round(diffMin / 60)}h`;
  return zh ? `${Math.round(diffMin / 1440)}d` : `${Math.round(diffMin / 1440)}d`;
}

/**
 * Cleanly separates raw `owner/repo#1234 title` or `[Issue] owner/repo#12 title`
 * into a crisp monospace eyebrow (`repo #1234`) and a human-readable title.
 */
function splitCardTitle(rawTitle: string, repo: string): { eyebrow: string; headline: string } {
  let clean = rawTitle.trim();
  let prefixTag = "";
  const bracket = /^\[(待我 Review|Review Requested|Issue)\]\s*/i.exec(clean);
  if (bracket) {
    prefixTag = bracket[1];
    clean = clean.slice(bracket[0].length);
  }
  const prMatch = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\s+(.+)$/.exec(clean);
  if (prMatch) {
    const shortRepo = prMatch[1].split("/").pop() || prMatch[1];
    const eye = prefixTag ? `${shortRepo} #${prMatch[2]} · ${prefixTag}` : `${shortRepo} #${prMatch[2]}`;
    return { eyebrow: eye, headline: prMatch[3].trim() };
  }
  if (repo && clean.startsWith(`${repo} `)) {
    const shortRepo = repo.split("/").pop() || repo;
    return { eyebrow: shortRepo, headline: clean.slice(repo.length).trim() };
  }
  if (repo && clean !== repo && !clean.toLowerCase().includes(repo.split("/").pop()?.toLowerCase() ?? "___")) {
    return { eyebrow: repo.split("/").pop() || repo, headline: clean };
  }
  return { eyebrow: prefixTag, headline: clean };
}

let pollTimer: ReturnType<typeof setInterval> | null = null;
function syncRunningPoller() {
  const hasRunning = Boolean(state.snapshot?.feedCards.some((c) => c.isRunning));
  if (hasRunning && !pollTimer) {
    pollTimer = setInterval(async () => {
      try {
        const res = await app.callServerTool({
          name: "radar_ui_snapshot",
          arguments: { locale: state.hostLocale },
        });
        ingestSnapshot(res.structuredContent);
      } catch {
        // Ignore transient poll errors.
      }
    }, 4500);
  } else if (!hasRunning && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function applyHostTheme(ctx: any) {
  // Always render the serene light palette (Apple Notes / Things 3 aesthetic)
  // while still honoring host font & locale.
  applyDocumentTheme("light");
  if (!ctx) return;
  const hostFont = ctx.styles?.variables?.["--font-sans"];
  if (typeof hostFont === "string" && hostFont.trim()) {
    document.documentElement.style.setProperty("--host-font-sans", hostFont);
  }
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
  syncRunningPoller();
  renderAll();
}

function setSyncing(active: boolean) {
  state.syncing = active;
  $btnSync.disabled = active;
  $btnSync.classList.toggle("spinning", active);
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

async function runAutonomous(missionId: string | null, anchorKey: string, mode: "auto" | "local" | "deep") {
  state.runningCardId = missionId || anchorKey;
  renderContent();
  try {
    const res = await app.callServerTool({
      name: "radar_ui_run_mission",
      arguments: { missionId: missionId ?? undefined, anchorKey, mode },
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
  if (state.pendingActionKey === targetKey) return;
  state.pendingActionKey = targetKey;
  try {
    const res = await app.callServerTool({
      name: "radar_ui_action",
      arguments: { targetKey, action, snoozeHours: 24 },
    });
    ingestSnapshot(res.structuredContent);
    const map = C().toasts.itemAction as Record<string, string>;
    const canUndo = action === "done" || action === "snooze" || action === "dismiss";
    showToast(map[action] ?? "OK", canUndo ? targetKey : undefined);
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  } finally {
    state.pendingActionKey = null;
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
    updateMemoryResultsOnly();
  } catch (err: any) {
    showToast(String(err?.message ?? err));
  }
}

async function toggleSessionDetail(sessionId: string) {
  if (state.expandedSession?.session.id === sessionId) {
    state.expandedSession = null;
    updateMemoryResultsOnly();
    return;
  }
  state.loadingSessionId = sessionId;
  updateMemoryResultsOnly();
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
    updateMemoryResultsOnly();
  }
}

function renderAll() {
  const c = C();
  const snap = state.snapshot;
  $btnLang.textContent = c.langToggle;
  $btnSync.title = c.syncTip;
  $privacyIndicator.title = c.privacyTip;

  for (const btn of document.querySelectorAll<HTMLButtonElement>(".tab-btn")) {
    const tabKey = btn.dataset.tab as TabId;
    const lbl = btn.querySelector(".tab-label");
    if (lbl) lbl.textContent = c.tabs[tabKey];
    const active = tabKey === state.tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  }

  if (!snap) return;
  if (snap.counts.needsHuman > 0) {
    $tabBadgeFeed.textContent = String(snap.counts.needsHuman);
    $tabBadgeFeed.classList.remove("hidden", "calm");
  } else if (snap.feedCards.length > 0) {
    $tabBadgeFeed.textContent = String(snap.feedCards.length);
    $tabBadgeFeed.classList.remove("hidden");
    $tabBadgeFeed.classList.add("calm");
  } else {
    $tabBadgeFeed.classList.add("hidden");
  }
  $whisper.textContent = c.whisper(snap.counts.needsHuman, snap.counts.autonomousActive);

  renderContent();
}

function renderContent() {
  if (!state.snapshot) {
    $content.innerHTML = `<div class="empty-state">${esc(C().loading)}</div>`;
    return;
  }
  const prevScroll = $content.scrollTop;
  if (state.tab === "feed") renderFeedTab(state.snapshot);
  else if (state.tab === "persona") renderPersonaTab(state.snapshot);
  else renderMemoryTab(state.snapshot);
  $content.scrollTop = prevScroll;
}

function renderFeedTab(snap: DashboardSnapshot) {
  const c = C();
  const filters: { id: FeedFilter; label: string; count: number; dot?: string }[] = [
    { id: "all", label: c.filters.all, count: snap.feedCards.length },
    { id: "needs_human", label: c.filters.needsHuman, count: snap.counts.needsHuman, dot: "p0" },
    { id: "autonomous", label: c.filters.autonomous, count: snap.counts.autonomousActive, dot: "p1" },
    { id: "silent", label: c.filters.silent, count: snap.counts.completedSilent, dot: "ok" },
  ];

  const filterBar = `<div class="filter-row">${filters
    .map(
      (f) => `
      <button class="filter-chip ${state.feedFilter === f.id ? "active" : ""}" data-filter="${f.id}">
        ${f.dot ? `<span class="chip-dot ${f.dot}"></span>` : ""}
        <span>${esc(f.label)}</span>
        <span class="chip-num">${f.count}</span>
      </button>
    `,
    )
    .join("")}</div>`;

  let cards: FeedCard[] = [];
  if (state.feedFilter === "silent") cards = snap.silentCompleted;
  else if (state.feedFilter === "needs_human") cards = snap.feedCards.filter((x) => x.stage === "needs_human");
  else if (state.feedFilter === "autonomous") cards = snap.feedCards.filter((x) => x.stage === "autonomous");
  else cards = snap.feedCards;

  if (cards.length === 0) {
    const msg = state.feedFilter === "silent" ? c.emptySilent : c.emptyFeed;
    $content.innerHTML = `<div class="view-wrap feed-wide">${filterBar}<div class="empty-state">${esc(msg)}</div></div>`;
    return;
  }

  $content.innerHTML = `<div class="view-wrap feed-wide">${filterBar}<div class="feed-list">${cards.map(renderCard).join("")}</div></div>`;
}

function renderCard(card: FeedCard): string {
  const c = C();
  const isSilent = card.stage === "completed_silent";
  const isHuman = card.stage === "needs_human";
  const isRunning = Boolean(card.isRunning);

  const statusTone = isRunning ? "running" : isSilent ? "ok" : card.tier === "P0" ? "p0" : card.tier === "P1" ? "p1" : "p2";
  const statusLabel = isRunning
    ? c.badges.running
    : isSilent
      ? c.badges.silent
      : isHuman
        ? c.badges.needsHuman(card.tier)
        : card.stage === "autonomous"
          ? c.badges.autonomous(card.tier)
          : c.badges.tracking(card.tier);

  // Show at most 2 concise source tags to keep the header serene and uncluttered.
  const visibleSources = card.sourceTags
    .filter((s) => !/^(自主追踪|Auto-Tracked)$/i.test(s))
    .slice(0, 2);
  const sourcesToShow = visibleSources.length > 0 ? visibleSources : card.sourceTags.slice(0, 1);

  const sourceChipsHtml = sourcesToShow
    .map((s) => `<span class="source-chip">${iconForSource(s)}<span>${esc(s)}</span></span>`)
    .join("");

  const { eyebrow, headline } = splitCardTitle(card.title, card.repo);
  const expanded = state.expandedCards.has(card.id);
  const isBusy = state.runningCardId === (card.missionId || card.anchorKey);
  const railCls = isSilent ? "silent" : isHuman && card.tier === "P0" ? "urgent" : "";

  let drawerHtml = "";
  if (expanded) {
    const iterHtml =
      card.iterations.length > 0
        ? `<div class="timeline">${card.iterations
            .slice(-5)
            .map(
              (it) => `
              <div class="tl-item">
                <div class="tl-head">
                  <strong>${esc(c.round(it.round, it.action))}</strong>
                  <span>${esc(relTime(it.timestamp))}</span>
                </div>
                <div class="tl-body">${esc(it.finding)}</div>
              </div>
            `,
            )
            .join("")}</div>`
        : `<div class="list-sub">${esc(c.noIters)}</div>`;

    const evHtml =
      card.evidence.length > 0
        ? `<div class="evidence-row">${card.evidence
            .slice(0, 4)
            .map(
              (e) =>
                `<button class="ev-chip" data-open-url="${esc(e.url)}" title="${esc(e.url)}"><span>${esc(e.label)}</span>${SVG.external}</button>`,
            )
            .join("")}</div>`
        : "";

    const deepRow = !isSilent
      ? `<div class="drawer-actions">
           <button class="btn" data-local-run="${esc(card.missionId || "")}" data-anchor="${esc(card.anchorKey)}" ${isBusy || isRunning ? "disabled" : ""}>${SVG.spark}<span>${esc(c.actions.deepLoop)}</span></button>
           <button class="btn btn-ghost" data-item-action="snooze" data-key="${esc(card.anchorKey)}">${SVG.clock}<span>${esc(c.actions.snooze)}</span></button>
         </div>`
      : "";

    drawerHtml = `<div class="drawer">${iterHtml}${evHtml}${deepRow}</div>`;
  }

  return `
    <article class="card ${isSilent ? "is-silent" : ""}">
      <div class="card-meta">
        <div class="meta-left">
          <span class="status-pill ${statusTone}">
            <span class="status-dot"></span>
            <span>${esc(statusLabel)}</span>
          </span>
          <span class="meta-sep">·</span>
          ${sourceChipsHtml}
        </div>
        <div class="meta-right">
          ${card.pinned ? `<span class="pin-mark" title="${esc(c.actions.unpinTip)}">${SVG.pinFilled}</span>` : ""}
          <span class="time-label">${esc(relTime(card.updatedAt))}</span>
        </div>
      </div>

      <div class="title-block">
        ${eyebrow ? `<div class="card-eyebrow">${esc(eyebrow)}</div>` : ""}
        <h2 class="card-title" title="${esc(card.title)}">${esc(headline)}</h2>
      </div>

      <div class="card-rail ${railCls}">
        <div class="rail-row">
          <span class="rail-key">${esc(c.didKey)}</span>
          <span class="rail-val">${esc(card.didSummary)}</span>
        </div>
        <div class="rail-row paused ${railCls}">
          <span class="rail-key">${esc(c.stoppedKey)}</span>
          <span class="rail-val">${esc(card.stoppedAt)}</span>
        </div>
      </div>

      ${
        card.externalAction && !isSilent
          ? `<div class="gate-strip">${SVG.lock}<div><strong>${esc(card.externalAction.label)}</strong> · ${esc(card.externalAction.preview)}</div></div>`
          : ""
      }

      <div class="card-footer">
        <div class="footer-left">
          ${
            isSilent
              ? `<button class="btn btn-ghost" data-toggle-card="${esc(card.id)}">${expanded ? SVG.chevronUp : SVG.chevronDown}<span>${esc(c.actions.trailTip)}</span></button>`
              : card.externalAction
                ? `
                  <button class="btn btn-approve" data-approve-card="${esc(card.id)}">${esc(c.actions.approve)}</button>
                  <button class="btn" data-local-run="${esc(card.missionId || "")}" data-anchor="${esc(card.anchorKey)}" ${isBusy || isRunning ? "disabled" : ""}>${esc(isBusy ? c.actions.checking : c.actions.localCheck)}</button>
                `
                : `
                  <button class="btn btn-primary" data-deep-run="${esc(card.missionId || "")}" data-anchor="${esc(card.anchorKey)}" ${isBusy || isRunning ? "disabled" : ""}>${SVG.spark}<span>${esc(isBusy || isRunning ? c.actions.advancing : c.actions.autoAdvance)}</span></button>
                  <button class="btn btn-ghost" data-chat-card="${esc(card.id)}">${esc(c.actions.toChat)}</button>
                `
          }
          ${
            card.alignedGoal && card.alignmentScore >= 70 && !isSilent
              ? `<span class="align-badge" title="${esc(c.goalTip(card.alignmentScore, card.alignedGoal))}">${SVG.target}<span>${card.alignmentScore}%</span></span>`
              : ""
          }
        </div>
        ${
          !isSilent
            ? `<div class="footer-right">
                 <button class="icon-act" data-toggle-card="${esc(card.id)}" title="${esc(c.actions.trailTip)}" aria-label="${esc(c.actions.trailTip)}">
                   ${card.iterations.length > 0 ? `<span>${card.iterations.length}</span>` : ""}
                   ${expanded ? SVG.chevronUp : SVG.chevronDown}
                 </button>
                 <button class="icon-act ${card.pinned ? "active" : ""}" data-item-action="${card.pinned ? "unpin" : "pin"}" data-key="${esc(card.anchorKey)}" title="${esc(card.pinned ? c.actions.unpinTip : c.actions.pinTip)}" aria-label="Pin">
                   ${card.pinned ? SVG.pinFilled : SVG.pin}
                 </button>
                 <button class="icon-act" data-item-action="done" data-key="${esc(card.anchorKey)}" title="${esc(c.actions.doneTip)}" aria-label="Done">
                   ${SVG.check}
                 </button>
               </div>`
            : ""
        }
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
      <div class="list-row">
        <div class="list-main">
          <div class="list-title">${g.pinnedByUser ? SVG.star : ""}<span>${esc(g.title)}</span></div>
          <p class="list-sub">${esc(g.description)}${g.evidence.length ? ` · ${esc(c.basis)}: ${esc(g.evidence.join(" / "))}` : ""}</p>
        </div>
        ${
          g.pinnedByUser
            ? `<button class="icon-act" data-remove-goal="${esc(g.id)}" title="Remove">${SVG.close}</button>`
            : `<span class="weight-pill">${g.weight}%</span>`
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
        <div class="footer-left">
          <button type="submit" class="btn btn-primary">${esc(c.saveAlign)}</button>
          <button type="button" class="btn btn-ghost" id="btn-cancel-goal">${esc(c.cancel)}</button>
        </div>
      </form>
    `
    : "";

  const domainsHtml = p.domains
    .map(
      (d) => `
      <div class="bar-row">
        <div class="bar-top">
          <span class="bar-name">${esc(d.name)}</span>
          <span class="bar-meta">${d.sharePct}% · ${esc(d.repos.slice(0, 2).join(" / "))}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, d.sharePct)}%"></div></div>
      </div>
    `,
    )
    .join("");

  const driftHtml = p.driftInsights
    .map((d) => {
      const tone = d.type === "aligned" ? "ok" : d.type === "stalled" ? "p1" : "p2";
      return `
        <div class="list-row">
          <div class="list-main">
            <div class="list-title">
              <span class="status-pill ${tone}"><span class="status-dot"></span><span>${esc(c.driftTags[d.type])}</span></span>
              <span>${esc(d.label)}</span>
            </div>
            <p class="list-sub">${esc(d.detail)}</p>
          </div>
        </div>
      `;
    })
    .join("");

  $content.innerHTML = `
    <div class="view-wrap stack">
      <article class="card hero-card">
        <div class="card-meta">
          <span class="status-pill ok"><span class="status-dot"></span><span>Context Persona</span></span>
          <span class="time-label">${esc(c.updatedAt(relTime(p.generatedAt)))}</span>
        </div>
        <p class="summary-copy">${esc(p.summary)}</p>
        <div class="kpi-strip">
          <div class="kpi-cell"><span class="kpi-num">${p.workspaceStats.repoCount}</span><span class="kpi-lbl">${esc(c.stats[0])}</span></div>
          <div class="kpi-cell"><span class="kpi-num">${p.workspaceStats.active7dCount}</span><span class="kpi-lbl">${esc(c.stats[1])}</span></div>
          <div class="kpi-cell"><span class="kpi-num">${p.workspaceStats.sessionCount}</span><span class="kpi-lbl">${esc(c.stats[2])}</span></div>
          <div class="kpi-cell"><span class="kpi-num">${p.workspaceStats.crossAgentRepoCount}</span><span class="kpi-lbl">${esc(c.stats[3])}</span></div>
        </div>
        <div class="footer-left">
          <button class="btn btn-primary" id="btn-propose-from-persona">${SVG.spark}<span>${esc(c.proposeBtn)}</span></button>
          <button class="btn" id="btn-toggle-add-goal">${esc(c.addGoalBtn)}</button>
        </div>
      </article>

      ${addGoalForm}

      <div class="section-head"><h3 class="section-title">${esc(c.goalsSection)}</h3></div>
      <article class="card">
        <div class="clean-list">${goalsHtml || `<div class="list-sub">${esc(c.emptyGoals)}</div>`}</div>
      </article>

      <div class="section-head"><h3 class="section-title">${esc(c.domainsSection)}</h3></div>
      <article class="card">
        <div class="bar-list">${domainsHtml || `<div class="list-sub">${esc(c.noDomains)}</div>`}</div>
        ${
          p.techStack.length
            ? `<div class="tag-cloud">${p.techStack.map((x) => `<span class="tech-chip">${esc(x.name)} · ${x.count}</span>`).join("")}</div>`
            : ""
        }
      </article>

      ${
        driftHtml
          ? `<div class="section-head"><h3 class="section-title">${esc(c.driftSection)}</h3></div>
             <article class="card"><div class="clean-list">${driftHtml}</div></article>`
          : ""
      }

      <div class="section-head"><h3 class="section-title">${esc(c.styleSection)}</h3></div>
      <article class="card">
        <div class="tag-cloud">
          ${p.workingStyle.map((w) => `<span class="source-chip">${esc(w)}</span>`).join("")}
        </div>
        <div class="redline-rows">
          ${(ov.customBoundaries.length ? ov.customBoundaries : p.externalBoundaries)
            .map((b) => `<div class="redline-item">${SVG.lock}<span>${esc(b)}</span></div>`)
            .join("")}
        </div>
      </article>
    </div>
  `;
}

function buildSessionRowsHtml(snap: DashboardSnapshot): string {
  const c = C().memory;
  const rows =
    state.sessionHits ??
    snap.sessions
      .filter((s) => state.sessionHarness === "all" || s.harness === state.sessionHarness)
      .slice(0, 18)
      .map((session) => ({ session, snippet: session.lastUserPrompt }));

  if (rows.length === 0) {
    return `<div class="empty-state">${esc(c.emptySessions)}</div>`;
  }

  return rows
    .map(({ session, snippet }) => {
      const isOpen = state.expandedSession?.session.id === session.id;
      const isLoading = state.loadingSessionId === session.id;
      const repoFolder = session.cwd ? session.cwd.split(/[\\/]/).pop() ?? "" : "";
      return `
        <article class="card">
          <div class="card-meta">
            <div class="meta-left">
              <span class="source-chip">${SVG.chat}<span>${esc(HARNESS_LABELS[session.harness] ?? session.harness)}</span></span>
              ${repoFolder ? `<span class="source-chip">${SVG.folder}<span>${esc(repoFolder)}</span></span>` : ""}
              <span class="time-label">${esc(c.turns(session.messageCount))}</span>
            </div>
            <span class="time-label">${esc(relTime(session.updatedAt))}</span>
          </div>
          <h2 class="card-title">${esc(session.title)}</h2>
          ${snippet ? `<div class="list-sub">${esc(snippet)}</div>` : ""}
          <div class="card-footer">
            <div class="footer-left">
              <button class="btn btn-primary" data-resume-session="${esc(session.id)}">${esc(c.resume)}</button>
              <button class="btn btn-ghost" data-inspect-session="${esc(session.id)}">${esc(isLoading ? c.reading : isOpen ? c.hideTurns : c.viewTurns)}</button>
            </div>
          </div>
          ${
            isOpen && state.expandedSession
              ? `<div class="drawer">${state.expandedSession.turns
                  .slice(-8)
                  .map(
                    (turn) => `
                    <div class="turn-box ${turn.role}">
                      <div class="tl-head"><strong>${turn.role === "user" ? esc(c.you) : "Agent"}</strong><span>${esc(relTime(turn.timestamp))}</span></div>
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
}

/**
 * Updates only the session list & harness filter pills inside Memory tab,
 * so typing in #session-search NEVER loses input focus or cursor position.
 */
function updateMemoryResultsOnly() {
  if (state.tab !== "memory" || !state.snapshot) return;
  const resultsEl = document.getElementById("session-results");
  if (!resultsEl) {
    renderMemoryTab(state.snapshot);
    return;
  }
  resultsEl.innerHTML = buildSessionRowsHtml(state.snapshot);
  for (const chip of document.querySelectorAll<HTMLButtonElement>("[data-harness]")) {
    chip.classList.toggle("active", chip.dataset.harness === state.sessionHarness);
  }
  const clearBtn = document.getElementById("btn-clear-search");
  if (clearBtn) clearBtn.classList.toggle("hidden", state.sessionQuery.length === 0);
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

  const agendaInboxCount = snap.agenda.length + snap.inbox.length;
  const agendaSection =
    agendaInboxCount > 0
      ? `
        <div class="section-head"><h3 class="section-title">${esc(c.agendaSection(agendaInboxCount))}</h3></div>
        <article class="card">
          <div class="clean-list">
            ${[...snap.agenda.slice(0, 5), ...snap.inbox.slice(0, 6)]
              .map(
                (s) => `
                <div class="list-row">
                  <div class="list-main">
                    <div class="list-title">
                      <span class="source-chip">${esc(s.ecosystem)}</span>
                      <span>${esc(s.title)}</span>
                    </div>
                    ${s.summary ? `<p class="list-sub">${esc(s.summary)}</p>` : ""}
                  </div>
                  <span class="time-label">${esc(relTime(s.dueAt || s.timestamp))}</span>
                </div>
              `,
              )
              .join("")}
          </div>
        </article>
      `
      : "";

  const priv = snap.privacy;
  const cfg = snap.config;

  const settingsForm = state.showSettings
    ? `
      <form id="cfg-form" class="card">
        <div class="toggle-row">
          <div>
            <div class="list-title">${esc(c.cfgPrivacyTitle)}</div>
            <div class="list-sub">${esc(c.cfgPrivacySub)}</div>
          </div>
          <label class="switch">
            <input id="cfg-privacy" type="checkbox" ${cfg.strictPrivacyMode ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div>
            <div class="list-title">${esc(c.cfgHeadlessTitle)}</div>
            <div class="list-sub">${esc(c.cfgHeadlessSub)}</div>
          </div>
          <label class="switch">
            <input id="cfg-headless" type="checkbox" ${cfg.autonomousHeadlessEnabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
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
        <div class="footer-left">
          <button type="submit" class="btn btn-primary">${esc(c.saveCfg)}</button>
        </div>
      </form>
    `
    : "";

  $content.innerHTML = `
    <div class="view-wrap stack">
      <div class="search-wrap">
        <span class="search-icon">${SVG.search}</span>
        <input id="session-search" class="search-input" type="text" autocomplete="off" placeholder="${esc(c.searchPh)}" value="${esc(state.sessionQuery)}" />
        <button id="btn-clear-search" class="search-clear ${state.sessionQuery ? "" : "hidden"}" type="button" aria-label="Clear">${SVG.close}</button>
      </div>

      <div class="filter-row" style="margin-bottom:0">
        ${harnesses
          .map(
            (h) =>
              `<button class="filter-chip ${state.sessionHarness === h.id ? "active" : ""}" data-harness="${h.id}">${esc(h.label)}</button>`,
          )
          .join("")}
      </div>

      <div id="session-results" class="stack">${buildSessionRowsHtml(snap)}</div>

      ${agendaSection}

      <div class="section-head">
        <h3 class="section-title">${esc(c.privacySection)}</h3>
        <button class="btn btn-ghost" id="btn-toggle-settings">${SVG.sliders}<span>${esc(state.showSettings ? c.hideConfig : c.configure)}</span></button>
      </div>

      <article class="card privacy-card">
        <div class="privacy-head">
          <span class="privacy-badge">${SVG.shield}<span>${esc(c.shieldBadge)}</span></span>
          <span class="weight-pill">${esc(c.telemetryZero(priv.externalTelemetryEndpoints))}</span>
        </div>
        <p class="list-sub" style="margin:0">${esc(c.shieldDesc)}</p>
        <div class="privacy-path" title="${esc(priv.localDataDir)}">${esc(priv.localDataDir)}</div>
      </article>

      ${settingsForm}

      <article class="card">
        <div class="clean-list">
          ${snap.connectors
            .map((conn) => {
              return `
                <div class="list-row">
                  <div class="list-main">
                    <div class="list-title">${esc(conn.label)}</div>
                    <p class="list-sub">${esc(conn.detail)}</p>
                    ${conn.state === "needs_auth" ? `<p class="list-sub mono">${esc(conn.setupHint)}</p>` : ""}
                  </div>
                  <span class="conn-state ${esc(conn.state)}">
                    <span class="status-dot"></span>
                    <span>${esc(stMap[conn.state] ?? conn.state)}</span>
                  </span>
                </div>
              `;
            })
            .join("")}
        </div>
      </article>
    </div>
  `;
}

document.addEventListener("click", (ev) => {
  const el = (ev.target as HTMLElement)?.closest<HTMLElement>(
    "[data-tab],[data-filter],[data-harness],[data-toggle-card],[data-local-run],[data-deep-run],[data-chat-card],[data-approve-card],[data-item-action],[data-open-url],[data-inspect-session],[data-resume-session],[data-remove-goal],#btn-propose-from-persona,#btn-toggle-add-goal,#btn-cancel-goal,#btn-toggle-settings,#btn-clear-search,#toast-undo",
  );
  if (!el) return;

  if (el.id === "toast-undo" && state.lastUndoKey) {
    const key = state.lastUndoKey;
    $toast.classList.add("hidden");
    state.lastUndoKey = null;
    void runItemAction(key, "restore");
    return;
  }
  if (el.id === "btn-clear-search") {
    state.sessionQuery = "";
    state.sessionHits = null;
    const input = document.getElementById("session-search") as HTMLInputElement | null;
    if (input) {
      input.value = "";
      input.focus();
    }
    updateMemoryResultsOnly();
    return;
  }
  if (el.dataset.tab) {
    state.tab = el.dataset.tab as TabId;
    $content.scrollTop = 0;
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
    if (state.sessionQuery.trim()) {
      void runSessionSearch();
    } else {
      state.sessionHits = null;
      updateMemoryResultsOnly();
    }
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
    void runAutonomous(el.dataset.localRun || null, el.dataset.anchor || "", "local");
    return;
  }
  if (el.dataset.deepRun !== undefined) {
    void runAutonomous(el.dataset.deepRun || null, el.dataset.anchor || "", "auto");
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
    const clearBtn = document.getElementById("btn-clear-search");
    if (clearBtn) clearBtn.classList.toggle("hidden", target.value.length === 0);
    if (searchDebounce) clearTimeout(searchDebounce);
    if (!target.value.trim()) {
      state.sessionHits = null;
      updateMemoryResultsOnly();
      return;
    }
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

app.onteardown = async () => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  return {};
};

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
