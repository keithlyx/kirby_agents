# Dreamland Office — System Architecture & Technical Blueprint

> **Repository:** `keithlyx/kirby_agents`  
> **Runtime:** Node.js 18+ (ESM, zero runtime npm dependencies for core bridge) + Vanilla HTML5 Canvas 2D / CSS / ES Modules + Python 3 (Pillow) offline art pipeline  
> **Security Posture:** Strictly loopback-bound (`127.0.0.1`), read-only session ingestion, XSS-safe DOM rendering

---

## 1. Architecture Overview & Baseline Audit

### Where We Are (Milestone 1 Baseline from Codex Session)
Based on the prior session and upstream `frankshane/pixel-office` analysis:
- **Upstream Baseline (`pixel-office` v0.1.0):** Zero-dep Node ESM bridge (`server.mjs`), JSONL log indexer/tailer (handles 256KB header lines, fork-context `bornAt` filtering, tail-8 UUID deduplication), SSE stream (`snapshot`, `spawn`, `task`, `progress`, `output`, `state`, `session`, `reset`), Canvas 2D stage (`1280×720` logical resolution), 8 desks + 8 rest spots, cloud speech bubbles with two-pass silhouette fill, MCP stdio server (`mcp.mjs`), macOS `install.sh`.
- **Milestone 1 Additions (`dreamland-office`):**
  - Windows loopback bridge adaptation (ports `8792` demo / `8793` live alongside original `8791`).
  - 8 original worker sprites + 1 star coordinator (`public/assets/cast/1..9.png`).
  - 16-agent synthetic demo mode.
  - Synchronized `#agent-roster` panel wired to `#drawer` so all 16+ agents (including deskless agents) are reachable at desktop (`1440×930`) and narrow sidebar (`460×900`) viewports.
  - Automated Chrome CDP verifier (`verify-dreamland.mjs`).

### Architectural Gaps to Close in v1.0
1. **Cast Scalability:** Expand from 8 sprites (reused for 9–16) to **16 distinct silhouette characters + deterministic palette-shifted variants for 17+**, generated reproducibly via a Python procedural art pipeline.
2. **State Resilience & Timeout Watchdog:** Upstream leaves killed/abandoned subagents stuck in `working` forever. Add `stalled` detection + graceful recovery.
3. **Adapter Abstraction:** Decouple Codex JSONL parsing from the HTTP/SSE bridge so synthetic demos (`--demo-count 1|8|16|24`), `--replay`, and future harnesses (MCP push, Claude Code, Antigravity) share one canonical event bus.
4. **Multi-Session & Replay UI:** Expose root-session switching and replay playback controls directly in the web UI (not just CLI flags).
5. **Cross-Platform Packaging & CI:** Replace ad-hoc PowerShell scripts with clean `install.ps1` (Windows), `install.sh` (macOS/Linux), `package.json` scripts, unit tests, visual E2E suite, and GitHub Actions CI.

---

## 2. System Context & Component Architecture

```mermaid
flowchart LR
    subgraph Sources["Event Sources (Read-Only)"]
        CodexLogs["Codex JSONL Sessions (~/.codex/sessions)"]
        ReplayFile["Recorded Session Archive (--replay)"]
        DemoGen["Synthetic Swarm Generator (1 / 8 / 16 / 24)"]
        FutureMCP["Future Adapters (MCP Push / Other Agents)"]
    end

    subgraph Bridge["Local Loopback Bridge (Node.js ESM, 127.0.0.1)"]
        Adapters["Session Adapters Layer"]
        Indexer["Session Tree Indexer & Stall Watchdog"]
        CastEngine["Deterministic Cast Allocator (1-16 + 17+ Palettes)"]
        StateStore["Canonical Session State Store"]
        API["HTTP Static + REST (/api/state, /api/sessions) + SSE (/events)"]
        MCPServer["MCP Stdio Server (server/mcp.mjs)"]
    end

    subgraph Client["Dreamland Office UI (Browser / IDE Sidebar)"]
        SSEClient["SSE Client & Reconnect Manager"]
        Stage["Canvas 2D Dreamland Stage (1280x720)"]
        Roster["Accessible Agent Roster (Search / Filter / Badges)"]
        Drawer["Task & Streaming Output History Drawer"]
        Controls["Session Switcher & Replay Scrubber"]
    end

    CodexLogs --> Adapters
    ReplayFile --> Adapters
    DemoGen --> Adapters
    FutureMCP --> Adapters
    Adapters --> Indexer
    Indexer --> CastEngine
    CastEngine --> StateStore
    StateStore --> API
    API --> SSEClient
    MCPServer -.->|"ensureBridge() & status"| API
    SSEClient --> Stage
    SSEClient --> Roster
    SSEClient --> Drawer
    Controls --> API
```

