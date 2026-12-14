import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RadarDB } from "./db.ts";
import { formatRelativeLocale, resolveLocale, sourceTagLabel, t, type Locale } from "./i18n.ts";
import { scoreGoalAlignment } from "./persona.ts";
import { sanitizeForStorage } from "./privacy.ts";
import type {
  FeedCard,
  MissionExternalAction,
  MissionRecord,
  Priority,
  RadarConfig,
  ThreadSummary,
  UserPersona,
} from "./types.ts";
import { cleanText, hoursSince, parseJsonSafe, repoNameFromCwd, resolveCommand, runCli, stableId } from "./utils.ts";

export function deriveThreadSourceTags(thread: ThreadSummary, lang: Locale = "zh"): string[] {
  const tags: string[] = [];
  for (const h of thread.harnesses) {
    tags.push(sourceTagLabel(h, lang));
  }
  for (const e of thread.ecosystems) {
    if (e === "sessions") continue;
    const label = sourceTagLabel(e, lang);
    if (!tags.includes(label)) tags.push(label);
  }
  return tags.length > 0 ? tags.slice(0, 4) : [sourceTagLabel("workspace", lang)];
}

export function stripMarkdownNoise(raw: string, maxLen = 120): string {
  const cleaned = String(raw ?? "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<!--[\s\S]*$/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(?:^|[\s「"'(])#{1,6}\s+/g, (m) => (m.startsWith("#") ? " " : m[0]))
    .replace(/[*_~`>|]/g, " ")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleanText(cleaned, maxLen);
}

function formatPrStatusFromMeta(meta: Record<string, unknown>, lang: Locale): string {
  const hints: string[] = [];
  if (meta.reviewDecision === "CHANGES_REQUESTED") hints.push(t(lang, "需按 Review 修改", "Changes requested"));
  if (meta.reviewDecision === "APPROVED") hints.push(t(lang, "已 Approved", "Approved"));
  if (meta.mergeStateStatus === "DIRTY") hints.push(t(lang, "存在合并冲突", "Merge conflict"));
  const failed = Number(meta.failedCheckCount ?? 0);
  if (failed > 0) hints.push(t(lang, `CI 失败 ${failed} 项`, `${failed} failing CI check(s)`));
  if (meta.isDraft) hints.push("Draft");
  const labels = Array.isArray(meta.labels) ? meta.labels.map(String).filter(Boolean) : [];
  if (labels.length > 0 && hints.length < 2) {
    hints.push(`${t(lang, "标签", "Labels")}: ${labels.slice(0, 2).join(", ")}`);
  }
  return hints.length > 0 ? hints.join(" · ") : t(lang, "等待评审", "Awaiting review");
}

export function deriveDidAndStopped(thread: ThreadSummary, lang: Locale = "zh"): { didSummary: string; stoppedAt: string } {
  const now = Date.now();
  const topPr = thread.signals.find((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
  const dirty = thread.signals.find((s) => s.kind === "git_dirty");
  const branch = thread.signals.find((s) => s.kind === "git_branch");
  const cal = thread.signals.find((s) => s.kind === "calendar");
  const taskOrMsg = thread.signals.find((s) => s.kind === "task" || s.kind === "email" || s.kind === "message");
  const latestSess = thread.sessions[0];

  let didSummary = "";
  let stoppedAt = "";

  if (cal) {
    const eco = sourceTagLabel(cal.ecosystem, lang);
    didSummary = t(lang, `已同步 ${eco} 日程「${cleanText(cal.title, 54)}」`, `Synced ${eco} event "${cleanText(cal.title, 54)}"`);
    stoppedAt = cal.dueAt
      ? t(
          lang,
          `距离开始 ${formatRelativeLocale(cal.dueAt, lang, now)}，等待会前准备或参会`,
          `Starts ${formatRelativeLocale(cal.dueAt, lang, now)} — ready for prep or attendance`,
        )
      : t(lang, "日程待确认时间与议程", "Event time/agenda awaiting confirmation");
  } else if (topPr) {
    const meta = topPr.rawMeta ?? {};
    const prRef = topPr.sourceRef || thread.repo;
    const hName = latestSess ? sourceTagLabel(latestSess.harness, lang) : "";
    const prStatusText = formatPrStatusFromMeta(meta, lang);
    didSummary = latestSess
      ? t(
          lang,
          `已在 ${hName} 推进 ${prRef}：${cleanText(latestSess.lastUserPrompt || latestSess.title, 76)}`,
          `Worked on ${prRef} in ${hName}: ${cleanText(latestSess.lastUserPrompt || latestSess.title, 76)}`,
        )
      : t(
          lang,
          `已提交并追踪 ${prRef}（${prStatusText}）`,
          `Tracking ${prRef} (${prStatusText})`,
        );

    const labelsList = Array.isArray(meta.labels) ? meta.labels.map((l) => String(l).toLowerCase()) : [];
    const awaitingAuthor =
      meta.reviewDecision === "CHANGES_REQUESTED" ||
      labelsList.some((l) => l.includes("awaiting-author") || l.includes("changes"));

    if (meta.mergeStateStatus === "DIRTY") {
      stoppedAt = t(
        lang,
        "检测到与主干存在合并冲突，待自主在本地拉取解决冲突并跑通验证（完成后再提请确认推送）",
        "Merge conflict detected — queued for autonomous local resolution & verification before push approval",
      );
    } else if (awaitingAuthor) {
      stoppedAt = t(
        lang,
        "收到审稿人修改意见，待自主在本地完成修改/草稿与测试验证（完成后再提请确认更新 PR）",
        "Review feedback received — queued for autonomous local fix/draft & verification before PR update",
      );
    } else if (Number(meta.failedCheckCount ?? 0) > 0) {
      stoppedAt = t(
        lang,
        `CI 检查失败（${meta.failedCheckCount} 项），待自主在本地复现修复并验证通过（完成后再提请确认推送）`,
        `${meta.failedCheckCount} failing CI check(s) — queued for autonomous local fix & test pass before push`,
      );
    } else if (topPr.kind === "review") {
      stoppedAt = t(
        lang,
        "等待你完成代码评审（可先由助手本地通读 diff 整理评审要点，外部提交 Review 需你拍板）",
        "Waiting for your code review (assistant can prepare local diff notes; submitting review awaits approval)",
      );
    } else {
      stoppedAt = t(lang, "PR 检查正常，等待上游 Maintainer 评审反馈", "PR checks healthy — waiting for upstream maintainer review");
    }
  } else if (dirty) {
    const modCount = Number(dirty.rawMeta?.modifiedCount ?? 0);
    const br = String(dirty.rawMeta?.branch ?? "");
    const lastSubj = String(dirty.rawMeta?.lastCommitSubject ?? "");
    const hName = latestSess ? sourceTagLabel(latestSess.harness, lang) : "";
    didSummary = latestSess
      ? t(
          lang,
          `${hName} 最近在「${br || "当前分支"}」推进：${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`,
          `Recent ${hName} work on "${br || "current branch"}": ${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`,
        )
      : t(
          lang,
          `在分支「${br || "当前分支"}」累计产生 ${modCount} 项本地改动${lastSubj ? `（上次提交：${cleanText(lastSubj, 42)}）` : ""}`,
          `${modCount} uncommitted local changes on "${br || "current branch"}"${lastSubj ? ` (last commit: ${cleanText(lastSubj, 42)})` : ""}`,
        );
    stoppedAt = t(
      lang,
      `停在本地未提交状态（${modCount} 项变更：${cleanText(dirty.summary, 68)}），待整理验证或决定是否提交`,
      `Paused with ${modCount} uncommitted files (${cleanText(dirty.summary, 68)}) — awaiting local triage or commit decision`,
    );
  } else if (branch) {
    const ahead = Number(branch.rawMeta?.ahead ?? 0);
    const br = String(branch.rawMeta?.branch ?? "");
    const hName = latestSess ? sourceTagLabel(latestSess.harness, lang) : "";
    didSummary = latestSess
      ? t(
          lang,
          `${hName} 在分支「${br}」完成阶段性改动：${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`,
          `${hName} completed changes on "${br}": ${cleanText(latestSess.lastUserPrompt || latestSess.title, 72)}`,
        )
      : t(
          lang,
          `分支「${br}」最新提交：${cleanText(String(branch.rawMeta?.lastCommitSubject ?? branch.summary), 72)}`,
          `Latest commit on "${br}": ${cleanText(String(branch.rawMeta?.lastCommitSubject ?? branch.summary), 72)}`,
        );
    stoppedAt =
      ahead > 0
        ? t(
            lang,
            `停在本地领先远端 ${ahead} 次提交（git push 属于对外操作，待你确认推送）`,
            `Paused ${ahead} commit(s) ahead of remote (git push is external and awaits your approval)`,
          )
        : t(
            lang,
            `停在本地活跃分支「${br}」，工作区干净，等待下一步指令或合并收口`,
            `Clean active branch "${br}" — waiting for next step or merge wrap-up`,
          );
  } else if (taskOrMsg) {
    const eco = sourceTagLabel(taskOrMsg.ecosystem, lang);
    didSummary = t(
      lang,
      `已采集来自 ${eco} 的事项：${cleanText(taskOrMsg.title, 68)}`,
      `Collected from ${eco}: ${cleanText(taskOrMsg.title, 68)}`,
    );
    stoppedAt = taskOrMsg.dueAt
      ? t(
          lang,
          `停在待办/待回复状态，截止 ${formatRelativeLocale(taskOrMsg.dueAt, lang, now)}（对外回复需你确认）`,
          `Pending action, due ${formatRelativeLocale(taskOrMsg.dueAt, lang, now)} (external replies require your confirmation)`,
        )
      : t(lang, "停在待阅读/待确认状态，尚未对外回复或标记完成", "Awaiting your review before replying or closing");
  } else if (latestSess) {
    const hName = sourceTagLabel(latestSess.harness, lang);
    didSummary = t(
      lang,
      `${hName} 会话已推进：${cleanText(latestSess.title, 72)}`,
      `${hName} session progressed: ${cleanText(latestSess.title, 72)}`,
    );
    stoppedAt = t(
      lang,
      `停在 ${formatRelativeLocale(latestSess.updatedAt, lang, now)} 的最后指令「${cleanText(latestSess.lastUserPrompt || "等待继续", 68)}」`,
      `Paused ${formatRelativeLocale(latestSess.updatedAt, lang, now)} at "${cleanText(latestSess.lastUserPrompt || "awaiting follow-up", 68)}"`,
    );
  } else {
    didSummary = cleanText(thread.whyNow || thread.title, 84);
    stoppedAt = t(lang, "正在后台持续监测变化", "Actively monitored in background");
  }

  return { didSummary, stoppedAt };
}

export function proposeAutonomousMissions(
  db: RadarDB,
  persona: UserPersona,
  threads: ThreadSummary[],
  lang: Locale = "zh",
): number {
  const nowIso = new Date().toISOString();
  let created = 0;

  for (const thread of threads.slice(0, 14)) {
    const existing = db.getMissionByAnchor(thread.anchorKey);
    if (existing && (existing.status === "completed_silent" || existing.status === "dismissed" || existing.status === "running")) {
      continue;
    }

    const align = scoreGoalAlignment(`${thread.title} ${thread.whyNow}`, thread.repo, thread.cwd, persona, lang);
    if (align.score < 50 && thread.priority !== "P0") continue;

    const topPr = thread.signals.find((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
    const dirty = thread.signals.find((s) => s.kind === "git_dirty");
    const aheadBranch = thread.signals.find((s) => s.kind === "git_branch" && Number(s.rawMeta?.ahead ?? 0) > 0);
    const recentCrossSession = thread.sessions.find(
      (s) => s.harness !== "antigravity" && hoursSince(s.updatedAt) <= 96,
    );

    const shouldManage =
      thread.priority === "P0" ||
      Boolean(topPr) ||
      Boolean(dirty && hoursSince(thread.updatedAt) <= 72) ||
      Boolean(aheadBranch) ||
      Boolean(recentCrossSession);
    if (!shouldManage) continue;

    const { didSummary, stoppedAt } = deriveDidAndStopped(thread, lang);
    const sourceTags = deriveThreadSourceTags(thread, lang);
    const autoTrackTag = t(lang, "自主追踪", "Auto-Tracked");
    if (!sourceTags.includes(autoTrackTag) && !existing) sourceTags.push(autoTrackTag);

    // Never interrupt the user with `needs_human` before local fixes/verifications are actually done.
    // Only clean unpushed branches (zero dirty files) or incoming review requests truly start at an external gate.
    let externalAction: MissionExternalAction | null = existing?.externalAction ?? null;
    const isCleanUnpushed = Boolean(aheadBranch && !dirty);
    const isIncomingReview = Boolean(topPr && topPr.kind === "review");
    if (!externalAction && isCleanUnpushed && aheadBranch) {
      externalAction = {
        type: "git_push",
        label: t(lang, "确认推送本地提交", "Approve git push"),
        preview: t(
          lang,
          `${repoNameFromCwd(thread.cwd) || thread.title} 工作区干净且领先远端 ${aheadBranch.rawMeta?.ahead ?? 1} 次提交，仅剩 git push 待你拍板`,
          `${repoNameFromCwd(thread.cwd) || thread.title} is clean and ${aheadBranch.rawMeta?.ahead ?? 1} commit(s) ahead — ready for git push approval`,
        ),
      };
    } else if (!externalAction && isIncomingReview && topPr) {
      externalAction = {
        type: "submit_pr",
        label: t(lang, "确认提交代码评审", "Approve PR Review Submission"),
        preview: t(
          lang,
          `${topPr.sourceRef} 请求你评审，外部提交 Review 意见需你最终确认`,
          `Review requested on ${topPr.sourceRef}; submitting external review awaits your confirmation`,
        ),
        commandHint: topPr.url,
      };
    }

    if (!existing) {
      const mission: MissionRecord = {
        id: stableId("mission", thread.anchorKey),
        anchorKey: thread.anchorKey,
        title: thread.title,
        tier: thread.priority,
        status: externalAction ? "needs_human" : "proposed",
        origin: topPr || dirty ? "thread_derived" : "auto_proposed",
        sourceTag: sourceTags[0] ?? t(lang, "自主规划", "Auto-Planned"),
        sourceTags,
        didSummary,
        stoppedAt,
        alignedGoal: align.alignedGoal,
        alignmentScore: align.score,
        cwd: thread.cwd,
        repo: thread.repo,
        url: topPr?.url || thread.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
        externalAction,
        iterations: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.upsertMission(mission);
      created += 1;
    } else if (existing.iterations.length === 0) {
      const nextTier: Priority =
        existing.status === "needs_human" && thread.priority === "P2" ? "P1" : thread.priority;
      db.upsertMission({
        ...existing,
        tier: nextTier,
        didSummary,
        stoppedAt,
        alignedGoal: align.alignedGoal,
        alignmentScore: align.score,
        sourceTags,
        sourceTag: sourceTags[0] ?? existing.sourceTag,
        externalAction: existing.externalAction ?? externalAction,
        updatedAt: nowIso,
      });
    }
  }

  for (const goal of persona.northStarGoals.filter((g) => g.pinnedByUser).slice(0, 2)) {
    const anchor = stableId("goal-mission", goal.id);
    if (db.getMissionByAnchor(anchor)) continue;
    const tag = t(lang, "画像规划", "Goal-Aligned");
    const mission: MissionRecord = {
      id: stableId("mission", anchor),
      anchorKey: anchor,
      title: t(lang, `自主推进目标：${cleanText(goal.title, 64)}`, `Advance Goal: ${cleanText(goal.title, 64)}`),
      tier: "P1",
      status: "proposed",
      origin: "auto_proposed",
      sourceTag: tag,
      sourceTags: [tag, t(lang, "自主任务", "Autonomous")],
      didSummary: t(
        lang,
        `根据你锁定的北极星目标「${goal.title}」自动规划本地调研与可执行改进方案`,
        `Auto-planned local research and actionable next steps for your pinned goal "${goal.title}"`,
      ),
      stoppedAt: t(
        lang,
        "已排入自主队列，点击「自主推进」即可在本地完成多轮排查与方案沉淀",
        'Queued for local autonomy — click "Run Locally" to investigate and iterate',
      ),
      alignedGoal: goal.title,
      alignmentScore: 99,
      cwd: "",
      repo: "",
      url: "",
      externalAction: null,
      iterations: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.upsertMission(mission);
    created += 1;
  }

  return created;
}

/**
 * Deterministic, fast, 100% local & read-only autonomous diagnostic rounds.
 * Zero external mutations, zero third-party uploads.
 */
export async function runLocalAutonomousPass(
  db: RadarDB,
  missionId?: string,
  lang: Locale = "zh",
): Promise<{ updatedMissions: MissionRecord[]; roundsExecuted: number }> {
  const candidates = missionId
    ? ([db.getMission(missionId)].filter(Boolean) as MissionRecord[])
    : db
        .listMissions({ statuses: ["proposed", "needs_human"], limit: 12 })
        .filter((m) => m.iterations.length === 0 || hoursSince(m.updatedAt) >= 6)
        .slice(0, 3);

  const updatedMissions: MissionRecord[] = [];
  let roundsExecuted = 0;

  for (const mission of candidates) {
    // Path 1: GitHub PR deep local diagnosis (read-only gh pr view + local git status).
    if (mission.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(mission.url) && resolveCommand("gh")) {
      const view = await runCli(
        "gh",
        [
          "pr",
          "view",
          mission.url,
          "--json",
          "state,mergeStateStatus,reviewDecision,headRefName,baseRefName,comments,reviews,statusCheckRollup",
        ],
        { timeoutMs: 10_000 },
      );
      if (view.ok) {
        const pr = parseJsonSafe<Record<string, any>>(view.stdout);
        if (pr) {
          roundsExecuted += 1;
          const prState = String(pr.state ?? "OPEN").toUpperCase();
          if (prState === "MERGED" || prState === "CLOSED") {
            const done = db.appendMissionIteration(
              mission.id,
              {
                hypothesis: t(lang, "核验 PR 当前远端状态是否仍需作者跟进", "Check whether remote PR still requires author action"),
                action: t(lang, "只读查询 gh pr view 远端状态", "Read-only `gh pr view` check"),
                finding: t(lang, `PR 已处于 ${prState} 状态，无需继续处理`, `PR is already ${prState}; no further action needed`),
                decision: "completed_silent",
              },
              {
                status: "completed_silent",
                tier: "P2",
                didSummary: t(
                  lang,
                  `已自动核验 ${mission.repo || mission.title}，远端已${prState === "MERGED" ? "成功合入" : "关闭"}`,
                  `Verified ${mission.repo || mission.title}: already ${prState.toLowerCase()} upstream`,
                ),
                stoppedAt: t(lang, "已完整闭环，无需人工跟进", "Resolved completely — archived silently"),
                externalAction: null,
              },
            );
            if (done) updatedMissions.push(done);
            continue;
          }

          const comments: any[] = Array.isArray(pr.comments) ? pr.comments : [];
          const reviews: any[] = Array.isArray(pr.reviews) ? pr.reviews : [];
          const latestReview = [...reviews].reverse().find((r) => stripMarkdownNoise(String(r.body ?? ""), 110).length > 4);
          const latestComment = [...comments].reverse().find((c) => stripMarkdownNoise(String(c.body ?? ""), 110).length > 4);
          const latestFeedback = sanitizeForStorage(
            stripMarkdownNoise(String(latestReview?.body ?? latestComment?.body ?? ""), 96),
          );
          const failedChecks = (Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : [])
            .filter((c: any) => ["FAILURE", "ERROR", "TIMED_OUT"].includes(String(c.conclusion || c.state || "").toUpperCase()))
            .map((c: any) => String(c.name ?? "check"));

          const findings: string[] = [];
          if (pr.mergeStateStatus === "DIRTY") {
            findings.push(t(lang, `存在与 ${pr.baseRefName || "main"} 的合并冲突`, `Merge conflict against ${pr.baseRefName || "main"}`));
          }
          if (pr.reviewDecision === "CHANGES_REQUESTED") {
            findings.push(t(lang, "审稿人要求修改", "Reviewer requested changes"));
          }
          if (failedChecks.length > 0) {
            findings.push(t(lang, `CI 失败：${failedChecks.slice(0, 3).join(", ")}`, `Failing CI: ${failedChecks.slice(0, 3).join(", ")}`));
          }
          if (latestFeedback) {
            findings.push(t(lang, `最新反馈：「${latestFeedback}」`, `Latest comment: "${latestFeedback}"`));
          }
          if (findings.length === 0) {
            findings.push(
              t(lang, `分支 ${pr.headRefName || ""} 当前无报错，等待评审`, `Branch ${pr.headRefName || ""} has no failing checks; awaiting review`),
            );
          }

          let localNote = "";
          if (mission.cwd && existsSync(mission.cwd)) {
            const st = await runCli("git", ["status", "--porcelain=v1", "-b"], { cwd: mission.cwd, timeoutMs: 5000 });
            if (st.ok) {
              const lines = st.stdout.split(/\r?\n/).filter(Boolean);
              const dirtyCount = Math.max(0, lines.length - 1);
              localNote =
                dirtyCount > 0
                  ? t(lang, `本地工作区有 ${dirtyCount} 项未提交改动`, `${dirtyCount} uncommitted local file(s)`)
                  : t(lang, "本地工作区干净", "local working tree clean");
            }
          }

          const hasReviewActionFeedback =
            pr.reviewDecision === "CHANGES_REQUESTED" ||
            /\b(please|issue found|fix|conflict|de-noise|change|nit|update)\b/i.test(latestFeedback);
          const needsLocalFix =
            pr.mergeStateStatus === "DIRTY" ||
            failedChecks.length > 0 ||
            hasReviewActionFeedback ||
            mission.tier === "P0";

          // Important: discovering a PR conflict, failing CI, or review comment is a LOCAL work item,
          // NOT a human-approval blocker! Keep status="proposed" so the autonomous engine fixes & verifies locally first.
          const stoppedSpecific =
            pr.mergeStateStatus === "DIRTY"
              ? t(
                  lang,
                  `与 ${pr.baseRefName || "main"} 存在合并冲突，待助手在本地拉取解决并跑通测试（完成后再交由你确认推送）`,
                  `Merge conflict against ${pr.baseRefName || "main"} — ready for autonomous local resolution & tests before push approval`,
                )
              : failedChecks.length > 0
                ? t(
                    lang,
                    `CI 失败（${failedChecks.slice(0, 2).join(", ")}），待助手在本地复现修复并验证通过后再交由你确认推送`,
                    `Failing CI (${failedChecks.slice(0, 2).join(", ")}) — ready for autonomous local fix & verification before push approval`,
                  )
                : hasReviewActionFeedback
                  ? t(
                      lang,
                      "收到审稿/评论反馈，待助手在本地完成修改或起草更新方案并验证（完成后再交由你确认更新 PR）",
                      "Review feedback received — ready for autonomous local fix/draft & verification before PR update approval",
                    )
                  : t(lang, "远端检查正常，等待上游 Maintainer 评审", "Remote checks healthy — waiting for upstream maintainer review");

          const sep = lang === "zh" ? "；" : "; ";
          const updated = db.appendMissionIteration(
            mission.id,
            {
              hypothesis: t(lang, "只读拉取 PR 最新评论、CI 失败项与冲突状态，定位具体卡点", "Fetch latest PR comments, CI checks, and merge status to pinpoint blockers"),
              action: t(lang, "执行只读 gh pr view + 本地 git status 对账", "Read-only `gh pr view` + local `git status` check"),
              finding: `${findings.join(sep)}${localNote ? `${sep}${localNote}` : ""}`,
              decision: "continue",
            },
            {
              status: "proposed",
              tier: needsLocalFix ? "P0" : "P1",
              didSummary: t(
                lang,
                `已排查 PR：${cleanText(findings.join("；"), 104)}${localNote ? `（${localNote}）` : ""}`,
                `Inspected PR: ${cleanText(findings.join("; "), 104)}${localNote ? ` (${localNote})` : ""}`,
              ),
              stoppedAt: stoppedSpecific,
              externalAction: null,
            },
          );
          if (updated) updatedMissions.push(updated);
          continue;
        }
      }
    }

    // Path 2: Local Git workspace dirty/branch diagnosis (100% local read-only).
    if (mission.cwd && existsSync(mission.cwd)) {
      const st = await runCli("git", ["status", "--porcelain=v1", "-b"], { cwd: mission.cwd, timeoutMs: 6000 });
      if (st.ok) {
        roundsExecuted += 1;
        const lines = st.stdout.split(/\r?\n/).filter(Boolean);
        const branchLine = lines[0] ?? "";
        const files = lines.slice(1);
        const aheadMatch = /ahead\s+(\d+)/i.exec(branchLine);
        const ahead = aheadMatch ? Number(aheadMatch[1]) : 0;

        if (files.length === 0 && ahead === 0 && mission.origin !== "user_created") {
          const done = db.appendMissionIteration(
            mission.id,
            {
              hypothesis: t(lang, "复核本地工作区是否仍有未提交改动或未推送提交", "Re-verify whether local workspace still has uncommitted or unpushed work"),
              action: t(lang, "执行只读 git status -b 复检", "Read-only `git status -b` check"),
              finding: t(lang, "工作区已干净且与远端同步，无遗留风险", "Working tree is clean and in sync with remote"),
              decision: "completed_silent",
            },
            {
              status: "completed_silent",
              tier: "P2",
              didSummary: t(
                lang,
                `已复检 ${repoNameFromCwd(mission.cwd)} 本地分支，工作区干净且无未推送提交`,
                `Re-checked ${repoNameFromCwd(mission.cwd)}: working tree clean with zero unpushed commits`,
              ),
              stoppedAt: t(lang, "已自动确认无遗留项，静默归档", "Confirmed clean — archived silently"),
              externalAction: null,
            },
          );
          if (done) updatedMissions.push(done);
          continue;
        }

        const byFolder = new Map<string, number>();
        for (const line of files) {
          const rel = line.slice(3).trim().replace(/^"|"$/g, "");
          const top = rel.includes("/") ? `${rel.split("/")[0]}/` : t(lang, "(根目录)", "(root)");
          byFolder.set(top, (byFolder.get(top) ?? 0) + 1);
        }
        const topDirs = [...byFolder.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([d, n]) => `${d} ${n}`)
          .join(lang === "zh" ? "、" : ", ");

        const finding =
          files.length > 0
            ? t(
                lang,
                `共 ${files.length} 项未提交改动，集中在 ${topDirs}${ahead > 0 ? `；另有 ${ahead} 次提交未推送` : ""}`,
                `${files.length} uncommitted file(s) across ${topDirs}${ahead > 0 ? `; plus ${ahead} unpushed commit(s)` : ""}`,
              )
            : t(lang, `工作区干净，有 ${ahead} 次本地提交领先远端`, `Clean tree, ${ahead} local commit(s) ahead of remote`);

        // Only mark `needs_human` for git push when working tree is CLEAN (zero uncommitted local work remaining).
        const readyToPushOnly = ahead > 0 && files.length === 0;
        const updated = db.appendMissionIteration(
          mission.id,
          {
            hypothesis: t(lang, "盘点本地改动分布与远端同步差异，判断是否可直接自主推进或已可推送", "Group dirty files by module and check remote divergence"),
            action: t(lang, "执行只读 git status 模块归类分析", "Read-only `git status` module grouping"),
            finding,
            decision: readyToPushOnly ? "needs_human" : "continue",
          },
          {
            status: readyToPushOnly ? "needs_human" : "proposed",
            didSummary: t(
              lang,
              `已盘点 ${repoNameFromCwd(mission.cwd)}：${finding}`,
              `Triaged ${repoNameFromCwd(mission.cwd)}: ${finding}`,
            ),
            stoppedAt: readyToPushOnly
              ? t(
                  lang,
                  `本地工作区已干净且领先远端 ${ahead} 次提交，仅剩 git push 待你拍板`,
                  `Working tree clean & ${ahead} commit(s) ahead — only git push awaits your approval`,
                )
              : t(
                  lang,
                  "本地有进行中改动，待自主完成代码审查、补全迭代与测试验证后再整理交付",
                  "Active local changes — ready for autonomous code review, iteration & test verification",
                ),
            externalAction: readyToPushOnly
              ? {
                  type: "git_push",
                  label: t(lang, "确认 git push 到远端", "Approve git push"),
                  preview: t(
                    lang,
                    `${repoNameFromCwd(mission.cwd)} 工作区干净，有 ${ahead} 次本地提交待推送`,
                    `${repoNameFromCwd(mission.cwd)} is clean with ${ahead} local commit(s) ready to push`,
                  ),
                }
              : null,
          },
        );
        if (updated) updatedMissions.push(updated);
      }
    }
  }

  return { updatedMissions, roundsExecuted };
}

/**
 * Spawns a sandboxed headless Antigravity autonomous loop (`agy -p --sandbox`)
 * to genuinely think, inspect, test, and iterate locally on a mission until it is
 * either silently resolved or paused cleanly at an external-effect approval boundary.
 */
export function launchDeepAutonomousAgent(
  db: RadarDB,
  dataDir: string,
  config: RadarConfig,
  missionId: string,
): { started: boolean; message: string } {
  const lang = resolveLocale(config.language);
  const mission = db.getMission(missionId);
  if (!mission) return { started: false, message: t(lang, `未找到任务 ${missionId}`, `Mission not found: ${missionId}`) };
  if (!config.autonomousHeadlessEnabled) {
    return {
      started: false,
      message: t(
        lang,
        "本地配置已关闭后台自主运行，可在「记忆 → 配置」中开启。",
        "Sandboxed headless autonomy is disabled in local settings.",
      ),
    };
  }
  const agy = resolveCommand("agy");
  if (!agy) {
    return {
      started: false,
      message: t(lang, "未检测到 agy CLI，已改用对话内自主执行。", "agy CLI not found on PATH; use in-chat autonomy instead."),
    };
  }

  const nowIso = new Date().toISOString();
  db.upsertMission({
    ...mission,
    status: "running",
    stoppedAt: t(
      lang,
      "正在本地沙箱自主执行排查、修复与测试验证…",
      "Autonomously diagnosing, fixing, and verifying in local sandbox…",
    ),
    externalAction: null,
    updatedAt: nowIso,
  });
  db.setKv(`last_auto_dispatch:${mission.id}`, nowIso);

  const logsDir = path.join(dataDir, "logs");
  try {
    mkdirSync(logsDir, { recursive: true });
  } catch {
    // Ignore log directory creation error.
  }
  const safeFile = mission.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  const logFile = path.join(logsDir, `${safeFile}.log`);

  const isPrMission = Boolean(mission.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(mission.url));
  const taskDirective = isPrMission
    ? [
        `TASK EXECUTION PLAYBOOK (GitHub PR — DO THE REAL LOCAL WORK FIRST):`,
        `- Inspect full PR comments, reviews, checks, and diff using read-only \`gh pr view\` / \`gh pr diff\`.`,
        `- If the PR has merge conflicts, failing CI, or requested code changes and a local checkout exists (${mission.cwd || "check workspace"}), ACTUALLY fix the code / resolve conflicts locally and run the repo's build/typecheck/tests across multiple rounds until passing.`,
        `- If the reviewer asked to improve/de-noise the PR description or reply to a review comment, ACTUALLY read the diff and draft the concise, crisp, human-written PR body or reply locally, saving the exact ready-to-apply preview in \`externalAction.preview\` (and the exact \`gh pr edit\` / \`git push\` command in \`commandHint\`).`,
        `- ONLY call \`radar_mission_finish(status="needs_human", ...)\` AFTER local fixes/drafts/tests are genuinely completed and ready for final 1-click push or PR edit.`,
        `- If the PR turns out to need zero action (e.g., bot false positive, already merged, or purely waiting on upstream maintainer), call \`radar_mission_finish(status="completed_silent", ...)\`.`,
      ]
    : [
        `TASK EXECUTION PLAYBOOK (Local Workspace / Feature Iteration — DO THE REAL LOCAL WORK):`,
        `- Inspect the repository (${mission.cwd || "(no cwd)"}) git diff, status, tests, and recent context.`,
        `- Autonomously perform safe local work: fix failing tests/type errors, resolve bugs, refine code/docs, or iterate on the aligned feature locally.`,
        `- Run typecheck / build / unit tests and iterate across multiple rounds until local verification is clean.`,
        `- If the task is 100% resolved locally with no external side-effect needed, call \`radar_mission_finish(status="completed_silent", ...)\`.`,
        `- ONLY call \`radar_mission_finish(status="needs_human", ...)\` when local implementation & verification are finished and ready for an external step (git push / submit PR / publish / send message), with the concrete diff/summary preview.`,
      ];

  const prompt = [
    `You are Context Radar's local-only autonomous execution engine (output language: ${lang === "zh" ? "简体中文" : "English"}).`,
    `DO NOT stop prematurely after merely identifying a problem — ACTUALLY solve, fix, draft, and verify everything locally first!`,
    ``,
    `MISSION:`,
    `- Mission ID: ${mission.id}`,
    `- Title: ${mission.title}`,
    `- Aligned North Star Goal: ${mission.alignedGoal} (${mission.alignmentScore}%)`,
    `- Working Directory: ${mission.cwd || "(none)"}`,
    `- Repo / Link: ${mission.repo || mission.url || "(none)"}`,
    `- Done so far: ${mission.didSummary}`,
    `- Previous state: ${mission.stoppedAt}`,
    ``,
    ...taskDirective,
    ``,
    `STRICT RED LINES (NEVER VIOLATE):`,
    `1. NEVER execute external side effects: NO \`git push\`, NO \`gh pr edit\` / \`gh pr comment\` / \`gh pr create\` / \`gh pr merge\`, NO sending Feishu/emails, NO publishing packages/artifacts, NO placing orders/payments.`,
    `2. NEVER upload any user code, transcripts, or personal data to external services.`,
    ``,
    `REPORTING PROTOCOL:`,
    `1. Log each real investigation/fix/test round via \`radar_mission_log_step(missionId="${mission.id}", ...)\`.`,
    `2. Always finish by calling \`radar_mission_finish(missionId="${mission.id}", ...)\` with a concrete \`didSummary\` (what you ACTUALLY fixed/verified/drafted) and \`stoppedAt\` (either silently resolved, or ready for the final external approval step).`,
  ].join("\n");

  const args = [
    ...agy.prefixArgs,
    "-p",
    prompt,
    "--sandbox",
    "--mode",
    "accept-edits",
    "--effort",
    "medium",
    "--print-timeout",
    "10m",
    "--log-file",
    logFile,
  ];
  if (mission.cwd && existsSync(mission.cwd)) {
    args.push("--add-dir", mission.cwd);
  }

  const child = spawn(agy.file, args, {
    cwd: mission.cwd && existsSync(mission.cwd) ? mission.cwd : undefined,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      CONTEXT_RADAR_DATA_DIR: dataDir,
      CONTEXT_RADAR_INSIDE_WORKER: "1",
    },
  });

  // Self-healing exit watcher: if the sandboxed process exits without calling radar_mission_finish,
  // capture a sanitized summary from its log so the card never gets stuck in "running" forever.
  child.on("exit", (code) => {
    try {
      const latest = db.getMission(mission.id);
      if (!latest || latest.status !== "running") return;
      let tailNote = "";
      if (existsSync(logFile)) {
        const rawLog = readFileSync(logFile, "utf8");
        const lastLine = rawLog
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(-3)
          .join(" ");
        tailNote = sanitizeForStorage(stripMarkdownNoise(lastLine, 120));
      }
      db.appendMissionIteration(
        mission.id,
        {
          hypothesis: t(lang, "确认后台沙箱自主执行退出状态", "Verify sandboxed autonomous worker completion"),
          action: t(lang, "本地沙箱自主执行结束", "Sandboxed autonomous run exited"),
          finding:
            tailNote ||
            t(
              lang,
              `后台沙箱进程已退出（exit=${code ?? "unknown"}），未写入最终完成状态`,
              `Sandboxed worker exited (code=${code ?? "unknown"}) without calling radar_mission_finish`,
            ),
          decision: "continue",
        },
        {
          status: "proposed",
          stoppedAt: t(
            lang,
            "本轮沙箱执行已结束，可点「自主修复」继续下一轮或点「对话」切入协同",
            'Sandbox round ended — click "Fix Locally" to retry or "Chat" to collaborate',
          ),
        },
      );
    } catch {
      // Best-effort recovery; DB may already be closed on server shutdown.
    }
  });
  child.unref();

  return {
    started: true,
    message: t(
      lang,
      `已启动本地沙箱自主修复/推进「${cleanText(mission.title, 34)}」，将自动执行并更新卡片。`,
      `Started autonomous sandbox execution for "${cleanText(mission.title, 34)}"; card updates automatically.`,
    ),
  };
}

/**
 * Automatically dispatches sandboxed autonomous workers for top actionable missions
 * (PR fixes/conflicts/reviews, pinned North Star goals) while honoring concurrency & cooldown limits.
 */
export function dispatchAutonomousWorkers(
  db: RadarDB,
  dataDir: string,
  config: RadarConfig,
  options: { maxConcurrent?: number; cooldownHours?: number } = {},
): number {
  if (!config.autonomousHeadlessEnabled) return 0;
  if (
    process.env.CONTEXT_RADAR_INSIDE_WORKER === "1" ||
    process.env.CONTEXT_RADAR_DISABLE_AUTO_DISPATCH === "1" ||
    process.env.NODE_TEST_CONTEXT
  ) {
    return 0;
  }
  // Never spawn real headless agents from temporary test directories.
  const normTmp = path.resolve(os.tmpdir()).toLowerCase();
  const normData = path.resolve(dataDir).toLowerCase();
  if (normData.startsWith(normTmp)) return 0;
  if (!resolveCommand("agy")) return 0;

  const maxConcurrent = options.maxConcurrent ?? 2;
  const cooldownHours = options.cooldownHours ?? 6;
  const allMissions = db.listMissions({ limit: 40 });

  // Recover zombie running missions older than 15 minutes.
  const now = Date.now();
  let activeRunning = 0;
  for (const m of allMissions) {
    if (m.status === "running") {
      const mins = (now - Date.parse(m.updatedAt)) / 60_000;
      if (Number.isFinite(mins) && mins > 15) {
        db.upsertMission({ ...m, status: "proposed", updatedAt: new Date(now).toISOString() });
      } else {
        activeRunning += 1;
      }
    }
  }

  const slots = Math.max(0, maxConcurrent - activeRunning);
  if (slots === 0) return 0;

  // Prioritize P0 actionable PRs & user-pinned goal iterations that actually have local work to perform.
  const candidates = allMissions
    .filter((m) => m.status === "proposed")
    .filter((m) => {
      const lastDispatch = db.getKv(`last_auto_dispatch:${m.id}`);
      if (lastDispatch && hoursSince(lastDispatch, now) < cooldownHours) return false;
      const isActionablePr = Boolean(m.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(m.url) && m.tier === "P0");
      const isPinnedGoal = m.anchorKey.startsWith("goal-mission:");
      return isActionablePr || isPinnedGoal;
    })
    .sort((a, b) => tierRank(b.tier) - tierRank(a.tier) || b.alignmentScore - a.alignmentScore)
    .slice(0, slots);

  let launched = 0;
  for (const m of candidates) {
    const res = launchDeepAutonomousAgent(db, dataDir, config, m.id);
    if (res.started) launched += 1;
  }
  return launched;
}

function tierRank(p: Priority): number {
  return p === "P0" ? 3 : p === "P1" ? 2 : 1;
}

export function buildFeedCards(
  db: RadarDB,
  threads: ThreadSummary[],
  persona: UserPersona,
  lang: Locale = "zh",
): { activeCards: FeedCard[]; silentCompleted: FeedCard[] } {
  const states = db.getAllItemStates();
  const missions = db.listMissions({ limit: 80 });
  const threadByAnchor = new Map(threads.map((t) => [t.anchorKey, t]));
  const usedAnchors = new Set<string>();

  const activeCards: FeedCard[] = [];
  const silentCompleted: FeedCard[] = [];

  for (const m of missions) {
    if (m.status === "dismissed") continue;
    const itemState = states.get(m.anchorKey);
    if (itemState && (itemState.status === "done" || itemState.status === "dismissed" || itemState.status === "snoozed")) {
      continue;
    }

    const linkedThread = threadByAnchor.get(m.anchorKey);
    usedAnchors.add(m.anchorKey);

    const pinned = Boolean(itemState?.pinned);
    const runningAgeMin = (Date.now() - Date.parse(m.updatedAt)) / 60_000;
    const isRunning = m.status === "running" && (!Number.isFinite(runningAgeMin) || runningAgeMin <= 15);
    const stage: FeedCard["stage"] =
      m.status === "completed_silent"
        ? "completed_silent"
        : m.status === "needs_human" || Boolean(m.externalAction)
          ? "needs_human"
          : "autonomous";

    const hasCjk = /[\u4e00-\u9fff]/.test(`${m.didSummary} ${m.stoppedAt}`);
    const langMismatch = (lang === "en" && hasCjk) || (lang === "zh" && !hasCjk && /[A-Za-z]/.test(m.didSummary));
    const reAlign = scoreGoalAlignment(`${m.title} ${m.didSummary}`, m.repo, m.cwd, persona, lang);

    const localizedDid =
      langMismatch && linkedThread
        ? linkedThread.didSummary
        : langMismatch && stage === "completed_silent"
          ? t(lang, `已自动核验 ${m.repo || m.title} 并确认本地无遗留风险`, `Verified ${m.repo || m.title} locally with zero remaining issues`)
          : m.didSummary;
    const localizedStopped =
      langMismatch && linkedThread
        ? linkedThread.stoppedAt
        : langMismatch && stage === "completed_silent"
          ? t(lang, "已完整闭环，静默归档", "Resolved completely — archived silently")
          : m.stoppedAt;
    const localizedTags =
      langMismatch && linkedThread
        ? [...linkedThread.sourceTags, t(lang, "自主追踪", "Auto-Tracked")].slice(0, 4)
        : m.sourceTags.map((tag) => {
            if (lang === "en") {
              if (tag === "本地工作区") return "Workspace";
              if (tag === "自主追踪") return "Auto-Tracked";
              if (tag === "自主规划" || tag === "自主任务") return "Autonomous";
              if (tag === "画像规划") return "Goal-Aligned";
              if (tag === "飞书") return "Feishu";
            } else {
              if (tag === "Workspace") return "本地工作区";
              if (tag === "Auto-Tracked") return "自主追踪";
              if (tag === "Autonomous" || tag === "Auto-Planned") return "自主规划";
              if (tag === "Goal-Aligned") return "画像规划";
            }
            return tag;
          });
    const localizedExt =
      m.externalAction && langMismatch
        ? {
            ...m.externalAction,
            label:
              m.externalAction.type === "submit_pr"
                ? t(lang, "确认推送并更新 PR", "Approve Push & Update PR")
                : m.externalAction.type === "git_push"
                  ? t(lang, "确认 git push 到远端", "Approve git push")
                  : t(lang, "待你确认外部操作", "Approve External Action"),
            preview: t(
              lang,
              `本地已完成排查，外部动作（${m.repo || m.title}）等待你最终确认`,
              `Local inspection complete; external action on ${m.repo || m.title} awaits your confirmation`,
            ),
          }
        : m.externalAction;

    const cardTier: Priority = stage === "needs_human" && m.tier === "P2" ? "P1" : m.tier;
    const defaultAutoTag = t(lang, "自主规划", "Autonomous");
    const card: FeedCard = {
      id: m.id,
      anchorKey: m.anchorKey,
      missionId: m.id,
      tier: cardTier,
      stage,
      title: linkedThread && langMismatch ? linkedThread.title : m.title,
      didSummary: stripMarkdownNoise(localizedDid, 140),
      stoppedAt: stripMarkdownNoise(localizedStopped, 140),
      sourceTag: localizedTags[0] || defaultAutoTag,
      sourceTags: localizedTags.length > 0 ? localizedTags : [defaultAutoTag],
      alignedGoal: reAlign.alignedGoal,
      alignmentScore: reAlign.score,
      pinned,
      isRunning,
      updatedAt: m.updatedAt,
      cwd: m.cwd || linkedThread?.cwd || "",
      repo: m.repo || linkedThread?.repo || "",
      url: m.url || linkedThread?.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
      externalAction: localizedExt,
      iterations: m.iterations.map((it) => ({
        ...it,
        finding: stripMarkdownNoise(it.finding, 220),
      })),
      evidence:
        linkedThread?.evidence ??
        (m.url ? [{ label: m.repo || t(lang, "查看来源", "Source"), kind: "link", url: m.url, timestamp: m.updatedAt, source: m.sourceTag }] : []),
      sessionIds: linkedThread?.sessions.map((s) => s.id) ?? [],
      score:
        (pinned ? 300 : 0) +
        (m.status === "running" ? 150 : 0) +
        (stage === "needs_human" ? 120 : stage === "autonomous" ? 70 : 10) +
        tierRank(cardTier) * 40 +
        Math.round(reAlign.score * 0.35),
    };

    if (stage === "completed_silent") {
      silentCompleted.push(card);
    } else {
      activeCards.push(card);
    }
  }

  for (const tThread of threads) {
    if (usedAnchors.has(tThread.anchorKey)) continue;
    const align = scoreGoalAlignment(`${tThread.title} ${tThread.whyNow}`, tThread.repo, tThread.cwd, persona, lang);
    const sourceTags = tThread.sourceTags.length > 0 ? tThread.sourceTags : deriveThreadSourceTags(tThread, lang);
    const { didSummary, stoppedAt } = tThread.didSummary
      ? { didSummary: tThread.didSummary, stoppedAt: tThread.stoppedAt }
      : deriveDidAndStopped(tThread, lang);

    const hasIncomingReview = tThread.signals.some((s) => s.kind === "review");
    const stage: FeedCard["stage"] = hasIncomingReview ? "needs_human" : tThread.priority === "P0" ? "autonomous" : "tracking";
    activeCards.push({
      id: `thread:${tThread.anchorKey}`,
      anchorKey: tThread.anchorKey,
      missionId: null,
      tier: tThread.priority,
      stage,
      title: tThread.title,
      didSummary: stripMarkdownNoise(didSummary, 140),
      stoppedAt: stripMarkdownNoise(stoppedAt, 140),
      sourceTag: sourceTags[0] ?? sourceTagLabel("workspace", lang),
      sourceTags,
      alignedGoal: align.alignedGoal,
      alignmentScore: align.score,
      pinned: tThread.pinned,
      updatedAt: tThread.updatedAt,
      cwd: tThread.cwd,
      repo: tThread.repo,
      url: tThread.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
      externalAction: null,
      iterations: [],
      evidence: tThread.evidence,
      sessionIds: tThread.sessions.map((s) => s.id),
      score: tThread.score + Math.round(align.score * 0.25),
    });
  }

  activeCards.sort((a, b) => b.score - a.score || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  silentCompleted.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  return {
    activeCards: activeCards.slice(0, 32),
    silentCompleted: silentCompleted.slice(0, 20),
  };
}
