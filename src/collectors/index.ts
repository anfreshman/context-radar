import { buildFeedCards, deriveDidAndStopped, deriveThreadSourceTags, dispatchAutonomousWorkers, proposeAutonomousMissions, runLocalAutonomousPass } from "../autonomy.ts";
import { loadPersonaOverrides } from "../config.ts";
import type { RadarDB } from "../db.ts";
import { ecoLabel, formatRelativeLocale, resolveLocale, t, type Locale } from "../i18n.ts";
import { analyzeUserPersona } from "../persona.ts";
import { buildPrivacyAudit } from "../privacy.ts";
import type {
  ConnectorHealth,
  DashboardSnapshot,
  Ecosystem,
  Priority,
  RadarConfig,
  SessionHarness,
  SessionRecord,
  SignalItem,
  SyncReport,
  ThreadSummary,
} from "../types.ts";
import {
  anchorForCwd,
  anchorForRepo,
  cleanText,
  extractFeishuDocAnchor,
  extractGoogleDocAnchor,
  formatRelativeZh,
  hoursSince,
  normalizePath,
  prettyPath,
  repoNameFromCwd,
} from "../utils.ts";
import { collectFeishu } from "./feishu.ts";
import { collectGithub } from "./github.ts";
import { collectGoogle } from "./google.ts";
import { collectSessions } from "./sessions.ts";
import { collectSoulfish } from "./soulfish.ts";
import { collectWorkspace } from "./workspace.ts";

export async function runFullSync(
  db: RadarDB,
  dataDir: string,
  config: RadarConfig,
  sources?: Ecosystem[],
): Promise<SyncReport> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const target = new Set<Ecosystem>(
    sources && sources.length > 0 ? sources : ["sessions", "workspace", "github", "feishu", "google", "soulfish"],
  );

  const lang = resolveLocale(config.language);
  let sessionsIndexed = 0;
  let signalsUpserted = 0;
  const connectors: ConnectorHealth[] = [];

  if (target.has("sessions")) {
    const res = await safeCollect("sessions", ecoLabel("sessions", lang), db, lang, () => collectSessions(db, config, lang));
    sessionsIndexed = res.extraCount;
    connectors.push(res.health);
  }

  const parallelJobs: Promise<void>[] = [];
  if (target.has("workspace")) {
    parallelJobs.push(
      safeCollect("workspace", ecoLabel("workspace", lang), db, lang, () => collectWorkspace(db, config, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      }),
    );
  }
  if (target.has("github")) {
    parallelJobs.push(
      safeCollect("github", ecoLabel("github", lang), db, lang, () => collectGithub(db, config, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      }),
    );
  }
  if (target.has("feishu")) {
    parallelJobs.push(
      safeCollect("feishu", ecoLabel("feishu", lang), db, lang, () => collectFeishu(db, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      }),
    );
  }
  if (target.has("google")) {
    parallelJobs.push(
      safeCollect("google", ecoLabel("google", lang), db, lang, () => collectGoogle(db, dataDir, config, lang)).then(
        (r) => {
          signalsUpserted += r.extraCount;
          connectors.push(r.health);
        },
      ),
    );
  }
  if (target.has("soulfish")) {
    parallelJobs.push(
      safeCollect("soulfish", ecoLabel("soulfish", lang), db, lang, () => collectSoulfish(db, lang)).then((r) => {
        signalsUpserted += r.extraCount;
        connectors.push(r.health);
      }),
    );
  }

  await Promise.all(parallelJobs);
  const finishedMs = Date.now();
  const finishedAt = new Date(finishedMs).toISOString();
  db.setKv("last_sync_at", finishedAt);

  const threads = computeThreads(db, { lang });
  const overrides = loadPersonaOverrides(dataDir);
  const persona = analyzeUserPersona(db, config, overrides, lang);
  const missionsProposed = proposeAutonomousMissions(db, persona, threads, lang);
  const { roundsExecuted } = await runLocalAutonomousPass(db, undefined, lang);
  const workersLaunched = dispatchAutonomousWorkers(db, dataDir, config);

  return {
    startedAt,
    finishedAt,
    durationMs: Date.now() - startedMs,
    connectors: db.listConnectors(),
    sessionsIndexed,
    signalsUpserted,
    threadsComputed: threads.length,
    missionsProposed,
    localRoundsExecuted: roundsExecuted + workersLaunched,
  };
}