---

## 3. Agent Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> spawning : spawn event (door entry)
    spawning --> working : arrived at desk or standby zone
    working --> delivering : state=completed
    working --> failed : state=failed
    working --> stalled : no output > stallTimeoutMs
    stalled --> working : new output / progress received
    stalled --> failed : user/watchdog marks failed
    delivering --> celebrating : handoff to Star Coordinator
    celebrating --> rest_walk : celebratory hop complete
    rest_walk --> resting : claimed rest spot (ZZZ)
    resting --> recalled : state=recalled
    failed --> failed_idle : paper toss to bin -> slumped pose
    failed_idle --> recalled : state=recalled
    recalled --> working : returned to workstation
```

### Overflow & Spatial Capacity Rules (> 8 Agents)
- **Desks 1–8:** Occupied dynamically by the earliest active `working` agents.
- **Standby Meadow / Cloud Lounge (Agents 9+):** Active agents beyond 8 desks work from designated Dreamland cushion/cloud workstations around the meadow edge so no two sprites ever overlap on identical coordinates.
- **Dynamic Seat Promotion:** When a desk-holder completes and moves to `resting`, a waiting active worker in the standby zone can smoothly walk to the newly vacated desk (optional toggle, default on).
- **Roster Parity Guarantee:** Every agent—regardless of desk vs. standby vs. resting—appears immediately in `#agent-roster` with its exact character portrait, name, current state pill, and 1-click `#drawer` binding.

---

## 4. Deterministic Cast Allocation Engine (30 Permutations + Extended Overflow)

### Design Goals
- **Deterministic & Sticky:** Reconnecting SSE, recalling an agent, or switching views must never change an agent's assigned character.
- **Characters First (24 Distinct Silhouettes):** Prioritize **24 unique character silhouettes** (Tiers 1–3) before introducing any color variants, ensuring maximum instant recognition even at `28×28`px in a narrow sidebar.
- **Canonical Color Variants (Slots 25–30) & Extended Overflow (31+):** Slots 25–30 complete the **30-permutation guarantee** using iconic multiplayer / Spray Paint palettes (`Sun`, `Ocean`, `Mint`, `Grape`, `Ruby`, `Shadow`), and agents 31+ cycle through 8 additional Spray Paint palettes with explicit numeric pills (`#31`, `#32`, …) so color never carries identity alone.

### Cast Roster Summary (Full Spec in `sprite_roster_and_research.md`)

| Tier | Slots | Count | Roster Highlights (Original Dreamland-Inspired Pixel Art) |
|---|---|---|---|
| **Coordinator** | `00` | 1 | `star-puff` (Rose-pink star mascot at coordinator desk) |
| **Tier 1 (Core Icons)** | `01–08` | 8 | `spear-scout`, `masked-blade`, `hammer-king`, `meadow-helper`, `cape-mystic`, `blob-buddy`, `sky-sprite`, `meadow-hamster` |
| **Tier 2 (All-Stars)** | `09–16` | 8 | `tech-exec`, `jester-trickster`, `bandit-mouse`, `silk-weaver`, `chef-fry`, `cyclops-scout`, `cap-shroom`, `boulder-buddy` |
| **Tier 3 (Extended Cast)** | `17–24` | 8 | `fighter-joe`, `star-hero`, `fox-sprite`, `night-owl`, `ocean-sunfish`, `canvas-painter`, `ruby-fairy`, `frost-buddy` |
| **Tier 4 (Color Variants)** | `25–30` | 6 | `puff-sun` (Keeby Yellow), `puff-ocean` (Sky Blue), `puff-mint` (Emerald), `puff-grape` (Lavender), `puff-ruby` (Cherry Red), `puff-shadow` (Carbon/Shadow) |
| **Extended Overflow** | `31+` | 8-color cycle | `snow`, `orange`, `chocolate`, `chalk`, `citrus`, `sapphire`, `ivory`, `cherry-mint` + `#slot` badge |

