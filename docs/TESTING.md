# Testing & Verification Guide

Kirby Agents enforces a 4-layer automated verification pipeline before any PR merges.

## 1. Syntax Verification
```bash
npm run check
```
Runs `node --check` across all `.mjs` and `.js` files in `server/`, `public/js/`, `scripts/`, and `tests/`.

## 2. Unit Tests (`node --test`)
```bash
npm test
```
Covers:
- **Deterministic Cast Allocator (`tests/unit/cast-allocator.test.mjs`):**
  - Coordinator slot `00` resolves to `kirby` (`Kirby`).
  - Slots `01–24` assign 24 distinct canonical Kirby characters (`Bandana Waddle Dee`, `Meta Knight`, `King Dedede`, …, `Chilly`) in exact tier priority order.
  - Slots `25–30` assign the 6 primary Kirby color variants (`kirby-keeby` … `kirby-shadow`).
  - Slots `31–40` cycle cleanly through the 8 extended Spray Paint Kirby overflow palettes (`kirby-snow` … `kirby-berry`) with `#31+` badges.
  - Sticky identity across repeated calls, reconnects, and recalls.
  - Local sprite pack path validation under `~/.kirby-agents/packs/` and traversal rejection.
- **Session Store & Stall Watchdog (`tests/unit/session-store.test.mjs`):**
  - Spawn, task update, cross-channel duplicate progress suppression, output throttling, completion, failure, recall, and stall timeout detection (`working` -> `stalled` -> recovered `working`).
- **Codex JSONL Adapter (`tests/unit/codex-jsonl.test.mjs`):**
  - 256KB `session_meta` header parsing.
  - Subagent `id` vs parent `session_id` distinction.
  - Fork-context `bornAt` timestamp filtering (parent history ignored).
  - Tail-8 UUID short ID stability.
  - Waddle Dee Town demo scaling (1–35+ agents), replay controls, and HTTP/SSE endpoints.

## 3. Procedural Sprite QA
```bash
npm run art:verify
```
Verifies all **39 built-in canonical Kirby sprites** (Kirby Coordinator + 24 distinct Kirby characters + 6 primary Kirby color variants + 8 extended Spray Paint Kirby overflow palettes):
- Exact dimensions (`128×128` portraits, `936×128` 9-frame pose strips).
- Native RGBA transparency (no opaque background boxes).
- Every frame has non-empty pixel content.
- Perceptual uniqueness check confirming all 30 primary worker portraits are distinct.

## 4. Headless Browser E2E Matrix
```bash
npm run test:e2e
```
Runs `tests/e2e/verify-kirby-agents.mjs`, launching Kirby Agents in `--demo` mode across **1, 8, 16, and 30-agent** Waddle Dee Town scenarios and validating via headless Chrome CDP at both **desktop (`1440×930`)** and **narrow sidebar (`380×900` & `460×900`)** viewports:
- Zero runtime exceptions / console errors.
- Zero horizontal overflow (`scrollWidth <= innerWidth`).
- Exact distinct portrait counts (`1`, `8`, `16`, `30`).
- Every roster row—including agents on Star Meadow Pads (`#16`, `#30`)—opens `#drawer` with matching name, character badge, task, and history.
- Keyboard accessibility (`Enter` opens drawer, `Escape` closes drawer).
- Captures verification screenshots to `tests/e2e/artifacts/`:
  - `kirby-agents-16-desktop.png`
  - `kirby-agents-30-desktop.png`
  - `kirby-agents-30-sidebar.png`
  - `kirby-agents-30-drawer.png`

## Integration compatibility

These surfaces remain supported for compatibility. Check their existing
interfaces when changing the bridge or packaging.

| Surface | References and verification |
| --- | --- |
| OpenCode plugin | `opencode-plugin/README.md`, `opencode-plugin/package.json` and `opencode-plugin/src/server.mjs` describe the plugin. `server/setup-cli.mjs` handles setup and uninstall. The release includes `opencode-plugin/`. Run `node --test tests/unit/mcp-app-and-setup.test.mjs`. |
| VS Code extension | `vscode-extension/README.md`, `vscode-extension/package.json` and `vscode-extension/extension.js` describe the editor wrapper. Run `node --check vscode-extension/extension.js` and use the README's Extension Development Host flow. The release archive does not include `vscode-extension/`. |
| Webhook notifier | `server/notifier.mjs` is wired into `server/server.mjs`. Run `node --test tests/unit/hooks-and-collisions.test.mjs` for payload formats and cooldown. |
| Replay | `server/adapters/replay.mjs` supports the `--replay` and `--speed` CLI options and `POST /api/replay`. See the README replay example and run `node --test tests/unit/codex-jsonl.test.mjs`. |
| Sprite packs | `server/pack-loader.mjs` loads `--pack` and `--pack-dir`; `GET /api/pack-asset/...` serves assets. See the README pack example and run `node --test tests/unit/cast-allocator.test.mjs tests/unit/codex-jsonl.test.mjs`. Personal packs remain outside the release. |
