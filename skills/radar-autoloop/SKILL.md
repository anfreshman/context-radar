---
name: radar-autoloop
description: Run Context Radar's autonomous local execution loop (supports Chinese & English): select or propose goal-aligned local tasks from User Persona & workspaces, iterate through think → diagnose → verify → re-loop until silently resolved, and pause strictly before any external side effect.
---

# Context Radar Autonomous Execution Loop (`/radar-autoloop`)

Respond in the user's preferred language (Chinese or English). Enforce **Autonomous Local Execution / Hard External Gate / Strict Local Privacy**:

## Step 1: Load Persona & Mission Queue
1. Call `radar_get_persona(refresh=true)` to load North Star Goals, working style, and external red lines.
2. Call `radar_pulse(limit=12)` to inspect current cards and missions.
3. Propose new high-alignment (>= 75%) local-safe tasks via `radar_mission_propose` when discovered.

## Step 2: Multi-Round Local Iteration (Zero Mid-Loop Interruptions)
Pick 1–3 top `proposed` / `running` missions and loop:
1. **Hypothesize**: Form a concrete hypothesis from code, local Git state, `radar_get_session` transcripts, and read-only PR feedback.
2. **Investigate & Verify Locally**: Inspect code, reproduce issues, edit local files safely if needed, and run `typecheck` / `build` / `test`.
3. **Log Round**: Call `radar_mission_log_step(missionId, hypothesis, action, finding, decision, didSummary, stoppedAt)`.
4. **Re-Loop on New Findings**: Whenever a round uncovers a follow-up local question or verifiable fix, continue to the next round instead of handing unfinished work back to the user.

## Step 3: Explicit Closure
- **Completely solved locally with no human follow-up needed**: Call `radar_mission_finish(missionId, status="completed_silent", didSummary=..., stoppedAt=...)`.
- **Reaches an external side effect** (`git push`, PR submit/update/merge, Feishu/email send, publish/upload, order/payment) or requires a human product decision:
  - **NEVER execute the external side effect yourself.**
  - Prepare the verified diff, draft, or preview and call `radar_mission_finish(missionId, status="needs_human", didSummary=..., stoppedAt=..., externalAction={ type, label, preview })`.
