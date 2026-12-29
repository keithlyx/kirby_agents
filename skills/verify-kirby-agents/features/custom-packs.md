# Custom Sprite Packs

## What Exists
- Optional local custom sprite packs loaded from `~/.kirby-agents/packs/<name>/pack.json` via `--pack <name>` or `--pack-dir <dir>`.
- Confined asset endpoint `/api/pack-asset/...` serving validated PNGs only.
- Graceful inline SVG fallback portraits if an asset fails to load.

## How a User Reaches It
- Start bridge with `node server/server.mjs --port 8793 --pack <name>`.
- Inspect `/api/cast` and verify custom portrait/sheet URLs render in `#agent-roster`.

## How to Drive It
```bash
npm test -- --test-name-pattern="pack|traversal"
```

## What Usually Lies
- **Path traversal & symlink escape:** `/api/pack-asset/..` and symlinks pointing outside the pack directory must return `403`/`404` and never leak host files.
- **Non-PNG files:** non-`.png` extensions must be rejected by `server/pack-loader.mjs`.
