# Testing & Verification Guide

Kirby Agents enforces a 4-layer automated verification pipeline before any PR merges.

## 1. Syntax, Static Guardrails & Type Checking
```bash
npm run check
```
Runs two checks in sequence:
1. `node scripts/check-syntax.mjs` — `node --check` across all `.mjs` and `.js` files plus `scripts/check-guardrails.mjs` (XSS-sink ban, `dom-id-parity` between `public/js/` and `public/index.html`, client/server/adapter module boundaries, 800-line JS / 850-line CSS caps, zero runtime dependencies, loopback `127.0.0.1` + CSP header, and `docs/ARCHITECTURE.md` state-diagram parity).
2. `npm run typecheck` — `tsc -p jsconfig.json --noEmit` (dev-only TypeScript checking across `server/`, `public/js/`, `scripts/`, and `tests/`; runtime stays zero-dependency).

## 2. Unit, Guardrail & Property-Based Tests (`node --test`)
```bash
npm test
npm run test:prop   # Run only the seeded lifecycle & spatial fuzzer
```
Key suites under `tests/unit/`:
- **Cast & Sprite Packs (`cast-allocator.test.mjs`):** 39-sprite deterministic allocation, sticky IDs, overflow palettes, pack traversal guards.
- **Session Store & State Machine (`session-store.test.mjs`, `state-machine.prop.test.mjs`):** Lifecycle transitions, deduplication, throttling, stall watchdog, and seeded property-based invariants (300 store seeds + 250 spatial seeds).
- **Multi-Harness Adapters & Polling (`codex-jsonl.test.mjs`, `codex-lifecycle.test.mjs`, `adapters-multi.test.mjs`, `adapters-claude-gemini-alltown.test.mjs`, `claude-polling.test.mjs`, `gemini-polling.test.mjs`, `opencode-polling.test.mjs`, `opencode-coordinator.test.mjs`, `jsonl-tail.test.mjs`):** Read-only parsing, TTL revision caches, UTF-8/truncation-safe tailing, SQLite WAL/`data_version`, turn-outcome immunity, and All-Town isolation.
- **Hooks, Locks & Redaction (`hooks-and-collisions.test.mjs`, `workspace-locks.test.mjs`, `file-path-extraction.test.mjs`, `live-ingestion.test.mjs`, `redaction.test.mjs`, `model-attribution.test.mjs`):** `PreToolUse` lock checks (`warn`/`block`/`off`), Windows/POSIX path normalization, strict `--redact` filtering, and model telemetry.
- **UI Logic & Guardrails (`event-stream.test.mjs`, `model-ui.test.mjs`, `stage-visibility.test.mjs`, `guardrails.test.mjs`, `sidebar-prototype.test.mjs`, `knowledge-and-desk.test.mjs`, `mcp-app-and-setup.test.mjs`):** SSE ordering, harness/session dropdown guards, `All`/`Active` stage visibility, DOM-ID parity, Delivery Desk links, MCP App XSS checks, and `setup-cli` backups/uninstall.

## 3. Procedural Sprite QA
```bash
npm run art:verify
```
Verifies all **39 built-in pixel sprites**:
- Exact dimensions (`128×128` portraits, `936×128` 9-frame pose strips).
- Native RGBA transparency and non-empty frames.
- Perceptual uniqueness check confirming all 30 primary worker portraits are distinct.

## 4. Headless Browser E2E Matrix
```bash
npm run test:e2e
```
Runs `tests/e2e/verify-kirby-agents.mjs` via headless Chrome CDP (8 scenarios, 0 console errors, 0 horizontal overflow):
- `sidebar-6` (`400×840` narrow sidebar prototype, canvas click → drawer)
- `hybrid-6` (Delivery Desk, clickable artifact links, Meeting Mode, Calm Digest, Star Gate jump)
- `1`, `8`, `16`, and `30`-agent scenarios across `320×760` through `1920×1080`
- `live-hook-fallback` (live Codex hook + transcript fallback + Meeting Mode switching)
- `multi-harness-dropdown` (hermetically isolated Codex + Gemini CLI dirs verifying `#harness-filter`, `<optgroup>` grouping, strict filtering, live switching, and `#resting-toggle`)

Screenshots are written to `tests/e2e/artifacts/` (gitignored). Curated portfolio screenshots live in `docs/images/`.

## Frozen / Compatibility Surfaces

These surfaces are frozen from active feature development. Check their existing interfaces only when modifying the bridge or packaging:

| Surface | References and verification |
| --- | --- |
| OpenCode plugin | `opencode-plugin/README.md`, `opencode-plugin/package.json` and `opencode-plugin/src/server.mjs`. Run `node --test tests/unit/mcp-app-and-setup.test.mjs`. |
| VS Code extension | `vscode-extension/README.md`, `vscode-extension/package.json` and `vscode-extension/extension.js`. Run `node --check vscode-extension/extension.js`. Not included in the release archive. |
| Webhook notifier | `server/notifier.mjs`. Run `node --test tests/unit/hooks-and-collisions.test.mjs`. |
| Replay | `server/adapters/replay.mjs` (plus sibling `replay.d.mts` for `tsc`). Run `node --test tests/unit/codex-jsonl.test.mjs`. |
| Sprite packs | `server/pack-loader.mjs`. Run `node --test tests/unit/cast-allocator.test.mjs tests/unit/codex-jsonl.test.mjs`. |
