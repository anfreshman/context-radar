import { existsSync, readFileSync } from "node:fs";
import { indexSingleTranscript } from "../collectors/sessions.ts";
import { loadConfig, resolveDataDir } from "../config.ts";
import { RadarDB } from "../db.ts";
import type { SessionHarness } from "../types.ts";

function readStdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function detectHarness(transcriptPath: string): SessionHarness {
  const lower = transcriptPath.toLowerCase().replace(/\\/g, "/");
  if (lower.includes("/antigravity-cli/")) return "antigravity-cli";
  if (lower.includes("/.codex/")) return "codex";
  if (lower.includes("/.claude/")) return "claude";
  if (lower.includes("/.clawdbot/")) return "openclaw";
  return "antigravity";
}

function main() {
  const raw = readStdin().trim();
  let input: Record<string, any> = {};
  if (raw) {
    try {
      input = JSON.parse(raw);
    } catch {
      input = {};
    }
  }

  const convId = String(input.conversationId ?? "");
  const rootConvId = String(input.rootConversationId ?? "");
  const isSubagent = Boolean(rootConvId && convId && rootConvId !== convId);
  const fullyIdle = input.fullyIdle !== false;
  const transcriptPath = String(input.transcriptPath ?? "").trim();

  if (!isSubagent && fullyIdle && transcriptPath && existsSync(transcriptPath)) {
    const dataDir = resolveDataDir();
    const config = loadConfig(dataDir);
    const db = new RadarDB(dataDir);
    try {
      const cwd =
        String(input.cwd ?? "") ||
        (Array.isArray(input.workspacePaths) && input.workspacePaths.length > 0 ? String(input.workspacePaths[0]) : "");
      indexSingleTranscript(db, transcriptPath, detectHarness(transcriptPath), config.workspaceRoots, cwd || undefined);
    } finally {
      db.close();
    }
  }

  process.stdout.write("{}");
}

try {
  main();
} catch {
  process.stdout.write("{}");
}
