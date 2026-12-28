# Testing & Verification Guide

Dreamland Office enforces a 4-layer automated verification pipeline before any PR merges.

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
  - Slots `01–24` assign 24 distinct characters in exact tier priority order.
  - Slots `25–30` assign the 6 canonical Spray Paint color variants (`puff-sun` … `puff-shadow`).
  - Slots `31–40` cycle cleanly through the 8 extended Spray Paint overflow palettes with `#31+` badges.
  - Sticky identity across repeated calls, reconnects, and recalls.
- **Session Store & Stall Watchdog (`tests/unit/session-store.test.mjs`):**
  - Spawn, task update, cross-channel duplicate progress suppression, output throttling, completion, failure, recall, and stall timeout detection (`working` -> `stalled` -> recovered `working`).
- **Codex JSONL Adapter (`tests/unit/codex-jsonl.test.mjs`):**
  - 256KB `session_meta` header parsing.
  - Subagent `id` vs parent `session_id` distinction.
  - Fork-context `bornAt` timestamp filtering (parent history ignored).
  - Tail-8 UUID short ID stability.

## 3. Procedural Sprite QA
```bash
npm run art:verify
```
Verifies all **39 built-in sprites** (1 Coordinator + 24 distinct characters + 6 primary color variants + 8 extended Spray Paint overflow palettes):
- Exact dimensions (`128×128` portraits, `936×128` 9-frame pose strips).
- Native RGBA transparency (no opaque background boxes).
- Every frame has non-empty pixel content.
- Perceptual uniqueness check confirming all 30 primary worker portraits are distinct.

## 4. Headless Browser E2E Matrix
```bash
npm run test:e2e
```
Launches Dreamland Office in `--demo` mode across **1, 8, 16, and 30-agent** scenarios and validates via headless Chrome CDP at both **desktop (`1440×930`)** and **narrow sidebar (`380×900` & `460×900`)** viewports:
- Zero runtime exceptions / console errors.
- Zero horizontal overflow (`scrollWidth <= innerWidth`).
- Exact distinct portrait counts (`1`, `8`, `16`, `30`).
- Every roster row—including off-desk agents (`#16`, `#30`)—opens `#drawer` with matching name, character badge, task, and history.
- Keyboard accessibility (`Enter` opens drawer, `Escape` closes drawer).
- Captures verification screenshots to `tests/e2e/artifacts/`.
