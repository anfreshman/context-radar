import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { dispatchAutonomousWorkers, launchDeepAutonomousAgent, proposeAutonomousMissions, runLocalAutonomousPass } from "./autonomy.ts";
import { pushFeishuWebhook } from "./collectors/feishu.ts";
import { buildDashboardSnapshot, computeThreads, runFullSync } from "./collectors/index.ts";
import { loadConfig, loadPersonaOverrides, resolveDataDir, saveConfig, savePersonaOverrides } from "./config.ts";
import { RadarDB } from "./db.ts";
import { ecoLabel, formatRelativeLocale, resolveLocale, sourceTagLabel, t } from "./i18n.ts";
import { analyzeUserPersona, scoreGoalAlignment } from "./persona.ts";
import { assertOutboundAllowed, sanitizeForStorage } from "./privacy.ts";
import type { Ecosystem, ExternalActionType, MissionExternalAction, MissionRecord, Priority, SignalItem, SignalKind } from "./types.ts";
import { anchorForRepo, cleanText, extractFeishuDocAnchor, extractGoogleDocAnchor, stableId } from "./utils.ts";

const DASHBOARD_URI = "ui://context-radar/dashboard.html";
const MCP_APP_MIME = "text/html;profile=mcp-app";
const SERVER_INFO = { name: "context-radar", version: "2.1.0" };

function getArg(flag: string): string {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? (process.argv[idx + 1] ?? "") : "";
}

const dataDir = resolveDataDir(getArg("--data-dir"));
const db = new RadarDB(dataDir);

function loadDashboardHtml(): string {
  const candidates = [
    process.env.CONTEXT_RADAR_HTML,
    path.join(import.meta.dirname, "dashboard.html"),
    path.resolve(import.meta.dirname, "../scripts/dashboard.html"),
  ].filter(Boolean) as string[];
  for (const file of candidates) {
    if (existsSync(file)) return readFileSync(file, "utf8");
  }
  return "<!doctype html><html><body><h3>Context Radar dashboard.html not built. Run npm run build.</h3></body></html>";
}

interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  _meta?: Record<string, unknown>;
}

