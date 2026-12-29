# Sessions, Replay & Stall Watchdog

## What Exists
- Multi-session selector (`#session-select`) backed by `GET /api/sessions` and `POST /api/sessions/select`.
- Interactive replay toolbar (`#replay-controls`: Pause/Resume toggle `#replay-toggle`, speed selector `#replay-speed`) backed by `POST /api/replay`.
- Stall watchdog transitions inactive `working` agents to `stalled` and recovers them to `working` on new output.

## How a User Reaches It
- Start with `--replay <rollout.jsonl> --speed 20` to reveal `#replay-controls`.
- In live Codex mode, switch root sessions via `#session-select`.

## How to Drive It
```bash
node scripts/verify-cli.mjs doctor --replay tests/fixtures/codex-sessions/2026/12/28/rollout-2026-12-28T10-00-00-11111111-1111-4111-8111-111111111111.jsonl --speed 40
npm test -- --test-name-pattern="replay|session|stall"
```

## What Usually Lies
- **Cross-channel twin messages:** Codex logs duplicate assistant text across `response_item` and `agent_message` within `<= 1000ms` and echo on `task_complete`; verify history has no duplicate entries.
- **Encrypted spawn hints (`gAAAA...`):** must fall back to clean task labels rather than rendering raw ciphertext.
