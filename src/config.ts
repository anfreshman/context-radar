import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { t, type LanguageSetting, type Locale } from "./i18n.ts";
import type { PersonaOverrides, RadarConfig } from "./types.ts";

const POINTER_FILE = path.join(os.homedir(), ".gemini", "config", ".context-radar-data-dir");
const PLUGIN_DATA_DIR = path.join(os.homedir(), ".gemini", "antigravity", "plugin_data", "context-radar");
const DEFAULT_DATA_DIR = path.join(os.homedir(), ".gemini", "config", "context-radar-data");

function isInsideTempDir(targetPath: string): boolean {
  const normTarget = path.resolve(targetPath).toLowerCase();
  const normTmp = path.resolve(os.tmpdir()).toLowerCase();
  return normTarget === normTmp || normTarget.startsWith(`${normTmp}${path.sep}`);
}

export function resolveDataDir(explicitDir?: string): string {
  // Inside a spawned autonomous worker, always bind back to the parent's radar.db
  // instead of splitting state into antigravity-cli's separate PLUGIN_DATA folder.
  const workerOverride =
    process.env.CONTEXT_RADAR_INSIDE_WORKER === "1" ? process.env.CONTEXT_RADAR_DATA_DIR?.trim() : "";
  const candidate =
    workerOverride || explicitDir?.trim() || process.env.CONTEXT_RADAR_DATA_DIR?.trim() || process.env.PLUGIN_DATA?.trim();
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
    if (
      !workerOverride &&
      !isInsideTempDir(candidate) &&
      process.env.CONTEXT_RADAR_NO_POINTER !== "1" &&
      !(isCliDataDir && pointerAlreadyHasDb)
    ) {
      try {
        mkdirSync(path.dirname(POINTER_FILE), { recursive: true });
        writeFileSync(POINTER_FILE, candidate, "utf8");
      } catch {
        // Ignore pointer write errors in restricted environments.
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
    // Fall back to known Antigravity plugin data dir.
  }
  if (existsSync(PLUGIN_DATA_DIR)) {
    return PLUGIN_DATA_DIR;
  }
  mkdirSync(DEFAULT_DATA_DIR, { recursive: true });
  return DEFAULT_DATA_DIR;
}

function defaultWorkspaceRoots(): string[] {
  const home = os.homedir();
  const candidates = [
    path.join(home, "code"),
    path.join(home, "Code"),
    path.join(home, "projects"),
    path.join(home, "Projects"),
    path.join(home, "workspace"),
    path.join(home, "dev"),
  ];
  const seen = new Set<string>();
  const roots: string[] = [];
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

export function defaultConfig(): RadarConfig {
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
    language: "auto",
  };
}

export function configPath(dataDir: string): string {
  return path.join(dataDir, "config.json");
}

export function googleTokenPath(dataDir: string): string {
  return path.join(dataDir, "google-tokens.json");
}

export function personaOverridesPath(dataDir: string): string {
  return path.join(dataDir, "persona-overrides.json");
}

export function loadConfig(dataDir: string): RadarConfig {
  const defaults = defaultConfig();
  const file = configPath(dataDir);
  if (!existsSync(file)) return defaults;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as Partial<RadarConfig>;
    const lang = parsed.language;
    const validLang: LanguageSetting = lang === "zh" || lang === "en" || lang === "auto" ? lang : "auto";
    const roots = Array.isArray(parsed.workspaceRoots)
      ? parsed.workspaceRoots
      : typeof parsed.workspaceRoots === "string"
        ? [parsed.workspaceRoots]
        : defaults.workspaceRoots;
    return {
      ...defaults,
      ...parsed,
      workspaceRoots: roots,
      ignoredRepos: Array.isArray(parsed.ignoredRepos) ? parsed.ignoredRepos : defaults.ignoredRepos,
      strictPrivacyMode: parsed.strictPrivacyMode !== false,
      autonomousHeadlessEnabled: parsed.autonomousHeadlessEnabled !== false,
      language: validLang,
    };
  } catch {
    return defaults;
  }
}

export function saveConfig(dataDir: string, patch: Partial<RadarConfig>): RadarConfig {
  const current = loadConfig(dataDir);
  const next: RadarConfig = {
    ...current,
    ...patch,
    workspaceRoots: patch.workspaceRoots
      ? patch.workspaceRoots.map((s) => s.trim()).filter(Boolean)
      : current.workspaceRoots,
    ignoredRepos: patch.ignoredRepos ? patch.ignoredRepos.map((s) => s.trim()).filter(Boolean) : current.ignoredRepos,
  };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(configPath(dataDir), JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function defaultExternalBoundaries(lang: Locale): string[] {
  return [
    t(lang, "不擅自提交 / 合并 / 评论 PR 或执行 git push", "Never submit/merge/comment on PRs or run git push without approval"),
    t(lang, "不擅自对外发送飞书消息、邮件或日程邀请", "Never send Feishu messages, emails, or calendar invites automatically"),
    t(lang, "不擅自上传发布作品、发包或修改远端生产状态", "Never publish artifacts/packages or mutate remote production state"),
    t(lang, "不擅自下单、支付或触发任何外部不可逆操作", "Never place orders, make payments, or trigger irreversible external actions"),
  ];
}

export function defaultPersonaOverrides(): PersonaOverrides {
  return {
    customGoals: [],
    antiGoals: [],
    workingStyleNotes: [],
    customBoundaries: [],
  };
}

export function loadPersonaOverrides(dataDir: string): PersonaOverrides {
  const defaults = defaultPersonaOverrides();
  const file = personaOverridesPath(dataDir);
  if (!existsSync(file)) return defaults;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as Partial<PersonaOverrides>;
    return {
      customGoals: Array.isArray(parsed.customGoals) ? parsed.customGoals : defaults.customGoals,
      antiGoals: Array.isArray(parsed.antiGoals) ? parsed.antiGoals : defaults.antiGoals,
      workingStyleNotes: Array.isArray(parsed.workingStyleNotes) ? parsed.workingStyleNotes : defaults.workingStyleNotes,
      customBoundaries: Array.isArray(parsed.customBoundaries) ? parsed.customBoundaries : defaults.customBoundaries,
    };
  } catch {
    return defaults;
  }
}

export function savePersonaOverrides(dataDir: string, patch: Partial<PersonaOverrides>): PersonaOverrides {
  const current = loadPersonaOverrides(dataDir);
  const next: PersonaOverrides = {
    customGoals: patch.customGoals !== undefined ? patch.customGoals : current.customGoals,
    antiGoals: patch.antiGoals !== undefined ? patch.antiGoals.map((s) => s.trim()).filter(Boolean) : current.antiGoals,
    workingStyleNotes:
      patch.workingStyleNotes !== undefined
        ? patch.workingStyleNotes.map((s) => s.trim()).filter(Boolean)
        : current.workingStyleNotes,
    customBoundaries:
      patch.customBoundaries !== undefined
        ? patch.customBoundaries.map((s) => s.trim()).filter(Boolean)
        : current.customBoundaries,
  };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(personaOverridesPath(dataDir), JSON.stringify(next, null, 2), "utf8");
  return next;
}
