import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { defaultExternalBoundaries } from "./config.ts";
import type { RadarDB } from "./db.ts";
import { resolveLocale, t, type Locale } from "./i18n.ts";
import { isSensitivePath, sanitizeForStorage } from "./privacy.ts";
import type {
  PersonaDomain,
  PersonaDriftInsight,
  PersonaGoal,
  PersonaOverrides,
  RadarConfig,
  SessionRecord,
  UserPersona,
} from "./types.ts";
import { cleanText, hoursSince, repoNameFromCwd, stableId } from "./utils.ts";

interface DomainRule {
  id: string;
  nameZh: string;
  nameEn: string;
  goalTitleZh: string;
  goalTitleEn: string;
  goalDescZh: string;
  goalDescEn: string;
  patterns: RegExp[];
}

// Generic, universal developer & knowledge-worker domain taxonomy (zero user-specific identifiers).
const DOMAIN_RULES: DomainRule[] = [
  {
    id: "ai-agents",
    nameZh: "AI Agent 与插件工程",
    nameEn: "AI Agents & Plugins",
    goalTitleZh: "构建高自主性的 AI Agent、MCP 与自动化工作流",
    goalTitleEn: "Build autonomous AI agents, MCP apps, and developer workflows",
    goalDescZh: "聚焦 Agent 编排、工具协议、跨会话记忆与主动式助手体验",
    goalDescEn: "Focus on agent harnesses, MCP tooling, cross-session context, and proactive UX",
    patterns: [
      /\bagent\b/i,
      /\bmcp\b/i,
      /\bplugin\b/i,
      /\bharness\b/i,
      /\bskill\b/i,
      /\bllm\b/i,
      /\bprompt\b/i,
      /\brag\b/i,
      /\bworkflow\b/i,
      /\bopenai\b/i,
      /\bgemini\b/i,
      /\bclaude\b/i,
      /\bcodex\b/i,
    ],
  },
  {
    id: "data-ml-quant",
    nameZh: "数据科学、ML 与量化研究",
    nameEn: "Data Science, ML & Quant",
    goalTitleZh: "推进可验证的数据分析、机器学习与策略回测体系",
    goalTitleEn: "Advance reproducible data, ML, and quantitative backtesting pipelines",
    goalDescZh: "注重实验复现、指标归因、风控鲁棒性与自动化评估",
    goalDescEn: "Emphasize reproducible experiments, robust metrics, and systematic validation",
    patterns: [
      /\bquant\b/i,
      /\bbacktest\b/i,
      /\betf\b/i,
      /\bpytorch\b/i,
      /\btensorflow\b/i,
      /\bpandas\b/i,
      /\bnumpy\b/i,
      /\bdataset\b/i,
      /\btraining\b/i,
      /\bmodel\b/i,
      /量化|回测|因子|策略|训练|数据/,
    ],
  },
  {
    id: "research-formal",
    nameZh: "形式化方法与学术研究",
    nameEn: "Formal Methods & Research",
    goalTitleZh: "推进形式化证明、算法理论与开源学术协作",
    goalTitleEn: "Advance formal verification, mathematical proofs, and research contributions",
    goalDescZh: "保持严谨证明、干净审稿闭环与高质量学术产出",
    goalDescEn: "Maintain rigorous proofs, clean review loops, and scholarly rigor",
    patterns: [
      /\blean4?\b/i,
      /\bcoq\b/i,
      /\bisabelle\b/i,
      /\bproof\b/i,
      /\btheorem\b/i,
      /\bpaper\b/i,
      /\barxiv\b/i,
      /\blatex\b/i,
      /\bformal\b/i,
      /形式化|定理|论文|证明/,
    ],
  },
  {
    id: "frontend-product",
    nameZh: "前端与交互产品",
    nameEn: "Frontend & Interactive UI",
    goalTitleZh: "打磨高质感、动线简洁的产品界面与交互体验",
    goalTitleEn: "Craft polished, responsive user interfaces and seamless product flows",
    goalDescZh: "关注视觉克制、组件复用、响应式布局与端到端体验",
    goalDescEn: "Prioritize visual clarity, clean UX flows, and production frontend craft",
    patterns: [
      /\breact\b/i,
      /\bnext\.?js\b/i,
      /\bvue\b/i,
      /\bsvelte\b/i,
      /\btailwind\b/i,
      /\bfrontend\b/i,
      /\bdashboard\b/i,
      /\bwebview\b/i,
      /\bui\/ux\b/i,
      /前端|界面|看板|交互/,
    ],
  },
  {
    id: "backend-systems",
    nameZh: "后端服务与系统基础设施",
    nameEn: "Backend & Systems Infrastructure",
    goalTitleZh: "建设高性能后端服务、协议引擎与可靠基础设施",
    goalTitleEn: "Engineer reliable backend services, protocols, and core infrastructure",
    goalDescZh: "强调清晰架构边界、零冗余依赖与可靠测试覆盖",
    goalDescEn: "Focus on clean architecture boundaries, low overhead, and strong test suites",
    patterns: [
      /\brouter\b/i,
      /\bserver\b/i,
      /\bapi\b/i,
      /\bdatabase\b/i,
      /\bsqlite\b/i,
      /\bpostgres\b/i,
      /\bredis\b/i,
      /\bdocker\b/i,
      /\bkubernetes\b/i,
      /\bgrpc\b/i,
      /\bcli\b/i,
    ],
  },
  {
    id: "knowledge-tools",
    nameZh: "知识管理与个人效率工具",
    nameEn: "Knowledge & Productivity Tools",
    goalTitleZh: "沉淀本地优先的个人知识库与跨生态协作工具",
    goalTitleEn: "Build local-first knowledge tools and cross-ecosystem personal automation",
    goalDescZh: "打通文档、日程、收藏与本地记忆，守护个人隐私边界",
    goalDescEn: "Connect notes, calendars, bookmarks, and local memory with strict privacy",
    patterns: [
      /\bobsidian\b/i,
      /\bnotion\b/i,
      /\bbookmark\b/i,
      /\bwiki\b/i,
      /\bfeishu\b/i,
      /\blark\b/i,
      /\bcalendar\b/i,
      /\bmemory\b/i,
      /知识库|收藏|笔记|日程|飞书/,
    ],
  },
];

