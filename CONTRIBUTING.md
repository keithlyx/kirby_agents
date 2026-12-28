# Contributing to Dreamland Office

Thanks for helping make multi-agent coding more observable and delightful!

## Local Setup

- **Node.js 18+** (zero runtime npm dependencies required)
- **Python 3.10+ with Pillow** (only needed when regenerating procedural sprites in `tools/`)

```bash
npm run check      # Syntax verify all JS/MJS modules
npm test           # Run unit tests (cast allocator, session store, Codex JSONL adapter)
npm run art:build  # Rebuild all 39 procedural pixel-art sprites + room assets
npm run art:verify # Verify dimensions, alpha transparency, and 30-permutation uniqueness
npm run demo:30    # Preview 30 concurrent agents on http://127.0.0.1:8792/
npm run test:e2e   # Run headless Chrome visual & layout E2E matrix (1, 8, 16, 30 agents)
```

## IP & Asset Guidelines

- All art committed to this repository **must** be clean-room original pixel art generated via `tools/` (MIT-licensed).
- Do not commit ripped game sprites or trademarked third-party assets. Users who want custom local packs can use the documented local loader in [docs/SPRITE_PACK_SPEC.md](docs/SPRITE_PACK_SPEC.md).

## Pull Request Checklist

1. Branch off `main` (`feat/...` or `fix/...`).
2. Keep core `server/` zero-dependency.
3. Ensure `npm run check`, `npm test`, `npm run art:verify`, and `npm run test:e2e` all pass.
4. Update `docs/` whenever changing architecture, API payloads, or sprite contracts.
