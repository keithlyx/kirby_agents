# Kirby Agents — System Architecture & Technical Blueprint

> **Repository:** `keithlyx/kirby_agents` (Private)  
> **Runtime:** Node.js 18+ (ESM, zero runtime npm dependencies for core bridge) + Vanilla HTML5 Canvas 2D / CSS / ES Modules + Python 3 (Pillow) offline art pipeline  
> **Setting:** Outdoor **Waddle Dee Town Plaza / Green Greens** (Craft Stalls, Star Meadow Pads, Waddle Dee Café, Kirby's Warp Star Pavilion)  
> **Security Posture:** Strictly loopback-bound (`127.0.0.1`), read-only session ingestion, XSS-safe DOM rendering

---

## 1. Architecture Overview & Lineage

### Lineage
- **Upstream Baseline ([frankshane/pixel-office](https://github.com/frankshane/pixel-office), MIT):** Zero-dep Node ESM bridge (`server.mjs`), JSONL log indexer/tailer (handles 256KB header lines, fork-context `bornAt` filtering, tail-8 UUID deduplication), SSE stream (`snapshot`, `spawn`, `task`, `progress`, `output`, `state`, `session`, `reset`), Canvas 2D stage (`1280×720` logical resolution), cloud speech bubbles with two-pass silhouette fill, MCP stdio server (`mcp.mjs`), macOS installer.
- **Kirby Agents v1.0 Architecture:**
  - **39 Canonical Kirby Sprites:** Kirby Coordinator (`00`) + 24 distinct Kirby characters (`01–24`) + 6 primary Kirby color variants (`25–30`) + 8 Spray Paint Kirby overflows (`31–38`), generated reproducibly via Python Pillow (`tools/`).
  - **Outdoor Waddle Dee Town / Green Greens World:** Replaces enclosed indoor floorplans with sunlit Green Greens hills, cobblestone **Waddle Dee Town Plaza**, 8 wooden **Craft Stalls**, 22 **Star Meadow Pads**, 16 cozy **Waddle Dee Café** rest spots, and **Kirby's Warp Star Pavilion**.
  - **Modular Server & Pluggable Adapters:** Decoupled `session-store.mjs`, `cast-allocator.mjs`, `pack-loader.mjs`, `adapters/codex-jsonl.mjs`, `adapters/demo-swarm.mjs`, and `adapters/replay.mjs`.
  - **Stall Watchdog & Multi-Session Controls:** Configurable inactivity detection (`stalled` -> automatic recovery on new output), live root-session switching (`/api/sessions`, `/api/sessions/select`), and interactive replay controls (`/api/replay`).
  - **Cross-Platform Delivery:** Windows PowerShell (`install.ps1`), macOS/Linux (`install.sh`), Codex plugin (`.codex-plugin/plugin.json`), MCP stdio server (`kirby_agents_status`, `kirby_agents_demo`), unit tests (`npm test`), and Chrome CDP E2E matrix (`npm run test:e2e`).

---

## 2. System Context & Component Architecture

```mermaid
flowchart LR
    subgraph Sources["Event Sources (Read-Only + Instant Hooks)"]
        CodexLogs["Codex / Claude Code / Antigravity / OpenCode / Gemini CLI"]
        HookRelay["Lifecycle Hook Relay (hooks/kirby-hook.mjs)"]
        ReplayFile["Recorded Session Archive (--replay)"]
        DemoGen["Waddle Dee Town Demo Swarm (1 / 8 / 16 / 30+)"]
    end

    subgraph Bridge["Local Loopback Bridge (Node.js ESM, 127.0.0.1)"]
        Adapters["Multi-Harness Adapters + All-Town Proxy"]
        HookIngest["Hook Ingest & Pre-Edit Lock Guard (server/hook-ingest.mjs)"]
        CastEngine["Deterministic Cast Allocator (39 Canonical Kirby Sprites)"]
        StateStore["Canonical Session State Store (--redact + Stall Watchdog)"]
        API["HTTP Static + REST (/api/state, /api/health, /api/events, /api/collisions/check) + SSE (/events)"]
        Notifier["Webhook Notifier (Discord / Slack / Telegram)"]
        MCPServer["MCP Stdio + MCP App UI (server/mcp.mjs, ui://kirby-agents/plaza.html)"]
    end

    subgraph Client["Kirby Agents UI (Browser / IDE / OpenCode / MCP App)"]
        SSEClient["SSE Client & Desktop Notifications"]
        Stage["Canvas 2D Waddle Dee Town Plaza (1280x720, ?kiosk=1)"]
        Roster["Accessible Agent Roster (Approval / Collision / HP Bars)"]
        Drawer["Task, Clickable Files & Output History Drawer"]
        Controls["Session Switcher (incl. All-Town) & Replay Controls"]
    end

    CodexLogs --> Adapters
    HookRelay -->|"POST /api/events"| API
    ReplayFile --> Adapters
    DemoGen --> Adapters
    Adapters --> CastEngine
    API --> HookIngest
    HookIngest --> StateStore
    CastEngine --> StateStore
    StateStore --> API
    StateStore --> Notifier
    API --> SSEClient
    MCPServer -.->|"ensureBridge() & ui://plaza.html"| API
    SSEClient --> Stage
    SSEClient --> Roster
    SSEClient --> Drawer
    Controls --> API
```

---

## 3. Agent Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> spawning : spawn event (plaza path entry)
    spawning --> working : arrived at Craft Stall or Star Meadow Pad
    working --> delivering : state=completed
    working --> failed : state=failed
    working --> stalled : no output > stallTimeoutMs
    stalled --> working : new output / progress received
    stalled --> failed : watchdog or turn abort marks failed
    delivering --> celebrating : star scroll handoff at Kirby's Warp Star Pavilion
    celebrating --> rest_walk : celebratory hop complete
    rest_walk --> resting : claimed Waddle Dee Café rest spot (ZZZ)
    resting --> recalled : state=recalled
    failed --> failed_back : star barrel paper toss complete
    failed_back --> failed_idle : returned to Craft Stall or Star Meadow Pad (slumped)
    failed_back --> recalled : state=recalled
    failed_idle --> recalled : state=recalled
    recalled --> working : returned to Craft Stall or Star Meadow Pad
```

### Spatial Capacity & Promotion Rules (> 8 Agents)
- **Craft Stalls 1–8:** Occupied dynamically by the earliest active `working` agents in Waddle Dee Town Plaza.
- **Star Meadow Pads (Agents 9–30+):** Active agents beyond 8 Craft Stalls work from sunlit Green Greens Star Meadow Pads so no two sprites ever overlap on identical coordinates.
- **Dynamic Craft Stall Promotion:** When a Craft Stall holder finishes and strolls to **Waddle Dee Café** to rest, a waiting active worker from a Star Meadow Pad smoothly walks into the open Craft Stall.
- **Roster Parity Guarantee:** Every agent—whether at a Craft Stall, Star Meadow Pad, or Waddle Dee Café—appears immediately in `#agent-roster` with its canonical Kirby portrait, character name, status pill, and 1-click `#drawer` binding.

---

## 4. Deterministic Cast Allocation Engine (39 Canonical Kirby Sprites)

### Design Goals
- **Deterministic & Sticky:** Reconnecting SSE, recalling an agent, or switching views never changes an agent's assigned character.
- **Characters First (24 Distinct Silhouettes):** Prioritize **24 distinct Kirby characters** (Tiers 1–3) before introducing any color variants, ensuring instant recognition even at `28×28`px in a narrow sidebar.
- **Canonical Kirby Color Variants (Slots 25–30) & Spray Paint Overflow (31+):** Slots 25–30 complete the **30-permutation guarantee** (`Keeby (Yellow Kirby)`, `Ocean Blue Kirby`, `Emerald Mint Kirby`, `Grape Lavender Kirby`, `Cherry Red Kirby`, `Shadow Kirby`), and agents 31+ cycle through 8 additional Spray Paint Kirbys (`Snow Kirby`, `Orange Kirby`, `Chocolate Kirby`, `Chalk Kirby`, `Citrus Kirby`, `Sapphire Kirby`, `Ivory Kirby`, `Cherry-Mint Kirby`) with explicit numeric badges (`#31`, `#32`, …).

### Cast Roster Summary (Full Spec in `docs/CAST_ROSTER.md`)

| Tier | Slots | Count | Canonical Kirby Roster |
|---|---|---|---|
| **Coordinator** | `00` | 1 | `kirby` (**Kirby** at Kirby's Warp Star Pavilion) |
| **Tier 1 (Core Icons)** | `01–08` | 8 | `bandana-waddle-dee`, `meta-knight`, `king-dedede`, `waddle-dee`, `magolor`, `gooey`, `elfilin`, `rick` |
| **Tier 2 (All-Stars)** | `09–16` | 8 | `susie`, `marx`, `daroach`, `taranza`, `chef-kawasaki`, `waddle-doo`, `cappy`, `rocky` |
| **Tier 3 (Extended Cast)** | `17–24` | 8 | `knuckle-joe`, `starman`, `scarfy`, `coo`, `kine`, `adeleine`, `ribbon`, `chilly` |
| **Tier 4 (Kirby Variants)** | `25–30` | 6 | `kirby-keeby`, `kirby-ocean`, `kirby-emerald`, `kirby-grape`, `kirby-cherry`, `kirby-shadow` |
| **Extended Overflow** | `31–38+` | 8-color cycle | `kirby-snow`, `kirby-orange`, `kirby-chocolate`, `kirby-chalk`, `kirby-citrus`, `kirby-sapphire`, `kirby-ivory`, `kirby-berry` + `#slot` badge |

### Allocation Algorithm (`server/cast-allocator.mjs`)
```text
Given session S and ordered agent arrivals [a1, a2, ..., ak]:
1. Look up existing assignment in assignments.get(agentId). If found, return it.
2. Assign slot = nextSlot++:
   - Slots 1..24 map to the 24 distinct Kirby characters (Tiers 1 -> 2 -> 3).
   - Slots 25..30 map to the 6 primary Kirby color variants (Tier 4).
   - Slots 31+ map to EXTENDED_OVERFLOW_CAST[(slot - 31) % 8] (Tier 5) with badge "#31", "#32", ...
3. Apply any validated overrides from ~/.kirby-agents/packs/<name>/pack.json.
4. Persist assignment and include `character: { slot, tier, id, displayName, paletteId, badge, portraitUrl, sheetUrl }`
   on every `snapshot` and `spawn` SSE payload.
```
Because the **server** owns the assignment map, every connected browser tab, sidebar preview, and reconnected SSE client renders the **exact same Kirby character** for every agent ID.

---

## 5. Procedural Pixel Art Pipeline (`tools/`)

```text
tools/
├── pixel_art.py        # Grid canvas, palette helpers, autoline() 1px dark outline, 4x NEAREST upscale
├── cast_specs.py       # Declarative specs for Kirby + 24 characters + 14 Kirby Spray Paint palettes
├── draw_cast.py        # Generates 9-frame pose sheets + 32x32 portraits into public/assets/cast/
├── draw_town_scene.py  # Waddle Dee Town Plaza, Green Greens hills, Craft Stalls, Star Meadow Pads, Waddle Dee Café, Warp Star Pavilion
└── verify_sprites.py   # Automated QA: checks alpha channel, bounding box, non-empty frames, distinctness across all 30 permutations
```

---

## 6. Repository Structure (`keithlyx/kirby_agents`)

```text
kirby_agents/
├── .github/workflows/ci.yml        # Syntax check, unit tests, sprite integrity, headless E2E
├── .codex-plugin/plugin.json       # Kirby Agents Codex plugin manifest
├── .mcp.json                       # MCP server registration ("kirby-agents")
├── docs/
│   ├── BUSINESS_PLAN.md            # Product proposal & roadmap notes
│   ├── ARCHITECTURE.md             # Technical blueprint
│   ├── CAST_ROSTER.md              # Full 39-sprite canonical cast spec
│   ├── ROADMAP.md                  # SDLC execution roadmap
│   ├── SPRITE_PACK_SPEC.md         # Local custom sprite pack spec (~/.kirby-agents/packs/)
│   └── TESTING.md                  # 4-layer verification guide
├── scripts/
│   ├── check-syntax.mjs            # Zero-dep node --check across all JS/MJS files
│   ├── install.ps1                 # Windows launcher & health verifier
│   ├── install.sh                  # macOS / Linux launcher & health verifier
│   └── pack-release.mjs            # Builds dist/kirby-agents-v<version>.tar.gz + SHA-256
├── server/
│   ├── server.mjs                  # HTTP + SSE server entrypoint
│   ├── mcp.mjs                     # MCP stdio server (kirby_agents_status / kirby_agents_demo)
│   ├── cast-allocator.mjs          # Deterministic 30-permutation + 8-overflow Kirby cast engine
│   ├── pack-loader.mjs             # Validated local sprite pack loader (~/.kirby-agents/packs/)
│   ├── session-store.mjs           # Canonical multi-session state + stall watchdog
│   └── adapters/
│       ├── codex-jsonl.mjs         # Codex ~/.codex/sessions indexer & live tailer
│       ├── demo-swarm.mjs          # Parameterized Waddle Dee Town synthetic swarm demo
│       └── replay.mjs              # Timestamp-merged session replay engine
├── public/                         # Waddle Dee Town Canvas 2D stage, CSS tokens, roster & drawer UI, assets
├── skills/kirby-agents/
│   ├── SKILL.md                    # Codex skill instructions
│   └── agents/openai.yaml
├── tools/                          # Python Pillow procedural pixel-art generators & sprite QA
├── tests/
│   ├── unit/                       # node --test suites (cast-allocator, session-store, codex-jsonl)
│   ├── e2e/verify-kirby-agents.mjs # Headless Chrome CDP verifier (1/8/16/30 agents, desktop + sidebar)
│   └── fixtures/                   # Anonymized JSONL session logs
├── package.json                    # kirby-agents scripts & bin entrypoints
├── LICENSE                         # MIT (crediting frankshane/pixel-office)
└── README.md
```

---

## 7. Security, Performance & Accessibility Standards

### Security
- **Loopback Only:** Bind strictly to `127.0.0.1` unless explicitly overridden with `--host` (emits warning).
- **Zero XSS in Output Drawer:** All agent names, task prompts, and streaming log lines are inserted via `textContent` (never `innerHTML`).
- **Strict Content-Security-Policy:** `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self';`
- **Read-Only Log Ingestion:** Never modify `~/.codex/sessions/*` files.
- **Confined Local Pack Resolution:** `/api/pack-asset/...` rejects `..`, symlinks outside the pack dir, and non-PNG files.

### Accessibility (WCAG 2.1 AA)
- **Keyboard Navigation:** Full tab navigation through session switcher, roster rows (`Enter`/`Space` opens drawer, `Escape` closes drawer and restores focus).
- **Non-Color Status Signifiers:** Every status (`working`, `completed`, `failed`, `stalled`, `resting`) uses an icon + explicit text label + accessible contrast (`>= 4.5:1`), never color alone.
- **Reduced Motion Support:** Respect `@media (prefers-reduced-motion: reduce)` by softening bobbing/hop animations while keeping state transitions legible.

### Performance Targets
- **Canvas Render Budget:** `< 4ms` per frame at 30 active agents on 60Hz display (offscreen Waddle Dee Town backdrop cache; preloaded sprite sheets).
- **DOM Updates:** Keyed reconciliation in `roster.js` (update only changed status/text nodes).
- **Memory Ceiling:** Per-agent `history` ring buffer capped at 200 entries / 2400 chars per entry.

---

## 8. 4-Layer Verification Matrix

| Verification Layer | Command | Pass Criteria |
|---|---|---|
| **Static Syntax** | `npm run check` | 0 syntax errors across `server/`, `public/js/`, `scripts/`, `tests/` |
| **Unit Tests** | `npm test` | 100% pass on 39-sprite canonical cast allocator, session store, stall watchdog, Codex JSONL parser, replay, and REST/SSE endpoints |
| **Art Integrity QA** | `npm run art:verify` | All 39 sprite sheets valid RGBA, exact dimensions, non-empty frames, distinct perceptual hashes across slots 01–30 |
| **Headless E2E & Layout** | `npm run test:e2e` | Verified across **1, 8, 16, and 30-agent** scenarios at **1440×930** (desktop) and **380×900 / 460×900** (sidebar) with 0 console errors, 0 horizontal overflow, and fresh `kirby-agents-*.png` screenshots |
