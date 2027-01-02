# Kirby Agents

**One calm, local pixel-art town to watch all your AI coding agents work, collaborate, and deliver — in real time.**

Works with **Codex · Claude Code · Antigravity · OpenCode · Gemini CLI** · **Node.js 18+** · **Zero runtime dependencies**.

![Kirby Agents — 30 concurrent agents in Waddle Dee Town Plaza](docs/images/town-30-desktop.png)

| Narrow Sidebar (`400×840`) | Delivery Desk & Star Gate |
| :---: | :---: |
| ![Narrow sidebar view with 6 agents](docs/images/sidebar-town.png) | ![Delivery Desk showing ready deliverables and approvals](docs/images/delivery-desk.png) |

---

## Why Kirby Agents

Once you start running parallel AI agents across multiple tools, terminal tabs quickly turn into a wall of interleaved logs. It's easy to miss an approval prompt, overlook two agents editing the same file, or forget which worker actually finished. **Kirby Agents** puts every active run in one glanceable town — or a narrow IDE sidebar — so you can stay in flow without babysitting every tab.

- **See every tool in one town:** Live sessions from Codex, Claude Code, Antigravity, OpenCode, and Gemini CLI appear together by default, with a **Harness → Session** filter and an **`All` / `Active`** toggle to keep crowded runs readable.
- **Catch file-edit collisions early:** Built-in cross-tool edit-lock detection warns or blocks when two agents try to modify the same file at the same time.
- **Never miss a blocked approval or stall:** **Star Gate** surfaces waiting permission requests, the stall watchdog flags silent workers, **Calm Digest** waits until a crew finishes or blocks before chiming, and **`✓ Dismiss Alert`** clears stale alerts in one click.
- **Share your screen safely:** Toggle 1-click **Meeting Mode** (`Share Safe`) or start with `--redact` to blur paths, prompts, and outputs while keeping live status readable.
- **Jump straight to the work:** **Delivery Desk** gathers completed summaries and links in one inbox, and file chips open directly in **VS Code, Cursor, or Windsurf** (with automatic clipboard copy fallback).

39 procedurally generated pixel-art characters give every worker a consistent, recognizable identity across reconnects — so even a 30-agent run stays legible at a glance.

---

## Quick Start

```bash
# 1. Try it instantly — no AI tool setup required (6-agent hybrid demo)
npm run demo:hybrid

# 2. Auto-detect installed tools & configure hooks/MCP (creates .bak backups)
npm run setup

# 3. Start the live bridge on http://127.0.0.1:8793/
npm start
```

Open `http://127.0.0.1:8793/` in a browser or narrow sidebar pane. Secondary options — layout mode, hiding resting workers, session switching, pacing, sound, and alerts — live inside the compact **Controls** menu.

<details>
<summary><strong>More CLI options & verification commands</strong></summary>

```bash
# Demo sizes
npm run demo:8
npm run demo:16
npm run demo:30

# Setup diagnostics & clean uninstall
npm run doctor
node server/server.mjs uninstall

# Live monitoring flags
node server/server.mjs --port 8793 --single-session         # Follow only the newest root session
node server/server.mjs --port 8793 --harness codex          # Single harness (codex|claude-code|antigravity|opencode|gemini-cli)
node server/server.mjs --port 8793 --redact --collision-mode block
# Open http://127.0.0.1:8793/?kiosk=1 for a full-viewport monitor view
# Open http://127.0.0.1:8793/?activeOnly=1 to hide settled resting sprites on load

# Checks & tests
npm run check          # Syntax check + static guardrails + dev-only TypeScript check
npm test               # Unit, guardrail, and property-based tests
npm run art:verify     # Verify all 39 sprites (dimensions, alpha, uniqueness)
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

    subgraph Ingest["Ingestion (Primary + Fallback)"]
        HK["Shared Hook Relay\n(hooks/kirby-hook.mjs)"]
        AD["Read-Only Log Tailers\n(server/adapters/*.mjs)"]
    end

    subgraph Core["Local Bridge (Node.js 18+, zero runtime deps)"]
        LI["Live Ingestion &\nEdit-Lock Guard"]
        ST["Session Store &\nStall Watchdog"]
        HTTP["HTTP / SSE Server\n(127.0.0.1:8793)"]
    end

    subgraph UI["Surfaces"]
        WEB["Canvas 2D Town,\nRoster & Delivery Desk"]
        MCP["MCP App Server\n(server/mcp.mjs)"]
    end

    T1 & T2 & T3 & T4 & T5 -->|Hooks| HK --> LI
    T1 & T2 & T3 & T4 & T5 -.->|Read-only logs| AD --> LI
    LI --> ST --> HTTP --> WEB
    ST --> MCP
```

- **Hooks first, read-only logs as fallback:** A compact (~200-line) shared hook relay handles live lifecycle events and file-lock checks; read-only transcript tailers cover tools that aren't emitting hooks.
- **100% local and private:** Binds strictly to `127.0.0.1`, sets strict CSP headers, and renders all agent text safely without raw HTML injection. No cloud, no account, no telemetry.
- **Fast and zero-dependency:** No runtime npm packages to audit or keep updated, cached canvas backdrops, throttled streaming updates, and built-in setup readiness indicators on the idle screen.

---

## How It's Tested & Maintained

- **Dev-only type checking:** `tsc -p jsconfig.json --noEmit` verifies JSDoc types across the server, client, scripts, and tests with zero errors while keeping runtime completely dependency-free.
- **Automated security & structure guardrails:** `npm run check` runs syntax checks, static safety rules (no unsafe HTML sinks, loopback CSP, zero runtime deps, file-size and module boundaries, and doc/state-machine sync), and keeps changes predictable.
- **Layered automated tests:** 118 unit and seeded property-based tests cover lifecycle transitions, spatial collision handling, redaction, locks, and adapters — paired with sprite QA (`npm run art:verify`) and an 8-scenario headless Chrome E2E suite covering 1–30 agents, narrow sidebars, Meeting Mode, and multi-tool dropdowns.

---

## Docs

- [Product Proposal & Competitive Analysis](docs/BUSINESS_PLAN.md)
- [System Architecture & API Contract](docs/ARCHITECTURE.md)
- [Roadmap & Scope](docs/ROADMAP.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Cast Roster](docs/CAST_ROSTER.md) · [Sprite Pack Spec](docs/SPRITE_PACK_SPEC.md) · [Contributing](CONTRIBUTING.md)

---

## Credits & License

MIT License — see [LICENSE](LICENSE).

Architecture and initial local-first inspiration credited to [frankshane/pixel-office](https://github.com/frankshane/pixel-office) (MIT).

> **Non-Commercial Notice:** Kirby Agents is an independent, non-commercial fan project. Kirby and related character names/likenesses are trademarks and copyrights of Nintendo / HAL Laboratory, Inc. No affiliation or endorsement is implied; all bundled sprite assets are procedurally generated for personal and educational use.
