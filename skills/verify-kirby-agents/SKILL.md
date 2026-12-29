---
name: verify-kirby-agents
description: "Empirically verify Kirby Agents UI, spatial invariants, SSE state sync, replay controls, and custom sprite packs using scripts/verify-cli.mjs and scoped behavior-level feature maps. Use before declaring any UI, server, or state-machine change done."
---

# Verify Kirby Agents

Verify changes empirically against the running Waddle Dee Town app using `scripts/verify-cli.mjs`. Never read the entire codebase to rediscover how to drive the UI — open only the feature map file(s) matching your diff.

## Workflow

1. **Match your diff to one or more feature files** in `features/README.md`.
2. **Run static guardrails & property tests first:**
   ```bash
   npm run check
   npm test
   ```
3. **Run `doctor` so the harness and app are healthy:**
   ```bash
   node scripts/verify-cli.mjs doctor --agents 16
   ```
4. **Drive every reachable path listed in the matched feature file(s)** (success, empty, error, keyboard, narrow sidebar `380x900`).
5. **Capture empirical proof** (JSON invariant report + PNG screenshot via `--out`) and include the exact command + artifact path in your completion summary.
6. **For broad sweeps**, walk `features/README.md` top to bottom or run `npm run test:e2e`.

## Driver Command Surface (`scripts/verify-cli.mjs`)

```bash
node scripts/verify-cli.mjs doctor [--agents 16] [--viewport 1440x930] [--url http://127.0.0.1:8793]
node scripts/verify-cli.mjs state [--agents 16 | --url ...]
node scripts/verify-cli.mjs filter --status <all|working|completed|failed|stalled> [--search <q>] [--agents 30] [--out proof.png]
node scripts/verify-cli.mjs click-agent [--slot 30 | --index -1] [--agents 30] [--viewport 1440x930] [--out proof.png]
node scripts/verify-cli.mjs invariants [--agents 30] [--viewports 1440x930,460x900,380x900]
node scripts/verify-cli.mjs screenshot --out <path.png> [--agents 30] [--viewport 1440x930] [--click-last]
```

## Maintenance Rule

When a PR changes a UI surface, selector, or state transition, update its feature file in the same PR.
