# Kirby Agents — Roadmap & Scope

> **Current state:** Core multi-harness bridge, hooks, edit-lock guard, Town Canvas, Delivery Desk, static guardrails, dev-only TypeScript checking, and headless Chrome E2E are shipped on `main`.

---

## Completed Milestones

### v1.0 — Local Core & 39-Sprite Town Plaza
- Zero-dependency Node.js 18+ loopback bridge (`127.0.0.1:8793`) with HTTP/SSE and strict CSP.
- Deterministic 39-sprite procedural pixel-art cast (Kirby coordinator + 24 distinct characters + 6 color variants + 8 Spray Paint overflows) and outdoor Waddle Dee Town / Green Greens canvas.
- Accessible synchronized `#agent-roster`, searchable/filterable task & history `#drawer`, and stall watchdog.
- Automated `art:verify` sprite QA and multi-agent headless Chrome CDP E2E matrix.

### v1.1 — Multi-Harness Hooks, Edit-Lock Guard & Delivery Desk
- Shared lifecycle hook relay (`hooks/kirby-hook.mjs` + `server/hook-ingest.mjs`) alongside 5 read-only transcript adapters (`codex`, `claude-code`, `antigravity`, `opencode`, `gemini-cli`).
- Cross-harness `PreToolUse` edit-lock registry (`warn` / `block` / `off`) with normalized Windows & POSIX file identities (`server/edit-locks.mjs`).
- Narrow sidebar layout, **Delivery Desk** with clickable artifact links, **Star Gate** approval flags, **Meeting Mode** / `--redact`, and **Calm Digest** pacing.
- `npm run setup` / `npm run doctor` CLI with `.bak` backups and clean uninstall.

### v1.2 — Hardening, Type Checking & UX Cleanup
- Adapter polling and memory improvements: `indexTtlMs` revision caching across Claude Code, Gemini CLI, and OpenCode; shared `server/adapters/io.mjs` & `server/adapters/jsonl-tail.mjs`; OpenCode SQLite `data_version` + WAL handling; `createLiveIngestion` replacing the manual store proxy.
- Model attribution across all 5 harnesses and Codex turn-outcome lifecycle tracking (late-event immunity).
- `dom-id-parity` static guardrail, modular splits (`scene-fallback.js`, `sidebar-register.mjs`), graceful `SIGINT`/`SIGTERM` shutdown, and dev-only `tsc -p jsconfig.json --noEmit`.
- Two-step **Harness → Session** dropdown filter (render-key guarded, `<optgroup>` grouping, 20-item recency cap), client-only **`All` / `Active`** canvas toggle, and `multi-harness-dropdown` E2E scenario.
- Branch and PR workflow rule in `AGENTS.md` (PR #5).
- Unified `Controls` popover (`popover="auto"`) reachable at `<= 600px` and removal of duplicate Delivery Desk quick-controls (PR #6).
- All-Town default under `--harness auto` (opt out with `--single-session`) and `/api/doctor` readiness chips in `#idle-hint` (PR #6).
- Editor deep links (`vscode://`, `cursor://`, `windsurf://`) on file chips and `✓ Dismiss Alert` (`POST /api/agents/dismiss`) for stalled, failed, or approval workers (PR #7).
- Updated documentation, curated screenshots, and defensive `.gitignore` rules (PR #8).
- Refreshed `README.md` and `docs/ARCHITECTURE.md`, updated screenshots, and fixed the `listedSessionId` session-select race in `public/js/event-stream.js` (PR #9).

---

## Next Up

- Editor scheme selector (`VS Code / Cursor / Windsurf / Copy`) inside `Controls`.
- Stop `setup-cli.mjs` from auto-installing frozen `opencode-plugin/` unless explicitly requested.
- Continued testing on daily multi-agent runs before adding further scope.

---

## Frozen Surfaces (Out of Active Scope)

To keep maintenance scope small, these surfaces stay isolated and syntax-checked with no planned feature work:
- `opencode-plugin/`
- `vscode-extension/`
- `server/adapters/replay.mjs`
- `server/notifier.mjs`
- `server/pack-loader.mjs`
- Additional sprites, seasonal themes, or duplicating the full web UI inside `server/mcp-app-ui.mjs`.

---

## Definition of Done (Every PR)

- [ ] Branched off `main` (no direct pushes to `main`).
- [ ] Zero runtime dependencies added (`package.json` `dependencies` stays empty).
- [ ] Frozen surfaces left untouched unless explicitly requested.
- [ ] `npm run check` passes (syntax + static guardrails + `tsc --noEmit`).
- [ ] `npm test` passes (unit, guardrail, and property-based tests).
- [ ] `npm run test:e2e` passes for UI changes (0 console errors).
- [ ] `npm run art:verify` passes if assets changed.
- [ ] Docs stay accurate to shipped behavior.
