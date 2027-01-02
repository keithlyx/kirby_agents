# Contributing to Kirby Agents

Contributions to Kirby Agents are welcome. Keep changes focused, tested, and aligned with the repository guardrails.

## Local Setup

- **Node.js 18+** (zero runtime npm dependencies required)
- **Python 3.10+ with Pillow** (only needed to regenerate procedural sprites and town scenery in `tools/`)

```bash
npm run check      # Run syntax checks, static guardrails, and dev-only TypeScript check
npm test           # Run 118 unit, guardrail, and property-based tests
npm run art:build  # Rebuild all 39 procedural pixel-art sprites and town scene assets
npm run art:verify # Verify sprite dimensions, alpha channel, and 30-permutation uniqueness
npm run demo:30    # Preview 30 concurrent agents on http://127.0.0.1:8792/
npm run test:e2e   # Run 8 headless Chrome E2E scenarios
```

## Guidelines

- Do not modify frozen surfaces unless explicitly requested: `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs`.
- Keep generated sprites aligned with the `26×32` logical (`104×128` @ 4×) 9-frame pose strip and `32×32` logical (`128×128` @ 4×) portrait contracts.
- Use the local sprite pack loader documented in [docs/SPRITE_PACK_SPEC.md](docs/SPRITE_PACK_SPEC.md) (`~/.kirby-agents/packs/<pack-name>/`) for personal overrides without editing repository assets.
- All bundled sprites are procedurally generated for personal and educational use. See [README.md](README.md) for the non-commercial notice.

## Pull Request Checklist

1. Branch off `main` (`feat/...`, `fix/...`, or `docs/...`).
2. Keep `server/` free of runtime npm dependencies.
3. Confirm `npm run check`, `npm test`, `npm run art:verify` (if assets changed), and `npm run test:e2e` (for UI changes) pass.
4. Update `docs/` when changing architecture, API payloads, or sprite contracts.
