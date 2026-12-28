# Dreamland Office — 10x SDLC Execution Plan & Multi-Agent Roadmap

> **Goal:** Resume the Milestone 1 work completed in Codex Desktop, elevate it into a full-lifecycle, production-grade open-source product in `keithlyx/kirby_agents`, and execute using parallel specialized agents with automated visual & functional verification gates.

---

## 1. Environment Bridge & Resumption Strategy

Your Milestone 1 prototype (`C:\Users\keith\Documents\Codex\2026-12-28\how` / `Dreamland-Office.zip`) currently resides on your local Windows machine, while `keithlyx/kirby_agents` only contains an initial `README.md`.

We have **two clean paths to resume** (please confirm your preference before we launch Phase 1):

| Option | How It Works | Pros | Trade-offs |
|---|---|---|---|
| **Option A — Clean-Room Bootstrap + Upgrade (Recommended)** | Import upstream `frankshane/pixel-office` (MIT) directly into `keithlyx/kirby_agents`, commit our Phase 0 docs/CI, and immediately rebuild & upgrade Milestone 1 + Milestone 2 with the full procedural Python art pipeline (all 16 distinct characters + 6 overflow variants), modular server, unit tests, and E2E suite. | Zero manual file upload needed; 100% reproducible procedural art pipeline from day 1; cleaner modular codebase. | Replaces the ad-hoc Milestone 1 PNGs with freshly generated procedural sprites (visually more cohesive across all 16 cast members). |
| **Option B — Preserve Exact Milestone 1 Assets First** | You upload `Dreamland-Office.zip` (or push `work/dreamland-office` to a branch of `keithlyx/kirby_agents`), and we preserve your exact first 8 PNGs as-is while refactoring the architecture around them and generating characters 9–16 + overflow to match their exact pixel style. | Keeps the exact Milestone 1 art you already previewed on port 8792. | Requires you to upload `Dreamland-Office.zip` or push it first. |

---

## 2. Multi-Agent Execution Topology (Mirroring & 10×-ing the Codex Workflow)

Every build phase runs as a **coordinated wave of parallel specialized subagents** with explicit ownership boundaries and zero file-write collisions, followed by an integration & visual-QA pass:

```mermaid
flowchart TD
    Coord["Coordinator (Architecture, Integration, PR & Release Gates)"]
    Coord --> A1["Wave 1: Backend & Adapter Engineer"]
    Coord --> A2["Wave 1: Procedural Pixel-Art Engineer"]
    Coord --> A3["Wave 1: Dreamland Stage & Roster UI Engineer"]
    A1 --> QA["Wave 2: QA, Accessibility & Visual E2E Engineer"]
    A2 --> QA
    A3 --> QA
    QA --> Release["Wave 3: Cross-Platform Packaging, CI/CD & Docs"]
```

---

## 3. Phased Delivery Roadmap

### Phase 0 — SDLC Foundation & Repository Governance (1 PR)
- Commit structured repository documentation into `keithlyx/kirby_agents`:
  - `docs/BUSINESS_PLAN.md` (Business Plan & Product Proposal)
  - `docs/ARCHITECTURE.md` (System Architecture, ADRs, State Machine, Cast Spec)
  - `docs/SPRITE_PACK_SPEC.md` (Custom user pack contract)
  - `docs/TESTING.md` (Automated QA & visual regression protocol)
- Add `package.json`, `.gitignore`, `LICENSE` (MIT with Pixel Office attribution), `CONTRIBUTING.md`, GitHub issue/PR templates, and `.github/workflows/ci.yml`.
- **Gate:** Repo skeleton pushed on feature branch with clean PR structure.

### Phase 1 — Modular Core Engine & Deterministic Cast Allocator (Milestone 1 Hardened)
- **Backend Agent:**
  - Refactor `server.mjs` into clean modules: `cast-allocator.mjs`, `session-store.mjs`, `adapters/codex-jsonl.mjs`, `adapters/demo-swarm.mjs`, `adapters/replay.mjs`.
  - Support `--demo --agents 1|8|16|24|30` and `--port <N>` so users can run side-by-side with upstream Pixel Office (`8791`).
  - Add **Stall Watchdog** (`--stall-minutes`, default 5m) to catch silently killed/hung subagents.
  - Add `/api/sessions` endpoint for multi-session inspection.
- **Unit Test Agent:**
  - Build `node --test` suites + anonymized JSONL fixtures covering: 256KB `session_meta` lines, fork-context `bornAt` filtering, tail-8 UUID collisions, deterministic **1–24 character + 25–30 color variant + 31+ overflow** cast allocation across reconnects, and stall watchdog transitions.
- **Gate:** `npm test` 100% passing; `/api/state` verified for 1, 8, 16, 24, and 30-agent modes.

