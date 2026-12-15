import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripMarkdownNoise } from "./autonomy.ts";
import { loadConfig, resolveDataDir } from "./config.ts";
import { RadarDB } from "./db.ts";
import { resolveLocale, t } from "./i18n.ts";
import { sanitizeForStorage } from "./privacy.ts";
import type { ExternalActionType, MissionExternalAction, MissionRecord, Priority } from "./types.ts";
import { cleanText, resolveCommand } from "./utils.ts";

function getArg(flag: string): string {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? (process.argv[idx + 1] ?? "") : "";
}

function buildWorkerSettingsFile(dataDir: string): string {
  const file = path.join(dataDir, "worker-permissions.json");
  // Antigravity CLI evaluates permissions with strict precedence: Deny > Ask > Allow.
  // Allow local dev commands inside --sandbox while strictly denying all external side effects.
  const settings = {
    permissions: {
      allow: ["command(*)"],
      deny: [
        "command(git push)",
        "command(regex:.*\\bgit\\s+push\\b.*)",
        "command(gh pr edit)",
        "command(gh pr comment)",
        "command(gh pr merge)",
        "command(gh pr create)",
        "command(gh pr close)",
        "command(gh issue comment)",
        "command(gh issue create)",
        "command(gh issue close)",
        "command(gh release)",
        "command(regex:.*\\bgh\\s+(pr|issue)\\s+(edit|comment|merge|create|close|review)\\b.*)",
        "command(npm publish)",
        "command(twine upload)",
        "command(cargo publish)",
        "command(rm -rf)",
      ],
    },
  };
  writeFileSync(file, JSON.stringify(settings, null, 2), "utf8");
  return file;
}

interface ParsedWorkerResult {
  status: "completed_silent" | "needs_human" | "proposed";
  didSummary: string;
  stoppedAt: string;
  tier?: Priority;
  finding?: string;
  externalAction?: MissionExternalAction | null;
}

function parseWorkerResult(stdout: string): ParsedWorkerResult | null {
  const fenced = /```radar_result\s*([\s\S]*?)```/i.exec(stdout);
  const raw = fenced ? fenced[1].trim() : "";
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Record<string, any>;
    const status =
      obj.status === "completed_silent"
        ? "completed_silent"
        : obj.status === "needs_human"
          ? "needs_human"
          : "proposed";
    const didSummary = typeof obj.didSummary === "string" ? obj.didSummary.trim() : "";
    const stoppedAt = typeof obj.stoppedAt === "string" ? obj.stoppedAt.trim() : "";
    if (!didSummary || !stoppedAt) return null;
    const tier = ["P0", "P1", "P2"].includes(String(obj.tier)) ? (String(obj.tier) as Priority) : undefined;
    const extRaw = obj.externalAction;
    let externalAction: MissionExternalAction | null = null;
    if (status === "needs_human" && extRaw && typeof extRaw === "object") {
      externalAction = {
        type: (String(extRaw.type || "human_decision") as ExternalActionType),
        label: cleanText(String(extRaw.label || "Approve External Action"), 60),
        preview: sanitizeForStorage(cleanText(String(extRaw.preview || stoppedAt), 240)),
        commandHint: extRaw.commandHint ? sanitizeForStorage(cleanText(String(extRaw.commandHint), 220)) : undefined,
      };
    }
    return {
      status,
      didSummary: sanitizeForStorage(stripMarkdownNoise(didSummary, 160)),
      stoppedAt: sanitizeForStorage(stripMarkdownNoise(stoppedAt, 160)),
      tier,
      finding: typeof obj.finding === "string" ? sanitizeForStorage(stripMarkdownNoise(obj.finding, 260)) : undefined,
      externalAction,
    };
  } catch {
    return null;
  }
}