interface RepoFingerprint {
  name: string;
  dir: string;
  techs: string[];
  description: string;
  mtimeMs: number;
}

function readSafeSnippet(filePath: string, maxBytes = 2048): string {
  if (!existsSync(filePath) || isSensitivePath(filePath)) return "";
  try {
    const raw = readFileSync(filePath, "utf8").slice(0, maxBytes);
    return sanitizeForStorage(raw);
  } catch {
    return "";
  }
}

function scanWorkspaceFingerprints(roots: string[], sessionCwds: string[]): RepoFingerprint[] {
  const results: RepoFingerprint[] = [];
  const seen = new Set<string>();

  const inspectDir = (dir: string, name: string) => {
    if (!dir || !existsSync(dir)) return;
    const key = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (seen.has(key)) return;
    seen.add(key);

    const techs: string[] = [];
    const descParts: string[] = [name];

    const pkgPath = path.join(dir, "package.json");
    if (existsSync(pkgPath) && !isSensitivePath(pkgPath)) {
      techs.push("TypeScript/Node.js");
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as Record<string, any>;
        if (typeof pkg.description === "string") descParts.push(pkg.description);
        const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
        if (allDeps.react || allDeps.next) techs.push("React/Next.js");
        if (allDeps.vue) techs.push("Vue");
        if (allDeps["@modelcontextprotocol/ext-apps"] || allDeps["@modelcontextprotocol/sdk"]) techs.push("MCP");
      } catch {
        // Ignore invalid package.json.
      }
    }
    if (existsSync(path.join(dir, "pyproject.toml")) || existsSync(path.join(dir, "requirements.txt"))) {
      techs.push("Python");
      descParts.push(readSafeSnippet(path.join(dir, "pyproject.toml"), 600));
    }
    if (existsSync(path.join(dir, "go.mod"))) techs.push("Go");
    if (existsSync(path.join(dir, "Cargo.toml"))) techs.push("Rust");
    if (existsSync(path.join(dir, "lakefile.lean")) || existsSync(path.join(dir, "lakefile.toml"))) {
      techs.push("Lean 4");
    }

    const readme = readSafeSnippet(path.join(dir, "README.md"), 1200);
    if (readme) descParts.push(readme);

    let mtimeMs = 0;
    try {
      mtimeMs = statSync(dir).mtimeMs;
    } catch {
      mtimeMs = 0;
    }

    results.push({
      name,
      dir,
      techs: [...new Set(techs)],
      description: cleanText(descParts.join(" "), 500),
      mtimeMs,
    });
  };

  for (const root of roots) {
    if (!existsSync(root)) continue;
    let entries;
    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
      inspectDir(path.join(root, entry.name), entry.name);
    }
  }

  for (const cwd of sessionCwds) {
    if (cwd) inspectDir(cwd, repoNameFromCwd(cwd));
  }

  return results.slice(0, 50);
}

