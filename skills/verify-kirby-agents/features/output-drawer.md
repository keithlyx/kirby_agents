# Output Drawer

## What Exists
- Slide-over `#drawer` displaying portrait (`#drawer-portrait`), agent name (`#drawer-name`), character badge (`#drawer-character`), status pill, task prompt (`#drawer-task`), and streaming output history (`#drawer-history`, capped at 200 entries / 2400 chars).
- The Model telemetry field (`#drawer-model`) shows the reported model, `Unknown` when unavailable, and `Hidden in Meeting Mode` while privacy is enabled. Values are rendered as text.
- Failed workers show their reported reason in `#drawer-failure`. Meeting Mode hides and clears the reason, and the field disappears when the worker leaves a failure state.
- Strictly XSS-safe (`textContent` only; enforced statically by `scripts/check-guardrails.mjs`).

## How a User Reaches It
- Click any `#agent-roster button` or canvas worker sprite.
- Close via `#drawer-close` button, clicking empty canvas, or pressing `Escape` (restores focus to trigger row).

## How to Drive It
```bash
node scripts/verify-cli.mjs click-agent --slot 30 --agents 30 --out tests/e2e/artifacts/proof-drawer.png
node scripts/verify-cli.mjs click-agent --index -1 --agents 16 --viewport 380x900
```

## What Usually Lies
- **Stale selection after session switch / SSE `reset`:** `selectedAgentId` must close `#drawer` if the agent no longer exists in the new snapshot (checked by `checkUiDebugInvariants`).
- **Star Meadow Pad reachability:** agents beyond slot `#08` are off the main Craft Stalls; always test clicking slot `#16` or `#30`, not just slot `#01`.
