---
name: radar-briefing
description: Run a full Context Radar proactive briefing (supports Chinese & English): sync cross-agent sessions, local Git workspaces, GitHub, Feishu, and Google Workspace, refresh User Persona, and output tiered Done / Paused At / Source Tag cards.
---

# Context Radar Briefing (`/radar-briefing`)

Respond in the user's preferred language (Chinese or English).

## Step 1: Local Sync, Persona Refresh & Safe Diagnostics
Call `context-radar_radar`'s `radar_sync` tool to index local cross-agent sessions (Antigravity, AGY CLI, Codex, Claude Code, OpenClaw), local Git repos, GitHub PRs, Feishu (`lark-cli`), and Google Workspace, recompute the local User Persona, and run read-only local diagnostic passes.
If official Antigravity Google Workspace plugins (`gmail`, `gcalendar`, `gdrive`) are active and signed in, pull 72h events, important unread emails, and active docs, then ingest them locally via `radar_ingest_items` (zero external upload).

## Step 2: Goal Alignment & Autonomous Triage
Call `radar_get_persona` and `radar_pulse`:
1. Verify alignment against the user's **North Star Goals** and note any drift insights.
2. Review each card's **Done (`做了什么`)** and **Paused At (`停在哪里`)**.
3. Perform any safe local checks immediately so only genuine human decisions or external-action gates remain in P0.

## Step 3: Concise Tiered Output
Never upload private data to unapproved external channels. Present:
1. **Awaiting Your Approval (`P0 / 需拍板`)**: `[Source Tag]`, **Done**, **Paused At**, and pending external action preview.
2. **Autonomous Progress & Auto-Resolved (`P1 / 已静默收尾`)**: Brief summary of active or silently resolved items.
3. **Persona & Goal-Aligned Proposals**: 1–2 high-alignment next missions based on the workspace persona.
