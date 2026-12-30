---
name: kirby-plaza
description: Open the Kirby Agents Waddle Dee Town Plaza MCP App or check cross-harness file locks before editing shared files.
---

# Kirby Agents Plaza

- Call `kirby_open_plaza` when the user wants to watch active agents visually inside Antigravity's side panel or full-page Plugins view.
- Call `kirby_list_active_agents` (with optional `harness` or `attentionOnly`) to summarize running, stalled, failed, or approval-waiting agents.
- Call `kirby_check_file_lock` with `{ "filePath": "<path>" }` before editing files in a shared repo where multiple agents or harnesses may be active.