### Allocation Algorithm (`server/cast-allocator.mjs`)
```text
Given session S and ordered agent arrivals [a1, a2, ..., ak]:
1. Look up existing assignment in S.castMap.get(agent.id). If found, return it.
2. Find the lowest unused slot index i in [0..29]:
   - Slots 0..23 assign the 24 distinct characters in priority order (Tier 1 -> Tier 2 -> Tier 3).
   - Slots 24..29 assign the 6 primary Star Puff color variants (Tier 4).
3. If all 30 primary permutations are assigned, assign overflow index v = (nextOverflowIndex++),
   mapping to { archetype: "puff-overflow", paletteId: EXTENDED_SPRAY_PALETTES[v % 8], badgeNumber: 31 + v }.
4. Persist assignment in S.castMap and include `character: { slot, tier, archetypeId, displayName, paletteId, portraitUrl, sheetUrl }`
   on every `snapshot` and `spawn` SSE payload.
```
Because the **server** owns `castMap`, every connected browser tab, sidebar preview, and reconnected SSE client renders the **exact same character** for every agent ID.

---

## 5. Procedural Pixel Art Pipeline (`tools/`)

Following upstream Pixel Office's hard-won lesson (*"never rely on messy background-removal cutouts—generate clean pixel grids procedurally with strict geometry contracts"*):

```text
tools/
├── pixel_art.py           # Grid canvas, palette helpers, autoline() 1px dark outline, 4x NEAREST upscale
├── cast_specs.py          # Declarative specs for Coordinator + 24 characters + 14 Spray Paint palettes
├── draw_cast.py           # Generates 9-frame pose sheets + 32x32 portraits into public/assets/cast/
├── draw_dreamland_room.py # Pastel sky window, rolling green hills, star lamps, pink/mint desks, meadow cushions
└── verify_sprites.py      # Automated QA: checks alpha channel, bounding box, non-empty frames, distinctness across all 30 permutations
```

### Sprite Sheet & Pose Contract
Each character exports:
- `public/assets/cast/<archetypeId>/portrait.png` (`32×32` logical → `128×128` crisp pixel portrait for `#agent-roster` and `#drawer`)
- `public/assets/cast/<archetypeId>/sheet.png` (Horizontal strip of **9 canonical poses** at uniform `26×32` logical pixels × `4×` NEAREST = `104×128` per frame):
  1. `idle_front`
  2. `sit_work_a`
  3. `sit_work_b`
  4. `walk_side_a`
  5. `walk_side_b`
  6. `deliver_carry`
  7. `celebrate_hop`
  8. `rest_sleep`
  9. `fail_slump`

Color variants (Slots 25–30 + Extended 31–38) are generated automatically via an indexed-color palette LUT applied to the base Star Puff rig at build time—zero runtime shader cost and 100% cacheable!

---

## 6. Target Repository Structure (`keithlyx/kirby_agents`)

```text
kirby_agents/
├── .github/
│   └── workflows/
│       └── ci.yml                  # Lint, unit tests, sprite integrity, headless E2E (1/8/16/24)
├── .codex-plugin/
│   └── plugin.json                 # Dreamland Office Codex plugin manifest
├── .mcp.json                       # MCP server registration
├── docs/
│   ├── BUSINESS_PLAN.md            # Product proposal, monetization, IP strategy, KPIs
│   ├── ARCHITECTURE.md             # Technical blueprint & ADRs
│   ├── SPRITE_PACK_SPEC.md         # Custom user pack format specification
│   └── TESTING.md                  # QA matrix & visual verification guide
├── scripts/
│   ├── install.ps1                 # Windows installer (plugin + optional startup task + verify)
│   ├── install.sh                  # macOS / Linux installer
│   └── launch_dreamland_mcp        # Cross-platform node-resolving MCP launcher
├── server/
│   ├── server.mjs                  # HTTP + SSE server entrypoint
│   ├── mcp.mjs                     # MCP stdio server (dreamland_office_status / demo)
│   ├── cast-allocator.mjs          # Deterministic 1-16 + overflow cast assignment
│   ├── session-store.mjs           # Canonical multi-session state + stall watchdog
│   └── adapters/
│       ├── codex-jsonl.mjs         # Codex ~/.codex/sessions indexer & live tailer
│       ├── demo-swarm.mjs          # Parameterized 1 / 8 / 16 / 24-agent synthetic demo
│       └── replay.mjs              # Timestamp-merged session replay engine
├── public/
│   ├── index.html
│   ├── css/
│   │   └── dreamland.css           # Pastel Dreamland tokens, responsive desktop & 360px+ sidebar layout
│   ├── js/
│   │   ├── main.js                 # SSE client, session switcher, replay bar, keyboard shortcuts
│   │   ├── sprites.js              # Manifest, Dreamland LAYOUT, sprite-sheet frame slicer
│   │   ├── scene.js                # Offscreen Dreamland backdrop (hills, sky, star lamps, meadow)
│   │   ├── actors.js               # Worker/Coordinator state machines, L-pathfinding, celebratory hops
│   │   ├── bubbles.js              # Two-pass cloud bubbles, wrapping, scrolling, error/stalled mood
│   │   └── roster.js               # Accessible roster list, status filters, live diff updates, drawer
│   └── assets/
│       ├── cast/                   # Coordinator + 16 characters + 6 overflow palette variants
│       └── room/                   # Dreamland tiles, hills window, star lamps, pink/mint desks, props
├── skills/
│   └── dreamland-office/
│       ├── SKILL.md                # Auto-trigger skill for multi-agent sessions
│       └── agents/openai.yaml
├── tools/                          # Python PIL procedural pixel-art generators & sprite QA
├── tests/
│   ├── unit/                       # node --test suites (cast-allocator, codex-jsonl, stall watchdog)
│   ├── e2e/                        # Headless browser verifier (1/8/16/24 agents, desktop + sidebar)
│   └── fixtures/                   # Anonymized JSONL session logs (normal, forked, failed, 24-agent)
├── package.json                    # Scripts: test, test:e2e, art:build, start, demo:16, demo:24, pack
├── LICENSE                         # MIT (crediting frankshane/pixel-office)
└── README.md
```