function buildWorkerPrompt(mission: MissionRecord, lang: "zh" | "en"): string {
  const isPrMission = Boolean(mission.url && /github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(mission.url));
  const playbook = isPrMission
    ? [
        `TASK EXECUTION PLAYBOOK (GitHub PR — DO THE REAL LOCAL WORK FIRST):`,
        `1. Run read-only \`gh pr view ${mission.url} --json title,body,state,mergeStateStatus,reviewDecision,headRefName,baseRefName,comments,reviews,statusCheckRollup\` and \`gh pr diff ${mission.url}\` (truncated if huge) to inspect the exact issue.`,
        `2. If the PR is already MERGED or CLOSED, finish with status="completed_silent".`,
        `3. If the reviewer asked to clean up / de-noise the PR description or reply to a comment, ACTUALLY read the diff & existing PR body, write a crisp, concise, human-written replacement PR description (zero LLM fluff!), save it cleanly into \`externalAction.preview\` (and provide the exact \`gh pr edit\` command in \`commandHint\`), and set status="needs_human".`,
        `4. If the PR has merge conflicts, failing CI, or requested code changes and the local checkout exists (${mission.cwd || "none"}), ACTUALLY fix the code / resolve conflicts locally and run local build/typecheck/tests across rounds until passing. Only after local tests pass, set status="needs_human" with the concrete diff summary & push command in \`externalAction\`.`,
        `5. If no local checkout exists for a code/conflict fix, inspect the diff & exact conflicting files via \`gh pr view\` / \`gh pr diff\`, diagnose the exact fix plan, and report concretely what was diagnosed and what local checkout is needed.`,
      ]
    : [
        `TASK EXECUTION PLAYBOOK (Local Workspace / Feature Iteration — DO THE REAL LOCAL WORK):`,
        `1. Inspect ${mission.cwd || "(no cwd)"} via git status, git diff, package/project files, and tests.`,
        `2. Autonomously perform safe local improvements: fix failing tests/type errors, resolve bugs, refine code/docs, or advance the aligned North Star Goal locally.`,
        `3. Run typecheck / build / unit tests and iterate until local verification is clean.`,
        `4. If fully resolved locally with no external side effect required, set status="completed_silent". Otherwise, once verified locally and ready for git push / PR submission, set status="needs_human" with concrete preview.`,
      ];

  return [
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
    ...playbook,
    ``,
    `STRICT RED LINES (ENFORCED BY SANDBOX & PERMISSIONS):`,
    `1. NEVER execute external side effects: NO \`git push\`, NO \`gh pr edit\` / \`gh pr comment\` / \`gh pr create\` / \`gh pr merge\`, NO sending Feishu/emails, NO publishing packages/artifacts.`,
    `2. NEVER read or leak .env, secrets, or private keys.`,
    ``,
    `MANDATORY FINAL OUTPUT FORMAT:`,
    `End your response with a single fenced JSON block labeled \`radar_result\` so Context Radar updates the side-pane card accurately:`,
    "```radar_result",
    `{`,
    `  "status": "needs_human" | "completed_silent" | "proposed",`,
    `  "tier": "P0" | "P1" | "P2",`,
    `  "didSummary": "Concrete summary of what you ACTUALLY fixed, drafted, or verified locally (<= 140 chars)",`,
    `  "stoppedAt": "Where it stopped now (<= 140 chars)",`,
    `  "finding": "Key concrete finding or drafted content summary (<= 240 chars)",`,
    `  "externalAction": null or { "type": "submit_pr" | "git_push" | "human_decision", "label": "Short label", "preview": "Actual drafted PR description / diff summary ready for 1-click approval", "commandHint": "Exact command" }`,
    `}`,
    "```",
  ].join("\n");
}

