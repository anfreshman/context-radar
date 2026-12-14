import type { RadarDB } from "../db.ts";
import { ecoLabel, resolveLocale, t, type Locale } from "../i18n.ts";
import type { ConnectorHealth, Priority, RadarConfig, SignalItem } from "../types.ts";
import { cleanText, parseJsonSafe, resolveCommand, runCli, stableId } from "../utils.ts";

interface GhSearchItem {
  number: number;
  title: string;
  url: string;
  repository?: { nameWithOwner?: string };
  updatedAt?: string;
  createdAt?: string;
  isDraft?: boolean;
  labels?: { name?: string }[];
  author?: { login?: string };
  commentsCount?: number;
}

interface GhPrDetail {
  reviewDecision?: string;
  mergeStateStatus?: string;
  headRefName?: string;
  statusCheckRollup?: { conclusion?: string; state?: string; name?: string }[];
}

export async function collectGithub(
  db: RadarDB,
  config: RadarConfig,
  langOverride?: Locale,
): Promise<{ health: ConnectorHealth; signalCount: number }> {
  const lang = langOverride ?? resolveLocale(config.language);
  const nowIso = new Date().toISOString();
  if (!resolveCommand("gh")) {
    const health: ConnectorHealth = {
      id: "github",
      label: ecoLabel("github", lang),
      state: "unavailable",
      detail: t(lang, "未检测到 gh CLI", "gh CLI not detected on PATH"),
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "安装 GitHub CLI (gh) 并运行 gh auth login", "Install GitHub CLI (`gh`) and run `gh auth login`"),
    };
    db.upsertConnector(health);
    return { health, signalCount: 0 };
  }

  const authCheck = await runCli("gh", ["auth", "status"], { timeoutMs: 8000 });
  if (!authCheck.ok) {
    const health: ConnectorHealth = {
      id: "github",
      label: ecoLabel("github", lang),
      state: "needs_auth",
      detail: t(lang, "gh CLI 未登录", "gh CLI is not authenticated"),
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "在终端运行 gh auth login 完成 GitHub 授权", "Run `gh auth login` in your terminal to connect GitHub"),
    };
    db.upsertConnector(health);
    return { health, signalCount: 0 };
  }

  const [loginRes, myPrsRes, reviewPrsRes, myIssuesRes] = await Promise.all([
    runCli("gh", ["api", "user", "--jq", ".login"], { timeoutMs: 8000 }),
    runCli(
      "gh",
      [
        "search",
        "prs",
        "--author",
        "@me",
        "--state",
        "open",
        "--limit",
        "25",
        "--json",
        "number,title,url,repository,updatedAt,createdAt,isDraft,labels,commentsCount",
      ],
      { timeoutMs: 14_000 },
    ),
    runCli(
      "gh",
      [
        "search",
        "prs",
        "--review-requested",
        "@me",
        "--state",
        "open",
        "--limit",
        "15",
        "--json",
        "number,title,url,repository,updatedAt,createdAt,isDraft,labels,author",
      ],
      { timeoutMs: 14_000 },
    ),
    runCli(
      "gh",
      [
        "search",
        "issues",
        "--assignee",
        "@me",
        "--state",
        "open",
        "--limit",
        "15",
        "--json",
        "number,title,url,repository,updatedAt,createdAt,labels",
      ],
      { timeoutMs: 14_000 },
    ),
  ]);

  const login = loginRes.ok ? loginRes.stdout.trim() : "@me";
  const myPrs = (myPrsRes.ok ? parseJsonSafe<GhSearchItem[]>(myPrsRes.stdout) : null) ?? [];
  const reviewPrs = (reviewPrsRes.ok ? parseJsonSafe<GhSearchItem[]>(reviewPrsRes.stdout) : null) ?? [];
  const myIssues = (myIssuesRes.ok ? parseJsonSafe<GhSearchItem[]>(myIssuesRes.stdout) : null) ?? [];
  const ignored = new Set(config.ignoredRepos.map((r) => r.toLowerCase()));

  // Enrich top 6 recently updated authored PRs with live CI + reviewDecision.
  const topMyPrs = [...myPrs]
    .sort((a, b) => Date.parse(b.updatedAt ?? "") - Date.parse(a.updatedAt ?? ""))
    .slice(0, 6);
  const detailsByUrl = new Map<string, GhPrDetail>();
  await Promise.all(
    topMyPrs.map(async (pr) => {
      const view = await runCli(
        "gh",
        ["pr", "view", pr.url, "--json", "reviewDecision,mergeStateStatus,statusCheckRollup,headRefName"],
        { timeoutMs: 8000 },
      );
      if (view.ok) {
        const parsed = parseJsonSafe<GhPrDetail>(view.stdout);
        if (parsed) detailsByUrl.set(pr.url, parsed);
      }
    }),
  );

  const signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];
  const seenIds = new Set<string>();

  for (const pr of myPrs) {
    const repo = pr.repository?.nameWithOwner ?? "";
    if (ignored.has(repo.toLowerCase())) continue;
    const labels = (pr.labels ?? []).map((l) => l.name ?? "").filter(Boolean);
    const labelLower = labels.map((l) => l.toLowerCase());
    const detail = detailsByUrl.get(pr.url);
    const failedChecks = (detail?.statusCheckRollup ?? []).filter((c) => {
      const v = String(c.conclusion || c.state || "").toUpperCase();
      return v === "FAILURE" || v === "ERROR" || v === "TIMED_OUT";
    });
    const needsAuthor =
      detail?.reviewDecision === "CHANGES_REQUESTED" ||
      detail?.mergeStateStatus === "DIRTY" ||
      failedChecks.length > 0 ||
      labelLower.some((l) => l.includes("awaiting-author") || l.includes("changes") || l.includes("conflict"));

    const priority: Priority = needsAuthor ? "P0" : pr.isDraft ? "P2" : "P1";
    const statusHints: string[] = [];
    if (detail?.reviewDecision === "CHANGES_REQUESTED") statusHints.push(t(lang, "需按 Review 修改", "Changes requested"));
    if (detail?.reviewDecision === "APPROVED") statusHints.push(t(lang, "已 Approved", "Approved"));
    if (detail?.mergeStateStatus === "DIRTY") statusHints.push(t(lang, "存在合并冲突", "Merge conflict"));
    if (failedChecks.length > 0) statusHints.push(t(lang, `CI 失败 ${failedChecks.length} 项`, `${failedChecks.length} failing CI check(s)`));
    if (pr.isDraft) statusHints.push("Draft");
    if (labels.length > 0) statusHints.push(`${t(lang, "标签", "Labels")}: ${labels.slice(0, 3).join(", ")}`);
    if (!statusHints.length) statusHints.push(t(lang, "Open · 等待评审", "Open · awaiting review"));

    const id = stableId("gh-pr", pr.url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    signals.push({
      id,
      ecosystem: "github",
      kind: "pr",
      priority,
      title: `${repo}#${pr.number} ${cleanText(pr.title, 96)}`,
      summary: statusHints.join(" · "),
      url: pr.url,
      sourceRef: `${repo}#${pr.number}`,
      anchorKey: `github:${repo.toLowerCase()}#${pr.number}`,
      cwd: "",
      repo,
      timestamp: pr.updatedAt || pr.createdAt || nowIso,
      dueAt: "",
      rawMeta: {
        number: pr.number,
        isDraft: Boolean(pr.isDraft),
        labels,
        reviewDecision: detail?.reviewDecision ?? "",
        mergeStateStatus: detail?.mergeStateStatus ?? "",
        failedCheckCount: failedChecks.length,
        headRefName: detail?.headRefName ?? "",
      },
    });
  }

  for (const pr of reviewPrs) {
    const repo = pr.repository?.nameWithOwner ?? "";
    if (ignored.has(repo.toLowerCase())) continue;
    const id = stableId("gh-review", pr.url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    signals.push({
      id,
      ecosystem: "github",
      kind: "review",
      priority: "P0",
      title: `${t(lang, "[待我 Review]", "[Review Requested]")} ${repo}#${pr.number} ${cleanText(pr.title, 88)}`,
      summary: t(
        lang,
        `作者 @${pr.author?.login ?? "unknown"} 请求你评审`,
        `Author @${pr.author?.login ?? "unknown"} requested your review`,
      ),
      url: pr.url,
      sourceRef: `${repo}#${pr.number}`,
      anchorKey: `github:${repo.toLowerCase()}#${pr.number}`,
      cwd: "",
      repo,
      timestamp: pr.updatedAt || pr.createdAt || nowIso,
      dueAt: "",
      rawMeta: { number: pr.number, author: pr.author?.login ?? "" },
    });
  }

  for (const issue of myIssues) {
    const repo = issue.repository?.nameWithOwner ?? "";
    if (ignored.has(repo.toLowerCase())) continue;
    const labels = (issue.labels ?? []).map((l) => l.name ?? "").filter(Boolean);
    const id = stableId("gh-issue", issue.url);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    signals.push({
      id,
      ecosystem: "github",
      kind: "issue",
      priority: labels.some((l) => /p0|urgent|bug|blocker/i.test(l)) ? "P0" : "P1",
      title: `[Issue] ${repo}#${issue.number} ${cleanText(issue.title, 90)}`,
      summary: labels.length
        ? `${t(lang, "标签", "Labels")}: ${labels.slice(0, 4).join(", ")}`
        : t(lang, "指派给我的开放 Issue", "Open issue assigned to me"),
      url: issue.url,
      sourceRef: `${repo}#${issue.number}`,
      anchorKey: `github:${repo.toLowerCase()}#${issue.number}`,
      cwd: "",
      repo,
      timestamp: issue.updatedAt || issue.createdAt || nowIso,
      dueAt: "",
      rawMeta: { number: issue.number, labels },
    });
  }

  db.replaceEcosystemSignals("github", signals);

  const health: ConnectorHealth = {
    id: "github",
    label: ecoLabel("github", lang),
    state: "connected",
    detail: t(
      lang,
      `@${login} · 我的 PR ${myPrs.length} · 待 Review ${reviewPrs.length} · Issue ${myIssues.length}`,
      `@${login} · Authored PRs ${myPrs.length} · Review reqs ${reviewPrs.length} · Issues ${myIssues.length}`,
    ),
    itemCount: signals.length,
    lastSyncAt: nowIso,
    setupHint: t(lang, "已通过本机 gh CLI 实时连接", "Connected locally via gh CLI"),
  };
  db.upsertConnector(health);
  return { health, signalCount: signals.length };
}
