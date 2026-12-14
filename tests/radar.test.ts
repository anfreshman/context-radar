import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildFeedCards, proposeAutonomousMissions } from "../src/autonomy.ts";
import { buildDashboardSnapshot, computeThreads } from "../src/collectors/index.ts";
import { parseSessionFile } from "../src/collectors/sessions.ts";
import { defaultConfig, defaultPersonaOverrides, saveConfig } from "../src/config.ts";
import { RadarDB } from "../src/db.ts";
import { analyzeUserPersona, scoreGoalAlignment } from "../src/persona.ts";
import { assertOutboundAllowed, isSensitivePath, redactSecrets } from "../src/privacy.ts";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

function makeTempDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

function collectRepoFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectRepoFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

test("open-source repository hygiene: zero personal paths, usernames, or leaked tokens across source AND built scripts", () => {
  const files = collectRepoFiles(PROJECT_ROOT);
  const forbiddenPatterns: [string, RegExp][] = [
    ["Windows user profile path", /C:[\\/]Users[\\/][^\\\s"']+/i],
    ["Hardcoded personal drive workspace", /\bD:[\\/]CODE\b/i],
    ["Real GitHub token", /\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]{20,}\b/],
    ["Real OpenAI/Anthropic key", /\bsk-(?:ant-|proj-)[A-Za-z0-9_-]{20,}\b/],
    ["Real Feishu app ID", /\bcli_a[0-9a-f]{12,}\b/i],
  ];

  assert.ok(files.some((f) => f.endsWith(path.join("scripts", "mcp-server.mjs"))), "Built scripts must exist in repo");
  assert.ok(files.some((f) => f.endsWith(path.join("scripts", "dashboard.html"))), "Built dashboard.html must exist");

  for (const file of files) {
    if (file.endsWith("radar.test.ts")) continue;
    const content = readFileSync(file, "utf8");
    for (const [label, rx] of forbiddenPatterns) {
      assert.equal(rx.test(content), false, `Found forbidden ${label} in ${path.relative(PROJECT_ROOT, file)}`);
    }
  }
});

test("privacy guard redacts secrets, excludes sensitive files, and localizes outbound block messages", () => {
  assert.equal(isSensitivePath(path.join("workspace", "app", ".env")), true);
  assert.equal(isSensitivePath(path.join("workspace", "app", ".env.local")), true);
  assert.equal(isSensitivePath(path.join("home", ".ssh", "id_ed25519")), true);
  assert.equal(isSensitivePath(path.join("workspace", "app", "secrets.json")), true);
  assert.equal(isSensitivePath(path.join("workspace", "app", "package.json")), false);

  const syntheticToken = ["ghp", "1234567890abcdefghijklmnop"].join("_");
  const syntheticKey = ["sk", "ant", "1234567890abcdefghij"].join("-");
  const raw = `token=${syntheticToken} key=${syntheticKey} api_key=demoSecretValue12345 webhook=https://open.feishu.cn/open-apis/bot/v2/hook/demo123456`;
  const { text, redactedCount } = redactSecrets(raw);
  assert.ok(redactedCount >= 4);
  assert.doesNotMatch(text, /1234567890abcdefghij/);
  assert.doesNotMatch(text, /demoSecretValue12345/);
  assert.doesNotMatch(text, /hook\/demo123456/);

  const enBlock = assertOutboundAllowed(defaultConfig(), false, "Send card", "en");
  assert.equal(enBlock.allowed, false);
  assert.equal(/[\u4e00-\u9fff]/.test(enBlock.reason ?? ""), false, "English block reason must not contain CJK");

  const zhBlock = assertOutboundAllowed(defaultConfig(), false, "发送卡片", "zh");
  assert.equal(zhBlock.allowed, false);
  assert.equal(/[\u4e00-\u9fff]/.test(zhBlock.reason ?? ""), true);
});

test("end-to-end bilingual parity: pure English in 'en' mode and pure Chinese in 'zh' mode across persona, cards, connectors & hooks", () => {
  const dir = makeTempDir("radar-bilingual-");
  try {
    const wsRoot = path.join(dir, "workspace");
    const repoA = path.join(wsRoot, "demo-agent");
    mkdirSync(repoA, { recursive: true });
    writeFileSync(
      path.join(repoA, "package.json"),
      JSON.stringify({ name: "demo-agent", description: "Autonomous AI agent harness and MCP plugin workflow" }),
      "utf8",
    );
    writeFileSync(path.join(repoA, ".env"), "API_KEY=SHOULD_NEVER_LEAK_INTO_PERSONA", "utf8");

    const agyLogDir = path.join(dir, "conv-demo", ".system_generated", "logs");
    mkdirSync(agyLogDir, { recursive: true });
    const agyFile = path.join(agyLogDir, "transcript.jsonl");
    writeFileSync(
      agyFile,
      [
        JSON.stringify({
          source: "USER_EXPLICIT",
          type: "USER_INPUT",
          created_at: new Date().toISOString(),
          content: "<USER_REQUEST>Build a production-ready local-first AI agent plugin with strict privacy</USER_REQUEST>",
        }),
        JSON.stringify({
          source: "MODEL",
          type: "PLANNER_RESPONSE",
          created_at: new Date().toISOString(),
          content: "Inspected https://github.com/acme/demo-agent/pull/42 and verified tests.",
          tool_calls: [{ name: "read_file", arguments: { Path: path.join(repoA, "package.json") } }],
        }),
      ].join("\n"),
      "utf8",
    );

    const parsed = parseSessionFile(agyFile, "antigravity", [wsRoot]);
    assert.ok(parsed);

    const dbDir = path.join(dir, "db");
    const db = new RadarDB(dbDir);
    try {
      db.upsertSession(parsed.record, parsed.turns);
      db.replaceEcosystemSignals("github", [
        {
          id: "gh-pr:42",
          ecosystem: "github",
          kind: "pr",
          priority: "P0",
          title: "acme/demo-agent#42 fix task scheduler race",
          summary: "Merge conflict",
          url: "https://github.com/acme/demo-agent/pull/42",
          sourceRef: "acme/demo-agent#42",
          anchorKey: "github:acme/demo-agent#42",
          cwd: repoA,
          repo: "acme/demo-agent",
          timestamp: new Date().toISOString(),
          dueAt: "",
          rawMeta: { mergeStateStatus: "DIRTY" },
        },
      ]);

      // Simulate missions initially created in Chinese, then switched to English!
      const cfgZh = { ...defaultConfig(), workspaceRoots: [wsRoot], language: "zh" as const };
      const cfgEn = { ...defaultConfig(), workspaceRoots: [wsRoot], language: "en" as const };
      const personaZh = analyzeUserPersona(db, cfgZh, defaultPersonaOverrides(), "zh");
      const threadsZh = computeThreads(db, { lang: "zh" });
      proposeAutonomousMissions(db, personaZh, threadsZh, "zh");

      const snapZh = buildDashboardSnapshot(db, dbDir, cfgZh);
      assert.equal(snapZh.locale, "zh");
      assert.match(snapZh.persona.summary, /基于本地/);
      assert.ok(snapZh.feedCards.some((c) => /[\u4e00-\u9fff]/.test(c.didSummary)));
      const prCard = snapZh.feedCards.find((c) => c.repo === "acme/demo-agent");
      assert.ok(prCard);
      assert.equal(prCard.stage, "autonomous", "Actionable PR conflict must stay autonomous until locally fixed & verified");
      assert.equal(prCard.externalAction, null);

      // Now switch to English WITHOUT re-syncing and verify 0 CJK leakage in English snapshot!
      const snapEn = buildDashboardSnapshot(db, dbDir, cfgEn);
      assert.equal(snapEn.locale, "en");
      assert.doesNotMatch(JSON.stringify(snapEn.persona), /SHOULD_NEVER_LEAK_INTO_PERSONA/);
      assert.equal(/[\u4e00-\u9fff]/.test(snapEn.persona.summary), false, `EN persona summary had CJK: ${snapEn.persona.summary}`);
      for (const g of snapEn.persona.northStarGoals) {
        assert.equal(/[\u4e00-\u9fff]/.test(g.title + g.description), false, `EN goal had CJK: ${g.title}`);
      }
      for (const b of snapEn.persona.externalBoundaries) {
        assert.equal(/[\u4e00-\u9fff]/.test(b), false, `EN boundary had CJK: ${b}`);
      }
      for (const conn of snapEn.connectors) {
        assert.equal(/[\u4e00-\u9fff]/.test(conn.label + conn.detail + conn.setupHint), false, `EN connector had CJK: ${JSON.stringify(conn)}`);
      }
      for (const card of snapEn.feedCards) {
        assert.equal(
          /[\u4e00-\u9fff]/.test(`${card.didSummary} ${card.stoppedAt} ${card.sourceTags.join(" ")}`),
          false,
          `EN card had CJK: ${JSON.stringify(card)}`,
        );
      }

      const goodAlign = scoreGoalAlignment("Improve AI agent MCP workflow", "acme/demo-agent", repoA, snapEn.persona, "en");
      assert.ok(goodAlign.score >= 80);

      // Verify SessionStart hook in English mode emits pure English!
      saveConfig(dbDir, { workspaceRoots: [wsRoot], language: "en" });
    } finally {
      db.close();
    }

    const hookStartScript = path.join(PROJECT_ROOT, "scripts", "hook-session-start.mjs");
    const enHook = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", hookStartScript], {
      input: JSON.stringify({ conversationId: "c1", rootConversationId: "c1", cwd: repoA }),
      env: { ...process.env, CONTEXT_RADAR_DATA_DIR: dbDir, CONTEXT_RADAR_NO_POINTER: "1" },
      encoding: "utf8",
    });
    assert.equal(enHook.status, 0);
    const enMsg = JSON.parse(enHook.stdout).injectSteps[0].systemMessage.systemMessage;
    assert.match(enMsg, /Context Radar Local Proactive Context/);
    assert.equal(/[\u4e00-\u9fff]/.test(enMsg), false, `EN hook output had CJK: ${enMsg}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("MCP server enforces privacy gate, autonomous loop lifecycle, language switch, and hooks contract", async () => {
  const dataDir = makeTempDir("radar-mcp-v2-");
  try {
    const serverScript = path.join(PROJECT_ROOT, "scripts", "mcp-server.mjs");
    const child = spawn(
      process.execPath,
      ["--disable-warning=ExperimentalWarning", serverScript, "--data-dir", dataDir],
      { stdio: ["pipe", "pipe", "pipe"] },
    );

    const pending = new Map<number, (msg: any) => void>();
    let buf = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      while (true) {
        const idx = buf.indexOf("\n");
        if (idx === -1) break;
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const resolver = pending.get(msg.id);
        if (resolver) {
          pending.delete(msg.id);
          resolver(msg);
        }
      }
    });

    let nextId = 1;
    const rpc = (method: string, params: Record<string, unknown> = {}) =>
      new Promise<any>((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 10_000);
        pending.set(id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });

    try {
      const init = await rpc("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "test", version: "2.1" } });
      assert.equal(init.result.serverInfo.version, "2.1.0");

      const resRead = await rpc("resources/read", { uri: "ui://context-radar/dashboard.html" });
      assert.equal(resRead.result.contents[0].mimeType, "text/html;profile=mcp-app");
      assert.match(resRead.result.contents[0].text, /btn-lang/);

      // Switch to English and verify privacy gate rejects unapproved push in English.
      const switchEn = await rpc("tools/call", {
        name: "radar_ui_save_config",
        arguments: { language: "en" },
      });
      assert.equal(switchEn.result.structuredContent.snapshot.locale, "en");

      const blockedPush = await rpc("tools/call", {
        name: "radar_push_feishu",
        arguments: { explicitUserApproval: false, title: "test" },
      });
      assert.equal(blockedPush.result.isError, true);
      assert.equal(blockedPush.result.structuredContent.blockedByPrivacyGate, true);
      assert.match(blockedPush.result.content[0].text, /Privacy & External-Action Gate blocked/);

      // Autonomous mission silent completion + external-action pause.
      const proposed = await rpc("tools/call", {
        name: "radar_mission_propose",
        arguments: {
          title: "Investigate flaky local unit test",
          tier: "P1",
          sourceTags: ["Workspace", "Autonomous"],
          didSummary: "Detected intermittent test timeout on local branch",
          stoppedAt: "Running targeted local reproduction",
        },
      });
      const missionId = proposed.result.structuredContent.mission.id;
      await rpc("tools/call", {
        name: "radar_mission_log_step",
        arguments: {
          missionId,
          hypothesis: "Check temp dir cleanup race",
          action: "Ran npm test locally",
          finding: "Fixed fixture cleanup race; all tests pass",
          decision: "continue",
          didSummary: "Reproduced and fixed cleanup race locally",
          stoppedAt: "Final verification",
        },
      });
      await rpc("tools/call", {
        name: "radar_mission_finish",
        arguments: {
          missionId,
          status: "completed_silent",
          didSummary: "Resolved flaky test locally with full regression pass",
          stoppedAt: "Archived silently",
        },
      });

      const prMission = await rpc("tools/call", {
        name: "radar_mission_propose",
        arguments: {
          title: "Prepare fix for PR #108 review feedback",
          tier: "P0",
          sourceTags: ["GitHub", "Workspace"],
          didSummary: "Applied reviewer suggestions and verified build locally",
          stoppedAt: "Awaiting approval to push branch",
        },
      });
      await rpc("tools/call", {
        name: "radar_mission_finish",
        arguments: {
          missionId: prMission.result.structuredContent.mission.id,
          status: "needs_human",
          didSummary: "Fixed review comments and passed local test suite",
          stoppedAt: "Stopped at git push / PR update gate awaiting your confirmation",
          externalAction: {
            type: "submit_pr",
            label: "Approve Push & Update PR #108",
            preview: "git push origin feat/improve-cache",
          },
        },
      });

      const snap = await rpc("tools/call", { name: "radar_ui_snapshot", arguments: {} });
      assert.equal(snap.result.structuredContent.counts.completedSilent, 1);
      assert.equal(snap.result.structuredContent.counts.needsHuman, 1);
      assert.equal(snap.result.structuredContent.privacy.externalTelemetryEndpoints, 0);
    } finally {
      child.stdin.end();
      await new Promise((r) => child.once("exit", r));
    }

    const hookStartScript = path.join(PROJECT_ROOT, "scripts", "hook-session-start.mjs");
    const subHook = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", hookStartScript], {
      input: JSON.stringify({ conversationId: "sub-9", rootConversationId: "c1" }),
      env: { ...process.env, CONTEXT_RADAR_DATA_DIR: dataDir, CONTEXT_RADAR_NO_POINTER: "1" },
      encoding: "utf8",
    });
    assert.equal(subHook.status, 0);
    assert.equal(subHook.stdout.trim(), "{}");
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});
