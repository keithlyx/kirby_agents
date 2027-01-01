# Sessions, Replay & Stall Watchdog

## What Exists
- Multi-session selector (`#session-select`) backed by `GET /api/sessions` and `POST /api/sessions/select`.
- Meeting Mode masks live session labels while selection stays usable. Connected clients use SSE for state, including replay metadata. Delayed HTTP snapshots and control replies cannot roll back the live view.
- Hook-fed workers keep their identity, approval state, and deliveries when the selected transcript changes. Matching transcripts can add history and source metadata to the same worker. All-Town removes transcript-only workers when their source leaves the town.
- Interactive replay toolbar (`#replay-controls`: Pause/Resume toggle `#replay-toggle`, speed selector `#replay-speed`) backed by `POST /api/replay`.
- Stall watchdog transitions inactive `working` agents to `stalled` and recovers them to `working` on new output.
- Codex `task_started` reopens a worker for a new turn. Late terminal events from an earlier turn are ignored, and a parent interruption does not fail unrelated child turns. An explicit interruption of the current turn remains a failure with its reported reason.

## How a User Reaches It
- Start with `--replay <rollout.jsonl> --speed 20` to reveal `#replay-controls`.
- In live Codex mode, switch root sessions via `#session-select`.

## How to Drive It
```bash
node scripts/verify-cli.mjs doctor --replay tests/fixtures/codex-sessions/2026/12/28/rollout-2026-12-28T10-00-00-11111111-1111-4111-8111-111111111111.jsonl --speed 40
npm test -- --test-name-pattern="replay|session|stall"
npm run test:e2e
```

## What Usually Lies
- **Cross-channel twin messages:** Codex logs duplicate assistant text across `response_item` and `agent_message` within `<= 1000ms` and echo on `task_complete`; verify history has no duplicate entries.
- **Encrypted spawn hints (`gAAAA...`):** must fall back to clean task labels rather than rendering raw ciphertext.
- **Mixed sources:** the live browser scenario moves between two fixture transcripts while an approval stays visible for the same hook worker. The HTTP regression also checks exactly one completion and a consistent SSE snapshot after reconnect.
- **Reconnect ordering:** the live browser scenario delays an older HTTP state response until a new session appears, then checks that the new worker remains visible.
