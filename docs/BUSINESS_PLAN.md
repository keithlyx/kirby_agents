# Kirby Agents — Product Proposal & Case Study

> **Repository:** `keithlyx/kirby_agents` (Local-First Multi-Agent Control Plane)  
> **Lineage:** Evolved from [Pixel Office](https://github.com/frankshane/pixel-office) (MIT)  
> **Positioning:** Local-first, multi-harness developer supervision UI + cross-harness edit-lock guard

---

## 1. Executive Summary

Multi-agent coding workflows routinely run **5 to 30+ parallel subagents** across tools like Codex, Claude Code, Antigravity, OpenCode, and Gemini CLI. Agent throughput increased 10×, while **human situational awareness** stayed stuck in interleaved logs, collapsed accordions, and opaque spinners.

**Kirby Agents** solves this by pairing a **zero-dependency local loopback bridge** with a **cheerful, high-signal pixel-art town UI**:
- **Primary wedge:** Ambient multi-harness visibility + cross-harness **`PreToolUse` file-collision protection** in a narrow sidebar or second monitor.
- **Emotional hook:** 39 sticky, procedurally generated pixel sprites turn anxious 10-minute parallel runs into a readable, pleasant world.
- **Triage utility:** **Delivery Desk** surfaces completed outputs and clickable artifact links, **Star Gate** highlights blocked approvals, **Calm Digest** cuts notification spam, and **Meeting Mode** keeps screen-shares safe.

---

## 2. Problem Statement & Solution Mapping

| Pain Point | What Developers Experience Today | Kirby Agents Solution |
| --- | --- | --- |
| **Log fatigue** | Interleaved stdout/JSONL makes it hard to tell what finished, stalled, or failed. | Spatial state across Waddle Dee Town Plaza + synced searchable Roster & live output drawer. |
| **Identity collapse** | Every subagent looks identical in a scrolling list. | 39 deterministic, sticky pixel sprites (24 distinct companions + 6 color variants + 8 overflow palettes). |
| **Silent edit collisions** | Parallel agents across different harnesses overwrite the same file. | Normalized workspace edit-lock registry (`warn` / `block` / `off`) hooked into `PreToolUse`. |
| **Buried approvals & alert fatigue** | Either you miss blocked prompts or get spammed by every completion chime. | **Star Gate** highlights + **Calm Digest** batching that chimes when a crew finishes or blocks. |
| **Screen-sharing risk** | Prompts, paths, and URLs leak on calls. | 1-click **Meeting Mode** (UI masking) + `--redact` (server-side redaction across HTTP, SSE, and MCP). |
| **Long-session clutter** | Cumulatively completed subagents crowd the canvas; session lists grow endlessly. | **Harness → Session** dropdown filter (capped at 20 recent) + client-only **`All` / `Active`** canvas toggle. |

---

## 3. Competitive Landscape

| Project | How It Connects | Scope | Key Trade-off |
| --- | --- | --- | --- |
| **[`frankshane/pixel-office`](https://github.com/frankshane/pixel-office)** *(upstream inspiration)* | macOS `launchd` + Codex JSONL logs + `:8791` web UI | Codex only | Very lean, macOS-first, up to 8 slots. |
| **[`pixel-agents-hq/pixel-agents`](https://github.com/pixel-agents-hq/pixel-agents)** | VS Code extension + hooks + JSONL fallback + MCP | Claude Code first | Deep IDE integration, editor-bound. |
| **[`diogocouto18/working-agents`](https://github.com/diogocouto18/working-agents)** | Local server reading JSONL transcripts | Claude Code only | Great token/cost accounting, single harness. |
| **[`paulrobello/claude-office`](https://github.com/paulrobello/claude-office)** | Next.js + PixiJS + FastAPI + Zustand | Claude Code only | Rich stack, heavier footprint. |
| **[`agentsmill/age-of-agents`](https://github.com/agentsmill/age-of-agents)** | Watches multi-harness sessions in one village UI | Multi-harness | Single viewer, no file-lock guard. |
| **Kirby Agents** | **Zero-dep Node bridge + shared hook relay + read-only tailers** | **5 harnesses** | **Cross-harness edit-lock guard, narrow-sidebar focus, Delivery Desk, Meeting Mode, Calm Digest.** |

*Takeaway:* Comparable tools converge on **hooks (primary) + local transcript tailing (fallback) + one local server**. Kirby Agents differentiates on cross-harness collision safety, anti-fatigue triage, privacy, and strict maintainability guardrails.

---

## 4. Product Trade-Offs (Keep / Shrink / Freeze)

Honest scoping keeps a solo/AI-assisted project maintainable instead of drowning in wrappers:

- **Keep (Core Differentiators):** Zero-dep loopback bridge (`server/`), shared hook relay (`hooks/kirby-hook.mjs`), 5 trimmed read-only transcript adapters, cross-harness edit-lock guard, Town Canvas + Narrow Sidebar framing, Delivery Desk with artifact links, Star Gate alerts, Meeting Mode / `--redact`, Calm Digest.
- **Shrink (Keep Thin):** `server/mcp-app-ui.mjs` stays a lightweight launcher card rather than duplicating the full `public/` app; secondary controls belong behind a compact `Controls` popover instead of cluttering the topbar; smart Docs/Decks link extraction stays for developers without trying to build a separate non-CLI product track.
- **Freeze (Do Not Actively Maintain):** `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs`. They remain isolated and syntax-checked for compatibility, with zero investment in new features or extra sprites/themes.

---

## 5. Target User Journeys

1. **Parallel Swarm Supervision (Primary):** Keep Kirby Agents in a narrow `380–460px` sidebar or second monitor during multi-agent runs; immediately spot collisions, Star Gate blocks, stalls, and failures without tab-hopping.
2. **Screen-Sharing Safety:** Toggle **Meeting Mode** before a call (or launch with `--redact`) so live animations stay visible while prompts, filenames, links, and model IDs are hidden.
3. **Calm Catch-Up:** Step away during a 15-minute run and return to **Delivery Desk**'s unread summary and clickable outputs without 30 individual chime notifications.

---

## 6. Reliability Targets & Guardrails

| Gate | Command | Target |
| --- | --- | --- |
| **Syntax, Types & Guardrails** | `npm run check` | 0 syntax errors, 0 guardrail violations (XSS, DOM-ID parity, boundaries, 800-line cap, zero runtime deps, doc sync), 0 `tsc --noEmit` errors |
| **Unit & Property Tests** | `npm test` | 100% pass across cast allocator, store invariants (300 seeds), spatial allocator (250 seeds), adapters, locks, and redaction |
| **Sprite QA** | `npm run art:verify` | All 39 RGBA sprites valid (`128×128` portraits, `936×128` strips), 30 unique primary silhouettes |
| **Visual E2E Matrix** | `npm run test:e2e` | 8 headless Chrome CDP scenarios (1–30 agents, narrow sidebar, Meeting Mode, multi-harness dropdown), 0 console errors |

---

## 7. Risk Register & Mitigations

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| **Harness transcript schema drift** | High | Medium | Prefer shared hook payloads (`hooks/kirby-hook.mjs`); isolate log parsers per harness with fixture regression tests and shared `jsonl-tail.mjs`. |
| **AI-assisted code bloat** | High | High | Static guardrails (`check-guardrails.mjs`), dev-only `tsc --noEmit`, frozen-surface list in `AGENTS.md`, and mandatory feature scoping before coding. |
| **Canvas / DOM jank at 30+ agents** | Medium | Medium | Offscreen town backdrop caching, 450ms server output throttling, keyed DOM reconciliation, and client-side `All`/`Active` toggle. |
| **Stale / abandoned workers** | High | Medium | Configurable stall watchdog (`--stall-minutes`) plus explicit `✓ Dismiss Alert` action. |
| **IP / trademark exposure (public repo)** | Medium | Medium | Clear non-commercial fan-project disclaimer in `README.md`; clean-room art overrides supported via `cast-allocator.mjs` / `cast_specs.py`. |