const TOOLS: ToolDef[] = [
  {
    name: "open_radar_dashboard",
    description:
      "Open the dedicated Context Radar side pane displaying tiered information cards (what was done, where it paused, source tags), local user persona & goal alignment, and cross-agent session memory.",
    inputSchema: {
      type: "object",
      properties: {
        tab: { type: "string", enum: ["feed", "persona", "memory"] },
        query: { type: "string", description: "Optional initial search filter" },
        refresh: { type: "boolean", description: "Run a fresh sync + persona refresh before rendering" },
        cwd: { type: "string", description: "Optional workspace path to prioritize" },
      },
    },
    _meta: {
      ui: { resourceUri: DASHBOARD_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Context Radar", hideFloatingComposer: true },
          { type: "global", title: "Context Radar" },
        ],
      },
    },
  },
  {
    name: "radar_pulse",
    description:
      "Get prioritized side-pane feed cards (with didSummary, stoppedAt, sourceTags, external-action gates), user persona summary, and upcoming agenda.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Current workspace path to boost matching cards" },
        limit: { type: "number", description: "Max cards to return (default 10)" },
        refresh: { type: "boolean", description: "Trigger live sync before computing pulse" },
      },
    },
  },
  {
    name: "radar_get_persona",
    description:
      "Read or recompute the user's local workspace persona (North Star Goals, domain radar, tech stack, working style, drift insights, and external-action red lines) to keep autonomous work aligned.",
    inputSchema: {
      type: "object",
      properties: {
        refresh: { type: "boolean", description: "Re-scan local workspaces and recompute persona" },
      },
    },
  },
  {
    name: "radar_update_persona",
    description:
      "Update user-pinned North Star Goals, anti-goals, working-style notes, or external-action boundaries locally.",
    inputSchema: {
      type: "object",
      properties: {
        customGoals: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              description: { type: "string" },
            },
            required: ["title"],
          },
        },
        antiGoals: { type: "array", items: { type: "string" } },
        workingStyleNotes: { type: "array", items: { type: "string" } },
        customBoundaries: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "radar_mission_propose",
    description:
      "Create a new goal-aligned autonomous mission card based on user persona and workspace findings. All local-safe work should be executed autonomously; external side effects must pause for human approval.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        tier: { type: "string", enum: ["P0", "P1", "P2"] },
        sourceTag: { type: "string", description: "Primary origin tag e.g. 画像规划, GitHub, Codex, 本地工作区" },
        sourceTags: { type: "array", items: { type: "string" } },
        didSummary: { type: "string", description: "Concise summary of what has been done so far" },
        stoppedAt: { type: "string", description: "Where work is currently paused or what is next" },
        cwd: { type: "string" },
        repo: { type: "string" },
        url: { type: "string" },
        anchorKey: { type: "string" },
      },
      required: ["title", "didSummary", "stoppedAt"],
    },
  },
  {
    name: "radar_mission_log_step",
    description:
      "Record one autonomous thinking/investigation/trial-and-error iteration on a mission and update its didSummary and stoppedAt on the side pane card.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        hypothesis: { type: "string" },
        action: { type: "string" },
        finding: { type: "string" },
        decision: { type: "string", enum: ["continue", "needs_human", "completed_silent"] },
        didSummary: { type: "string" },
        stoppedAt: { type: "string" },
      },
      required: ["missionId", "action", "finding"],
    },
  },
  {
    name: "radar_mission_finish",
    description:
      "Complete an autonomous loop on a mission: use status='completed_silent' if fully resolved locally with no need to disturb the user, or status='needs_human' if blocked on an external side-effect (submit PR, git push, send Feishu/email, publish, order) or human decision.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        status: { type: "string", enum: ["completed_silent", "needs_human"] },
        didSummary: { type: "string" },
        stoppedAt: { type: "string" },
        tier: { type: "string", enum: ["P0", "P1", "P2"] },
        externalAction: {
          type: "object",
          properties: {
            type: {
              type: "string",
              enum: [
                "submit_pr",
                "git_push",
                "send_feishu",
                "send_email",
                "publish_artifact",
                "place_order",
                "remote_mutation",
                "human_decision",
              ],
            },
            label: { type: "string" },
            preview: { type: "string" },
            commandHint: { type: "string" },
          },
          required: ["type", "label", "preview"],
        },
      },
      required: ["missionId", "status", "didSummary", "stoppedAt"],
    },
  },
  {
    name: "radar_run_autonomous_loop",
    description:
      "Run local safe autonomous diagnostic passes (mode='local') or launch a sandboxed headless autonomous loop (mode='deep') on a mission. Never executes external side effects.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        mode: { type: "string", enum: ["local", "deep"] },
      },
    },
  },
  {
    name: "radar_search_sessions",
    description:
      "Full-text search across local Antigravity App, Antigravity CLI, Codex, Claude Code, and OpenClaw transcripts.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        harness: {
          type: "string",
          enum: ["all", "antigravity", "antigravity-cli", "codex", "claude", "openclaw"],
        },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "radar_get_session",
    description:
      "Read turn-by-turn conversation details of any indexed local session so you can resume work from another agent or session.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string" },
        maxTurns: { type: "number" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "radar_sync",
    description:
      "Synchronize Context Radar locally across sessions, workspaces, GitHub, Feishu, Google, Soulfish, refresh User Persona, propose goal-aligned missions, and run safe local diagnostics.",
    inputSchema: {
      type: "object",
      properties: {
        sources: {
          type: "array",
          items: { type: "string", enum: ["sessions", "workspace", "github", "feishu", "google", "soulfish"] },
        },
      },
    },
  },
  {
    name: "radar_ingest_items",
    description:
      "Ingest normalized Google Workspace or Feishu items fetched via official plugins into the local Context Radar SQLite database (zero external upload).",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              ecosystem: { type: "string", enum: ["google", "feishu", "github", "workspace", "soulfish"] },
              kind: {
                type: "string",
                enum: ["email", "calendar", "doc", "message", "task", "pr", "issue", "bookmark", "note"],
              },
              priority: { type: "string", enum: ["P0", "P1", "P2"] },
              title: { type: "string" },
              summary: { type: "string" },
              url: { type: "string" },
              sourceRef: { type: "string" },
              repo: { type: "string" },
              cwd: { type: "string" },
              timestamp: { type: "string" },
              dueAt: { type: "string" },
            },
            required: ["ecosystem", "kind", "title"],
          },
        },
      },
      required: ["items"],
    },
  },
  {
    name: "radar_push_feishu",
    description:
      "EXTERNAL SIDE-EFFECT TOOL: Push a card to Feishu webhook ONLY after explicit user approval (explicitUserApproval=true). Blocked automatically otherwise under strict local privacy mode.",
    inputSchema: {
      type: "object",
      properties: {
        explicitUserApproval: {
          type: "boolean",
          description: "MUST be true ONLY when the user explicitly asked to send this message to Feishu right now.",
        },
        title: { type: "string" },
        anchorKey: { type: "string" },
        markdown: { type: "string" },
        webhookUrl: { type: "string" },
      },
      required: ["explicitUserApproval"],
    },
  },
  {
    name: "radar_set_item_state",
    description: "Pin, unpin, snooze, mark done, dismiss, or restore a card/thread in Context Radar.",
    inputSchema: {
      type: "object",
      properties: {
        targetKey: { type: "string" },
        action: { type: "string", enum: ["pin", "unpin", "snooze", "done", "dismiss", "restore"] },
        snoozeHours: { type: "number" },
      },
      required: ["targetKey", "action"],
    },
  },
  // App-only UI tools (hidden from LLM tool list)
  {
    name: "radar_ui_snapshot",
    description: "UI-only: fetch dashboard snapshot.",
    inputSchema: { type: "object", properties: { cwd: { type: "string" }, locale: { type: "string" } } },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_sync",
    description: "UI-only: run local sync + persona refresh + safe diagnostics.",
    inputSchema: { type: "object", properties: { sources: { type: "array", items: { type: "string" } } } },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_run_mission",
    description: "UI-only: execute local diagnostic pass or deep sandboxed autonomous loop on a card.",
    inputSchema: {
      type: "object",
      properties: {
        missionId: { type: "string" },
        anchorKey: { type: "string" },
        mode: { type: "string", enum: ["auto", "local", "deep"] },
      },
    },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_refresh_persona",
    description: "UI-only: recompute persona and optionally propose new aligned missions.",
    inputSchema: { type: "object", properties: { proposeMissions: { type: "boolean" } } },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_save_persona",
    description: "UI-only: save user persona goal overrides locally and recompute.",
    inputSchema: {
      type: "object",
      properties: {
        customGoals: { type: "array", items: { type: "object" } },
        antiGoals: { type: "array", items: { type: "string" } },
        customBoundaries: { type: "array", items: { type: "string" } },
      },
    },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_search",
    description: "UI-only: search cross-agent sessions.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, harness: { type: "string" }, limit: { type: "number" } },
    },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_session_detail",
    description: "UI-only: load session turns.",
    inputSchema: { type: "object", properties: { sessionId: { type: "string" } }, required: ["sessionId"] },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_action",
    description: "UI-only: pin/snooze/done/dismiss card.",
    inputSchema: {
      type: "object",
      properties: {
        targetKey: { type: "string" },
        action: { type: "string", enum: ["pin", "unpin", "snooze", "done", "dismiss", "restore"] },
        snoozeHours: { type: "number" },
      },
      required: ["targetKey", "action"],
    },
    _meta: { ui: { visibility: ["app"] } },
  },
  {
    name: "radar_ui_save_config",
    description: "UI-only: update local privacy, language & workspace config.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceRoots: { type: "array", items: { type: "string" } },
        strictPrivacyMode: { type: "boolean" },
        autonomousHeadlessEnabled: { type: "boolean" },
        language: { type: "string", enum: ["auto", "zh", "en"] },
        googleClientId: { type: "string" },
        googleClientSecret: { type: "string" },
        maxSessionAgeDays: { type: "number" },
      },
    },
    _meta: { ui: { visibility: ["app"] } },
  },
];

