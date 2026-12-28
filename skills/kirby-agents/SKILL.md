---
name: kirby-agents
description: "Show Codex subagents working together in Waddle Dee Town Plaza / Green Greens, supporting 30+ concurrent agents (Kirby at the Warp Star Pavilion + 24 canonical Kirby characters + 6 primary Kirby color variants + 8 Spray Paint Kirby overflows). Use whenever the user mentions Kirby Agents, Waddle Dee Town, subagent visualization, or wants to watch parallel agents work."
---

# Kirby Agents

A cross-platform (Windows, macOS, Linux) live pixel-art Waddle Dee Town / Green Greens visualizer that mirrors Codex subagent activity in real time with Kirby at Kirby's Warp Star Pavilion, 30 distinct canonical Kirby cast permutations, Craft Stalls, Star Meadow Pads, Waddle Dee Café rest spots, celebratory delivery hops, stall detection, and a synchronized accessible roster & task drawer.

## Quick Commands

```bash
# Live Codex session monitoring (port 8793, runs alongside Pixel Office on 8791)
node <plugin-root>/server/server.mjs --port 8793

# 16-agent or 30-agent Waddle Dee Town demo (port 8792)
node <plugin-root>/server/server.mjs --demo --agents 16 --port 8792
node <plugin-root>/server/server.mjs --demo --agents 30 --port 8792

# Replay a recorded Codex rollout JSONL file
node <plugin-root>/server/server.mjs --replay <rollout.jsonl> --speed 20 --port 8792
```

## MCP Tools

- `kirby_agents_status`: Ensures the loopback bridge is running on `http://127.0.0.1:8793/` and returns active agents and their canonical Kirby character assignments.
- `kirby_agents_demo`: Returns the exact command and URL to preview 1–30+ demo agents in Waddle Dee Town Plaza.
