import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildFeedCards } from "../autonomy.ts";
import { computeThreads } from "../collectors/index.ts";
import { loadConfig, loadPersonaOverrides, resolveDataDir } from "../config.ts";
import { RadarDB } from "../db.ts";
import { formatRelativeLocale, resolveLocale, t } from "../i18n.ts";
import { analyzeUserPersona } from "../persona.ts";
import { sanitizeForStorage } from "../privacy.ts";
import { normalizePath } from "../utils.ts";

function readStdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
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

  // Never inject proactive context into subagents.
  const convId = String(input.conversationId ?? "");
  const rootConvId = String(input.rootConversationId ?? "");
  if (rootConvId && convId && rootConvId !== convId) {
    process.stdout.write("{}");
    return;
  }

  const dataDir = resolveDataDir();
  if (!existsSync(path.join(dataDir, "radar.db"))) {
    process.stdout.write("{}");
    return;
  }

  const config = loadConfig(dataDir);
  const lang = resolveLocale(config.language);
  const cwd =
    String(input.cwd ?? "") ||
    (Array.isArray(input.workspacePaths) && input.workspacePaths.length > 0 ? String(input.workspacePaths[0]) : "");

  const db = new RadarDB(dataDir);
  try {
    const threads = computeThreads(db, { focusCwd: cwd, limit: 16, lang });
    const cachedPersona = db.getLatestPersonaSnapshot();
    const cacheAgeHours = cachedPersona ? (Date.now() - Date.parse(cachedPersona.generatedAt)) / 3_600_000 : Infinity;
    const cacheHasCjk = cachedPersona ? /[\u4e00-\u9fff]/.test(cachedPersona.summary) : false;
    const cacheMatchesLocale = cachedPersona && (lang === "zh" ? cacheHasCjk : !cacheHasCjk);
    const persona =
      cachedPersona && cacheAgeHours < 6 && cacheMatchesLocale
        ? cachedPersona
        : analyzeUserPersona(db, config, loadPersonaOverrides(dataDir), lang);
    const { activeCards } = buildFeedCards(db, threads, persona, lang);
    const now = Date.now();
    const normCwd = cwd ? normalizePath(cwd) : "";

    const workspaceCards = normCwd
      ? activeCards.filter((c) => c.cwd && normalizePath(c.cwd) === normCwd).slice(0, 2)
      : [];
    const needsHumanCards = activeCards
      .filter((c) => (c.stage === "needs_human" || c.pinned) && !workspaceCards.some((w) => w.id === c.id))
      .slice(0, Math.max(1, config.sessionStartMaxItems - workspaceCards.length));

    const upcomingSoon = db
      .listSignals({ includeDone: false })
      .filter((s) => s.kind === "calendar" && s.dueAt)
      .filter((s) => {
        const hrs = (Date.parse(s.dueAt) - now) / 3_600_000;
        return hrs >= -0.25 && hrs <= 4;
      })
      .slice(0, 2);

    if (workspaceCards.length === 0 && needsHumanCards.length === 0 && upcomingSoon.length === 0) {
      process.stdout.write("{}");
      return;
    }

    const topGoals = persona.northStarGoals
      .slice(0, 2)
      .map((g) => g.title)
      .join(" / ");

    const lines: string[] = [
      t(
        lang,
        "[Context Radar 本地主动上下文（严格本地存储，零第三方上传）]",
        "[Context Radar Local Proactive Context (strictly local SQLite, zero third-party upload)]",
      ),
      t(
        lang,
        "协作原则：无对外影响的本地排查/验证由你自行闭环到底；涉及对外操作（提交 PR、git push、发飞书/邮件、发布上传、下单）必须停在最后一步请用户拍板。只在与当前问题相关或紧急时自然提醒。",
        "Operating rule: execute safe local investigations/verifications autonomously end-to-end; pause before any external side effect (PR submit/push, Feishu/email send, publish, order) for explicit user approval. Mention only when relevant or urgent.",
      ),
    ];
    if (topGoals) {
      lines.push(`${t(lang, "当前北极星目标", "North Star Goals")}: ${topGoals}`);
    }
    if (upcomingSoon.length > 0) {
      lines.push(t(lang, "临近日程（4小时内）：", "Upcoming events (within 4h):"));
      for (const ev of upcomingSoon) {
        lines.push(`- [${ev.ecosystem}] ${ev.title} (${formatRelativeLocale(ev.dueAt, lang, now)})`);
      }
    }
    if (workspaceCards.length > 0) {
      lines.push(t(lang, "当前工作区卡片：", "Active workspace cards:"));
      for (const c of workspaceCards) {
        lines.push(
          t(
            lang,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | 做了什么：${c.didSummary} | 停在哪里：${c.stoppedAt}`,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | Done: ${c.didSummary} | Paused At: ${c.stoppedAt}`,
          ),
        );
      }
    }
    if (needsHumanCards.length > 0) {
      lines.push(t(lang, "待拍板卡片（P0/置顶）：", "Cards awaiting approval (P0/Pinned):"));
      for (const c of needsHumanCards) {
        lines.push(
          t(
            lang,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | 停在哪里：${c.stoppedAt}`,
            `- [${c.tier}][${c.sourceTag}] ${c.title} | Paused At: ${c.stoppedAt}`,
          ),
        );
      }
    }

    const safeMessage = sanitizeForStorage(lines.join("\n"));
    process.stdout.write(JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: safeMessage } }] }));
  } finally {
    db.close();
  }
}

try {
  main();
} catch {
  process.stdout.write("{}");
}
