# Kirby Agents

**Watch 30+ parallel AI coding agents work, collide, block, and deliver — live in a zero-dependency pixel-art town.**

One local loopback bridge for **Codex · Claude Code · Antigravity · OpenCode · Gemini CLI** · **Node.js 18+** · **Zero runtime dependencies**.

![Kirby Agents — 30 concurrent agents in Waddle Dee Town Plaza](docs/images/town-30-desktop.png)

| Narrow Sidebar Town (`400×840`) | Delivery Desk & Star Gate |
| :---: | :---: |
| ![Narrow sidebar view with 6 agents](docs/images/sidebar-town.png) | ![Delivery Desk showing ready deliverables and approvals](docs/images/delivery-desk.png) |

---

## Stop Babysitting Interleaved Terminal Logs

Modern AI coding runs don't stay in one chat anymore — you end up with **5 to 30+ subagents** reading files, patching code, running tests, and stalling in background tabs. **Kirby Agents** puts the whole swarm in one glanceable window (or a narrow `380–460px` sidebar) so you spot trouble in seconds instead of tab-hopping.

| What Goes Wrong | What Kirby Agents Gives You |
| --- | --- |
| **Blind spots across tools** | **Unified All-Town mode** (default under `--harness auto`) puts up to 12 live sessions from Codex, Claude Code, Antigravity, OpenCode, and Gemini CLI into one plaza. |
| **Silent edit collisions** | Cross-harness **`PreToolUse` edit-lock guard** (`warn` / `block` / `off`) catches two agents touching the same file on Windows or POSIX before they clobber each other. |
| **Buried approvals & stalls** | **Star Gate** flags blocked `PermissionRequest` prompts, the stall watchdog catches silent workers, and **`✓ Dismiss Alert`** clears stale alerts in one click. |
| **Alert fatigue & messy desks** | **Calm Digest** waits until a crew finishes or blocks before chiming; **Delivery Desk** collects completed outputs and clickable Docs/PR/URL links in one inbox. |
| **Long sessions & screen-shares** | **Harness → Session** dropdown filter (20 most recent + `Show N older…`), **`All` / `Active`** canvas toggle to hide resting workers, and 1-click **Meeting Mode** (plus server-side `--redact`). |
| **Dead-end links** | File chips open straight in **VS Code, Cursor, or Windsurf** via deep links (with automatic clipboard copy fallback). |

**Identity at a glance:** 39 procedurally generated pixel sprites give every subagent a sticky character across reconnects and recalls — so even a 30-agent swarm stays readable without squinting at UUIDs.

---

## Quick Start

```bash
# 1. Try it instantly — no AI tool setup required (6-agent hybrid demo)
npm run demo:hybrid

# 2. Auto-detect installed harnesses & wire hooks/MCP (creates .bak backups)
npm run setup

# 3. Start the live bridge on http://127.0.0.1:8793/
npm start
```

Open `http://127.0.0.1:8793/` — it works cleanly on desktop monitors and narrow IDE sidebars alike, with all secondary controls (layout, hide resting, session switcher, pacing, sound, alerts) tucked into a compact **Controls (`⚙`)** popover.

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

# Verification pipeline
npm run check          # Syntax check + static guardrails + dev-only tsc --noEmit
npm test               # Unit, guardrail, and property-based tests
npm run art:verify     # Verify all 39 sprites (dimensions, RGBA, uniqueness)
npm run test:e2e       # Headless Chrome CDP E2E matrix (8 scenarios)
```

</details>

---

## How It Works

```mermaid
flowchart LR
    subgraph Harnesses["AI Harnesses (5)"]
        H1["Codex CLI / Desktop"]
        H2["Claude Code"]
        H3["Antigravity"]
        H4["OpenCode"]
        H5["Gemini CLI"]
    end

    subgraph Ingest["Ingestion (Primary + Fallback)"]
        HK["Shared Hook Relay\n(hooks/kirby-hook.mjs)"]
        AD["Read-Only Transcript Tailers\n(server/adapters/*.mjs)"]
    end

    subgraph Core["Loopback Bridge (Node 18+, zero runtime deps)"]
        LI["Live Ingestion &\nEdit-Lock Registry"]
        ST["Session Store +\nStall Watchdog"]
        HTTP["HTTP / SSE Server\n(127.0.0.1:8793)"]
    end

    subgraph UI["Client Surfaces"]
        WEB["Canvas 2D Town +\nRoster + Delivery Desk"]
        MCP["MCP App Server\n(server/mcp.mjs)"]
    end

    H1 & H2 & H3 & H4 & H5 -->|Hooks| HK --> LI
    H1 & H2 & H3 & H4 & H5 -.->|Read-only logs| AD --> LI
    LI --> ST --> HTTP --> WEB
    ST --> MCP
```

- **Hooks primary, read-only logs fallback:** A ~500-line shared hook relay handles live lifecycle events and file-lock checks; read-only tailers with TTL revision caching cover harnesses without hooks.
- **Private & local by default:** Binds strictly to `127.0.0.1`, sends strict CSP headers, and renders all agent output via `textContent` (zero `innerHTML`). No telemetry, no cloud, no account.
- **Fast & lightweight:** Zero runtime npm dependencies, offscreen canvas backdrop caching, 450ms output throttling, and `/api/doctor` readiness chips right inside the idle screen.

---

## Built to Stay Dependable

Every change is gated by deterministic checks rather than guesswork:

| Layer | Mechanism | What It Enforces |
| --- | --- | --- |
| **Static Types** | `tsc -p jsconfig.json --noEmit` *(dev-only)* | Checks JSDoc types across `server/`, `public/js/`, `scripts/`, and `tests/` with 0 errors while keeping runtime zero-dep. |
| **Guardrails** | [scripts/check-guardrails.mjs](scripts/check-guardrails.mjs) | XSS-sink ban, `dom-id-parity` (`getElementById` ↔ `index.html`), module boundaries, 800-line JS / 850-line CSS caps, zero runtime deps, loopback CSP, and `ARCHITECTURE.md` state-diagram sync. |
| **Automated Tests** | `npm test` + `npm run art:verify` + `npm run test:e2e` | 118 unit & seeded property-based tests (lifecycle + spatial collisions), sprite integrity QA across all 39 sprites, and an 8-scenario headless Chrome CDP matrix. |
| **Scoped Specs** | [AGENTS.md](AGENTS.md) + `skills/verify-kirby-agents/features/` | Explicit frozen surfaces, PR-only `main` workflow, and small behavior-level feature maps for focused verification. |

---

## Roadmap & Scope

- **Shipped:** Zero-dep loopback bridge, shared hook relay + 5 cached read-only transcript adapters, cross-harness edit-lock guard, All-Town default under `--harness auto`, unified `Controls` popover with narrow-sidebar parity, `/api/doctor` readiness chips, Delivery Desk + Star Gate, editor deep links (`vscode://`, `cursor://`, `windsurf://`), `✓ Dismiss Alert`, Meeting Mode / `--redact`, Calm Digest, Harness → Session filter, and `All`/`Active` canvas toggle.
- **Planned Next:** Editor scheme picker inside `Controls`, stopping `setup-cli.mjs` from auto-installing frozen `opencode-plugin/`, and real-world polish driven by daily multi-agent use.
- **Intentionally Frozen:** `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs` remain isolated and syntax-checked for compatibility with no new feature development.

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
