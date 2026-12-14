import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { RadarDB } from "../db.ts";
import { ecoLabel, resolveLocale, t, type Locale } from "../i18n.ts";
import type { ConnectorHealth, Priority, RadarConfig, SignalItem } from "../types.ts";
import { anchorForCwd, anchorForRepo, cleanText, hoursSince, normalizePath, prettyPath, repoNameFromCwd, runCli, stableId } from "../utils.ts";

function parseGithubRepoFromRemote(remoteUrl: string): string {
  const trimmed = remoteUrl.trim();
  const httpsMatch = /github\.com[:/]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i.exec(trimmed);
  return httpsMatch ? httpsMatch[1] : "";
}

function discoverGitRepos(roots: string[], extraCwds: string[]): string[] {
  const seen = new Set<string>();
  const repos: string[] = [];

  const addIfRepo = (dir: string) => {
    if (!dir || !existsSync(path.join(dir, ".git"))) return;
    const key = normalizePath(dir);
    if (seen.has(key)) return;
    seen.add(key);
    repos.push(dir);
  };

  for (const root of roots) {
    if (!existsSync(root)) continue;
    addIfRepo(root);
    let entries;
    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const child = path.join(root, entry.name);
      addIfRepo(child);
    }
  }

  for (const cwd of extraCwds) {
    addIfRepo(cwd);
  }
  return repos.slice(0, 60);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      out[current] = await fn(items[current]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function collectWorkspace(
  db: RadarDB,
  config: RadarConfig,
  langOverride?: Locale,
): Promise<{ health: ConnectorHealth; signalCount: number }> {
  const lang = langOverride ?? resolveLocale(config.language);
  const nowIso = new Date().toISOString();
  const recentSessionCwds = db
    .listSessions({ limit: 40 })
    .map((s) => s.cwd)
    .filter(Boolean);

  const repoDirs = discoverGitRepos(config.workspaceRoots, recentSessionCwds);
  const ignored = new Set(config.ignoredRepos.map((s) => s.toLowerCase()));
  const signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];

  await mapLimit(repoDirs, 6, async (repoDir) => {
    const baseName = repoNameFromCwd(repoDir);
    if (ignored.has(baseName.toLowerCase())) return;

    const [statusRes, logRes, remoteRes] = await Promise.all([
      runCli("git", ["status", "--porcelain=v1", "-b"], { cwd: repoDir, timeoutMs: 6000 }),
      runCli("git", ["log", "-1", "--format=%cI%x1f%s"], { cwd: repoDir, timeoutMs: 6000 }),
      runCli("git", ["remote", "get-url", "origin"], { cwd: repoDir, timeoutMs: 5000 }),
    ]);
    if (!statusRes.ok) return;

    const lines = statusRes.stdout.split(/\r?\n/).filter(Boolean);
    const branchLine = lines[0] ?? "";
    const fileLines = lines.slice(1);
    const noCommitsMatch = /^##\s+No commits yet on\s+([^\s.]+)/i.exec(branchLine);
    const detachedMatch = /^##\s+HEAD\s+\(no branch\)/i.exec(branchLine);
    const branchMatch = /^##\s+([^\s.]+)(?:\.\.\.([^\s]+))?(?:\s+\[(.+)\])?/.exec(branchLine);
    const branch = noCommitsMatch
      ? `${noCommitsMatch[1]} (${t(lang, "未初始提交", "unborn")})`
      : detachedMatch
        ? "detached HEAD"
        : (branchMatch?.[1] ?? "HEAD");
    const trackInfo = branchMatch?.[3] ?? "";
    const aheadMatch = /ahead\s+(\d+)/i.exec(trackInfo);
    const behindMatch = /behind\s+(\d+)/i.exec(trackInfo);
    const ahead = aheadMatch ? Number(aheadMatch[1]) : 0;
    const behind = behindMatch ? Number(behindMatch[1]) : 0;

    const [commitDateRaw, commitSubjectRaw] = (logRes.ok ? logRes.stdout.trim() : "").split("\x1f");
    const lastCommitAt = commitDateRaw || nowIso;
    const lastCommitSubject = cleanText(commitSubjectRaw || "", 120);
    const githubRepo = remoteRes.ok ? parseGithubRepoFromRemote(remoteRes.stdout) : "";
    if (githubRepo && ignored.has(githubRepo.toLowerCase())) return;

    const modifiedCount = fileLines.length;
    const ageHours = hoursSince(lastCommitAt);
    const isRecentlyActive = ageHours <= 14 * 24;
    const anchorKey = githubRepo ? anchorForRepo(githubRepo) : anchorForCwd(repoDir);

    if (modifiedCount > 0) {
      const sampleFiles = fileLines
        .slice(0, 4)
        .map((l) => l.slice(3).trim())
        .join(", ");
      const priority: Priority = ageHours <= 72 ? "P1" : "P2";
      signals.push({
        id: stableId("git-dirty", repoDir),
        ecosystem: "workspace",
        kind: "git_dirty",
        priority,
        title: t(
          lang,
          `${baseName}（${branch}）有 ${modifiedCount} 个未提交改动`,
          `${baseName} (${branch}) has ${modifiedCount} uncommitted changes`,
        ),
        summary: t(
          lang,
          `${sampleFiles}${modifiedCount > 4 ? ` 等 ${modifiedCount} 项` : ""}${ahead > 0 ? ` · 领先远端 ${ahead} 次提交` : ""}`,
          `${sampleFiles}${modifiedCount > 4 ? ` (+${modifiedCount - 4} more)` : ""}${ahead > 0 ? ` · ahead ${ahead}` : ""}`,
        ),
        url: `file:///${prettyPath(repoDir)}`,
        sourceRef: prettyPath(repoDir),
        anchorKey,
        cwd: repoDir,
        repo: githubRepo,
        timestamp: ageHours <= 24 ? nowIso : lastCommitAt,
        dueAt: "",
        rawMeta: { branch, modifiedCount, ahead, behind, lastCommitSubject },
      });
    } else if (ahead > 0 || (isRecentlyActive && branch !== "main" && branch !== "master")) {
      const priority: Priority = ahead > 0 ? "P1" : "P2";
      signals.push({
        id: stableId("git-branch", `${repoDir}:${branch}`),
        ecosystem: "workspace",
        kind: "git_branch",
        priority,
        title:
          ahead > 0
            ? t(
                lang,
                `${baseName}（${branch}）有 ${ahead} 次提交未推送`,
                `${baseName} (${branch}) is ${ahead} commit(s) ahead`,
              )
            : t(lang, `${baseName} 活跃分支 ${branch}`, `${baseName} active branch ${branch}`),
        summary: t(
          lang,
          `最近提交：${lastCommitSubject || "无提交记录"}${behind > 0 ? ` · 落后远端 ${behind} 次` : ""}`,
          `Latest commit: ${lastCommitSubject || "none"}${behind > 0 ? ` · behind ${behind}` : ""}`,
        ),
        url: `file:///${prettyPath(repoDir)}`,
        sourceRef: prettyPath(repoDir),
        anchorKey,
        cwd: repoDir,
        repo: githubRepo,
        timestamp: lastCommitAt,
        dueAt: "",
        rawMeta: { branch, modifiedCount: 0, ahead, behind, lastCommitSubject },
      });
    }
  });

  db.replaceEcosystemSignals("workspace", signals);

  const health: ConnectorHealth = {
    id: "workspace",
    label: ecoLabel("workspace", lang),
    state: repoDirs.length > 0 ? "connected" : "partial",
    detail: t(
      lang,
      `扫描 ${repoDirs.length} 个仓库，发现 ${signals.length} 条未提交/活跃分支状态`,
      `Scanned ${repoDirs.length} repos · ${signals.length} dirty/active branch signal(s)`,
    ),
    itemCount: signals.length,
    lastSyncAt: nowIso,
    setupHint: t(
      lang,
      "在设置中可增减扫描目录（默认扫描本地代码目录与近期会话目录）",
      "Configure workspace roots in Settings (scans configured directories + recent session cwds)",
    ),
  };
  db.upsertConnector(health);
  return { health, signalCount: signals.length };
}