async function safeCollect(
  id: Ecosystem,
  label: string,
  db: RadarDB,
  lang: Locale,
  fn: () => Promise<{ health: ConnectorHealth; indexedCount?: number; signalCount?: number }>,
): Promise<{ health: ConnectorHealth; extraCount: number }> {
  try {
    const res = await fn();
    return { health: res.health, extraCount: res.indexedCount ?? res.signalCount ?? 0 };
  } catch (err: any) {
    const health: ConnectorHealth = {
      id,
      label,
      state: "error",
      detail: cleanText(String(err?.message ?? err), 160),
      itemCount: 0,
      lastSyncAt: new Date().toISOString(),
      setupHint: t(lang, "请检查本地 CLI 或网络状态后重试同步", "Check local CLI or network connectivity and retry sync"),
    };
    db.upsertConnector(health);
    return { health, extraCount: 0 };
  }
}

interface ThreadBucket {
  anchorKey: string;
  signals: SignalItem[];
  sessions: SessionRecord[];
  cwds: string[];
  repos: string[];
}

function priorityRank(p: Priority): number {
  return p === "P0" ? 3 : p === "P1" ? 2 : 1;
}

export function computeThreads(
  db: RadarDB,
  options: { focusCwd?: string; limit?: number; includeDone?: boolean; lang?: Locale } = {},
): ThreadSummary[] {
  const lang = options.lang ?? "zh";
  const now = Date.now();
  const signals = db.listSignals({ includeDone: false });
  const sessions = db.listSessions({ limit: 120 });
  const states = db.getAllItemStates();

  // Map normalized local directories and basenames to GitHub repos discovered by workspace collector.
  const repoByNormCwd = new Map<string, string>();
  const repoByBaseName = new Map<string, string>();
  const cwdByRepo = new Map<string, string>();

  for (const sig of signals) {
    if (sig.cwd && sig.repo) {
      repoByNormCwd.set(normalizePath(sig.cwd), sig.repo);
      const base = repoNameFromCwd(sig.cwd).toLowerCase();
      if (base) repoByBaseName.set(base, sig.repo);
      cwdByRepo.set(sig.repo.toLowerCase(), sig.cwd);
    }
  }

  const buckets = new Map<string, ThreadBucket>();
  const getBucket = (anchorKey: string): ThreadBucket => {
    let b = buckets.get(anchorKey);
    if (!b) {
      b = { anchorKey, signals: [], sessions: [], cwds: [], repos: [] };
      buckets.set(anchorKey, b);
    }
    return b;
  };

  for (const sig of signals) {
    // Cluster all signals sharing a repo (PRs + local dirty branch + bookmarks) into one cohesive project thread.
    const resolvedRepo =
      sig.repo || (sig.cwd ? repoByNormCwd.get(normalizePath(sig.cwd)) || "" : "");
    const key = resolvedRepo ? anchorForRepo(resolvedRepo) : sig.anchorKey;
    const b = getBucket(key);
    b.signals.push(sig);
    if (sig.cwd) b.cwds.push(sig.cwd);
    if (resolvedRepo) b.repos.push(resolvedRepo);
  }

  // Attach recent sessions (last 14 days) to matching buckets or create workspace threads.
  for (const sess of sessions) {
    const ageH = hoursSince(sess.updatedAt, now);
    if (ageH > 14 * 24) continue;

    let key = "";
    const normCwd = sess.cwd ? normalizePath(sess.cwd) : "";
    const matchedRepo = sess.repos.find((r) => buckets.has(anchorForRepo(r)));
    if (normCwd && repoByNormCwd.has(normCwd)) {
      key = anchorForRepo(repoByNormCwd.get(normCwd)!);
    } else if (sess.cwd) {
      const base = repoNameFromCwd(sess.cwd).toLowerCase();
      if (base && repoByBaseName.has(base)) {
        key = anchorForRepo(repoByBaseName.get(base)!);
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
  const results: ThreadSummary[] = [];

  for (const b of buckets.values()) {
    const state = states.get(b.anchorKey) ?? { status: "active" as const, pinned: false, snoozedUntil: "" };
    if (!options.includeDone && state.status !== "active") continue;

    // Sort signals inside bucket by priority then timestamp desc.
    b.signals.sort((x, y) => {
      const pr = priorityRank(y.priority) - priorityRank(x.priority);
      if (pr !== 0) return pr;
      return Date.parse(y.timestamp) - Date.parse(x.timestamp);
    });
    b.sessions.sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt));

    const repo = b.repos[0] ?? "";
    const cwd = b.cwds[0] ?? (repo ? cwdByRepo.get(repo.toLowerCase()) ?? "" : "");
    const ecosystems = [...new Set<Ecosystem>([...b.signals.map((s) => s.ecosystem), ...(b.sessions.length ? (["sessions"] as Ecosystem[]) : [])])];
    const harnesses = [...new Set<SessionHarness>(b.sessions.map((s) => s.harness))];

    const latestTs = [
      ...b.signals.map((s) => s.timestamp),
      ...b.sessions.map((s) => s.updatedAt),
    ]
      .filter(Boolean)
      .sort((a, z) => Date.parse(z) - Date.parse(a))[0] ?? new Date(now).toISOString();

    let priority: Priority = "P2";
    for (const s of b.signals) {
      if (priorityRank(s.priority) > priorityRank(priority)) priority = s.priority;
    }
    if (priority === "P2" && b.sessions.length > 0 && hoursSince(latestTs, now) <= 24) {
      priority = "P1";
    }

    // Due-time urgency boost.
    let urgentDueBoost = 0;
    let soonestDueSig: SignalItem | null = null;
    for (const s of b.signals) {
      if (!s.dueAt) continue;
      const hrs = (Date.parse(s.dueAt) - now) / 3_600_000;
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
      baseScore + pinnedBoost + multiEcoBoost + crossAgentBoost + recencyBoost + urgentDueBoost + cwdMatchBoost,
    );

    const title = pickThreadTitle(b, repo, cwd, lang);
    const whyNow = buildWhyNow(b, harnesses, soonestDueSig, title, now, lang);

    const evidence: ThreadSummary["evidence"] = [];
    for (const s of b.signals.slice(0, 5)) {
      evidence.push({
        label: s.sourceRef || s.title,
        kind: s.kind,
        url: s.url,
        timestamp: s.timestamp,
        source: s.ecosystem,
      });
    }
    for (const sess of b.sessions.slice(0, 3)) {
      evidence.push({
        label: `[${sess.harness}] ${cleanText(sess.title, 44)}`,
        kind: "session",
        url: `file:///${prettyPath(sess.filePath)}`,
        timestamp: sess.updatedAt,
        source: sess.harness,
      });
    }

    const draftThread: ThreadSummary = {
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
        gitBranch: s.gitBranch,
      })),
      signals: b.signals.slice(0, 8),
      whyNow,
      didSummary: "",
      stoppedAt: "",
      sourceTags: [],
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

function pickThreadTitle(b: ThreadBucket, repo: string, cwd: string, lang: Locale): string {
  const topSig = b.signals[0];
  if (repo) {
    if (topSig && (topSig.kind === "pr" || topSig.kind === "review" || topSig.kind === "issue")) {
      const prCount = b.signals.filter((s) => s.kind === "pr" || s.kind === "review").length;
      if (prCount === 1) return cleanText(topSig.title, 96);
      return t(lang, `${repo}（${prCount} 个开放 PR / 活跃工作区）`, `${repo} (${prCount} open PRs / active workspace)`);
    }
    return repo;
  }
  if (topSig) {
    if (lang === "en" && topSig.kind === "git_dirty" && /[\u4e00-\u9fff]/.test(topSig.title)) {
      const base = repoNameFromCwd(topSig.cwd) || "repo";
      const br = String(topSig.rawMeta?.branch ?? "HEAD").replace("未初始提交", "unborn");
      const n = Number(topSig.rawMeta?.modifiedCount ?? 1);
      return `${base} (${br}) has ${n} uncommitted changes`;
    }
    if (lang === "zh" && topSig.kind === "git_dirty" && !/[\u4e00-\u9fff]/.test(topSig.title)) {
      const base = repoNameFromCwd(topSig.cwd) || "repo";
      const br = String(topSig.rawMeta?.branch ?? "HEAD").replace("unborn", "未初始提交");
      const n = Number(topSig.rawMeta?.modifiedCount ?? 1);
      return `${base}（${br}）有 ${n} 个未提交改动`;
    }
    return cleanText(topSig.title, 96);
  }
  if (cwd) {
    const name = repoNameFromCwd(cwd);
    const latestSess = b.sessions[0];
    return latestSess ? `${name} · ${cleanText(latestSess.title, 56)}` : name;
  }
  return cleanText(b.sessions[0]?.title ?? b.anchorKey, 96);
}

function buildWhyNow(
  b: ThreadBucket,
  harnesses: SessionHarness[],
  soonestDueSig: SignalItem | null,
  threadTitle: string,
  now: number,
  lang: Locale,
): string {
  const reasons: string[] = [];

  if (soonestDueSig?.dueAt) {
    const kindLbl = soonestDueSig.kind === "calendar" ? t(lang, "日程", "Event") : t(lang, "截止", "Due");
    reasons.push(`${kindLbl} ${formatRelativeLocale(soonestDueSig.dueAt, lang, now)}`);
  }

  const p0Github = b.signals.find((s) => s.ecosystem === "github" && s.priority === "P0");
  if (p0Github) {
    reasons.push(`${t(lang, "GitHub 需立即处理", "GitHub action needed")}: ${cleanText(p0Github.summary, 64)}`);
  } else {
    const openPrs = b.signals.filter((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
    if (openPrs.length > 0) {
      reasons.push(
        t(
          lang,
          `${openPrs.length} 个开放 PR（${cleanText(openPrs[0].summary, 48)}）`,
          `${openPrs.length} open PR(s) (${cleanText(openPrs[0].summary, 48)})`,
        ),
      );
    }
  }

  const dirty = b.signals.find((s) => s.kind === "git_dirty");
  if (dirty) {
    const desc =
      dirty.title === threadTitle
        ? `${t(lang, "改动文件", "Changed files")}: ${dirty.summary}`
        : dirty.title;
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
          `跨 Agent 活跃（${harnesses.join(" + ")}，最近 ${rel}）`,
          `Cross-agent active (${harnesses.join(" + ")}, ${rel})`,
        ),
      );
    } else {
      reasons.push(t(lang, `${latest.harness} 会话 ${rel} 活跃`, `${latest.harness} active ${rel}`));
    }
  }

  return reasons.slice(0, 3).join(" · ") || t(lang, "近期活跃主线", "Recently active thread");
}

