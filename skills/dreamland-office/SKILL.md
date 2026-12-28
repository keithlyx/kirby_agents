---
name: dreamland-office
description: "Show Codex subagents working in a live Dream Land-inspired pixel office web page supporting 30+ concurrent agents (24 distinct characters + 6 canonical color variants + overflow). Use whenever the user mentions Dreamland Office, Kirby agents, subagent visualization, or wants to watch parallel agents work."
---

# Dreamland Office

A cross-platform (Windows, macOS, Linux) local web control room that mirrors Codex subagent activity in real time with 30 distinct pixel character permutations, celebratory delivery hops, stall detection, and a synchronized accessible roster & task drawer.

## Quick Commands

```bash
# Live Codex session monitoring (port 8793, runs alongside Pixel Office on 8791)
node <plugin-root>/server/server.mjs --port 8793

# 16-agent or 30-agent synthetic demo (port 8792)
node <plugin-root>/server/server.mjs --demo --agents 16 --port 8792
node <plugin-root>/server/server.mjs --demo --agents 30 --port 8792

# Replay a recorded Codex rollout JSONL file
node <plugin-root>/server/server.mjs --replay <rollout.jsonl> --speed 20 --port 8792
```

## MCP Tools

- `dreamland_office_status`: Ensures the loopback bridge is running on `http://127.0.0.1:8793/` and returns active agents and their assigned characters.
- `dreamland_office_demo`: Returns the exact command and URL to preview 1–30+ demo agents.
