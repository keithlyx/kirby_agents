# Dreamland Office (`kirby_agents`)

A cross-platform, Dream Land–inspired live pixel-art control room for visualizing **30+ concurrent Codex / AI subagents** in real time.

Evolved from [Pixel Office](https://github.com/frankshane/pixel-office) (MIT) with a full 10× SDLC architecture: zero-dependency local loopback bridge, deterministic **30-permutation original pixel-art cast** (**24 distinct characters first → 6 canonical color variants** + 8 extended Spray Paint overflow palettes), accessible synchronized roster & live task drawer, stall detection, multi-session switching, and automated visual E2E verification.

---

## Highlights

- **30 Distinct Permutations (+ Extended Overflow):**
  - **Coordinator (`00`):** *Star Puff* at the golden star coordinator desk.
  - **Tiers 1–3 (`01–24`):** 24 original Dreamland-inspired pixel characters with unmistakable silhouettes at small sidebar portrait sizes (`spear-scout`, `masked-blade`, `hammer-king`, `meadow-helper`, `cape-mystic`, `blob-buddy`, `sky-sprite`, `meadow-hamster`, `tech-exec`, `jester-trickster`, `bandit-mouse`, `silk-weaver`, `chef-fry`, `cyclops-scout`, `cap-shroom`, `boulder-buddy`, `fighter-joe`, `star-hero`, `fox-sprite`, `night-owl`, `ocean-sunfish`, `canvas-painter`, `ruby-fairy`, `frost-buddy`).
  - **Tier 4 (`25–30`):** 6 canonical color variants (*Sun*, *Ocean*, *Mint*, *Grape*, *Ruby*, *Shadow*), each with distinct star-pin badges and mandatory text names.
  - **Overflow (`31+`):** Cycles through 8 additional Spray Paint palettes with explicit `#31+` badges.
- **Zero-Blind-Spot Operations:** 8 pastel pink/mint workstations + 22 meadow cloud standby pads + 16 lounge rest spots, paired with a searchable, filterable `#agent-roster` where clicking any agent opens its live `#drawer` (task + streaming output history).
- **Rich Lifecycle & Stall Watchdog:** Agents walk in, type, queue to deliver star scrolls, perform a celebratory hop, rest with `ZZZ`, toss failed papers into the bin, and surface amber **Stalled** alerts if a subagent goes silent past the configured timeout.
- **Cross-Platform & Safe by Default:** Runs on Windows, macOS, and Linux using **Node.js 18+** (zero runtime npm dependencies), binds strictly to `127.0.0.1`, renders all output text via `textContent` (XSS-safe), and defaults to port `8793` so it runs cleanly alongside upstream Pixel Office (`8791`).

---

## Quick Start

### Windows (PowerShell)
```powershell
# Live Codex session monitoring on http://127.0.0.1:8793/
.\scripts\install.ps1 -OpenBrowser

# 30-agent interactive demo on http://127.0.0.1:8792/
.\scripts\install.ps1 -Port 8792 -Demo -Agents 30 -OpenBrowser
```

### macOS / Linux
```bash
# Live Codex session monitoring on http://127.0.0.1:8793/
./scripts/install.sh

# 30-agent interactive demo on http://127.0.0.1:8792/
./scripts/install.sh --port 8792 --demo --agents 30
```

### Direct Node CLI
```bash
npm run start     # Live Codex monitoring on http://127.0.0.1:8793/
npm run demo:8    # 8-agent demo on http://127.0.0.1:8792/
npm run demo:16   # 16-agent demo on http://127.0.0.1:8792/
npm run demo:30   # 30-agent full-cast demo on http://127.0.0.1:8792/

# Replay a recorded Codex rollout JSONL file
node server/server.mjs --replay path/to/rollout.jsonl --speed 20 --port 8792

# Load a personal local custom sprite pack
node server/server.mjs --port 8793 --pack my-pack
```

---

## Verification & Art Pipeline

```bash
npm run check      # Syntax-check all JS/MJS modules
npm test           # Run unit tests (cast allocator, session store, Codex JSONL adapter)
npm run art:build  # Regenerate all 39 procedural pixel-art sprites + 17 room assets (Python + Pillow)
npm run art:verify # Verify RGBA dimensions, pose animations, and 30-permutation uniqueness
npm run test:e2e   # Run headless Chrome CDP matrix (1, 8, 16, 30 agents × desktop & narrow sidebar)
npm run pack       # Build versioned dist/ release tarball + SHA-256 checksum
```

---

## Full SDLC Documentation

- [Business Plan & Product Proposal](docs/BUSINESS_PLAN.md)
- [System Architecture & Technical Blueprint](docs/ARCHITECTURE.md)
- [30-Permutation Sprite Roster & Research](docs/CAST_ROSTER.md)
- [SDLC Execution Roadmap](docs/ROADMAP.md)
- [Custom Local Sprite Pack Specification](docs/SPRITE_PACK_SPEC.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Contributing Guide](CONTRIBUTING.md)

---

## License

MIT — see [LICENSE](LICENSE). Built with gratitude on the architecture of [frankshane/pixel-office](https://github.com/frankshane/pixel-office).