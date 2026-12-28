# Kirby Agents — 10x SDLC Execution Plan & Multi-Agent Roadmap

> **Goal:** Build and maintain **Kirby Agents** (`keithlyx/kirby_agents`, private repo) as a rock-solid, cross-platform Waddle Dee Town / Green Greens visualizer for 30+ parallel Codex/AI subagents using coordinated specialized agents and automated 4-layer verification gates.

---

## 1. Multi-Agent Execution Topology

Every major build wave runs as a **coordinated set of parallel specialized subagents** with explicit directory ownership boundaries and zero file-write collisions, followed by an integration & visual-QA pass:

```mermaid
flowchart TD
    Coord["Coordinator (Architecture, Integration, Verification & Release Gates)"]
    Coord --> A1["Backend, Plugin, Docs & Test Engineer (server/, tests/, scripts/, skills/, docs/)"]
    Coord --> A2["Procedural Pixel-Art Engineer (tools/, public/assets/)"]
    Coord --> A3["Waddle Dee Town Stage & Roster UI Engineer (public/index.html, css/, js/)"]
    A1 --> QA["Integration & Visual E2E Verification (npm test, art:verify, test:e2e)"]
    A2 --> QA
    A3 --> QA
```

---

## 2. Phased Delivery Roadmap

### Phase 0 — SDLC Foundation & Repository Governance (Complete)
- Structured repository documentation (`docs/BUSINESS_PLAN.md`, `docs/ARCHITECTURE.md`, `docs/CAST_ROSTER.md`, `docs/ROADMAP.md`, `docs/SPRITE_PACK_SPEC.md`, `docs/TESTING.md`).
- Zero-dependency `package.json`, `.gitignore`, `LICENSE` (MIT with Pixel Office attribution), `CONTRIBUTING.md`, and CI workflow.

### Phase 1 — Modular Core Engine & Canonical 39-Sprite Cast Allocator (Complete)
- **Backend (`server/`):**
  - Clean modular architecture: `cast-allocator.mjs`, `pack-loader.mjs`, `session-store.mjs`, `adapters/codex-jsonl.mjs`, `adapters/demo-swarm.mjs`, `adapters/replay.mjs`, `server.mjs`, `mcp.mjs`.
  - Canonical 39-sprite Kirby cast (`kirby` Coordinator + 24 distinct Kirby characters + 6 primary Kirby color variants + 8 Spray Paint Kirby overflow palettes).
  - Supports `--demo --agents 1|8|16|24|30+`, `--replay`, `--pack`, `--stall-minutes`, and `--port <N>` (default `8793`, keeping `8791` free for upstream Pixel Office).
  - Multi-session discovery & switching (`/api/sessions`, `/api/sessions/select`) and replay controls (`/api/replay`).
- **Unit Tests (`tests/unit/`):**
  - `node --test` suites + anonymized JSONL fixtures covering 256KB `session_meta` headers, `bornAt` fork filtering, encrypted `gAAAA...` spawn hint fallback, sticky 39-sprite cast allocation, `~/.kirby-agents/packs/` validation, stall watchdog transitions, and HTTP/SSE contracts.

### Phase 2 — Waddle Dee Town / Green Greens Art & Responsive Plaza UI (In Progress / Wave 2)
- **Procedural Art Pipeline (`tools/` + `public/assets/`):**
  - `pixel_art.py`, `cast_specs.py`, `draw_cast.py`, `draw_town_scene.py`, `verify_sprites.py`.
  - All 39 canonical Kirby sprites with 9-frame pose strips (`936×128`) and crisp portraits (`128×128`).
  - Outdoor **Waddle Dee Town Plaza / Green Greens** art: sunlit rolling hills, cobblestone paths, 8 wooden **Craft Stalls**, **Star Meadow Pads**, **Waddle Dee Café**, and **Kirby's Warp Star Pavilion**.
- **Frontend Plaza & Roster UI (`public/`):**
  - Canvas 2D renderer for Waddle Dee Town Plaza with celebratory Warp Star Pavilion hops, Craft Stall promotion, Star Meadow Pads for agents 9–30+, Waddle Dee Café ZZZ rest spots, and `stalled` / `failed` cloud bubble moods.
  - Accessible `#agent-roster` with search, status filter pills (`All`, `Working`, `Done`, `Failed`, `Stalled`), keyed DOM diffing, keyboard navigation (`Enter`/`Space`/`Escape`), and XSS-safe `#drawer`.
  - Verified responsive layout down to `360px` sidebar width + `@media (prefers-reduced-motion: reduce)`.
- **Headless Visual E2E (`tests/e2e/verify-kirby-agents.mjs`):**
  - Automated Chrome CDP matrix across **1, 8, 16, and 30-agent** scenarios at desktop (`1440×930`) and narrow sidebar (`380×900` & `460×900`), outputting `kirby-agents-16-desktop.png`, `kirby-agents-30-desktop.png`, `kirby-agents-30-sidebar.png`, and `kirby-agents-30-drawer.png`.

### Phase 3 — Cross-Platform Packaging, Plugin & Replay Polish (Complete)
- Windows `scripts/install.ps1` and macOS/Linux `scripts/install.sh` launchers with `KIRBY_AGENTS_PORT` and health checks.
- Codex plugin manifest (`.codex-plugin/plugin.json`), `.mcp.json` (`kirby-agents`), MCP tools (`kirby_agents_status`, `kirby_agents_demo`), and `skills/kirby-agents/SKILL.md`.
- Release packaging (`npm run pack`) generating `dist/kirby-agents-v1.0.0.tar.gz` + SHA-256 checksum.

### Phase 4 — Future Enhancements (Post-v1.0)
- 1-click **Snapshot / Replay Export** with optional privacy redaction toggle.
- Additional outdoor Dream Land seasonal themes (Starlight Meadow night mode, Shiver Star snow mode, Halberd deck).
- Pluggable adapters for additional multi-agent harnesses (Claude Code, OpenCode, generic MCP event push).

---

## 3. Definition of Done (Every Milestone PR)

- [ ] Zero runtime dependencies added to the core Node bridge (keeps startup < 100ms and offline-safe).
- [ ] `npm run check` passes across all JS/MJS files.
- [ ] `npm test` passes across all unit tests (cast allocator, session store, Codex JSONL adapter).
- [ ] `npm run art:verify` passes across all 39 canonical Kirby sprites.
- [ ] `npm run test:e2e` passes across 1, 8, 16, and 30-agent scenarios (desktop + sidebar) with 0 console errors and inspected screenshots.
- [ ] Documentation (`README.md`, `docs/`) stays 1:1 with code changes.