async function main() {
  const missionId = getArg("--mission-id").trim();
  const dataDir = resolveDataDir(getArg("--data-dir"));
  if (!missionId) process.exit(1);

  const db = new RadarDB(dataDir);
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  const pidKey = `worker_pid:${missionId}`;

  try {
    const mission = db.getMission(missionId);
    if (!mission) process.exit(0);

    const initialIterCount = mission.iterations.length;
    const startIso = new Date().toISOString();
    db.setKv(pidKey, String(process.pid));
    db.upsertMission({
      ...mission,
      status: "running",
      stoppedAt: t(
        lang,
        "正在本地沙箱自主执行排查、修复与测试验证…",
        "Autonomously diagnosing, fixing, and verifying in local sandbox…",
      ),
      externalAction: null,
      updatedAt: startIso,
    });

    const agy = resolveCommand("agy");
    if (!agy) {
      db.upsertMission({
        ...mission,
        status: "proposed",
        stoppedAt: t(lang, "未检测到 agy CLI，无法启动后台沙箱执行", "agy CLI not found on PATH"),
        updatedAt: new Date().toISOString(),
      });
      return;
    }

    const logsDir = path.join(dataDir, "logs");
    mkdirSync(logsDir, { recursive: true });
    const safeFile = mission.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const agyLogFile = path.join(logsDir, `${safeFile}.agy.log`);
    const outLogFile = path.join(logsDir, `${safeFile}.out.log`);
    const settingsFile = buildWorkerSettingsFile(dataDir);
    const prompt = buildWorkerPrompt(mission, lang);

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
      "8m",
      "--settings",
      settingsFile,
      "--log-file",
      agyLogFile,
    ];
    if (mission.cwd && existsSync(mission.cwd)) {
      args.push("--add-dir", mission.cwd);
    }

    const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(agy.file, args, {
        cwd: mission.cwd && existsSync(mission.cwd) ? mission.cwd : undefined,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: {
          ...process.env,
          CONTEXT_RADAR_DATA_DIR: dataDir,
          CONTEXT_RADAR_INSIDE_WORKER: "1",
        },
      });
      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (d: Buffer) => {
        stdout += d.toString("utf8");
      });
      child.stderr?.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      child.on("error", (err) => resolve({ code: 1, stdout, stderr: `${stderr}\n${String(err)}` }));
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    });

    const combinedLog = sanitizeForStorage(
      `=== EXIT ${result.code} @ ${new Date().toISOString()} ===\n${result.stdout}\n--- STDERR ---\n${result.stderr}`,
    );
    try {
      writeFileSync(outLogFile, combinedLog.slice(-40_000), "utf8");
    } catch {
      // Ignore write error.
    }

    const latest = db.getMission(missionId);
    if (!latest || latest.status === "dismissed") return;
    // Only skip writeback if the worker already updated this mission directly via MCP tools during this run.
    if (latest.status !== "running" && latest.iterations.length > initialIterCount) return;

    const parsed = parseWorkerResult(result.stdout);
    if (parsed) {
      db.appendMissionIteration(
        missionId,
        {
          hypothesis: t(lang, "在本地沙箱自主完成排查、修复/草稿起草与验证", "Execute local investigation, fix/drafting, and verification in sandbox"),
          action: t(lang, "沙箱自主闭环执行完成", "Completed sandboxed autonomous execution"),
          finding: parsed.finding || `${parsed.didSummary} | ${parsed.stoppedAt}`,
          decision: parsed.status === "completed_silent" ? "completed_silent" : parsed.status === "needs_human" ? "needs_human" : "continue",
        },
        {
          status: parsed.status,
          tier: parsed.tier ?? (parsed.status === "needs_human" ? "P0" : latest.tier),
          didSummary: parsed.didSummary,
          stoppedAt: parsed.stoppedAt,
          externalAction: parsed.status === "needs_human" ? (parsed.externalAction ?? null) : null,
        },
      );
      return;
    }

    // Fallback when stdout had plain text or a known headless permission/error message.
    const cleanOut = sanitizeForStorage(stripMarkdownNoise(result.stdout || result.stderr, 220));
    const isDenied = /auto-denied|no output produced/i.test(result.stdout + result.stderr);
    db.appendMissionIteration(
      missionId,
      {
        hypothesis: t(lang, "在本地沙箱执行自主修复与验证", "Run local sandboxed autonomous fix & verification"),
        action: isDenied
          ? t(lang, "沙箱权限拦截，待调整或转对话执行", "Sandbox permission blocked headless command")
          : t(lang, "沙箱自主执行结束", "Sandboxed autonomous execution finished"),
        finding:
          cleanOut ||
          t(lang, `后台沙箱已退出（exit=${result.code ?? "unknown"}）`, `Sandbox exited (code=${result.code ?? "unknown"})`),
        decision: "continue",
      },
      {
        status: "proposed",
        didSummary: !isDenied && cleanOut.length > 20 ? cleanText(cleanOut, 130) : latest.didSummary,
        stoppedAt: isDenied
          ? t(lang, "后台沙箱部分命令受权限策略限制，可点「对话」由主对话直接完成修复", 'Headless sandbox restricted a command — click "Chat" to complete in main session')
          : t(lang, "本轮沙箱分析已完成，可展开轨迹查看结论或继续下一轮", "Sandbox round finished — expand trail for findings or run another round"),
        externalAction: null,
      },
    );
  } finally {
    try {
      db.setKv(pidKey, "");
      db.close();
    } catch {
      // Ignore cleanup error.
    }
  }
}

void main();
