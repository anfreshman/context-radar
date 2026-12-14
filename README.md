# Context Radar

> [简体中文文档](./README.zh-CN.md) | **English**

**Context Radar** is a **local-first, privacy-strict proactive personal assistant plugin** for Antigravity. It runs natively inside Antigravity's dedicated side pane (`aux_pane`) and global sidebar (`global`) via MCP Apps, unifying your cross-agent sessions, local Git workspaces, GitHub PRs, Feishu/Lark, and Google Workspace.

## Core Principles

1. **Dedicated Native Side Pane with Tiered Cards**
   - Calm 3-tab cockpit: **Feed**, **Persona**, and **Memory** (supports **English & 简体中文**, auto-following host locale with a 1-click toggle).
   - Every card is prioritized (**P0 Approval / P1 Active / P2 Tracking / ✓ Auto-Resolved**), displays explicit **Source Tags**, and summarizes two structured lines: **Done** and **Paused At**.
2. **Autonomous Local Loop vs. Strict External-Action Boundary**
   - **Zero external side effects → Autonomous end-to-end**: reading code, tracing cross-agent sessions, diagnosing failures, running local tests/checks, and iterating on new conclusions. Fully resolved tasks archive silently under *Auto-Resolved*.
   - **External side effects → Hard human approval gate**: `git push`, submitting/updating/merging PRs, sending Feishu/emails, publishing packages/artifacts, or placing orders are strictly blocked from autonomous execution and pause cleanly with a preview card.
3. **Local Workspace Persona & Goal Alignment**
   - Analyzes your local repositories, tech stack, and cross-agent sessions (100% locally) to derive editable **North Star Goals**, focus distribution, working style, and drift insights.
   - Scores and proposes new goal-aligned tasks automatically so autonomous work never drifts off-mission.
4. **Strict Local Privacy**
   - Zero telemetry endpoints and zero cloud backend — all SQLite indexes, persona snapshots, and mission trails remain strictly on local disk.
   - Automatically skips sensitive paths (`.env`, `secrets.json`, `*.pem`, `*.key`, `.ssh`) and redacts tokens/keys before local indexing or hook injection.
   - `strictPrivacyMode` is enabled by default, blocking any unapproved outbound webhook/push.

## Supported Ecosystems

- **Cross-Agent Sessions**: Antigravity App, Antigravity CLI, Codex, Claude Code, OpenClaw (SQLite WAL + FTS5)
- **Local Git Workspaces**: dirty trees, active branches, unpushed commits
- **GitHub**: open PRs, review requests, CI checks, merge conflicts (via `gh` CLI)
- **Feishu / Lark**: 72h calendar agenda, open tasks, flagged messages, unread chats (via `lark-cli --as user`)
- **Google Workspace**: bridges official Antigravity Gmail / Calendar / Drive plugins via `radar_ingest_items`, or connects directly via local PKCE OAuth2 / `gws` CLI

## Install & Build

```bash
git clone https://github.com/anfreshman/context-radar.git
cd context-radar
agy plugin validate --strict .
agy plugin install .
```

To rebuild from TypeScript & UI source:

```bash
npm install
npm run typecheck
npm run build
npm test
```

Then open **Context Radar** from Antigravity's side pane **`+`** menu or left global sidebar.

## License

[MIT](./LICENSE)