function applyItemAction(targetKey: string, action: string, snoozeHours = 24) {
  const mission = db.getMission(targetKey) ?? db.getMissionByAnchor(targetKey);
  switch (action) {
    case "pin":
      db.setItemState(targetKey, { pinned: true, status: "active" });
      break;
    case "unpin":
      db.setItemState(targetKey, { pinned: false });
      break;
    case "snooze":
      db.setItemState(targetKey, {
        status: "snoozed",
        snoozedUntil: new Date(Date.now() + Math.max(1, snoozeHours) * 3_600_000).toISOString(),
      });
      break;
    case "done":
      db.setItemState(targetKey, { status: "done", pinned: false });
      if (mission) db.upsertMission({ ...mission, status: "completed_silent", updatedAt: new Date().toISOString() });
      break;
    case "dismiss":
      db.setItemState(targetKey, { status: "dismissed", pinned: false });
      if (mission) db.upsertMission({ ...mission, status: "dismissed", updatedAt: new Date().toISOString() });
      break;
    case "restore":
      db.setItemState(targetKey, { status: "active", snoozedUntil: "" });
      if (mission) db.upsertMission({ ...mission, status: "proposed", updatedAt: new Date().toISOString() });
      break;
  }
}

function ensureMissionForCard(anchorKey: string): MissionRecord | null {
  const existing = db.getMissionByAnchor(anchorKey);
  if (existing) return existing;
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  const threads = computeThreads(db, { limit: 40, lang });
  const thread = threads.find((x) => x.anchorKey === anchorKey);
  if (!thread) return null;
  const persona = analyzeUserPersona(db, config, loadPersonaOverrides(dataDir), lang);
  const align = scoreGoalAlignment(`${thread.title} ${thread.whyNow}`, thread.repo, thread.cwd, persona, lang);
  const nowIso = new Date().toISOString();
  const wsTag = sourceTagLabel("workspace", lang);
  const created: MissionRecord = {
    id: stableId("mission", thread.anchorKey),
    anchorKey: thread.anchorKey,
    title: thread.title,
    tier: thread.priority,
    status: "proposed",
    origin: "thread_derived",
    sourceTag: thread.sourceTags[0] ?? wsTag,
    sourceTags: thread.sourceTags.length ? thread.sourceTags : [wsTag],
    didSummary: thread.didSummary,
    stoppedAt: thread.stoppedAt,
    alignedGoal: align.alignedGoal,
    alignmentScore: align.score,
    cwd: thread.cwd,
    repo: thread.repo,
    url: thread.evidence.find((e) => /^https?:\/\//i.test(e.url))?.url || "",
    externalAction: null,
    iterations: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.upsertMission(created);
  return created;
}

function slimSnapshotForTransport(snapshot: ReturnType<typeof buildDashboardSnapshot>) {
  return {
    ...snapshot,
    missions: [],
    threads: [],
    sessions: snapshot.sessions.slice(0, 32),
  };
}

function summarizeSnapshotForModel(snapshot: ReturnType<typeof buildDashboardSnapshot>, limit = 8): string {
  const lang = snapshot.locale;
  const lines: string[] = [
    t(
      lang,
      `Context Radar（需拍板: ${snapshot.counts.needsHuman} | 自主推进: ${snapshot.counts.autonomousActive} | 已静默自治完成: ${snapshot.counts.completedSilent} | 严格本地隐私: ${snapshot.privacy.strictPrivacyMode ? "开启" : "关闭"}）`,
      `Context Radar (Awaiting Approval: ${snapshot.counts.needsHuman} | Autonomous: ${snapshot.counts.autonomousActive} | Auto-Resolved: ${snapshot.counts.completedSilent} | Strict Local Privacy: ${snapshot.privacy.strictPrivacyMode ? "ON" : "OFF"})`,
    ),
    `${t(lang, "用户画像", "Persona")}: ${snapshot.persona.summary}`,
  ];
  const top = snapshot.feedCards.slice(0, limit);
  if (top.length > 0) {
    lines.push("", t(lang, "分级信息卡片：", "Tiered Cards:"));
    for (const c of top) {
      lines.push(
        t(
          lang,
          `- [${c.tier}][${c.sourceTags.join("/")}] ${c.title}${c.missionId ? ` (missionId=${c.missionId})` : ""}\n  做了什么：${c.didSummary}\n  停在哪里：${c.stoppedAt}`,
          `- [${c.tier}][${c.sourceTags.join("/")}] ${c.title}${c.missionId ? ` (missionId=${c.missionId})` : ""}\n  Done: ${c.didSummary}\n  Paused At: ${c.stoppedAt}`,
        ),
      );
    }
  }
  return lines.join("\n");
}

async function callTool(name: string, rawArgs: Record<string, any> | undefined) {
  const args = rawArgs ?? {};
  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);

  switch (name) {
    case "open_radar_dashboard": {
      if (args.refresh === true || !db.getKv("last_sync_at")) {
        await runFullSync(db, dataDir, config);
      } else {
        dispatchAutonomousWorkers(db, dataDir, config);
      }
      const snapshot = buildDashboardSnapshot(db, dataDir, loadConfig(dataDir), args.cwd ? String(args.cwd) : undefined);
      return {
        content: [{ type: "text", text: summarizeSnapshotForModel(snapshot, 6) }],
        structuredContent: {
          ...slimSnapshotForTransport(snapshot),
          initialTab: typeof args.tab === "string" ? args.tab : "feed",
          initialQuery: typeof args.query === "string" ? args.query : "",
        },
      };
    }

    case "radar_pulse": {
      if (args.refresh === true || !db.getKv("last_sync_at")) {
        await runFullSync(db, dataDir, config);
      }
      const limit = typeof args.limit === "number" ? Math.max(1, Math.min(25, args.limit)) : 10;
      const snapshot = buildDashboardSnapshot(db, dataDir, loadConfig(dataDir), args.cwd ? String(args.cwd) : undefined);
      const trimmed = { ...slimSnapshotForTransport(snapshot), feedCards: snapshot.feedCards.slice(0, limit) };
      return {
        content: [{ type: "text", text: summarizeSnapshotForModel(snapshot, limit) }],
        structuredContent: trimmed,
      };
    }

    case "radar_get_persona": {
      const overrides = loadPersonaOverrides(dataDir);
      const persona = analyzeUserPersona(db, config, overrides, lang);
      const pinnedTag = t(lang, "[用户锁定] ", "[Pinned] ");
      const goalsText = persona.northStarGoals
        .map((g, i) => `${i + 1}. ${g.pinnedByUser ? pinnedTag : ""}${g.title} (${g.weight}%)`)
        .join("\n");
      const sep = lang === "zh" ? "；" : "; ";
      return {
        content: [
          {
            type: "text",
            text: `${persona.summary}\n\n${t(lang, "北极星目标", "North Star Goals")}:\n${goalsText}\n\n${t(lang, "工作偏好", "Working Style")}: ${persona.workingStyle.join(sep)}\n${t(lang, "对外操作红线", "External Red Lines")}: ${persona.externalBoundaries.join(sep)}`,
          },
        ],
        structuredContent: { persona, overrides },
      };
    }

    case "radar_update_persona":
    case "radar_ui_save_persona": {
      const patch: Record<string, any> = {};
      if (Array.isArray(args.customGoals)) {
        patch.customGoals = args.customGoals
          .filter((g: any) => g && typeof g.title === "string" && g.title.trim())
          .map((g: any) => ({
            id: String(g.id || stableId("goal", g.title)),
            title: cleanText(String(g.title), 100),
            description: cleanText(String(g.description ?? ""), 180),
          }));
      }
      if (Array.isArray(args.antiGoals)) patch.antiGoals = args.antiGoals.map(String);
      if (Array.isArray(args.workingStyleNotes)) patch.workingStyleNotes = args.workingStyleNotes.map(String);
      if (Array.isArray(args.customBoundaries)) patch.customBoundaries = args.customBoundaries.map(String);

      const overrides = savePersonaOverrides(dataDir, patch);
      const persona = analyzeUserPersona(db, config, overrides, lang);
      const threads = computeThreads(db, { lang });
      proposeAutonomousMissions(db, persona, threads, lang);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `已更新本地用户画像，当前共 ${persona.northStarGoals.length} 个北极星目标。`,
              `Updated local persona (${persona.northStarGoals.length} North Star Goal(s)).`,
            ),
          },
        ],
        structuredContent: { ok: true, persona, snapshot },
      };
    }

    case "radar_ui_refresh_persona": {
      const overrides = loadPersonaOverrides(dataDir);
      const persona = analyzeUserPersona(db, config, overrides, lang);
      const threads = computeThreads(db, { lang });
      const proposed = args.proposeMissions !== false ? proposeAutonomousMissions(db, persona, threads, lang) : 0;
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      return {
        content: [
          {
            type: "text",
            text: t(lang, `已重绘用户画像，新增规划任务 ${proposed} 项。`, `Persona refreshed; ${proposed} new aligned mission(s) proposed.`),
          },
        ],
        structuredContent: { ok: true, proposed, snapshot },
      };
    }

    case "radar_mission_propose": {
      const nowIso = new Date().toISOString();
      const title = sanitizeForStorage(cleanText(String(args.title ?? ""), 110));
      const didSummary = sanitizeForStorage(cleanText(String(args.didSummary ?? ""), 220));
      const stoppedAt = sanitizeForStorage(cleanText(String(args.stoppedAt ?? ""), 220));
      const cwd = String(args.cwd ?? "");
      const repo = String(args.repo ?? "");
      const url = String(args.url ?? "");
      const tier = (["P0", "P1", "P2"].includes(String(args.tier)) ? String(args.tier) : "P1") as Priority;
      const anchorKey = String(args.anchorKey || (repo ? anchorForRepo(repo) : stableId("auto-mission", title)));
      const defaultTag = t(lang, "自主规划", "Autonomous");
      const sourceTags = Array.isArray(args.sourceTags)
        ? args.sourceTags.map(String).filter(Boolean)
        : [String(args.sourceTag || defaultTag)];

      const persona = analyzeUserPersona(db, config, loadPersonaOverrides(dataDir), lang);
      const align = scoreGoalAlignment(`${title} ${didSummary} ${stoppedAt}`, repo, cwd, persona, lang);

      const mission: MissionRecord = {
        id: stableId("mission", anchorKey),
        anchorKey,
        title,
        tier,
        status: "proposed",
        origin: "auto_proposed",
        sourceTag: sourceTags[0] ?? defaultTag,
        sourceTags,
        didSummary,
        stoppedAt,
        alignedGoal: align.alignedGoal,
        alignmentScore: align.score,
        cwd,
        repo,
        url,
        externalAction: null,
        iterations: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.upsertMission(mission);
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `已创建自主任务卡片 [${mission.tier}] ${mission.title}（missionId=${mission.id}，目标对齐度 ${mission.alignmentScore}%）。`,
              `Created autonomous mission card [${mission.tier}] ${mission.title} (missionId=${mission.id}, goal alignment ${mission.alignmentScore}%).`,
            ),
          },
        ],
        structuredContent: { mission },
      };
    }

    case "radar_mission_log_step": {
      const missionId = String(args.missionId ?? "").trim();
      const updated = db.appendMissionIteration(
        missionId,
        {
          hypothesis: sanitizeForStorage(
            cleanText(String(args.hypothesis ?? t(lang, "基于上一轮结论继续验证", "Iterate on previous finding")), 160),
          ),
          action: sanitizeForStorage(cleanText(String(args.action ?? ""), 160)),
          finding: sanitizeForStorage(cleanText(String(args.finding ?? ""), 260)),
          decision: (["continue", "needs_human", "completed_silent"].includes(String(args.decision))
            ? String(args.decision)
            : "continue") as "continue" | "needs_human" | "completed_silent",
        },
        {
          status: args.decision === "completed_silent" ? "completed_silent" : args.decision === "needs_human" ? "needs_human" : "running",
          didSummary: args.didSummary ? sanitizeForStorage(cleanText(String(args.didSummary), 220)) : undefined,
          stoppedAt: args.stoppedAt ? sanitizeForStorage(cleanText(String(args.stoppedAt), 220)) : undefined,
        },
      );
      if (!updated) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, `未找到任务 ${missionId}`, `Mission not found: ${missionId}`) }],
        };
      }
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `已记录第 ${updated.iterations.length} 轮自主排查结论到卡片「${updated.title}」。`,
              `Logged round ${updated.iterations.length} onto mission "${updated.title}".`,
            ),
          },
        ],
        structuredContent: { mission: updated },
      };
    }

    case "radar_mission_finish": {
      const missionId = String(args.missionId ?? "").trim();
      const existing = db.getMission(missionId);
      if (!existing) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, `未找到任务 ${missionId}`, `Mission not found: ${missionId}`) }],
        };
      }
      const status = args.status === "completed_silent" ? "completed_silent" : "needs_human";
      const didSummary = sanitizeForStorage(cleanText(String(args.didSummary ?? existing.didSummary), 240));
      const stoppedAt = sanitizeForStorage(cleanText(String(args.stoppedAt ?? existing.stoppedAt), 240));
      const extRaw = args.externalAction;
      const externalAction: MissionExternalAction | null =
        status === "needs_human" && extRaw && typeof extRaw === "object"
          ? {
              type: String(extRaw.type || "human_decision") as ExternalActionType,
              label: cleanText(String(extRaw.label || t(lang, "待你拍板", "Approval Required")), 60),
              preview: sanitizeForStorage(cleanText(String(extRaw.preview || stoppedAt), 220)),
              commandHint: extRaw.commandHint ? String(extRaw.commandHint) : undefined,
            }
          : null;

      const updated = db.appendMissionIteration(
        missionId,
        {
          hypothesis: t(lang, "判断当前结论是否已完整闭环或触及对外操作边界", "Evaluate silent closure vs. external-action approval gate"),
          action:
            status === "completed_silent"
              ? t(lang, "本地自主收尾并静默归档", "Resolved locally and archived silently")
              : t(lang, "停驻于对外边界，整理汇报卡片交由人类确认", "Paused at external boundary for user approval"),
          finding: status === "completed_silent" ? didSummary : `${didSummary} | ${stoppedAt}`,
          decision: status,
        },
        {
          status,
          tier: (["P0", "P1", "P2"].includes(String(args.tier)) ? String(args.tier) : status === "needs_human" ? "P0" : "P2") as Priority,
          didSummary,
          stoppedAt,
          externalAction,
        },
      );
      return {
        content: [
          {
            type: "text",
            text:
              status === "completed_silent"
                ? t(lang, `任务「${existing.title}」已在本地彻底收尾并静默归档。`, `Mission "${existing.title}" resolved locally and archived silently.`)
                : t(lang, `任务「${existing.title}」已推进至对外确认边界，更新为「需拍板」。`, `Mission "${existing.title}" paused at external approval gate.`),
          },
        ],
        structuredContent: { mission: updated },
      };
    }

    case "radar_run_autonomous_loop":
    case "radar_ui_run_mission": {
      const mode = args.mode === "deep" ? "deep" : args.mode === "auto" ? "auto" : "local";
      let missionId = args.missionId ? String(args.missionId) : "";
      if (!missionId && args.anchorKey) {
        const ensured = ensureMissionForCard(String(args.anchorKey));
        if (ensured) missionId = ensured.id;
      }

      if ((mode === "deep" || mode === "auto") && missionId) {
        const launch = launchDeepAutonomousAgent(db, dataDir, config, missionId);
        if (launch.started || mode === "deep") {
          const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
          return {
            content: [{ type: "text", text: launch.message }],
            structuredContent: { ok: launch.started, message: launch.message, snapshot },
          };
        }
        // In "auto" mode, if headless agy is disabled/unavailable, fall back cleanly to local deterministic pass.
      }

      const { updatedMissions, roundsExecuted } = await runLocalAutonomousPass(db, missionId || undefined, lang);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      const message =
        roundsExecuted > 0
          ? t(
              lang,
              `已完成 ${roundsExecuted} 轮本地自主排查，更新了 ${updatedMissions.length} 张卡片进度。`,
              `Completed ${roundsExecuted} local diagnostic round(s), updating ${updatedMissions.length} card(s).`,
            )
          : t(
              lang,
              "当前无需要额外本地自检的变更，所有卡片均为最新结论。",
              "All cards are up to date — no additional local diagnostic rounds needed.",
            );
      return {
        content: [{ type: "text", text: message }],
        structuredContent: { ok: true, message, roundsExecuted, snapshot },
      };
    }

    case "radar_search_sessions":
    case "radar_ui_search": {
      const query = String(args.query ?? "").trim();
      const harness = String(args.harness ?? "all");
      const limit = typeof args.limit === "number" ? Math.max(1, Math.min(50, args.limit)) : 20;
      let hits = db.searchSessions(query, limit * 2);
      if (harness && harness !== "all") {
        hits = hits.filter((h) => h.session.harness === harness);
      }
      hits = hits.slice(0, limit);
      const summary =
        hits.length > 0
          ? hits
              .map(
                (h) =>
                  `- [${h.session.harness}] ${h.session.title} (${formatRelativeLocale(h.session.updatedAt, lang)}) | id=${h.session.id}${h.session.cwd ? ` | cwd=${h.session.cwd}` : ""}\n  ${t(lang, "片段", "Snippet")}: ${cleanText(h.snippet, 160)}`,
              )
              .join("\n")
          : t(lang, `未找到匹配 "${query}" 的跨 Agent 会话。`, `No cross-agent sessions matched "${query}".`);
      return {
        content: [{ type: "text", text: summary }],
        structuredContent: { query, harness, results: hits },
      };
    }

    case "radar_get_session":
    case "radar_ui_session_detail": {
      const sessionId = String(args.sessionId ?? "").trim();
      const detail = db.getSessionDetail(sessionId);
      if (!detail) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, `未找到会话 ${sessionId}`, `Session not found: ${sessionId}`) }],
        };
      }
      const maxTurns = typeof args.maxTurns === "number" ? Math.max(1, Math.min(48, args.maxTurns)) : 28;
      const turns = detail.turns.slice(-maxTurns);
      const transcript = turns
        .map((turn) => `### ${turn.role === "user" ? "User" : "Assistant"} (${turn.timestamp})\n${turn.content}`)
        .join("\n\n");
      return {
        content: [
          {
            type: "text",
            text: `[${detail.session.harness}] ${detail.session.title}\ncwd: ${detail.session.cwd || "(unknown)"} | updated: ${detail.session.updatedAt}\n\n${transcript}`,
          },
        ],
        structuredContent: { session: detail.session, turns },
      };
    }

    case "radar_sync":
    case "radar_ui_sync": {
      const sources = Array.isArray(args.sources) ? (args.sources as Ecosystem[]) : undefined;
      const report = await runFullSync(db, dataDir, config, sources);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, loadConfig(dataDir)));
      const text = t(
        lang,
        `同步完成（${report.durationMs}ms）：新索引会话 ${report.sessionsIndexed} 条，本地自主自检 ${report.localRoundsExecuted} 轮，卡片 ${snapshot.feedCards.length} 张（需拍板 ${snapshot.counts.needsHuman}，已静默完成 ${snapshot.counts.completedSilent}）。`,
        `Sync complete (${report.durationMs}ms): indexed ${report.sessionsIndexed} new session(s), ran ${report.localRoundsExecuted} local round(s), ${snapshot.feedCards.length} card(s) (${snapshot.counts.needsHuman} awaiting approval, ${snapshot.counts.completedSilent} auto-resolved).`,
      );
      return {
        content: [{ type: "text", text }],
        structuredContent: { report, snapshot },
      };
    }

    case "radar_ingest_items": {
      const rawItems = Array.isArray(args.items) ? args.items : [];
      const nowIso = new Date().toISOString();
      const normalized: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];

      for (const item of rawItems) {
        if (!item || typeof item !== "object" || !item.title) continue;
        const eco = String(item.ecosystem || "google") as Ecosystem;
        const kind = String(item.kind || "note") as SignalKind;
        const priority = (["P0", "P1", "P2"].includes(String(item.priority)) ? String(item.priority) : "P1") as Priority;
        const title = sanitizeForStorage(cleanText(String(item.title), 120));
        const url = String(item.url ?? "");
        const repo = String(item.repo ?? "");
        const sourceRef = String(item.sourceRef || `${eco}:${title.slice(0, 32)}`);
        const anchorKey =
          (repo ? anchorForRepo(repo) : null) ??
          extractFeishuDocAnchor(url) ??
          extractGoogleDocAnchor(url) ??
          stableId(`bridged-${eco}`, sourceRef || url || title);

        normalized.push({
          id: stableId(`ing-${eco}`, `${kind}:${url || sourceRef || title}`),
          ecosystem: eco,
          kind,
          priority,
          title,
          summary: sanitizeForStorage(cleanText(String(item.summary ?? ""), 240)),
          url,
          sourceRef,
          anchorKey,
          cwd: String(item.cwd ?? ""),
          repo,
          timestamp: String(item.timestamp || nowIso),
          dueAt: String(item.dueAt ?? ""),
          rawMeta: { bridged: true, ingestedAt: nowIso },
        });
      }

      if (normalized.length > 0) {
        db.upsertSignals(normalized);
        const byEco = new Map<Ecosystem, number>();
        for (const n of normalized) byEco.set(n.ecosystem, (byEco.get(n.ecosystem) ?? 0) + 1);
        for (const [eco, count] of byEco.entries()) {
          const totalForEco = db.listSignals({ ecosystem: eco, includeDone: false }).length;
          db.upsertConnector({
            id: eco,
            label: ecoLabel(eco, lang),
            state: "connected",
            detail: t(
              lang,
              `已通过本地插件桥接汇聚 ${totalForEco} 条记录（本次更新 ${count} 条）`,
              `Bridged ${totalForEco} item(s) locally (${count} updated)`,
            ),
            itemCount: totalForEco,
            lastSyncAt: nowIso,
            setupHint: t(lang, "已通过 Antigravity 官方插件本地桥接", "Bridged locally via official Antigravity plugins"),
          });
        }
      }

      const threads = computeThreads(db, { limit: 15, lang });
      return {
        content: [
          {
            type: "text",
            text: t(
              lang,
              `已将 ${normalized.length} 条记录写入本地 SQLite（零外传）。`,
              `Stored ${normalized.length} item(s) in local SQLite (zero external upload).`,
            ),
          },
        ],
        structuredContent: { ingested: normalized.length, activeThreads: threads.length },
      };
    }

    case "radar_push_feishu": {
      const explicitApproval = args.explicitUserApproval === true;
      const gate = assertOutboundAllowed(config, explicitApproval, t(lang, "向飞书发送卡片", "Send Feishu card"), lang);
      if (!gate.allowed) {
        return {
          isError: true,
          content: [{ type: "text", text: gate.reason! }],
          structuredContent: { ok: false, blockedByPrivacyGate: true, error: gate.reason },
        };
      }

      const webhookUrl = String(args.webhookUrl || config.feishuWebhookUrl || "").trim();
      const snapshot = buildDashboardSnapshot(db, dataDir, config);
      let title = String(args.title || "").trim();
      let markdown = String(args.markdown || "").trim();
      let linkUrl = "";

      if (!markdown && args.anchorKey) {
        const card = snapshot.feedCards.find((c) => c.anchorKey === String(args.anchorKey));
        if (card) {
          title = title || `[${card.tier}] ${card.title}`;
          markdown = t(
            lang,
            `**做了什么**：${card.didSummary}\n**停在哪里**：${card.stoppedAt}\n**来源**：${card.sourceTags.join(" · ")}`,
            `**Done**: ${card.didSummary}\n**Paused At**: ${card.stoppedAt}\n**Sources**: ${card.sourceTags.join(" · ")}`,
          );
          linkUrl = card.url;
        }
      }
      if (!markdown) {
        title =
          title ||
          t(
            lang,
            `Context Radar 主动简报（需拍板: ${snapshot.counts.needsHuman}）`,
            `Context Radar Briefing (Approval needed: ${snapshot.counts.needsHuman})`,
          );
        markdown =
          snapshot.feedCards
            .slice(0, 5)
            .map((c, i) =>
              t(
                lang,
                `${i + 1}. **[${c.tier}] ${c.title}**\n   做了什么：${c.didSummary}\n   停在哪里：${c.stoppedAt}`,
                `${i + 1}. **[${c.tier}] ${c.title}**\n   Done: ${c.didSummary}\n   Paused At: ${c.stoppedAt}`,
              ),
            )
            .join("\n\n") || t(lang, "当前无紧急待处理事项。", "No urgent items right now.");
      }

      const pushed = await pushFeishuWebhook(webhookUrl, title, markdown, linkUrl || undefined, lang);
      if (!pushed.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: `${t(lang, "飞书推送失败", "Feishu push failed")}: ${pushed.error}` }],
          structuredContent: { ok: false, error: pushed.error },
        };
      }
      return {
        content: [
          {
            type: "text",
            text: t(lang, "已按你的明确批准将卡片推送至飞书。", "Card sent to Feishu per your explicit approval."),
          },
        ],
        structuredContent: { ok: true },
      };
    }

    case "radar_set_item_state":
    case "radar_ui_action": {
      const targetKey = String(args.targetKey ?? "").trim();
      const action = String(args.action ?? "").trim();
      if (!targetKey || !action) {
        return {
          isError: true,
          content: [{ type: "text", text: t(lang, "缺少 targetKey 或 action", "Missing targetKey or action") }],
        };
      }
      applyItemAction(targetKey, action, typeof args.snoozeHours === "number" ? args.snoozeHours : 24);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, config));
      return {
        content: [{ type: "text", text: t(lang, `已对 ${targetKey} 执行 ${action}。`, `Applied ${action} on ${targetKey}.`) }],
        structuredContent: { ok: true, snapshot },
      };
    }

    case "radar_ui_snapshot": {
      dispatchAutonomousWorkers(db, dataDir, config);
      const snapshot = buildDashboardSnapshot(
        db,
        dataDir,
        config,
        args.cwd ? String(args.cwd) : undefined,
        args.locale ? String(args.locale) : undefined,
      );
      return {
        content: [{ type: "text", text: summarizeSnapshotForModel(snapshot, 5) }],
        structuredContent: slimSnapshotForTransport(snapshot),
      };
    }

    case "radar_ui_save_config": {
      const patch: Record<string, any> = {};
      if (Array.isArray(args.workspaceRoots)) patch.workspaceRoots = args.workspaceRoots.map(String);
      if (typeof args.strictPrivacyMode === "boolean") patch.strictPrivacyMode = args.strictPrivacyMode;
      if (typeof args.autonomousHeadlessEnabled === "boolean") {
        patch.autonomousHeadlessEnabled = args.autonomousHeadlessEnabled;
      }
      if (args.language === "auto" || args.language === "zh" || args.language === "en") {
        patch.language = args.language;
      }
      if (typeof args.googleClientId === "string") patch.googleClientId = args.googleClientId.trim();
      if (typeof args.googleClientSecret === "string" && args.googleClientSecret.trim()) {
        patch.googleClientSecret = args.googleClientSecret.trim();
      }
      if (typeof args.maxSessionAgeDays === "number" && args.maxSessionAgeDays >= 1) {
        patch.maxSessionAgeDays = Math.min(180, Math.round(args.maxSessionAgeDays));
      }
      const next = saveConfig(dataDir, patch);
      const snapshot = slimSnapshotForTransport(buildDashboardSnapshot(db, dataDir, next));
      return {
        content: [{ type: "text", text: "Local configuration saved." }],
        structuredContent: { ok: true, snapshot },
      };
    }

    default:
      return { isError: true, content: [{ type: "text", text: `未知工具: ${name}` }] };
  }
}