function inferWorkingStyle(sessions: SessionRecord[], overrides: PersonaOverrides, lang: Locale): string[] {
  const styles = new Set<string>();
  const joinedPrompts = sessions
    .slice(0, 60)
    .map((s) => `${s.title} ${s.lastUserPrompt}`)
    .join("\n");

  if (/不要\s*mvp|完整|production|end[- ]to[- ]end/i.test(joinedPrompts)) {
    styles.add(t(lang, "偏爱完整可落地的端到端实现，不满足于玩具级 MVP", "Prefers complete, production-ready end-to-end delivery over bare MVPs"));
  }
  if (/不要加无效|简洁|优雅|动线|clean|minimal|concise/i.test(joinedPrompts)) {
    styles.add(t(lang, "注重极简优雅与代码克制，反感冗余注释与噪音界面", "Values clean, minimal code and calm, low-noise UX"));
  }
  if (/主动|自主|自行完成|闭环|autonomous|proactive/i.test(joinedPrompts)) {
    styles.add(t(lang, "期望助手对内部低风险事项自主排查到底，只在关键决策点汇报", "Expects deep local autonomy with concise reporting only at real decision gates"));
  }
  if (/隐私|本地|不上传|privacy|local[- ]first/i.test(joinedPrompts)) {
    styles.add(t(lang, "强隐私意识：个人数据与工作上下文严格保留在本地", "Strong local-first privacy stance: zero third-party telemetry or uploads"));
  }
  const distinctHarnesses = new Set(sessions.map((s) => s.harness));
  if (distinctHarnesses.size >= 2) {
    styles.add(
      t(
        lang,
        `多 Agent 协同工作流（高频切换 ${[...distinctHarnesses].slice(0, 4).join(" / ")}）`,
        `Multi-agent workflow across ${[...distinctHarnesses].slice(0, 4).join(" / ")}`,
      ),
    );
  }
  if (styles.size === 0) {
    styles.add(t(lang, "结果导向、证据驱动的工程协作风格", "Outcome-driven, evidence-backed engineering workflow"));
    styles.add(t(lang, "对外高影响操作坚持人工把关，内部排查鼓励自主推进", "Autonomous local investigation with strict human approval on external side effects"));
  }
  for (const note of overrides.workingStyleNotes) styles.add(note);
  return [...styles].slice(0, 6);
}

