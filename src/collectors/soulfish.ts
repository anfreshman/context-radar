import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { RadarDB } from "../db.ts";
import { ecoLabel, t, type Locale } from "../i18n.ts";
import type { ConnectorHealth, SignalItem } from "../types.ts";
import { anchorForRepo, cleanText, extractFeishuDocAnchor, extractGithubRepos, extractGoogleDocAnchor, stableId } from "../utils.ts";

export async function collectSoulfish(
  db: RadarDB,
  lang: Locale = "zh",
): Promise<{ health: ConnectorHealth; signalCount: number }> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sfHome = process.env.DSH_SOUL_FISH_HOME || path.join(os.homedir(), ".soul-fish");
  const sfDbPath = path.join(sfHome, "soulfish.sqlite");

  if (!existsSync(sfDbPath)) {
    const health: ConnectorHealth = {
      id: "soulfish",
      label: ecoLabel("soulfish", lang),
      state: "unavailable",
      detail: t(lang, "未检测到本地收藏数据库", "Optional local bookmark vault not found"),
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "检测到本地收藏库时自动只读汇聚", "Auto-connected read-only when present on disk"),
    };
    db.upsertConnector(health);
    return { health, signalCount: 0 };
  }

  let sf: DatabaseSync | null = null;
  try {
    sf = new DatabaseSync(sfDbPath, { open: true, readOnly: true });
    const recentRows = sf
      .prepare(
        `SELECT id, platform, title, author, url, folder, summary, saved_at, revisited_count
         FROM items WHERE hidden = 0 ORDER BY saved_at DESC LIMIT 12`,
      )
      .all() as Record<string, any>[];

    const dustyCutoff = now - 14 * 86_400_000;
    const dustyRows = sf
      .prepare(
        `SELECT id, platform, title, author, url, folder, summary, saved_at, revisited_count
         FROM items WHERE hidden = 0 AND revisited_count = 0 AND saved_at < ? ORDER BY saved_at DESC LIMIT 6`,
      )
      .all(dustyCutoff) as Record<string, any>[];

    const totalCount = Number(
      (sf.prepare("SELECT COUNT(*) AS n FROM items WHERE hidden = 0").get() as { n: number })?.n ?? 0,
    );

    const byId = new Map<string, { row: Record<string, any>; isDusty: boolean }>();
    for (const r of recentRows) byId.set(String(r.id), { row: r, isDusty: false });
    for (const r of dustyRows) {
      if (!byId.has(String(r.id))) byId.set(String(r.id), { row: r, isDusty: true });
    }

    const signals: Omit<SignalItem, "status" | "pinned" | "snoozedUntil">[] = [];
    for (const { row, isDusty } of byId.values()) {
      const url = String(row.url ?? "");
      const ghRepos = extractGithubRepos(url);
      const repo = ghRepos[0] ?? "";
      const anchorKey =
        (repo ? anchorForRepo(repo) : null) ??
        extractFeishuDocAnchor(url) ??
        extractGoogleDocAnchor(url) ??
        stableId("soulfish-item", String(row.id));
      const savedMs = Number(row.saved_at ?? now);
      const ts = Number.isFinite(savedMs) ? new Date(savedMs > 1e12 ? savedMs : savedMs * 1000).toISOString() : nowIso;

      signals.push({
        id: stableId("soulfish", String(row.id)),
        ecosystem: "soulfish",
        kind: "bookmark",
        priority: "P2",
        title: `${isDusty ? t(lang, "[待回看] ", "[Revisit] ") : ""}${cleanText(String(row.title ?? t(lang, "本地收藏", "Bookmark")), 96)}`,
        summary: cleanText(
          `${row.platform ? `[${row.platform}] ` : ""}${row.summary || row.folder || row.author || t(lang, "个人收藏", "Saved item")}`,
          180,
        ),
        url,
        sourceRef: `soulfish:${row.id}`,
        anchorKey,
        cwd: "",
        repo,
        timestamp: ts,
        dueAt: "",
        rawMeta: { platform: row.platform ?? "", folder: row.folder ?? "", isDusty },
      });
    }

    db.replaceEcosystemSignals("soulfish", signals);
    const health: ConnectorHealth = {
      id: "soulfish",
      label: ecoLabel("soulfish", lang),
      state: "connected",
      detail: t(
        lang,
        `知识库共 ${totalCount} 条收藏，本次汇聚 ${signals.length} 条近期/待回看条目`,
        `${totalCount} total bookmarks · ${signals.length} recent/revisit item(s) synced`,
      ),
      itemCount: signals.length,
      lastSyncAt: nowIso,
      setupHint: t(lang, "已只读直连本地收藏数据库", "Connected read-only to local bookmark SQLite vault"),
    };
    db.upsertConnector(health);
    return { health, signalCount: signals.length };
  } catch (err: any) {
    const health: ConnectorHealth = {
      id: "soulfish",
      label: ecoLabel("soulfish", lang),
      state: "error",
      detail: `${t(lang, "读取失败", "Read error")}: ${cleanText(String(err?.message ?? err), 120)}`,
      itemCount: 0,
      lastSyncAt: nowIso,
      setupHint: t(lang, "检查本地收藏库文件是否可访问", "Verify local bookmark SQLite file permissions"),
    };
    db.upsertConnector(health);
    return { health, signalCount: 0 };
  } finally {
    sf?.close();
  }
}