async function handleRequest(msg: Record<string, any>): Promise<Record<string, any> | null> {
  const id = msg.id;
  const method = String(msg.method ?? "");
  const params = (msg.params && typeof msg.params === "object" ? msg.params : {}) as Record<string, any>;
  if (id === undefined || id === null) return null;

  try {
    switch (method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : "2025-03-26",
            capabilities: { tools: {}, resources: {} },
            serverInfo: SERVER_INFO,
          },
        };
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
      case "tools/call":
        return { jsonrpc: "2.0", id, result: await callTool(String(params.name ?? ""), params.arguments) };
      case "resources/list":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              {
                uri: DASHBOARD_URI,
                name: "Context Radar Side Pane",
                description: "Local-first proactive side pane with tiered cards, user persona, and autonomous loop",
                mimeType: MCP_APP_MIME,
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          },
        };
      case "resources/read": {
        const uri = String(params.uri ?? "");
        if (uri !== DASHBOARD_URI) {
          return { jsonrpc: "2.0", id, error: { code: -32602, message: `Resource not found: ${uri}` } };
        }
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri: DASHBOARD_URI,
                mimeType: MCP_APP_MIME,
                text: loadDashboardHtml(),
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          },
        };
      }
      default:
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
  } catch (err: any) {
    return { jsonrpc: "2.0", id, error: { code: -32603, message: String(err?.message ?? err) } };
  }
}

