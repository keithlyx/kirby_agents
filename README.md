# Kirby Agents

A local web dashboard that displays parallel AI coding agents from **Codex**, **Claude Code**, **Antigravity**, **OpenCode**, and **Gemini CLI** in one pixel-art town.

Runs on `127.0.0.1` with **Node.js 18+** and **zero runtime dependencies**.

![Kirby Agents — 30 concurrent agents in Waddle Dee Town Plaza](docs/images/town-30-desktop.png)

| Narrow Sidebar (`400×840`) | Delivery Desk & Star Gate |
| :---: | :---: |
| ![Narrow sidebar view with 6 agents](docs/images/sidebar-town.png) | ![Delivery Desk showing ready deliverables and approvals](docs/images/delivery-desk.png) |

---

## What It Does

When multiple AI agents run in parallel across different tools, terminal logs get hard to follow. Kirby Agents reads live events and local logs from all five tools and renders each worker as a character in a desktop window or narrow IDE sidebar.

- **Multi-tool view:** Displays active sessions from all five tools together by default, with a **Harness → Session** filter and an **`All` / `Active`** toggle to hide resting workers.
- **File-edit lock guard:** Detects when two agents edit the same file at the same time and warns or blocks the second edit.
- **Approval and stall alerts:** **Star Gate** flags pending permission prompts, a watchdog marks inactive workers as stalled, **Calm Digest** batches notifications until a run finishes or blocks, and **`✓ Dismiss Alert`** clears stale alerts.
- **Screen-share redaction:** **Meeting Mode** (`Share Safe`) and `--redact` mask file paths, prompts, and outputs while keeping agent status visible.
- **Deliverables and editor links:** **Delivery Desk** lists completed outputs and links in one panel. File chips open directly in **VS Code**, **Cursor**, or **Windsurf**, with clipboard copy as fallback.
- **Consistent worker identity:** 39 procedurally generated sprites assign each worker a persistent character across reconnects.

---

## Quick Start

```bash
# 1. Run a 6-agent demo (no AI tool setup required)
npm run demo:hybrid

# 2. Detect installed tools and configure hooks/MCP (creates .bak backups)
npm run setup

# 3. Start the local bridge on http://127.0.0.1:8793/
npm start

# Or launch a 420×860 standalone mini-window (starts the bridge if needed)
npm run widget
```

Open `http://127.0.0.1:8793/` in a browser or sidebar pane. Layout mode, session switching, resting-worker visibility, pacing, sound, and alert settings are under the **Controls** menu.

<details>
<summary><strong>CLI options and test commands</strong></summary>

```bash
# Demo presets
npm run demo:8
npm run demo:16
npm run demo:30

# Diagnostics and uninstall
npm run doctor
node server/server.mjs uninstall

# Server flags
node server/server.mjs --port 8793 --single-session         # Follow only the newest root session
node server/server.mjs --port 8793 --harness codex          # Watch one tool (codex|claude-code|antigravity|opencode|gemini-cli)
node server/server.mjs --port 8793 --redact --collision-mode block
# Query params: ?kiosk=1 (full viewport), ?activeOnly=1 (hide resting workers on load)

# Verification
npm run check          # Syntax check, static guardrails, and dev-only TypeScript check
npm test               # Unit, guardrail, and property-based tests
npm run art:verify     # Verify sprite dimensions, alpha channel, and uniqueness
npm run test:e2e       # Headless Chrome E2E suite (8 scenarios)
```

</details>

---

## How It Works

```mermaid
flowchart LR
    subgraph Tools["AI Coding Tools (5)"]
        T1["Codex CLI / Desktop"]
        T2["Claude Code"]
        T3["Antigravity"]
        T4["OpenCode"]
        T5["Gemini CLI"]
    end

    subgraph Ingest["Ingestion"]
        HK["Hook Relay\n(hooks/kirby-hook.mjs)"]
        AD["Read-Only Log Tailers\n(server/adapters/*.mjs)"]
    end

    subgraph Core["Local Bridge (Node.js 18+, zero runtime deps)"]
        LI["Live Ingestion &\nEdit-Lock Guard"]
        ST["Session Store &\nStall Watchdog"]
        HTTP["HTTP / SSE Server\n(127.0.0.1:8793)"]
    end

    subgraph UI["Clients"]
        WEB["Canvas 2D Town,\nRoster & Delivery Desk"]
        MCP["MCP App Server\n(server/mcp.mjs)"]
    end

    T1 & T2 & T3 & T4 & T5 -->|Hooks| HK --> LI
    T1 & T2 & T3 & T4 & T5 -.->|Read-only logs| AD --> LI
    LI --> ST --> HTTP --> WEB
    ST --> MCP
```

- **Hooks with log fallback:** A ~200-line hook relay forwards live lifecycle events and file-lock checks. Read-only log tailers cover tools that do not emit hooks.
- **Local only:** Binds to `127.0.0.1`, sends strict CSP headers, and renders agent output as plain text without `innerHTML`. No cloud service, account, or telemetry.
- **Zero runtime dependencies:** Uses Node.js built-ins for the server, caches the canvas backdrop offscreen, throttles streaming output, and shows setup status on the idle screen.

---

## Testing and Quality Checks

- **Type checking:** `tsc -p jsconfig.json --noEmit` checks JSDoc types across `server/`, `public/js/`, `scripts/`, and `tests/` as a dev-only step.
- **Static guardrails:** `npm run check` runs syntax checks and static rules for XSS sinks, loopback CSP, zero runtime dependencies, file size limits, module boundaries, and architecture doc sync.
- **Automated tests:** `npm test` runs 118 unit and property-based tests (lifecycle, spatial layout, redaction, edit locks, adapters). `npm run art:verify` checks all 39 sprites, and `npm run test:e2e` runs 8 headless Chrome E2E scenarios.

---

## Documentation

- [Product Proposal & Competitive Analysis](docs/BUSINESS_PLAN.md)
- [System Architecture & API Contract](docs/ARCHITECTURE.md)
- [Roadmap & Scope](docs/ROADMAP.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Cast Roster](docs/CAST_ROSTER.md) · [Sprite Pack Spec](docs/SPRITE_PACK_SPEC.md) · [Contributing](CONTRIBUTING.md)

---

## Credits & License

MIT License — see [LICENSE](LICENSE).

Architecture and initial local-first design inspired by [frankshane/pixel-office](https://github.com/frankshane/pixel-office) (MIT).

> **Non-Commercial Notice:** Kirby Agents is an independent, non-commercial fan project. Kirby and related character names and likenesses are trademarks and copyrights of Nintendo / HAL Laboratory, Inc. No affiliation or endorsement is implied. All bundled sprites are procedurally generated for personal and educational use.
