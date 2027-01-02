# Kirby Agents

**A zero-dependency, local-first pixel-art control plane for supervising 30+ parallel AI coding agents across Codex, Claude Code, Antigravity, OpenCode, and Gemini CLI.**

Built as a **Product Engineer portfolio project** evolved from [Pixel Office](https://github.com/frankshane/pixel-office) (MIT): **Node.js 18+** · **Zero runtime dependencies** · **5 AI harnesses** · **Dev-only `tsc --noEmit` + static guardrails** · **Headless Chrome E2E**.

![Kirby Agents — 30 concurrent agents in Waddle Dee Town Plaza](docs/images/town-30-desktop.png)

| Narrow Sidebar Town (`400×840`) | Kirby's Delivery Desk & Star Gate |
| :---: | :---: |
| ![Narrow sidebar view with 6 agents](docs/images/sidebar-town.png) | ![Delivery Desk showing ready deliverables and approvals](docs/images/delivery-desk.png) |

---

## The Problem & Product Thesis

AI coding workflows have moved from single-turn chat to **parallel multi-agent runs** (5–30+ concurrent subagents reading, editing, testing, and blocking for input). Throughput jumped 10×, while **human situational awareness** stayed stuck in interleaved terminal logs and collapsed accordions:

| Pain Point | What Breaks Today | How Kirby Agents Solves It |
| --- | --- | --- |
| **Log & spinner fatigue** | Hard to tell at a glance which subagents finished, stalled, or errored. | Spatial state across Waddle Dee Town Plaza (**Craft Stalls**, **Star Meadow Pads**, **Waddle Dee Café**, **Warp Star Pavilion**) plus a searchable Roster & live Drawer. |
| **Silent edit collisions** | Two harnesses edit the same file simultaneously with no warning. | Cross-harness `PreToolUse` edit-lock registry (`warn` / `block` / `off`) using normalized workspace file identities across Windows & POSIX. |
| **Buried approval gates** | Blocked `PermissionRequest` prompts sit unseen in background tabs. | **Star Gate** flags, **Delivery Desk** triage, off-screen edge alert pills, and **Calm Digest** notifications that wait until a crew finishes or blocks. |
| **Screen-sharing friction** | Prompts, paths, and links leak during calls. | 1-click **Meeting Mode** masks sensitive details live; `--redact` enforces server-side redaction across HTTP, SSE, and MCP. |
| **Crowded long sessions** | Old finished sprites and dozens of sessions bury active work. | **Harness → Session** dropdown filter (capped at 20 recent with `Show N older…`) and a client-only **`All` / `Active`** canvas toggle to hide settled resting workers. |

**Identity at scale:** 39 procedurally generated pixel sprites (Kirby coordinator + 24 distinct companions + 6 color variants + 8 Spray Paint overflow palettes) give every agent a sticky visual identity across reconnects and recalls — keeping 30-agent swarms instantly scannable.

---

## Architecture at a Glance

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

Key architectural choices:
- **Hooks primary, read-only logs fallback:** One ~500-line shared hook path (`hooks/kirby-hook.mjs` + `server/hook-ingest.mjs`) handles real-time events and file-lock checks; read-only tailers with TTL revision caching cover harnesses without hooks.
- **Strictly local & safe by default:** Binds to `127.0.0.1`, sends strict CSP headers, and renders all agent output via `textContent` (zero `innerHTML`).
- **Deep dive:** See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the state diagram, API contract, and module layout.

---

## Engineering Approach (AI-Assisted "Harness Engineering")

Rather than relying on manual line-by-line review of every change, this repository encodes architectural invariants as deterministic automated checks:

| Layer | Mechanism | What It Enforces |
| --- | --- | --- |
| **1. Types** | `tsc -p jsconfig.json --noEmit` *(dev-only; runtime stays zero-dep)* | Validates JSDoc types across `server/`, `public/js/`, `scripts/`, and `tests/` with 0 errors. |
| **2. Static Guardrails** | [scripts/check-guardrails.mjs](scripts/check-guardrails.mjs) | XSS-sink ban, `dom-id-parity` (`getElementById` ↔ `index.html`), client/server/adapter module boundaries, 800-line JS / 850-line CSS caps, zero runtime deps, loopback CSP, and `ARCHITECTURE.md` state-diagram sync. |
| **3. Runtime Verification** | `npm test` + `npm run art:verify` + `npm run test:e2e` | 110+ unit & seeded property-based fuzz tests (lifecycle + spatial collisions), sprite integrity QA across all 39 sprites, and an 8-scenario headless Chrome CDP matrix (1–30 agents, narrow sidebar, Meeting Mode, multi-harness dropdown). |
| **4. Scoped Agent Context** | [AGENTS.md](AGENTS.md) + `skills/verify-kirby-agents/features/` | Thin repo rules (frozen surfaces, branch/PR workflow, feature scoping) plus small behavior-level feature maps so agents only inspect relevant specs. |

---

## Quick Start

```bash
# 1. Instant preview with no harness setup required (6-agent hybrid scenario)
npm run demo:hybrid

# 2. Auto-detect installed harnesses & wire hooks/MCP (creates .bak backups)
npm run setup

# 3. Start the live loopback bridge on http://127.0.0.1:8793/
npm start
```

<details>
<summary><strong>More CLI options & verification commands</strong></summary>

```bash
# Demo sizes
npm run demo:8
npm run demo:16
npm run demo:30

# Diagnostics & uninstall
npm run doctor
node server/server.mjs uninstall

# Live monitoring flags
node server/server.mjs --port 8793 --all-sessions          # Unified All-Town (up to 12 sessions)
node server/server.mjs --port 8793 --harness codex         # Single harness (codex|claude-code|antigravity|opencode|gemini-cli)
node server/server.mjs --port 8793 --redact --collision-mode block
# Open http://127.0.0.1:8793/?kiosk=1 for a full-viewport monitor view
# Open http://127.0.0.1:8793/?activeOnly=1 to hide settled resting sprites by default

# Verification pipeline
npm run check          # Syntax check + static guardrails + tsc --noEmit
npm test               # Unit, guardrail, and property-based tests
npm run art:verify     # Verify all 39 sprites (dimensions, RGBA, uniqueness)
npm run test:e2e       # Headless Chrome CDP E2E matrix (8 scenarios)
```

</details>

---

## Roadmap & Intentional Scope Cuts

- **Shipped (Core):** Zero-dep loopback bridge, shared hook relay + 5 read-only transcript adapters (with TTL/revision caching), cross-harness edit-lock guard, All-Town mode, narrow-sidebar town canvas, Delivery Desk with artifact links, Star Gate alerts, Meeting Mode / `--redact`, Calm Digest, Harness → Session dropdown filter, and `All`/`Active` canvas toggle.
- **In Flight (Open PRs / Next):** Unified `Controls` popover for narrow-sidebar parity, defaulting `--harness auto` to All-Town, `/api/doctor` empty-state readiness chips, editor deep links (`vscode://`, `cursor://`, `windsurf://`), and `✓ Dismiss Alert` for stuck/failed workers.
- **Deliberately Frozen (Out of Active Scope):** `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs` remain isolated in the repo for compatibility but are intentionally frozen to prevent maintenance bloat. No additional sprites or seasonal themes are planned.

See [docs/ROADMAP.md](docs/ROADMAP.md) for full details.

---

## Documentation Index

- [Product Proposal & Case Study](docs/BUSINESS_PLAN.md) — problem framing, competitor comparison, and keep/shrink/freeze decisions
- [System Architecture](docs/ARCHITECTURE.md) — module map, SSE event schema, lifecycle state diagram, and security model
- [Roadmap & Scope](docs/ROADMAP.md) — shipped milestones, next moves, and frozen surfaces
- [Testing & Verification Guide](docs/TESTING.md) — syntax, guardrails, typecheck, property tests, sprite QA, and E2E matrix
- [39-Sprite Cast Roster](docs/CAST_ROSTER.md) · [Sprite Pack Spec](docs/SPRITE_PACK_SPEC.md) · [Contributing](CONTRIBUTING.md)

---

## License & Fan-Art Disclaimer

Code is released under the **MIT License** — see [LICENSE](LICENSE). Built with gratitude on the local-first architecture of [frankshane/pixel-office](https://github.com/frankshane/pixel-office).

> **Non-Commercial Disclaimer:** Kirby Agents is an independent, non-commercial personal portfolio project. Kirby and related character names/likenesses are trademarks and copyrights of Nintendo / HAL Laboratory, Inc. No affiliation or endorsement is implied, and all bundled sprite assets are procedurally generated for educational and personal visualization use.
