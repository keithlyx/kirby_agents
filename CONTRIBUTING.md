# Contributing to Kirby Agents

Thanks for helping make multi-agent coding in **Waddle Dee Town Plaza** more observable and joyful!

## Local Setup

- **Node.js 18+** (zero runtime npm dependencies required)
- **Python 3.10+ with Pillow** (only needed when regenerating procedural sprites and Waddle Dee Town scenery in `tools/`)

```bash
npm run check      # Syntax verify all JS/MJS modules
npm test           # Run unit tests (cast allocator, session store, Codex JSONL adapter)
npm run art:build  # Rebuild all 39 procedural Kirby pixel-art sprites + Waddle Dee Town scene assets
npm run art:verify # Verify dimensions, alpha transparency, and 30-permutation uniqueness
npm run demo:30    # Preview 30 concurrent agents in Waddle Dee Town on http://127.0.0.1:8792/
npm run test:e2e   # Run headless Chrome visual & layout E2E matrix (1, 8, 16, 30 agents)
```

## Repository & Asset Guidelines

- `keithlyx/kirby_agents` is a **private repository** using canonical Kirby character names and procedurally generated pixel art built via `tools/`.
- Keep all generated sprites cohesive with the `26×32` logical (`104×128` @ 4×) 9-frame pose strip and `32×32` logical (`128×128` @ 4×) portrait contracts.
- To swap in personal sprite overrides without editing repo assets, use the local sprite pack loader documented in [docs/SPRITE_PACK_SPEC.md](docs/SPRITE_PACK_SPEC.md) (`~/.kirby-agents/packs/<pack-name>/`).

## Pull Request Checklist

1. Branch off `main` (`feat/...` or `fix/...`).
2. Keep core `server/` zero-dependency.
3. Ensure `npm run check`, `npm test`, `npm run art:verify`, and `npm run test:e2e` all pass.
4. Update `docs/` whenever changing architecture, API payloads, or sprite contracts.
