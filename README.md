# Kirby Agents (`kirby-agents`)

A cross-platform, live pixel-art **Waddle Dee Town / Green Greens** visualizer for watching **30+ concurrent Codex / AI subagents** adventure, craft, and deliver results in real time.

Evolved from [Pixel Office](https://github.com/frankshane/pixel-office) (MIT) with a full 10× SDLC architecture: zero-dependency local loopback bridge, deterministic **30-permutation canonical Kirby cast** (**Kirby** at Kirby's Warp Star Pavilion + **24 distinct Kirby characters first → 6 primary Kirby color variants** + **8 extended Spray Paint Kirby overflow palettes**), accessible synchronized roster & live task drawer, stall detection, multi-session switching, and automated visual E2E verification.

> **Private Repository Note:** Because `keithlyx/kirby_agents` is maintained as a private personal repository, all 39 bundled procedural sprites use their canonical Kirby character names and slugs directly.

---

## Highlights

- **39 Canonical Kirby Sprites (Coordinator + 30 Primary Permutations + 8 Overflow Palettes):**
  - **Coordinator (`00`):** **Kirby** (`kirby`) welcoming completed deliverables at **Kirby's Warp Star Pavilion**.
  - **Tier 1 (`01–08`):** **Bandana Waddle Dee** (`bandana-waddle-dee`), **Meta Knight** (`meta-knight`), **King Dedede** (`king-dedede`), **Waddle Dee** (`waddle-dee`), **Magolor** (`magolor`), **Gooey** (`gooey`), **Elfilin** (`elfilin`), **Rick** (`rick`).
  - **Tier 2 (`09–16`):** **Susie** (`susie`), **Marx** (`marx`), **Daroach** (`daroach`), **Taranza** (`taranza`), **Chef Kawasaki** (`chef-kawasaki`), **Waddle Doo** (`waddle-doo`), **Cappy** (`cappy`), **Rocky** (`rocky`).
  - **Tier 3 (`17–24`):** **Knuckle Joe** (`knuckle-joe`), **Starman** (`starman`), **Scarfy** (`scarfy`), **Coo** (`coo`), **Kine** (`kine`), **Adeleine** (`adeleine`), **Ribbon** (`ribbon`), **Chilly** (`chilly`).
  - **Tier 4 (`25–30` — Primary Kirby Color Variants):** **Keeby (Yellow Kirby)** (`kirby-keeby`), **Ocean Blue Kirby** (`kirby-ocean`), **Emerald Mint Kirby** (`kirby-emerald`), **Grape Lavender Kirby** (`kirby-grape`), **Cherry Red Kirby** (`kirby-cherry`), **Shadow Kirby** (`kirby-shadow`).
  - **Extended Overflow (`31–38+` — Spray Paint Kirbys):** **Snow Kirby**, **Orange Kirby**, **Chocolate Kirby**, **Chalk Kirby**, **Citrus Kirby**, **Sapphire Kirby**, **Ivory Kirby**, and **Cherry-Mint Kirby** with explicit `#31+` slot badges.
- **Outdoor Waddle Dee Town / Green Greens World:** 8 **Craft Stalls** around **Waddle Dee Town Plaza**, 22 **Star Meadow Pads** across sunlit Green Greens hills, and 16 cozy **Waddle Dee Café** rest spots, paired with a searchable, filterable `#agent-roster` where clicking any agent opens its live `#drawer` (task + streaming output history).
- **Rich Lifecycle & Stall Watchdog:** Subagents stroll into Waddle Dee Town Plaza, craft at Craft Stalls or Star Meadow Pads, carry star scrolls to Kirby's Warp Star Pavilion, perform a celebratory hop, nap with `ZZZ` by Waddle Dee Café, toss failed notes aside, and surface amber **Stalled** alerts if a worker goes silent past the configured timeout.
- **Cross-Platform & Safe by Default:** Runs on Windows, macOS, and Linux using **Node.js 18+** (zero runtime npm dependencies), binds strictly to `127.0.0.1`, renders all output text via `textContent` (XSS-safe), and defaults to port `8793` so it runs cleanly alongside upstream Pixel Office (`8791`).

---

## Quick Start

### Windows (PowerShell)
```powershell
# Live Codex session monitoring on http://127.0.0.1:8793/
.\scripts\install.ps1 -OpenBrowser

# 30-agent Waddle Dee Town demo on http://127.0.0.1:8792/
.\scripts\install.ps1 -Port 8792 -Demo -Agents 30 -OpenBrowser
```

### macOS / Linux
```bash
# Live Codex session monitoring on http://127.0.0.1:8793/
./scripts/install.sh

# 30-agent Waddle Dee Town demo on http://127.0.0.1:8792/
./scripts/install.sh --port 8792 --demo --agents 30
```

### One-Command Seamless Setup (Recommended)
```bash
npm run setup     # Auto-detects Codex/ChatGPT, Claude Code, Antigravity & OpenCode (creates .bak backups)
npm run doctor    # Verifies Node version, configured MCP/hooks, and live bridge health
node server/server.mjs setup --harness codex --guard warn   # warn | block | off
node server/server.mjs uninstall                            # Removes only Kirby Agents entries
```

### Direct Node CLI
```bash
npm run start     # Live multi-harness monitoring on http://127.0.0.1:8793/
npm run demo:8    # 8-agent Waddle Dee Town demo on http://127.0.0.1:8792/
npm run demo:16   # 16-agent Waddle Dee Town demo on http://127.0.0.1:8792/
npm run demo:30   # 30-agent full-cast demo on http://127.0.0.1:8792/

# Unified All-Town mode (watches up to 12 live sessions across all 5 harnesses in one plaza)
node server/server.mjs --port 8793 --all-sessions

# Privacy / Kiosk / Webhook flags
node server/server.mjs --port 8793 --redact --collision-mode block --webhook-url https://...
# Open http://127.0.0.1:8793/?kiosk=1 for a full-viewport second-monitor stage

# Replay a recorded Codex rollout JSONL file
node server/server.mjs --replay path/to/rollout.jsonl --speed 20 --port 8792

# Load a personal local custom sprite pack from ~/.kirby-agents/packs/<name>/
node server/server.mjs --port 8793 --pack my-pack

# Watch a specific harness (default: --harness auto watches all 5)
node server/server.mjs --port 8793 --harness auto
node server/server.mjs --port 8793 --harness codex
node server/server.mjs --port 8793 --harness claude-code
node server/server.mjs --port 8793 --harness antigravity
node server/server.mjs --port 8793 --harness opencode
node server/server.mjs --port 8793 --harness gemini-cli
```

### Embedded Harness Surfaces
- **MCP Apps (`ui://kirby-agents/plaza.html`):** Built into [server/mcp.mjs](server/mcp.mjs) — renders inline / side panel / full-page inside Antigravity App and ChatGPT Plugins via `kirby_open_plaza`.
- **Antigravity Plugin:** `plugins/antigravity/` (MCP App + hooks + `kirby-plaza` skill).
- **OpenCode v2.2+ Plugin:** `opencode-plugin/` (server event forwarder + `/kirby` desktop/web panel).
- **VS Code / Antigravity IDE / Cursor Extension:** `vscode-extension/` (strict-CSP webview sidebar).

---

## Verification & Art Pipeline

```bash
npm run check            # Syntax-check all JS/MJS modules + static security/boundary/doc-sync guardrails
npm test                 # Run unit, guardrail, and seeded property-based state-machine/spatial tests
npm run test:prop        # Run only the seeded property-based lifecycle & spatial collision fuzzer
npm run art:build        # Regenerate all 39 procedural pixel-art sprites + Waddle Dee Town assets (Python + Pillow)
npm run art:verify       # Verify RGBA dimensions, pose animations, and 30-permutation uniqueness
npm run verify:cli -- doctor --agents 30   # Targeted Chrome CDP verification CLI (doctor|state|filter|click-agent|invariants|screenshot)
npm run test:e2e         # Run headless Chrome CDP matrix (1, 8, 16, 30 agents × desktop & narrow sidebar + UI fuzz)
npm run pack             # Build versioned dist/kirby-agents-v1.0.0.tar.gz release tarball + SHA-256 checksum
```

---

## Full SDLC Documentation

- [Product Proposal & Personal Roadmap Notes](docs/BUSINESS_PLAN.md)
- [System Architecture & Technical Blueprint](docs/ARCHITECTURE.md)
- [39-Sprite Canonical Cast Roster & Research](docs/CAST_ROSTER.md)
- [SDLC Execution Roadmap](docs/ROADMAP.md)
- [Custom Local Sprite Pack Specification](docs/SPRITE_PACK_SPEC.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Contributing Guide](CONTRIBUTING.md)

---

## License

MIT — see [LICENSE](LICENSE). Built with gratitude on the architecture of [frankshane/pixel-office](https://github.com/frankshane/pixel-office).