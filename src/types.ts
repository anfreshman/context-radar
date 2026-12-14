import type { LanguageSetting, Locale } from "./i18n.ts";

export type { LanguageSetting, Locale };

export type SessionHarness = "antigravity" | "antigravity-cli" | "codex" | "claude" | "openclaw";

export type Ecosystem = "sessions" | "workspace" | "github" | "feishu" | "google" | "soulfish";

export type SignalKind =
  | "pr"
  | "issue"
  | "review"
  | "git_dirty"
  | "git_branch"
  | "calendar"
  | "email"
  | "doc"
  | "message"
  | "task"
  | "bookmark"
  | "note";

export type Priority = "P0" | "P1" | "P2";

export type ConnectorState = "connected" | "needs_auth" | "partial" | "unavailable" | "error";

export type ExternalActionType =
  | "submit_pr"
  | "git_push"
  | "send_feishu"
  | "send_email"
  | "publish_artifact"
  | "place_order"
  | "remote_mutation"
  | "human_decision";

export type MissionStatus = "proposed" | "running" | "needs_human" | "completed_silent" | "dismissed";

export interface RadarConfig {
  workspaceRoots: string[];
  feishuWebhookUrl: string;
  feishuNotifyEnabled: boolean;
  googleClientId: string;
  googleClientSecret: string;
  maxSessionAgeDays: number;
  sessionStartMaxItems: number;
  autoSyncMinutes: number;
  ignoredRepos: string[];
  strictPrivacyMode: boolean;
  autonomousHeadlessEnabled: boolean;
  language: LanguageSetting;
}

export interface PrivacyAudit {
  strictPrivacyMode: boolean;
  localDataDir: string;
  outboundUploadBlocked: boolean;
  secretRedactionEnabled: boolean;
  externalTelemetryEndpoints: number;
  excludedSensitivePatterns: string[];
  totalSecretsRedacted: number;
}

export interface PersonaGoal {
  id: string;
  title: string;
  description: string;
  weight: number;
  evidence: string[];
  pinnedByUser: boolean;
}

export interface PersonaDomain {
  name: string;
  score: number;
  sharePct: number;
  repos: string[];
  keywords: string[];
}

export interface PersonaDriftInsight {
  type: "aligned" | "emerging" | "stalled";
  label: string;
  detail: string;
}

export interface PersonaOverrides {
  customGoals: { id: string; title: string; description: string }[];
  antiGoals: string[];
  workingStyleNotes: string[];
  customBoundaries: string[];
}

export interface UserPersona {
  generatedAt: string;
  summary: string;
  northStarGoals: PersonaGoal[];
  domains: PersonaDomain[];
  techStack: { name: string; count: number }[];
  workingStyle: string[];
  externalBoundaries: string[];
  antiGoals: string[];
  driftInsights: PersonaDriftInsight[];
  workspaceStats: {
    repoCount: number;
    active7dCount: number;
    sessionCount: number;
    crossAgentRepoCount: number;
  };
}

export interface MissionExternalAction {
  type: ExternalActionType;
  label: string;
  preview: string;
  commandHint?: string;
}

export interface MissionIteration {
  round: number;
  timestamp: string;
  hypothesis: string;
  action: string;
  finding: string;
  decision: "continue" | "needs_human" | "completed_silent";
}

export interface MissionRecord {
  id: string;
  anchorKey: string;
  title: string;
  tier: Priority;
  status: MissionStatus;
  origin: "auto_proposed" | "thread_derived" | "user_created";
  sourceTag: string;
  sourceTags: string[];
  didSummary: string;
  stoppedAt: string;
  alignedGoal: string;
  alignmentScore: number;
  cwd: string;
  repo: string;
  url: string;
  externalAction: MissionExternalAction | null;
  iterations: MissionIteration[];
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  id: string;
  harness: SessionHarness;
  filePath: string;
  title: string;
  cwd: string;
  gitBranch: string;
  startedAt: string;
  updatedAt: string;
  messageCount: number;
  lastUserPrompt: string;
  lastAssistantSummary: string;
  urls: string[];
  repos: string[];
  fileSize: number;
  fileMtimeMs: number;
}

export interface SessionTurn {
  id?: number;
  sessionId: string;
  seq: number;
  role: "user" | "assistant";
  timestamp: string;
  content: string;
}

export interface SignalItem {
  id: string;
  ecosystem: Ecosystem;
  kind: SignalKind;
  priority: Priority;
  title: string;
  summary: string;
  url: string;
  sourceRef: string;
  anchorKey: string;
  cwd: string;
  repo: string;
  timestamp: string;
  dueAt: string;
  status: "active" | "done" | "snoozed" | "dismissed";
  pinned: boolean;
  snoozedUntil: string;
  rawMeta: Record<string, unknown>;
}

export interface ThreadSummary {
  anchorKey: string;
  title: string;
  priority: Priority;
  score: number;
  updatedAt: string;
  cwd: string;
  repo: string;
  pinned: boolean;
  snoozedUntil: string;
  status: "active" | "done" | "snoozed" | "dismissed";
  ecosystems: Ecosystem[];
  harnesses: SessionHarness[];
  evidence: { label: string; kind: string; url: string; timestamp: string; source: string }[];
  sessions: {
    id: string;
    harness: SessionHarness;
    title: string;
    updatedAt: string;
    lastUserPrompt: string;
    cwd: string;
    gitBranch: string;
  }[];
  signals: SignalItem[];
  whyNow: string;
  didSummary: string;
  stoppedAt: string;
  sourceTags: string[];
}

export interface FeedCard {
  id: string;
  anchorKey: string;
  missionId: string | null;
  tier: Priority;
  stage: "needs_human" | "autonomous" | "tracking" | "completed_silent";
  title: string;
  didSummary: string;
  stoppedAt: string;
  sourceTag: string;
  sourceTags: string[];
  alignedGoal: string;
  alignmentScore: number;
  pinned: boolean;
  isRunning?: boolean;
  updatedAt: string;
  cwd: string;
  repo: string;
  url: string;
  externalAction: MissionExternalAction | null;
  iterations: MissionIteration[];
  evidence: { label: string; kind: string; url: string; timestamp: string; source: string }[];
  sessionIds: string[];
  score: number;
}

export interface ConnectorHealth {
  id: Ecosystem;
  label: string;
  state: ConnectorState;
  detail: string;
  itemCount: number;
  lastSyncAt: string;
  setupHint: string;
}

export interface SyncReport {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  connectors: ConnectorHealth[];
  sessionsIndexed: number;
  signalsUpserted: number;
  threadsComputed: number;
  missionsProposed: number;
  localRoundsExecuted: number;
}

export interface DashboardSnapshot {
  generatedAt: string;
  dataDir: string;
  locale: Locale;
  counts: {
    p0: number;
    p1: number;
    p2: number;
    needsHuman: number;
    autonomousActive: number;
    completedSilent: number;
    activeThreads: number;
    sessionsTotal: number;
    sessionsRecent7d: number;
    upcomingEvents: number;
    unreadMessages: number;
  };
  privacy: PrivacyAudit;
  persona: UserPersona;
  personaOverrides: PersonaOverrides;
  feedCards: FeedCard[];
  silentCompleted: FeedCard[];
  missions: MissionRecord[];
  connectors: ConnectorHealth[];
  threads: ThreadSummary[];
  sessions: SessionRecord[];
  agenda: SignalItem[];
  inbox: SignalItem[];
  config: Omit<RadarConfig, "googleClientSecret"> & { hasGoogleClientSecret: boolean };
}
