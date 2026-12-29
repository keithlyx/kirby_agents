# Kirby Agents — Product Proposal & Vision

> **Repository:** `keithlyx/kirby_agents` (Private Personal Repository)  
> **Lineage:** Built on the local-first architecture of [Pixel Office](https://github.com/frankshane/pixel-office) (MIT)  
> **Document Version:** 2.0 (Private Canonical Kirby Edition)

---

## 1. Executive Summary

Modern AI coding workflows have shifted from single-chat turn-taking to **parallel multi-agent orchestration** (8 to 30+ concurrent subagents inspecting files, writing patches, running tests, and reporting back). While agent throughput has increased 10×, **human situational awareness** has not kept pace: developers monitor parallel swarms through fragmented terminal logs, collapsed accordions, and opaque spinners.

**Kirby Agents** turns opaque multi-agent execution into a **glanceable, cheerful, real-time Waddle Dee Town / Green Greens pixel-art world**. Building on the lightweight local-first architecture of Pixel Office and expanding far beyond its 8-worker macOS prototype, Kirby Agents delivers:

1. **Instant Identity at Scale (39 Canonical Kirby Sprites):** **Kirby** welcoming deliverables at **Kirby's Warp Star Pavilion**, **24 distinct canonical Kirby characters** first (`Bandana Waddle Dee`, `Meta Knight`, `King Dedede`, `Waddle Dee`, `Magolor`, `Gooey`, `Elfilin`, `Rick`, `Susie`, `Marx`, `Daroach`, `Taranza`, `Chef Kawasaki`, `Waddle Doo`, `Cappy`, `Rocky`, `Knuckle Joe`, `Starman`, `Scarfy`, `Coo`, `Kine`, `Adeleine`, `Ribbon`, `Chilly`), followed by **6 primary Kirby color variants** (`Keeby (Yellow Kirby)` through `Shadow Kirby`) and **8 extended Spray Paint Kirby overflow palettes** for 31+ mega-swarms.
2. **Outdoor Waddle Dee Town / Green Greens Staging:** 8 wooden **Craft Stalls** in **Waddle Dee Town Plaza**, 22 sunlit **Star Meadow Pads**, and 16 cozy **Waddle Dee Café** rest spots—replacing drab corporate layouts with a breezy outdoor Dream Land adventure town.
3. **Zero-Blind-Spot Operations:** A synchronized **Waddle Dee Town Stage + Accessible Roster + Live Output Drawer** so all 16–50+ agents remain inspectable, searchable, and actionable even inside a narrow IDE sidebar.
4. **True Cross-Platform Reach:** Native Windows, macOS, and Linux support using Node.js 18+ (zero runtime dependencies), starting with Codex Desktop/CLI sessions and architected via pluggable adapters for future multi-agent harnesses.

---

## 2. Problem Statement & Solution Mapping

| Pain Point | What Developers Experience Today | Kirby Agents Solution |
|---|---|---|
| **Log Fatigue** | 16–30 parallel agents produce thousands of lines of interleaved JSONL/stdout; failures go unnoticed until the whole run stalls. | Spatial state visualization across Waddle Dee Town Plaza (crafting, delivering to Kirby's Warp Star Pavilion, napping at Waddle Dee Café, failed, stalled) with color-coded roster pills and instant drill-down drawers. |
| **Identity Collapse** | Every subagent looks identical in UI lists or shares a single generic sprite. | **24 canonical Kirby characters first**, then **6 primary Kirby color variants** (30 permutations + 8 Spray Paint Kirby overflows), bound persistently to each agent ID across reconnects and recalls. |
| **Sidebar Overflow** | Small layouts hide agents 9–30 off-screen or overlap resting agents. | Hybrid Waddle Dee Town Canvas + Compact Roster Panel where every Craft Stall and Star Meadow Pad agent has a crisp portrait, status badge, and 1-click task/history drawer. |
| **Platform Lock-In** | Community plugins like upstream Pixel Office rely on macOS `launchd` and macOS-only Codex sidebar paths. | Cross-platform loopback bridge + Windows PowerShell (`install.ps1`) / macOS & Linux (`install.sh`) launchers + Codex plugin & MCP tools (`kirby_agents_status`, `kirby_agents_demo`). |
| **Emotional Friction** | Watching silent progress bars during 10-minute agent runs feels sterile and anxiety-inducing. | Celebratory hops at Kirby's Warp Star Pavilion, sunny Green Greens scenery, Waddle Dee Café naps, and expressive stall/failure cues make long runs genuinely enjoyable to supervise. |

---

## 3. Private Repository & Canonical Naming Decision

> [!IMPORTANT]
> **Private Repository Policy (`keithlyx/kirby_agents`)**  
> The repository owner decided to keep `keithlyx/kirby_agents` **private** for personal and local developer use. Because it is not distributed publicly on open marketplaces, the project uses **authentic canonical Kirby character names and slugs** across all 39 procedurally generated sprites, while still preserving the local custom sprite pack loader (`~/.kirby-agents/packs/<pack-name>/`) for personal theme experiments.  
> If a future public open-source fork is ever spun out, clean-room aliases and original names can be substituted cleanly at the `cast-allocator.mjs` / `cast_specs.py` boundary.

---

## 4. Target User Journeys

### Journey A — Parallel Swarm Supervision (Primary)
- **Context:** Runs 8–30 concurrent agents on Windows or macOS inside Codex Desktop to ship features end-to-end.
- **Need:** Keep **Kirby Agents** open in a narrow sidebar (380–460px) or second monitor without touching active agent sessions; immediately spot which Kirby character finished, failed, or stalled; click to inspect its exact task and output log.
- **Success Signal:** Immediately identifies stalled or failed subagents faster than reading raw terminal logs.

### Journey B — Post-Run Audit & Replay
- **Context:** Runs batch refactors or overnight multi-agent jobs and reviews what happened the next morning.
- **Need:** **Session Replay Mode** (`--replay`) with play/pause/speed controls and multi-session switching to audit which subagent took longest, which failed and got recalled, and what each produced.

### Journey C — Demo & Stress Testing
- **Context:** Verifies UI layout, sprite uniqueness, and frame budgets across 1, 8, 16, and 30+ simultaneous agents.
- **Need:** Deterministic `--demo --agents <N>` Waddle Dee Town swarms and headless Chrome CDP visual verification (`npm run test:e2e`).

---

## 5. Feature Comparison

| Capability | OpenAI Built-in Pets | Upstream Pixel Office | **Kirby Agents (v1.0)** |
|---|---|---|---|
| Visualizes multiple subagents | Single companion only | Up to 8 slots clearly | **30 permutations (24 Kirby characters + 6 Kirby color variants) + 8 Spray Paint overflows** |
| World & Theme | Minimal sprite | Enclosed office floorplan | **Outdoor Waddle Dee Town Plaza / Green Greens (Craft Stalls, Star Meadow Pads, Waddle Dee Café, Warp Star Pavilion)** |
| Accessible roster + full drawer | No | Canvas click only | **Synced Roster + Search/Filter + Live XSS-Safe Drawer** |
| Windows first-class support | Yes | macOS-only installer | **Windows + macOS + Linux native** |
| Stuck / stalled agent detection | No | None (stays "working" forever) | **Configurable inactivity watchdog + amber alert badge + auto-recovery** |
| Multi-session switching & Replay UI | No | Latest root session only; CLI replay only | **Session switcher + in-browser replay controls** |
| Extensible beyond Codex | Codex only | Codex JSONL only | **Pluggable Event Adapter (Codex, Demo, Replay, future MCP push)** |
| Custom Sprite Packs | No | Hardcoded art | **Procedural Python pipeline + `~/.kirby-agents/packs/` loader** |

---

## 6. Success Metrics & Reliability Targets

| Stage | Verification Gate | Target |
|---|---|---|
| **Unit & Integration** | `npm run check` + `npm test` | 100% pass across cast allocator, session store, stall watchdog, Codex JSONL parser, replay, and REST/SSE endpoints |
| **Art Integrity** | `npm run art:verify` | All 39 sprites valid RGBA, exact `128×128` portraits & `936×128` 9-frame strips, 30 unique primary silhouettes/palettes |
| **Visual E2E Matrix** | `npm run test:e2e` | 100% pass across 1, 8, 16, 30-agent scenarios × desktop (`1440×930`) and narrow sidebar (`380×900` / `460×900`), 0 console errors, 0 horizontal overflow |
| **Runtime Efficiency** | Local loopback bridge | Startup < 100ms, < 60MB RSS memory, < 4ms/frame Canvas 2D draw budget at 30 agents |

---

## 7. Risk Register & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Codex JSONL Log Schema Drift** | High | Medium | Isolate all log parsing behind `server/adapters/codex-jsonl.mjs` with fixture-based regression tests covering 256KB headers, encrypted spawn hints, and `bornAt` fork filtering. |
| **Codex Sidebar Self-Registration Breaks** | Medium | Low | Keep sidebar registration best-effort (`try/catch`), expose stable `http://127.0.0.1:<port>/` URL, and ship MCP tool `kirby_agents_status` as primary launcher. |
| **Canvas / DOM Jank at 30–50+ Agents** | Medium | Medium | Offscreen Waddle Dee Town backdrop caching, 450ms server-side output throttling, keyed DOM reconciliation in `roster.js`. |
| **Unfinished / Killed Subagents Stay "Working"** | High (known upstream bug) | Medium | Configurable inactivity stall watchdog (`--stall-minutes`, default 5m) surfacing amber **Stalled** badges with automatic recovery on fresh output. |
