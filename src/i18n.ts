export type Locale = "zh" | "en";
export type LanguageSetting = "auto" | Locale;

export function detectSystemLocale(): Locale {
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

export function resolveLocale(setting?: LanguageSetting, hintLocale?: string): Locale {
  if (setting === "zh" || setting === "en") return setting;
  if (hintLocale) return hintLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
  return detectSystemLocale();
}

export function t(lang: Locale, zh: string, en: string): string {
  return lang === "zh" ? zh : en;
}

export function formatRelativeLocale(isoTime: string, lang: Locale, now = Date.now()): string {
  const ts = Date.parse(isoTime);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.round((now - ts) / 60_000);
  if (diffMin < 0) {
    const ahead = -diffMin;
    if (ahead < 60) return lang === "zh" ? `${ahead}分钟后` : `in ${ahead}m`;
    if (ahead < 1440) return lang === "zh" ? `${Math.round(ahead / 60)}小时后` : `in ${Math.round(ahead / 60)}h`;
    return lang === "zh" ? `${Math.round(ahead / 1440)}天后` : `in ${Math.round(ahead / 1440)}d`;
  }
  if (diffMin < 2) return lang === "zh" ? "刚刚" : "just now";
  if (diffMin < 60) return lang === "zh" ? `${diffMin}分钟前` : `${diffMin}m ago`;
  if (diffMin < 1440) return lang === "zh" ? `${Math.round(diffMin / 60)}小时前` : `${Math.round(diffMin / 60)}h ago`;
  return lang === "zh" ? `${Math.round(diffMin / 1440)}天前` : `${Math.round(diffMin / 1440)}d ago`;
}

export function ecoLabel(id: string, lang: Locale): string {
  const map: Record<string, [string, string]> = {
    sessions: ["跨 Agent 会话", "Cross-Agent Sessions"],
    workspace: ["本地 Git 工作区", "Local Git Workspaces"],
    github: ["GitHub（PR / Issue）", "GitHub (PR / Issue)"],
    feishu: ["飞书（日程/任务/消息）", "Feishu / Lark"],
    google: ["Google（Gmail/日历/Drive）", "Google Workspace"],
    soulfish: ["本地收藏库", "Local Bookmarks"],
  };
  const pair = map[id];
  return pair ? (lang === "zh" ? pair[0] : pair[1]) : id;
}

export function sourceTagLabel(id: string, lang: Locale): string {
  const map: Record<string, [string, string]> = {
    antigravity: ["Antigravity", "Antigravity"],
    "antigravity-cli": ["AGY CLI", "AGY CLI"],
    codex: ["Codex", "Codex"],
    claude: ["Claude", "Claude"],
    openclaw: ["OpenClaw", "OpenClaw"],
    github: ["GitHub", "GitHub"],
    workspace: ["本地工作区", "Workspace"],
    feishu: ["飞书", "Feishu"],
    google: ["Google", "Google"],
    soulfish: ["收藏库", "Bookmarks"],
    sessions: ["跨会话", "Sessions"],
  };
  const pair = map[id];
  return pair ? (lang === "zh" ? pair[0] : pair[1]) : id;
}