let buffer = Buffer.alloc(0);
let useContentLength = false;

function writeMessage(resp: Record<string, any>) {
  const payload = JSON.stringify(resp);
  if (useContentLength) {
    const byteLen = Buffer.byteLength(payload, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

async function dispatchRaw(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  let msg: Record<string, any>;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  const resp = await handleRequest(msg);
  if (resp) writeMessage(resp);
}

process.stdin.on("data", (chunk: Buffer) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length > 0) {
    const probe = buffer.subarray(0, Math.min(64, buffer.length)).toString("utf8");
    if (/^Content-Length:/i.test(probe)) {
      useContentLength = true;
      const sepIdx = buffer.indexOf("\r\n\r\n");
      if (sepIdx === -1) return;
      const header = buffer.subarray(0, sepIdx).toString("utf8");
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      const len = m ? Number(m[1]) : 0;
      const bodyStart = sepIdx + 4;
      if (buffer.length < bodyStart + len) return;
      const body = buffer.subarray(bodyStart, bodyStart + len).toString("utf8");
      buffer = buffer.subarray(bodyStart + len);
      void dispatchRaw(body);
    } else {
      const nlIdx = buffer.indexOf("\n");
      if (nlIdx === -1) return;
      const line = buffer.subarray(0, nlIdx).toString("utf8");
      buffer = buffer.subarray(nlIdx + 1);
      void dispatchRaw(line);
    }
  }
});

process.stdin.on("end", () => {
  db.close();
  process.exit(0);
});

process.on("SIGINT", () => {
  db.close();
  process.exit(0);
});

// Proactive background autonomous heartbeat: automatically picks up actionable P0 PR fixes
// and pinned North Star goals without waiting for the user to manually click Sync.
const bootDispatchTimer = setTimeout(() => {
  try {
    dispatchAutonomousWorkers(db, dataDir, loadConfig(dataDir));
  } catch {
    // Ignore background dispatch errors.
  }
}, 4_000);
bootDispatchTimer.unref();

const periodicDispatchTimer = setInterval(() => {
  try {
    dispatchAutonomousWorkers(db, dataDir, loadConfig(dataDir));
  } catch {
    // Ignore background dispatch errors.
  }
}, 5 * 60_000);
periodicDispatchTimer.unref();