export function analyzeUserPersona(
  db: RadarDB,
  config: RadarConfig,
  overrides: PersonaOverrides,
  langOverride?: Locale,
): UserPersona {
  const lang = langOverride ?? resolveLocale(config.language);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sessions = db.listSessions({ limit: 150 });
  const signals = db.listSignals({ includeDone: false });
  const sessionCwds = sessions.map((s) => s.cwd).filter(Boolean);
  const repos = scanWorkspaceFingerprints(config.workspaceRoots, sessionCwds);

  const techCounts = new Map<string, number>();
  for (const r of repos) {
    for (const tech of r.techs) techCounts.set(tech, (techCounts.get(tech) ?? 0) + 1);
  }
  const techStack = [...techCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const domainAccum = new Map<
    string,
    { rule: DomainRule; score: number; recent7dScore: number; olderScore: number; repos: Set<string>; keywords: Set<string> }
  >();
  for (const rule of DOMAIN_RULES) {
    domainAccum.set(rule.id, {
      rule,
      score: 0,
      recent7dScore: 0,
      olderScore: 0,
      repos: new Set(),
      keywords: new Set(),
    });
  }

  const matchAndAdd = (text: string, weight: number, repoName: string, isRecent7d: boolean) => {
    if (!text) return;
    for (const rule of DOMAIN_RULES) {
      let matchedKw = "";
      for (const rx of rule.patterns) {
        const m = rx.exec(text);
        if (m) {
          matchedKw = m[0];
          break;
        }
      }
      if (matchedKw) {
        const bucket = domainAccum.get(rule.id)!;
        bucket.score += weight;
        if (isRecent7d) bucket.recent7dScore += weight;
        else bucket.olderScore += weight;
        if (repoName) bucket.repos.add(repoName);
        bucket.keywords.add(matchedKw);
      }
    }
  };

  for (const r of repos) {
    const recent = now - r.mtimeMs <= 7 * 86_400_000;
    matchAndAdd(r.description, recent ? 8 : 3, r.name, recent);
  }
  for (const s of sessions) {
    const recent = hoursSince(s.updatedAt, now) <= 7 * 24;
    const repo = s.repos[0] || repoNameFromCwd(s.cwd);
    matchAndAdd(`${s.title} ${s.lastUserPrompt} ${s.repos.join(" ")} ${s.cwd}`, recent ? 6 : 2, repo, recent);
  }
  for (const sig of signals) {
    const recent = hoursSince(sig.timestamp, now) <= 7 * 24;
    const w = sig.ecosystem === "github" ? 9 : sig.ecosystem === "soulfish" ? 3 : 5;
    matchAndAdd(`${sig.title} ${sig.summary} ${sig.repo}`, w, sig.repo || repoNameFromCwd(sig.cwd), recent);
  }

  const activeDomains = [...domainAccum.values()]
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score);
  const totalDomainScore = activeDomains.reduce((acc, d) => acc + d.score, 0) || 1;

  const domainName = (r: DomainRule) => (lang === "zh" ? r.nameZh : r.nameEn);
  const goalTitle = (r: DomainRule) => (lang === "zh" ? r.goalTitleZh : r.goalTitleEn);
  const goalDesc = (r: DomainRule) => (lang === "zh" ? r.goalDescZh : r.goalDescEn);

  const domains: PersonaDomain[] = activeDomains.slice(0, 5).map((d) => ({
    name: domainName(d.rule),
    score: Math.round(d.score),
    sharePct: Math.max(5, Math.round((d.score / totalDomainScore) * 100)),
    repos: [...d.repos].slice(0, 5),
    keywords: [...d.keywords].slice(0, 6),
  }));

  const goals: PersonaGoal[] = [];
  for (const cg of overrides.customGoals) {
    goals.push({
      id: cg.id || stableId("goal", cg.title),
      title: cg.title,
      description:
        cg.description ||
        t(lang, "你手动锁定的北极星目标，所有自主任务优先对齐此方向", "User-pinned North Star Goal guiding autonomous mission prioritization"),
      weight: 100,
      evidence: [t(lang, "用户手动锁定", "Pinned by user")],
      pinnedByUser: true,
    });
  }
  for (const d of activeDomains.slice(0, Math.max(0, 4 - goals.length))) {
    goals.push({
      id: stableId("goal-auto", d.rule.id),
      title: goalTitle(d.rule),
      description: goalDesc(d.rule),
      weight: Math.min(95, Math.max(45, Math.round((d.score / totalDomainScore) * 140))),
      evidence: [...d.repos].slice(0, 3),
      pinnedByUser: false,
    });
  }

  const driftInsights: PersonaDriftInsight[] = [];
  const topRecent = [...activeDomains].sort((a, b) => b.recent7dScore - a.recent7dScore)[0];
  if (topRecent && topRecent.recent7dScore > 0) {
    const repoList = [...topRecent.repos].slice(0, 3).join(lang === "zh" ? "、" : ", ");
    driftInsights.push({
      type: "aligned",
      label: t(lang, `近 7 天核心主线聚焦于「${domainName(topRecent.rule)}」`, `Last 7d focus centered on "${domainName(topRecent.rule)}"`),
      detail: t(lang, `活跃仓库：${repoList || "近期跨端会话"}`, `Active repos: ${repoList || "recent cross-agent sessions"}`),
    });
  }
  const stalled = activeDomains.find((d) => d.olderScore >= 8 && d.recent7dScore === 0);
  if (stalled) {
    const repoList = [...stalled.repos].slice(0, 2).join(lang === "zh" ? "、" : ", ");
    driftInsights.push({
      type: "stalled",
      label: t(lang, `「${domainName(stalled.rule)}」近期热度回落`, `Momentum cooled on "${domainName(stalled.rule)}"`),
      detail: t(
        lang,
        `此前在 ${repoList} 投入较高，近 7 天未见推进，可确认是否暂缓`,
        `Previously active in ${repoList}, no updates in the last 7d — confirm if intentionally paused`,
      ),
    });
  }
  const openPrSignals = signals.filter((s) => s.ecosystem === "github" && (s.kind === "pr" || s.kind === "review"));
  const dirtyWorkspaceSignals = signals.filter((s) => s.kind === "git_dirty");
  if (dirtyWorkspaceSignals.length >= 4) {
    driftInsights.push({
      type: "emerging",
      label: t(
        lang,
        `多线并行提醒：本机有 ${dirtyWorkspaceSignals.length} 个仓库存在未提交改动`,
        `Parallelism alert: ${dirtyWorkspaceSignals.length} local repos have uncommitted changes`,
      ),
      detail: t(
        lang,
        "建议先在本地梳理收尾，避免精力过度分散偏离北极星目标",
        "Consider letting the assistant triage locally so focus stays aligned with your North Star Goals",
      ),
    });
  } else if (openPrSignals.length > 0) {
    driftInsights.push({
      type: "aligned",
      label: t(lang, `开源协作活跃：当前有 ${openPrSignals.length} 个开放 PR 待收口`, `Active collaboration: ${openPrSignals.length} open PRs in flight`),
      detail: openPrSignals
        .slice(0, 2)
        .map((s) => s.sourceRef)
        .join(", "),
    });
  }

  const harnessesByRepo = new Map<string, Set<string>>();
  for (const s of sessions) {
    const key = (s.repos[0] || repoNameFromCwd(s.cwd)).toLowerCase();
    if (!key) continue;
    let set = harnessesByRepo.get(key);
    if (!set) {
      set = new Set();
      harnessesByRepo.set(key, set);
    }
    set.add(s.harness);
  }
  const crossAgentRepoCount = [...harnessesByRepo.values()].filter((set) => set.size >= 2).length;
  const active7dCount = repos.filter((r) => now - r.mtimeMs <= 7 * 86_400_000).length;

  const topDomainNames = domains
    .slice(0, 3)
    .map((d) => d.name)
    .join(lang === "zh" ? "、" : ", ");
  const topTechs = techStack
    .slice(0, 3)
    .map((x) => x.name)
    .join(" / ");
  const summary =
    domains.length > 0
      ? t(
          lang,
          `基于本地 ${repos.length} 个工作区与 ${sessions.length} 条跨 Agent 会话绘制：当前核心方向集中在「${topDomainNames}」，高频使用 ${topTechs || "多语言工具链"}。`,
          `Built locally from ${repos.length} workspaces and ${sessions.length} cross-agent sessions: core focus centers on ${topDomainNames}${topTechs ? ` using ${topTechs}` : ""}.`,
        )
      : t(
          lang,
          "已扫描本地工作区与会话，点击「+ 锁定目标」即可进一步锚定长期方向。",
          "Local workspaces and sessions scanned. Pin a North Star Goal to anchor autonomous prioritization.",
        );

  const boundaries =
    overrides.customBoundaries.length > 0 ? overrides.customBoundaries : defaultExternalBoundaries(lang);

  const persona: UserPersona = {
    generatedAt: nowIso,
    summary,
    northStarGoals: goals,
    domains,
    techStack,
    workingStyle: inferWorkingStyle(sessions, overrides, lang),
    externalBoundaries: boundaries,
    antiGoals: overrides.antiGoals,
    driftInsights: driftInsights.slice(0, 3),
    workspaceStats: {
      repoCount: repos.length,
      active7dCount,
      sessionCount: sessions.length,
      crossAgentRepoCount,
    },
  };

  db.savePersonaSnapshot(persona);
  return persona;
}