---

## 7. Security, Performance & Accessibility Standards

### Security
- **Loopback Only:** Bind strictly to `127.0.0.1` (never `0.0.0.0`) unless explicitly overridden with `--host` and a warning banner.
- **Zero XSS in Output Drawer:** All agent names, task prompts, and streaming log lines MUST be inserted via `textContent` (never `innerHTML`), since agent outputs frequently contain raw HTML/JSX snippets.
- **Strict Content-Security-Policy:** `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self';`
- **Read-Only Log Ingestion:** Never modify `~/.codex/sessions/*` files.

### Accessibility (WCAG 2.1 AA)
- **Keyboard Navigation:** Full tab navigation through session switcher, roster rows (`Enter`/`Space` opens drawer, `Escape` closes drawer and restores focus).
- **Non-Color Status Signifiers:** Every status (`working`, `completed`, `failed`, `stalled`, `resting`) uses an icon + explicit text label + accessible contrast (`>= 4.5:1`), never color alone.
- **Reduced Motion Support:** Respect `@media (prefers-reduced-motion: reduce)` by softening bobbing/hop animations while keeping state transitions legible.

### Performance Targets
- **Canvas Render Budget:** `< 4ms` per frame at 24 active agents on 60Hz display (static scene cached on offscreen canvas; sprites preloaded into `ImageBitmap`/offscreen cache).
- **DOM Updates:** Keyed reconciliation in `roster.js` (update only changed status/text nodes, never tear down and recreate the whole list on every SSE `output` tick).
- **Memory Ceiling:** Cap per-agent `history` ring buffer (e.g., last 200 entries / 2400 chars per entry) so multi-hour sessions never leak RAM.

---

## 8. 10x SDLC Quality & Verification Matrix

| Verification Layer | Tooling | Automated Trigger | Pass Criteria |
|---|---|---|---|
| **Static & Syntax** | `node --check` + ESLint / format check | Every commit & PR | 0 syntax/lint errors |
| **Unit Tests** | `node --test` (zero deps) | Every commit & PR | 100% pass on cast allocator, JSONL parser (incl. 256KB header & `bornAt` fork filter), stall watchdog, state transitions |
| **Art Integrity QA** | `python3 tools/verify_sprites.py` | On `tools/` or `assets/` changes | All 23 sprite sheets (1 coordinator + 16 cast + 6 overflow) valid RGBA, exact dimensions, non-empty frames, distinct perceptual hashes for 1–16 |
| **Headless E2E & Layout** | Chrome CDP / Playwright (`tests/e2e/verify.mjs`) | Every PR & release | Verified across **1, 8, 16, and 24-agent** scenarios at **1440×930** (desktop) and **380×900 / 460×900** (sidebar): zero console exceptions, zero horizontal overflow, distinct portraits, drawer open/close/keyboard Escape, state transitions |
| **Live Smoke & Replay** | `--replay tests/fixtures/24-agent.jsonl` | Release candidate | Full lifecycle (spawn → work → deliver → hop → rest → recall / fail / stall) verified via `window.__officeDebug()` assertions |
| **Packaging Check** | Zip + tarball + checksum verification | Release workflow | Clean Windows & macOS archives with zero extraneous temp files |
