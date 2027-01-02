# Kirby Agents — Product Proposal & Technical Overview

> **Repository:** `keithlyx/kirby_agents`  
> **Lineage:** Evolved from [Pixel Office](https://github.com/frankshane/pixel-office) (MIT)  
> **Scope:** Local multi-harness agent viewer and cross-harness edit-lock guard

---

## 1. Overview

Multi-agent coding workflows often run **5 to 30+ parallel subagents** across tools such as Codex, Claude Code, Antigravity, OpenCode, and Gemini CLI. Reviewing those runs across separate terminal tabs and interleaved logs makes it hard to tell which agents are active, blocked, stalled, or finished.

**Kirby Agents** addresses this with a zero-dependency local loopback bridge and a pixel-art town UI:
- **Multi-harness view and edit safety:** Shows live runs in a narrow sidebar or second monitor and checks for overlapping file edits on `PreToolUse`.
- **Distinct worker identity:** Uses 39 procedurally generated sprites so each worker keeps a recognizable appearance across reconnects.
- **Triage controls:** **Delivery Desk** lists completed outputs and links, **Star Gate** flags pending approvals, **Calm Digest** batches notifications, and **Meeting Mode** masks sensitive content during screen-shares.

---

## 2. Problems and Solutions

| Problem | Typical Behavior | Kirby Agents Solution |
| --- | --- | --- |
| **Log overload** | Interleaved stdout/JSONL makes it hard to see what finished, stalled, or failed. | Displays state across Waddle Dee Town Plaza, a searchable Roster, and an output drawer. |
| **Indistinguishable workers** | Subagents look identical in scrolling text lists. | Assigns 39 deterministic sprites (24 distinct characters + 6 color variants + 8 overflow palettes). |
| **Concurrent edit collisions** | Parallel agents in different tools overwrite the same file. | Checks normalized workspace file locks (`warn` / `block` / `off`) on `PreToolUse`. |
| **Missed approvals and alert noise** | Blocked prompts get buried, or individual chimes fire too often. | **Star Gate** highlights waiting approvals; **Calm Digest** chimes once a run finishes or blocks. |
| **Screen-share exposure** | File paths, prompts, and URLs are visible on calls. | **Meeting Mode** masks the UI; `--redact` strips sensitive fields across HTTP, SSE, and MCP. |
| **Long-session clutter** | Completed workers crowd the canvas and session lists grow long. | **Harness → Session** dropdown filter (capped at 20 recent) and an **`All` / `Active`** canvas toggle. |

---

## 3. Comparison with Similar Tools

| Project | Connection Method | Scope | Notes |
| --- | --- | --- | --- |
| **[`frankshane/pixel-office`](https://github.com/frankshane/pixel-office)** *(upstream inspiration)* | macOS `launchd` + Codex JSONL logs + `:8791` web UI | Codex only | Lightweight, macOS-first, up to 8 slots. |
| **[`pixel-agents-hq/pixel-agents`](https://github.com/pixel-agents-hq/pixel-agents)** | VS Code extension + hooks + JSONL fallback + MCP | Claude Code first | Tight IDE integration, tied to VS Code. |
| **[`diogocouto18/working-agents`](https://github.com/diogocouto18/working-agents)** | Local server reading JSONL transcripts | Claude Code only | Detailed token and cost accounting, single tool. |
| **[`paulrobello/claude-office`](https://github.com/paulrobello/claude-office)** | Next.js + PixiJS + FastAPI + Zustand | Claude Code only | Full web stack with a larger footprint. |
| **[`agentsmill/age-of-agents`](https://github.com/agentsmill/age-of-agents)** | Watches multi-harness sessions in one village UI | Multi-harness | Single viewer without a file-lock guard. |
| **Kirby Agents** | Zero-dep Node bridge + shared hook relay + read-only tailers | 5 harnesses | Adds edit-lock checks, narrow-sidebar layout, Delivery Desk, Meeting Mode, and Calm Digest. |

*Summary:* Similar tools converge on **hooks (primary), local transcript tailing (fallback), and one local server**. Kirby Agents focuses on cross-harness edit-lock checks, notification batching, redaction, and narrow-sidebar usability.

---

## 4. Scope Decisions (Keep / Keep Thin / Freeze)

Keeping scope explicit prevents maintenance from spreading across too many wrappers:

- **Keep:** Zero-dep loopback bridge (`server/`), shared hook relay (`hooks/kirby-hook.mjs`), 5 read-only transcript adapters, cross-harness edit-lock guard, Town Canvas and narrow-sidebar layout, Delivery Desk with artifact links, Star Gate alerts, Meeting Mode / `--redact`, and Calm Digest.
- **Keep Thin:** `server/mcp-app-ui.mjs` remains a lightweight launcher card rather than duplicating `public/`. Secondary options stay inside the `Controls` popover instead of the main topbar. Document and link extraction stays focused on standard developer outputs.
- **Freeze:** `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs`. They remain isolated and syntax-checked for compatibility with no planned feature work.

---

## 5. Typical Usage

1. **Parallel run monitoring:** Keep Kirby Agents open in a `380–460px` sidebar or second monitor to spot file collisions, Star Gate waits, stalls, and failures without switching tabs.
2. **Screen-sharing:** Enable **Meeting Mode** before a call (or start with `--redact`) so live status stays visible while prompts, paths, links, and model IDs are hidden.
3. **Catching up after a run:** Return to the **Delivery Desk** summary and output links instead of reviewing individual chimes.

---

## 6. Verification Gates

| Gate | Command | Pass Criteria |
| --- | --- | --- |
| **Syntax, Types & Guardrails** | `npm run check` | 0 syntax errors, 0 guardrail violations (XSS, DOM-ID parity, boundaries, 800-line cap, zero runtime deps, doc sync), 0 `tsc --noEmit` errors |
| **Unit & Property Tests** | `npm test` | 118 passing tests across cast allocator, store invariants (300 seeds), spatial allocator (250 seeds), adapters, locks, and redaction |
| **Sprite QA** | `npm run art:verify` | All 39 RGBA sprites valid (`128×128` portraits, `936×128` strips), 30 unique primary silhouettes |
| **Visual E2E Matrix** | `npm run test:e2e` | 8 headless Chrome CDP scenarios (1–30 agents, narrow sidebar, Meeting Mode, multi-harness dropdown), 0 console errors |

---

## 7. Risks and Mitigations

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| **Transcript schema changes** | High | Medium | Prefer shared hook payloads (`hooks/kirby-hook.mjs`); isolate log parsers per tool with fixture tests and shared `jsonl-tail.mjs`. |
| **Code bloat** | High | High | Run static guardrails (`check-guardrails.mjs`) and dev-only `tsc --noEmit`, keep frozen surfaces isolated, and scope features before coding. |
| **Rendering slowdowns at 30+ agents** | Medium | Medium | Cache the town backdrop offscreen, throttle output updates at 450ms, use keyed DOM updates, and provide an `All`/`Active` toggle. |
| **Stale or abandoned workers** | High | Medium | Provide a configurable stall watchdog (`--stall-minutes`) and a `✓ Dismiss Alert` action. |
| **IP / trademark exposure** | Medium | Medium | Include a non-commercial fan-project notice in `README.md`; support local sprite overrides via `cast-allocator.mjs` / `cast_specs.py`. |
