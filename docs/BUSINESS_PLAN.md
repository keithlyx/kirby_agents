# Dreamland Office — Business Plan & Product Proposal

> **Repository:** `keithlyx/kirby_agents`  
> **Lineage:** Evolved from Milestone 1 of Dreamland Office (built on [Pixel Office](https://github.com/frankshane/pixel-office), MIT)  
> **Document Version:** 1.0 (SDLC Phase 0 Baseline)

---

## 1. Executive Summary

Modern AI coding workflows have shifted from single-chat turn-taking to **parallel multi-agent orchestration** (8 to 24+ concurrent subagents inspecting files, writing patches, running tests, and reporting back). While agent throughput has increased 10×, **human situational awareness** has not kept pace: developers monitor parallel swarms through fragmented terminal logs, collapsed accordions, and opaque spinners.

**Dreamland Office** turns opaque multi-agent execution into a **glanceable, charming, real-time visual control room** inspired by the warm, expressive aesthetic of Dream Land. Building on the lightweight local-first architecture of Pixel Office and expanding far beyond its 8-desk macOS prototype, Dreamland Office delivers:

1. **Instant Identity at Scale (30 Permutations + Overflow):** A **24-character cast** with distinct pixel silhouettes followed by **6 canonical color variants** (30 distinct worker permutations + Star Coordinator, plus 8 extended Spray Paint overflow palettes for 31+ swarms), ensuring every worker is recognizable at a glance—even in a narrow IDE/desktop sidebar.
2. **Zero-Blind-Spot Operations:** A synchronized **Stage + Accessible Roster + Live Output Drawer** so all 16–50+ agents remain inspectable, searchable, and actionable without cramming desks onto a tiny canvas.
3. **True Cross-Platform & Multi-Harness Reach:** Native Windows, macOS, and Linux support (fixing the upstream macOS-only limitation), starting with Codex Desktop/CLI sessions and architected via pluggable adapters for MCP-based multi-agent harnesses.

---

## 2. Problem Statement & Market Opportunity

### The Multi-Agent Observability Gap

| Pain Point | What Developers Experience Today | Dreamland Office Solution |
|---|---|---|
| **Log Fatigue** | 16–30 parallel agents produce thousands of lines of interleaved JSONL/stdout; failures go unnoticed until the whole run stalls. | Spatial state visualization (working, delivering, resting, failed, stalled) with color-coded roster pills and instant drill-down drawers. |
| **Identity Collapse** | Every subagent looks identical in UI lists or shares a single generic sprite. | **24 distinct silhouette characters first**, then **6 iconic color variants** (30 permutations + 31+ Spray Paint overflow), bound persistently to each agent ID across reconnects and recalls. |
| **Sidebar Overflow** | 8-desk layouts hide agents 9–30 off-screen or overlap resting agents. | Hybrid Canvas Stage + Compact Roster Panel where every agent has a portrait, status badge, and 1-click task/history drawer. |
| **Platform Lock-In** | Community plugins like upstream Pixel Office rely on macOS `launchd` and macOS-only Codex sidebar paths. | Cross-platform loopback bridge + Windows PowerShell / macOS / Linux installers + zero-install CLI (`npx`). |
| **Emotional Friction** | Watching silent progress bars during 10-minute agent runs feels sterile and anxiety-inducing. | Celebratory delivery hops, cozy Dream Land scenery, and expressive failure/sleep states make long runs genuinely enjoyable to supervise. |

### Market Sizing (Bottom-Up Wedge)
- **Beachhead Segment:** Power users of Codex Desktop/CLI, Claude Code, Cursor, Windsurf, and Antigravity running multi-agent swarms (3+ parallel subagents daily).
- **Adjacent Expansion:** Developer educators, AI streamers/content creators who need legible live visuals for demos, and engineering teams running overnight autonomous coding fleets.

---

## 3. Brand, IP & Legal Compliance Strategy

> [!IMPORTANT]
> **Critical Business Gate — Original IP vs. Fan-Art Risk**  
> Nintendo strictly enforces trademarks and copyrights on Kirby characters and official sprites. Distributing official names or ripped sprites in a public repository, plugin marketplace, or paid tier creates severe DMCA and takedown exposure.

To protect the project while preserving 100% of the visual joy:

1. **Public Core ("Dreamland Office") Uses 100% Original Pixel Art & Original Names:**
   - All bundled sprites are procedurally generated in-repo (`tools/`) with **original pixel geometry**, original character titles (e.g., *Star Puff*, *Spear Scout*, *Masked Blade*, *Cape Mystic*, *Blob Buddy*, *Sky Sprite*, *Hammer King*, *Meadow Hamster*, etc.), and a shared pastel Dream Land–inspired color language.
   - Safe for MIT open-source distribution, GitHub Releases, Codex/MCP marketplaces, and commercial add-ons.
2. **Local Custom Sprite Pack Loader (User-Owned Assets):**
   - Provide a documented JSON + PNG sprite-pack manifest (`~/.dreamland-office/packs/<pack-name>/`) so individual users can locally load custom themes or personal art packs without the project ever hosting or distributing third-party IP.

---

## 4. Target Personas & Core User Journeys

### Persona A: "Keith" — The Parallel Swarm Power Builder (Primary)
- **Context:** Runs 8–24 concurrent agents on Windows/macOS inside Codex Desktop to ship features end-to-end.
- **Need:** Keep the visualizer open in a narrow sidebar (380–460px) or second monitor without touching active agent sessions; immediately spot which of 16+ agents finished, failed, or stalled; click to inspect its exact task and output log.
- **Success Signal:** Keeps Dreamland Office open during >70% of multi-agent sessions and catches at least one stalled/failed agent faster than via raw chat logs.

### Persona B: "Maya" — Engineering Lead / Overnight Run Supervisor
- **Context:** Runs batch refactors or overnight multi-agent jobs and reviews what happened the next morning.
- **Need:** **Session Replay Mode** with timeline scrubbing and multi-session switching to audit which subagent took longest, which failed and got recalled, and what each produced.

### Persona C: "Devon" — DevRel / Technical Creator
- **Context:** Records demos of agent swarms for X, YouTube, and internal talks.
- **Need:** Deterministic 8/16/24-agent demo modes, clean aesthetics, and 1-click **Replay GIF / Snapshot Export** with zero confidential code leaked (redacted mode).

---

## 5. Product Proposal & Competitive Positioning

| Capability | OpenAI Built-in Pets | Upstream Pixel Office | **Dreamland Office (Target v1.0)** |
|---|---|---|---|
| Visualizes multiple subagents | Single companion only | Up to 8 desks clearly | **30 permutations (24 distinct cast + 6 color variants) + 31+ overflow** |
| Accessible roster + full drawer | No | Canvas click only (misses off-desk agents) | **Synced Roster + Search/Filter + Live Drawer** |
| Windows first-class support | Yes | macOS-only installer | **Windows + macOS + Linux native** |
| Stuck / stalled agent detection | No | None (stays "working" forever) | **Configurable inactivity watchdog + alert badge** |
| Multi-session switching & Replay UI | No | Latest root session only; CLI replay only | **Session switcher + in-browser replay scrubber** |
| Extensible beyond Codex | Codex only | Codex JSONL only | **Pluggable Event Adapter (Codex, MCP, Demo, Replay)** |
| Theme / Sprite Pack Ecosystem | Built-in / generated pet | Hardcoded office art | **Procedural art pipeline + Custom Pack API** |

---

## 6. Open-Core Business Model & Monetization Path

Because Dreamland Office runs **100% locally on loopback (`127.0.0.1`)**, infrastructure COGS are effectively **\$0/user**, making an open-core model highly capital-efficient.

### Tier 1: Community Edition (Free, MIT Open Source)
- Full **30-permutation** original Dreamland cast (**24 distinct characters + 6 canonical color variants**) + Star Coordinator + 8 extended Spray Paint overflow palettes (31+).
- Windows, macOS, and Linux local bridge + Codex plugin + MCP launcher.
- Live Roster, Task/Output Drawer, 1/8/16/24/30-agent Demo Modes, and local Replay Mode.
- Local Custom Sprite Pack loader.

### Tier 2: Dreamland Studio / Creator Pack (Optional Paid License — \$12–\$19 one-time or \$4/mo)
- **Curated World Packs:** Additional animated environments (Starlight Meadow, Cloud Citadel, Midnight Bakery, Retro Arcade) with matching furniture and ambient weather.
- **No-Code Sprite Pack Studio:** Browser-based palette editor & frame validator to generate compliant custom casts.
- **Creator Export Kit:** 1-click MP4/GIF session timelapse export with optional **Privacy Blur** (anonymizes task text/filenames for public sharing).

### Tier 3: Team War-Room Adapter (B2B — \$9/seat/mo, Phase 4+ Future Option)
- Opt-in local-to-team telemetry bridge aggregating CI/autonomous agent fleets onto a shared wallboard (pass/fail rates, bottleneck heatmaps, cost/duration per agent role).

---

## 7. Go-To-Market (GTM) & Organic Growth Loops

1. **Built-In Viral Artifact Loop:** Every exported Replay GIF / screenshot carries a subtle, optional `"Visualized with Dreamland Office"` badge—turning developer demos of 16–30 agent swarms on X/GitHub/Discord into organic acquisition.
2. **Ecosystem Distribution:**
   - Publish to GitHub (`keithlyx/kirby_agents`) with crisp animated preview GIFs and 1-command install (`npx` / `install.ps1` / `install.sh`).
   - Package as an installable Codex plugin + MCP server so any Codex user can trigger it conversationally.
   - Submit to awesome-mcp / awesome-codex / developer tool directories and Show HN / Product Hunt once v1.0 hits full 30-permutation parity + Windows/macOS polish.
3. **Community Theme Contributions:** Document the procedural Python sprite pipeline so contributors can submit PRs for new props, emotes, and adapters (Claude Code, OpenCode, Antigravity).

---

## 8. Success Metrics & KPIs

| Stage | North Star / Gate Metric | Target |
|---|---|---|
| **Milestone 2 (v0.5)** | Visual & functional pass rate across 1, 8, 16, 30-agent E2E suites (desktop + 380px sidebar) | 100% pass, 0 console errors, 0 horizontal overflow |
| **v1.0 Public Launch** | Time-to-First-Agent-Rendered from clone/install on Windows & macOS | < 60 seconds |
| **Growth (90 days post-launch)** | GitHub Stars / Weekly Active Local Runs (opt-in or release downloads) | 500+ stars, 200+ weekly downloads |
| **Reliability** | Live session crash-free duration during 30+ agent runs | 99.9% uptime, < 60MB RSS memory |

---

## 9. Risk Register & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Nintendo IP / Trademark Claim** | Medium if careless | High | Strict clean-room original pixel art and original character names in all repo assets; separate local user pack loader for personal customization. |
| **Codex JSONL Log Schema Drift** | High | Medium | Isolate all log parsing behind a versioned `SessionAdapter` interface with fixture-based regression tests covering real + synthetic logs. |
| **Codex Sidebar Self-Registration Breaks** | Medium | Low | Keep sidebar registration best-effort (`try/catch`), expose stable `http://127.0.0.1:<port>/` URL, and ship MCP tool `dreamland_office_status` as primary launcher. |
| **Canvas / DOM Jank at 24–50+ Agents** | Medium | Medium | Offscreen static background caching, 450ms server-side output throttling, virtualized/lightweight roster updates (diff-by-ID instead of full DOM rebuilds). |
| **Unfinished / Killed Subagents Stay "Working"** | High (known upstream bug) | Medium | Add configurable stall/timeout detector (`stalled` state after N minutes of silence) with clear visual indicator and manual dismiss/archive option. |