export function buildDashboardSnapshot(
  db: RadarDB,
  dataDir: string,
  config: RadarConfig,
  focusCwd?: string,
  hintLocale?: string,
): DashboardSnapshot {
  const now = Date.now();
  const locale = resolveLocale(config.language, hintLocale);
  const threads = computeThreads(db, { focusCwd, limit: 40, lang: locale });
  const sessions = db.listSessions({ limit: 80 });
  const sessionCounts = db.countSessions();
  const allSignals = db.listSignals({ includeDone: false });

  const agenda = allSignals
    .filter((s) => s.kind === "calendar" || (s.kind === "task" && Boolean(s.dueAt)))
    .sort((a, b) => Date.parse(a.dueAt || a.timestamp) - Date.parse(b.dueAt || b.timestamp))
    .slice(0, 30);

  const inbox = allSignals
    .filter((s) => s.kind === "email" || s.kind === "message" || s.kind === "task" || s.kind === "doc" || s.kind === "bookmark")
    .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority) || Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, 40);

  const upcomingEvents = agenda.filter((a) => {
    const ts = Date.parse(a.dueAt || a.timestamp);
    return Number.isFinite(ts) && ts >= now - 30 * 60_000 && ts <= now + 72 * 3_600_000;
  }).length;

  const unreadMessages = inbox.filter((i) => i.kind === "email" || i.kind === "message").length;

  const connectors = ensureAllConnectorsListed(db.listConnectors(), locale);
  const personaOverrides = loadPersonaOverrides(dataDir);
  const persona = analyzeUserPersona(db, config, personaOverrides, locale);
  const { activeCards, silentCompleted } = buildFeedCards(db, threads, persona, locale);
  const missions = db.listMissions({ limit: 50 });
  const privacy = buildPrivacyAudit(config, dataDir);
  const { googleClientSecret, ...publicConfig } = config;

  return {
    generatedAt: new Date(now).toISOString(),
    dataDir,
    locale,
    counts: {
      p0: activeCards.filter((c) => c.tier === "P0").length,
      p1: activeCards.filter((c) => c.tier === "P1").length,
      p2: activeCards.filter((c) => c.tier === "P2").length,
      needsHuman: activeCards.filter((c) => c.stage === "needs_human").length,
      autonomousActive: activeCards.filter((c) => c.stage === "autonomous").length,
      completedSilent: silentCompleted.length,
      activeThreads: threads.length,
      sessionsTotal: sessionCounts.total,
      sessionsRecent7d: sessionCounts.recent7d,
      upcomingEvents,
      unreadMessages,
    },
    privacy,
    persona,
    personaOverrides,
    feedCards: activeCards,
    silentCompleted,
    missions,
    connectors,
    threads,
    sessions,
    agenda,
    inbox,
    config: {
      ...publicConfig,
      hasGoogleClientSecret: Boolean(googleClientSecret),
    },
  };
}

