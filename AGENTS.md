# Kirby Agents

## Delegation and verification

- When a task contains independent work, the root agent must delegate it to GPT-6 Luna subagents using model ID `gpt-6-luna` in Codex, or Gemini Helium (`Gemini Helium (High)` / `Gemini Helium (Medium)`) in Antigravity. Dispatch independent assignments in parallel and give agents separate file ownership when they edit. The root agent owns integration and final verification. If the requested model or delegation is unavailable, report the limitation and continue with the work that can proceed.
- Before dispatch, put a concrete acceptance check in each agent's brief. State the expected behavior or deliverable, how to check it, and what evidence to return. For a code change, name the test, command, or user flow and its expected outcome. For research or review, specify the question and require source locations or a reproduction for each finding.
- Before calling the task done, the root agent must check each result against its acceptance criteria, inspect the integrated diff, and verify the assembled work. For browser behavior, use the relevant feature map and run the app with the [Kirby verification skill](skills/verify-kirby-agents/SKILL.md). Report the checks and outcomes, including anything that could not be verified.

## Kirby Agents live view

When the root agent starts parallel Codex subagent work, show Kirby Agents once per task as soon as that work starts. In Codex Desktop, use the host action to open [Kirby Agents](http://127.0.0.1:8793/) in the built-in browser on the right. Reuse the Kirby Agents tab if it is already open. Use the Kirby Agents MCP status tool if the live bridge needs to start or the URL needs verification. If the desktop browser action is unavailable, include the live URL in one progress update and continue.

## Frozen surfaces and guardrails

- **Frozen (leave untouched unless explicitly asked):** `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs`.
- **Corrections as code:** When an agent hits a recurring mistake, add a deterministic rule to `scripts/check-guardrails.mjs` or a test under `tests/unit/` instead of adding long prose here.
- **Branch & PR workflow:** Never commit or push directly to `main`; always create a feature branch off `main` and open a PR.
- **Verification before finishing:** Run `npm run check` and `npm test` after every code change, plus `npm run test:e2e` for UI changes.

## Feature scoping before coding

- When the user proposes a new feature or open-ended change, pressure-test it before editing: check feasibility against the codebase, flag any bloat or frozen-surface impact, give a blunt **Ship / Shrink / Skip** take, and ask 1–3 targeted questions to lock down the scope.
- Skip this for clear bug fixes, small tweaks, or when the user says "just build it" / "proceed".
