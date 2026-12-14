import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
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
    didSummary = latestSess
      ? t(
          lang,
          `已在 ${hName} 推进 ${prRef}：${cleanText(latestSess.lastUserPrompt || latestSess.title, 76)}`,
          `Worked on ${prRef} in ${hName}: ${cleanText(latestSess.lastUserPrompt || latestSess.title, 76)}`,
        )
      : t(
          lang,
          `已提交并追踪 ${prRef}（${cleanText(topPr.summary, 64)}）`,
          `Tracking ${prRef} (${cleanText(topPr.summary, 64)})`,
        );

    if (meta.mergeStateStatus === "DIRTY") {
      stoppedAt = t(
        lang,
        "停在远端分支合并冲突：可先由助手本地拉取并排查冲突文件，修复后再由你确认推送",
        "Paused on merge conflict: assistant can inspect/resolve locally first; git push awaits your approval",
      );
    } else if (meta.reviewDecision === "CHANGES_REQUESTED" || /awaiting-author/i.test(String(topPr.summary))) {
      stoppedAt = t(
        lang,
        "停在等待作者响应 Review 意见：可先本地排查并准备修改方案，推送 PR 前交由你确认",
        "Paused awaiting author response to review feedback: can prepare local fix first; pushing PR awaits approval",
      );
    } else if (Number(meta.failedCheckCount ?? 0) > 0) {
      stoppedAt = t(
        lang,
        `停在 CI 检查失败（${meta.failedCheckCount} 项）：可由助手先本地复现与修复验证，再待你确认提交`,
        `Paused on ${meta.failedCheckCount} failing CI check(s): can reproduce/fix locally; push awaits your approval`,
      );
    } else if (topPr.kind === "review") {
      stoppedAt = t(
        lang,
        "停在等待你完成代码评审意见（外部提交 Review 需你拍板）",
        "Waiting for your code review decision (submitting external review requires your approval)",
      );
    } else {
      stoppedAt = t(lang, "PR 已提交，停在等待上游 Maintainer 评审反馈", "PR submitted — waiting for upstream maintainer review");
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

    let externalAction: MissionExternalAction | null = existing?.externalAction ?? null;
    if (!externalAction && topPr && thread.priority === "P0") {
      externalAction = {
        type: "submit_pr",
        label: t(lang, "确认推送并更新 PR", "Approve Push & Update PR"),
        preview: t(
          lang,
          `本地排查并完成验证后，需由你确认推送分支到 ${topPr.sourceRef}`,
          `After local verification, confirm pushing branch updates to ${topPr.sourceRef}`,
        ),
        commandHint: topPr.url,
      };
    } else if (!externalAction && aheadBranch) {
      externalAction = {
        type: "git_push",
        label: t(lang, "确认推送本地提交", "Approve git push"),
        preview: t(
          lang,
          `${repoNameFromCwd(thread.cwd) || thread.title} 领先远端 ${aheadBranch.rawMeta?.ahead ?? 1} 次提交，等待你确认 git push`,
          `${repoNameFromCwd(thread.cwd) || thread.title} is ${aheadBranch.rawMeta?.ahead ?? 1} commit(s) ahead — awaiting git push approval`,
        ),
      };
    }

    if (!existing) {
      const mission: MissionRecord = {
        id: stableId("mission", thread.anchorKey),
        anchorKey: thread.anchorKey,
        title: thread.title,
        tier: thread.priority,
        status: thread.priority === "P0" && externalAction ? "needs_human" : "proposed",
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
      db.upsertMission({
        ...existing,
        tier: thread.priority,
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
          const latestReview = [...reviews].reverse().find((r) => r.body && String(r.body).trim());
          const latestComment = comments[comments.length - 1];
          const latestFeedback = sanitizeForStorage(
            cleanText(String(latestReview?.body ?? latestComment?.body ?? ""), 110),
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

          const needsAction =
            pr.mergeStateStatus === "DIRTY" ||
            pr.reviewDecision === "CHANGES_REQUESTED" ||
            failedChecks.length > 0 ||
            mission.tier === "P0";

          const sep = lang === "zh" ? "；" : "; ";
          const updated = db.appendMissionIteration(
            mission.id,
            {
              hypothesis: t(lang, "只读拉取 PR 最新评论、CI 失败项与冲突状态，定位具体卡点", "Fetch latest PR comments, CI checks, and merge status to pinpoint blockers"),
              action: t(lang, "执行只读 gh pr view + 本地 git status 对账", "Read-only `gh pr view` + local `git status` check"),
              finding: `${findings.join(sep)}${localNote ? `${sep}${localNote}` : ""}`,
              decision: needsAction ? "needs_human" : "continue",
            },
            {
              status: needsAction ? "needs_human" : "proposed",
              tier: needsAction ? "P0" : "P1",
              didSummary: t(
                lang,
                `已自主排查 PR 状态与评论：${cleanText(findings.join("；"), 110)}${localNote ? `（${localNote}）` : ""}`,
                `Inspected PR & comments: ${cleanText(findings.join("; "), 110)}${localNote ? ` (${localNote})` : ""}`,
              ),
              stoppedAt: needsAction
                ? t(
                    lang,
                    "本地已定位阻塞点；可继续「深度自主闭环」在本地分支修完验证，最终 git push / 更新 PR 需你拍板",
                    'Blocker pinpointed locally; use "Deep Autonomous Loop" to fix & test locally — final git push / PR update awaits your approval',
                  )
                : t(lang, "远端检查正常，停在等待上游 Maintainer 评审", "Remote checks healthy — waiting for upstream maintainer review"),
              externalAction: needsAction
                ? {
                    type: "submit_pr",
                    label: t(lang, "确认推送并更新 PR", "Approve Push & Update PR"),
                    preview: t(
                      lang,
                      `待本地修复验证完成后，由你决定是否 push 到 ${pr.headRefName || mission.repo}`,
                      `Confirm pushing verified local fixes to ${pr.headRefName || mission.repo}`,
                    ),
                    commandHint: mission.url,
                  }
                : null,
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

        const updated = db.appendMissionIteration(
          mission.id,
          {
            hypothesis: t(lang, "盘点本地改动分布与远端同步差异，判断是否需要人工决策或本地验证", "Group dirty files by module and check remote divergence"),
            action: t(lang, "执行只读 git status 模块归类分析", "Read-only `git status` module grouping"),
            finding,
            decision: ahead > 0 ? "needs_human" : "continue",
          },
          {
            status: ahead > 0 ? "needs_human" : "proposed",
            didSummary: t(
              lang,
              `已自主盘点 ${repoNameFromCwd(mission.cwd)}：${finding}`,
              `Triaged ${repoNameFromCwd(mission.cwd)}: ${finding}`,
            ),
            stoppedAt:
              ahead > 0
                ? t(
                    lang,
                    `停在本地领先远端 ${ahead} 次提交：git push 属于对外操作，需你确认推送`,
                    `Paused ${ahead} commit(s) ahead of remote: git push is external and awaits your approval`,
                  )
                : t(
                    lang,
                    "停在本地未提交改动阶段，可继续触发「深度自主闭环」做本地代码审查与测试验证",
                    'Paused on uncommitted local work; trigger "Deep Autonomous Loop" for local review & test verification',
                  ),
            externalAction:
              ahead > 0
                ? {
                    type: "git_push",
                    label: t(lang, "确认 git push 到远端", "Approve git push"),
                    preview: t(
                      lang,
                      `${repoNameFromCwd(mission.cwd)} 有 ${ahead} 次本地提交待推送`,
                      `${repoNameFromCwd(mission.cwd)} has ${ahead} local commit(s) ready to push`,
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
  db.upsertMission({ ...mission, status: "running", updatedAt: nowIso });

  const prompt = [
    `You are Context Radar's local-only autonomous execution engine (output language: ${lang === "zh" ? "简体中文" : "English"}).`,
    `Autonomously advance this mission:`,
    `- Mission ID: ${mission.id}`,
    `- Title: ${mission.title}`,
    `- Aligned North Star Goal: ${mission.alignedGoal} (${mission.alignmentScore}%)`,
    `- Working Directory: ${mission.cwd || "(none)"}`,
    `- Repo / Link: ${mission.repo || mission.url || "(none)"}`,
    `- Done so far: ${mission.didSummary}`,
    `- Currently paused at: ${mission.stoppedAt}`,
    ``,
    `STRICT RED LINES (NEVER VIOLATE):`,
    `1. NEVER perform external side effects: NO git push, NO creating/updating/commenting/merging GitHub PRs or Issues, NO sending Feishu/emails, NO publishing packages/artifacts, NO placing orders/payments.`,
    `2. NEVER upload any user code, transcripts, or personal data to external services.`,
    ``,
    `AUTONOMOUS LOOP PROTOCOL:`,
    `1. For all safe local investigation, code reading, log inspection, and local typecheck/test verification, iterate autonomously across multiple rounds.`,
    `2. Log each round via radar_mission_log_step(missionId="${mission.id}", ...). When a round surfaces a new local question, continue to the next round.`,
    `3. Finish by calling radar_mission_finish(missionId="${mission.id}", ...):`,
    `   - Use status="completed_silent" if completely solved locally with nothing requiring human follow-up.`,
    `   - Use status="needs_human" if stopped at an external side-effect gate, providing crisp didSummary, stoppedAt, and externalAction preview.`,
  ].join("\n");

  const args = [...agy.prefixArgs, "-p", prompt, "--sandbox", "--effort", "medium", "--print-timeout", "8m"];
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
    },
  });
  child.unref();

  return {
    started: true,
    message: t(
      lang,
      `已启动沙箱自主闭环引擎推进「${cleanText(mission.title, 36)}」，完成后将自动更新侧栏卡片。`,
      `Started sandboxed autonomous loop for "${cleanText(mission.title, 36)}"; card will update automatically.`,
    ),
  };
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

    const defaultAutoTag = t(lang, "自主规划", "Autonomous");
    const card: FeedCard = {
      id: m.id,
      anchorKey: m.anchorKey,
      missionId: m.id,
      tier: m.tier,
      stage,
      title: linkedThread && langMismatch ? linkedThread.title : m.title,
      didSummary: localizedDid,
      stoppedAt: localizedStopped,
      sourceTag: localizedTags[0] || defaultAutoTag,
      sourceTags: localizedTags.length > 0 ? localizedTags : [defaultAutoTag],
      alignedGoal: reAlign.alignedGoal,
      alignmentScore: reAlign.score,
      pinned,
      updatedAt: m.updatedAt,
      cwd: m.cwd || linkedThread?.cwd || "",
      repo: m.repo || linkedThread?.repo || "",
      url: m.url || linkedThread?.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
      externalAction: localizedExt,
      iterations: m.iterations,
      evidence:
        linkedThread?.evidence ??
        (m.url ? [{ label: m.repo || t(lang, "查看来源", "Source"), kind: "link", url: m.url, timestamp: m.updatedAt, source: m.sourceTag }] : []),
      sessionIds: linkedThread?.sessions.map((s) => s.id) ?? [],
      score:
        (pinned ? 300 : 0) +
        (stage === "needs_human" ? 120 : stage === "autonomous" ? 70 : 10) +
        tierRank(m.tier) * 40 +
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

    const stage: FeedCard["stage"] = tThread.priority === "P0" ? "needs_human" : "tracking";
    activeCards.push({
      id: `thread:${tThread.anchorKey}`,
      anchorKey: tThread.anchorKey,
      missionId: null,
      tier: tThread.priority,
      stage,
      title: tThread.title,
      didSummary,
      stoppedAt,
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
