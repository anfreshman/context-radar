import { pushFeishuWebhook } from "./collectors/feishu.ts";
import { buildDashboardSnapshot, runFullSync } from "./collectors/index.ts";
import { loadConfig, resolveDataDir } from "./config.ts";
import { RadarDB } from "./db.ts";
import { resolveLocale, t } from "./i18n.ts";
import type { Ecosystem } from "./types.ts";

function getArg(flag: string): string {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? (process.argv[idx + 1] ?? "") : "";
}

async function main() {
  const dataDir = resolveDataDir(getArg("--data-dir"));
  const config = loadConfig(dataDir);
  const langOverride = getArg("--lang");
  if (langOverride === "zh" || langOverride === "en") {
    config.language = langOverride;
  }
  const lang = resolveLocale(config.language);
  const db = new RadarDB(dataDir);
  try {
    const sourcesArg = getArg("--sources");
    const sources = sourcesArg
      ? (sourcesArg.split(",").map((s) => s.trim()).filter(Boolean) as Ecosystem[])
      : undefined;

    const report = await runFullSync(db, dataDir, config, sources);
    const snapshot = buildDashboardSnapshot(db, dataDir, config);

    if (process.argv.includes("--push-feishu") && process.argv.includes("--explicit-approve") && config.feishuWebhookUrl) {
      const top = snapshot.feedCards.slice(0, 6);
      const lines = top.map((c, i) =>
        t(
          lang,
          `${i + 1}. **[${c.tier}] ${c.title}**\n   做了什么：${c.didSummary}\n   停在哪里：${c.stoppedAt}`,
          `${i + 1}. **[${c.tier}] ${c.title}**\n   Done: ${c.didSummary}\n   Paused At: ${c.stoppedAt}`,
        ),
      );
      const pushed = await pushFeishuWebhook(
        config.feishuWebhookUrl,
        t(
          lang,
          `Context Radar 主动简报（待拍板: ${snapshot.counts.needsHuman} · 自主推进: ${snapshot.counts.autonomousActive}）`,
          `Context Radar Briefing (Approval: ${snapshot.counts.needsHuman} · Active: ${snapshot.counts.autonomousActive})`,
        ),
        lines.join("\n\n") || t(lang, "当前无需要紧急关注的事项。", "No urgent items right now."),
        undefined,
        lang,
      );
      if (!pushed.ok) {
        console.error(`${t(lang, "飞书推送失败", "Feishu push failed")}: ${pushed.error}`);
      }
    }

    if (process.argv.includes("--json")) {
      console.log(
        JSON.stringify(
          {
            report,
            locale: snapshot.locale,
            counts: snapshot.counts,
            personaSummary: snapshot.persona.summary,
            topCards: snapshot.feedCards.slice(0, 8),
          },
          null,
          2,
        ),
      );
    } else {
      console.log(
        t(
          lang,
          `Context Radar 同步完成 (${report.durationMs}ms) | 卡片 ${snapshot.feedCards.length} (待拍板:${snapshot.counts.needsHuman}, 推进中:${snapshot.counts.autonomousActive}, 已静默完成:${snapshot.counts.completedSilent}) | 会话 ${snapshot.counts.sessionsTotal} | 新规划任务 ${report.missionsProposed} | 本地自检 ${report.localRoundsExecuted} 轮`,
          `Context Radar synced (${report.durationMs}ms) | Cards ${snapshot.feedCards.length} (Approval:${snapshot.counts.needsHuman}, Active:${snapshot.counts.autonomousActive}, Auto-Resolved:${snapshot.counts.completedSilent}) | Sessions ${snapshot.counts.sessionsTotal} | Proposed ${report.missionsProposed} | Local rounds ${report.localRoundsExecuted}`,
        ),
      );
      for (const c of snapshot.connectors) {
        console.log(`  - [${c.state}] ${c.label}: ${c.detail}`);
      }
      console.log(`\n${t(lang, "用户画像摘要", "Persona Summary")}: ${snapshot.persona.summary}`);
      if (snapshot.feedCards.length > 0) {
        console.log(`\n${t(lang, "Top 信息卡片:", "Top Feed Cards:")}`);
        for (const c of snapshot.feedCards.slice(0, 6)) {
          console.log(`  [${c.tier}][${c.sourceTag}] ${c.title}`);
          console.log(`    ${t(lang, "做了什么", "Done")}: ${c.didSummary}`);
          console.log(`    ${t(lang, "停在哪里", "Paused At")}: ${c.stoppedAt}`);
        }
      }
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error(err?.stack ?? err);
  process.exit(1);
});
