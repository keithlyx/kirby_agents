# Kirby Agents

## Delegation and verification

- The **root agent** acts as **Architect / Orchestrator**: it owns system design, delegation, integration, final diff review, and final verification.
- When a task contains independent work, delegate it to `gpt-6-luna` in Codex, or Gemini Helium (`Gemini Helium (High)` / `Gemini Helium (Medium)`) in Antigravity. If the requested model or delegation is unavailable, report the limitation and continue with the work that can proceed.
- **Cap and reuse:** Keep at most **3 active subagents per task**. Reuse an existing role agent for follow-up work instead of spawning a duplicate. Split `frontend` and `backend` only when both layers change independently. Skip delegation for small, single-file, or tightly coupled edits.
- **Fixed reusable roles:**

| Role | Owns | When to use |
| --- | --- | --- |
| `pm` *(PM + mock end-user persona)* | Scope, persona critique, Ship/Shrink/Skip take, acceptance criteria | New features or open-ended changes |
| `frontend` | `public/` and frontend unit tests | UI or Canvas 2D changes |
| `backend` | `server/`, `hooks/`, `scripts/`, and backend unit tests | Bridge, adapters, locks, CLI, or guardrail changes |
| `qa` *(end-user tester)* | Browser checks as the feature persona and UX feedback | User-facing changes before shipping |
| `pixel-art` *(optional)* | `tools/` and `public/assets/` | Only when sprites or scenery change |

- Before dispatch, put a concrete acceptance check in each agent's brief. State the expected behavior or deliverable, how to check it, and what evidence to return. For a code change, name the test, command, or user flow and its expected outcome. For research or review, specify the question and require source locations or a reproduction for each finding.
- Before calling the task done, the root agent must check each result against its acceptance criteria, inspect the integrated diff, and verify the assembled work. For browser behavior, use the relevant feature map and run the app with the [Kirby verification skill](skills/verify-kirby-agents/SKILL.md). Report the checks and outcomes, including anything that could not be verified.

## Feature workflow and human gates

- Apply this workflow **only to new features and open-ended changes**. For bug fixes, docs, small tweaks, or when the user says "just build it" / "proceed", skip straight to implementation and verification.
- **Gate 1 — Scope & Direction (before writing code):** Dispatch `pm` (embodying the target user persona) alongside the root Architect's feasibility check. Flag bloat or frozen-surface impact, give a blunt **Ship / Shrink / Skip** take, list clear acceptance criteria, and ask 1–3 targeted questions for the user to approve or redirect.
- **Build & Test:** After Gate 1 approval, dispatch only the needed builder role(s) (`frontend`, `backend`, `pixel-art`) to implement changes and write unit tests. The root agent integrates the diff, runs checks and tests, and dispatches `qa` (embodying the same user persona) for user-facing changes.
- **Gate 2 — QA & Ship:** Present QA results, UX findings, verification outcomes, and the PR compare URL so the user decides whether to polish or merge.

## Frozen surfaces and guardrails

- **Frozen (leave untouched unless explicitly asked):** `opencode-plugin/`, `vscode-extension/`, `server/adapters/replay.mjs`, `server/notifier.mjs`, and `server/pack-loader.mjs`.
- **Corrections as code:** When an agent hits a recurring mistake, add a deterministic rule to `scripts/check-guardrails.mjs` or a test under `tests/unit/` instead of adding long prose here.
- **Branch & PR workflow:** Never commit or push directly to `main`; always create a feature branch off `main` and open a PR.
- **Verification before finishing:** Run `npm run check` and `npm test` after every code change, plus `npm run test:e2e` for UI changes.