function ensureAllConnectorsListed(existing: ConnectorHealth[], lang: Locale): ConnectorHealth[] {
  const hints: Record<Ecosystem, string> = {
    sessions: t(lang, "自动扫描本机 Antigravity / Codex / Claude Code / OpenClaw 会话", "Auto-indexes local Antigravity / Codex / Claude Code / OpenClaw sessions"),
    workspace: t(lang, "扫描本地代码目录的未提交变更与分支", "Scans local workspace roots for dirty trees & unpushed branches"),
    github: t(lang, "运行 gh auth login 登录 GitHub CLI", "Run `gh auth login` to connect GitHub CLI"),
    feishu: t(lang, "运行 lark-cli auth login 完成飞书授权", "Run `lark-cli auth login` to connect Feishu/Lark"),
    google: t(lang, "启用官方 Google 插件桥接，或运行 google-login.mjs 直连", "Enable official Google Workspace plugins or run scripts/google-login.mjs"),
    soulfish: t(lang, "检测到本地收藏库时自动只读接入", "Optional local bookmark vault (auto-connected when present)"),
  };
  const order: Ecosystem[] = ["sessions", "workspace", "github", "feishu", "google", "soulfish"];
  const byId = new Map(existing.map((c) => [c.id, c]));
  const list: ConnectorHealth[] = [];
  for (const id of order) {
    const found = byId.get(id);
    if (id === "soulfish" && (!found || found.state === "unavailable")) continue;
    if (found) {
      const hasCjk = /[\u4e00-\u9fff]/.test(found.detail);
      const mismatch = (lang === "en" && hasCjk) || (lang === "zh" && !hasCjk && /[A-Za-z]/.test(found.detail));
      const detail = mismatch
        ? found.state === "needs_auth"
          ? hints[id]
          : t(lang, `已同步 ${found.itemCount} 条记录`, `${found.itemCount} item(s) indexed locally`)
        : found.detail;
      list.push({
        ...found,
        label: ecoLabel(id, lang),
        detail,
        setupHint: mismatch ? hints[id] : found.setupHint,
      });
    } else {
      list.push({
        id,
        label: ecoLabel(id, lang),
        state: "partial",
        detail: t(lang, "尚未同步，点击右上角「同步」初始化", 'Not synced yet — click "Sync" to initialize'),
        itemCount: 0,
        lastSyncAt: "",
        setupHint: hints[id],
      });
    }
  }
  return list;
}