### Phase 2 — Full 30-Permutation Cast (24 Characters + 6 Color Variants) & Dreamland UI (Milestone 2)
*Three parallel agents running concurrently:*
- **Art Pipeline Agent (`tools/` + `public/assets/`):**
  - Build `pixel_art.py`, `cast_specs.py`, `draw_cast.py`, `draw_dreamland_room.py`, and `verify_sprites.py`.
  - Generate **Star Coordinator + 24 distinct original characters (Tiers 1–3) + 6 primary Spray Paint color variants (Slots 25–30) + 8 extended overflow palettes (Slots 31–38)**, each with full 9-frame pose strips (idle, work A/B, walk A/B, carry, celebratory hop, rest, slumped) and `32×32` crisp portraits.
  - Generate Dreamland room assets (pastel sky & rolling hills windows, star lamps, soft pink/mint desks, meadow standby cushions, lounge area).
- **Frontend Stage & Roster Agent (`public/`):**
  - Upgrade Canvas 2D renderer (`scene.js`, `actors.js`, `bubbles.js`) for sprite-sheet slicing, celebratory delivery hops, standby meadow zones for agents 9–30+, and `stalled` / `failed` bubble moods.
  - Build accessible `#agent-roster` (`roster.js`) with search, status filter pills (`All`, `Working`, `Done`, `Failed`, `Stalled`), keyed DOM diffing, keyboard navigation (`Enter`/`Space`/`Escape`), and XSS-safe `#drawer`.
  - Add responsive layout verified down to `360px` sidebar width + `@media (prefers-reduced-motion: reduce)`.
- **Integration & Visual E2E Agent (`tests/e2e/`):**
  - Upgrade `verify-dreamland.mjs` into a full automated browser matrix testing **1, 8, 16, and 30-agent** scenarios at desktop (`1440×930`) and narrow sidebar (`380×900` & `460×900`).
  - Assert: **30 distinct portraits across slots 1–30** (24 unique characters + 6 color variants), zero horizontal overflow, zero runtime exceptions, drawer accuracy for off-desk agents (e.g. agent #30), keyboard a11y, and capture visual verification screenshots.
- **Gate:** All unit tests + sprite QA + 1/8/16/30 E2E visual verification screenshots inspected and passing.

### Phase 3 — Multi-Session War Room, Replay UI & Cross-Platform Installers (Milestone 3 / v1.0)
- **In-Browser Session Switcher & Replay Scrubber:** Switch between active/recent root sessions without restarting the server; play/pause/scrub recorded JSONL sessions (`1×`, `5×`, `20×`, `60×`).
- **Custom Sprite Pack Loader:** Load optional user-provided packs from `~/.dreamland-office/packs/<name>/` with runtime schema validation and graceful fallback.
- **Cross-Platform Packaging:**
  - Windows `scripts/install.ps1` (idempotent local bridge setup, optional startup task, Codex plugin/MCP registration).
  - macOS/Linux `scripts/install.sh` + updated `.codex-plugin/plugin.json`, `.mcp.json`, and `skills/dreamland-office/SKILL.md`.
  - Release packaging script (`npm run pack`) generating clean zip + checksums.
- **Gate:** GitHub Actions CI green on Linux + Windows runners; clean v1.0 release candidate PR ready to merge.

### Phase 4 — Launch & Growth Kit (Post-v1.0)
- 1-click **Snapshot / Replay Export** with optional privacy redaction toggle for sharing multi-agent demos.
- Interactive standalone HTML showcase artifact so anyone can preview all 30 permutations and the animated stage immediately.
- Adapter roadmap for additional harnesses (Claude Code, OpenCode, generic MCP event push).

---

## 4. Definition of Done (Every Milestone PR)

- [ ] Feature branch pushed to `keithlyx/kirby_agents` with concise, scoped PR description.
- [ ] Zero runtime dependencies added to the core Node bridge (keeps startup < 100ms and offline-safe).
- [ ] All unit tests (`npm test`) and sprite QA (`verify_sprites.py`) pass across all 30+ permutations.
- [ ] Headless browser E2E matrix (`1`, `8`, `16`, `30` agents × desktop + sidebar) passes with 0 console errors.
- [ ] Visual screenshots reviewed by the Coordinator before marking the milestone complete.
- [ ] Documentation (`README.md`, `docs/`) updated in lockstep with code changes.

---

## 5. Decisions Needed to Kick Off Phase 0 & Phase 1

1. **Resumption Option:** Proceed with **Option A** (clean-room bootstrap from upstream MIT Pixel Office + full 30-permutation procedural pipeline right away) or **Option B** (upload/push `Dreamland-Office.zip` to preserve the exact Milestone 1 PNGs first)?
2. **Scope of First Execution Sprint:** Run **Phases 0 → 2 end-to-end** (docs + CI + modular bridge + full 30-permutation cast + Dreamland UI + automated 1/8/16/30 E2E verification + PR to `keithlyx/kirby_agents`), or pause after Phase 0/1 for review?
3. **Sprite Roster Approval:** Confirm the **24 distinct characters + 6 canonical color variants (30 permutations)** lineup in `sprite_roster_and_research.md` (or let me know any character swaps you want before we generate the art!).