export function scoreGoalAlignment(
  contextText: string,
  repo: string,
  cwd: string,
  persona: UserPersona,
  lang: Locale = "zh",
): { score: number; alignedGoal: string } {
  const haystack = `${contextText} ${repo} ${cwd}`.toLowerCase();

  for (const anti of persona.antiGoals) {
    if (anti && haystack.includes(anti.toLowerCase())) {
      return {
        score: 15,
        alignedGoal: t(lang, `与排除方向「${anti}」冲突`, `Conflicts with excluded direction "${anti}"`),
      };
    }
  }

  let bestScore = 52;
  let bestGoal =
    persona.northStarGoals[0]?.title ?? t(lang, "保持工作区健康与高优先级主线推进", "Keep active workspaces and priority threads on track");

  for (const goal of persona.northStarGoals) {
    let score = goal.pinnedByUser ? 62 : 52;
    const tokens = `${goal.title} ${goal.description} ${goal.evidence.join(" ")}`
      .toLowerCase()
      .split(/[\s/,，。、·:：()（）]+/)
      .filter((tok) => tok.length >= 2);
    let hits = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) hits += 1;
    }
    if (hits > 0) score += Math.min(35, hits * 11);
    if (score > bestScore) {
      bestScore = score;
      bestGoal = goal.title;
    }
  }

  for (const rule of DOMAIN_RULES) {
    if (rule.patterns.some((rx) => rx.test(haystack))) {
      const matchedGoal =
        persona.northStarGoals.find((g) => g.title === rule.goalTitleZh || g.title === rule.goalTitleEn) ??
        persona.northStarGoals.find((g) => g.pinnedByUser && rule.patterns.some((rx) => rx.test(g.title + g.description)));
      if (matchedGoal) {
        const boosted = matchedGoal.pinnedByUser ? 96 : 86;
        if (boosted > bestScore) {
          bestScore = boosted;
          bestGoal = matchedGoal.title;
        }
      }
    }
  }

  return { score: Math.min(99, bestScore), alignedGoal: bestGoal };
}
