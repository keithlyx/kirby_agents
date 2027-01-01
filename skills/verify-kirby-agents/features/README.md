# Kirby Agents — Behavior-Level Feature Map

Open **only** the file(s) affected by your change. For a full regression sweep, walk this list top to bottom.

1. [plaza-canvas.md](plaza-canvas.md) — 1280×720 Canvas 2D Waddle Dee Town stage, 8 Craft Stalls, 22 Star Meadow Pads, Warp Star Pavilion, Waddle Dee Café, sprite distinctness.
2. [roster-and-filters.md](roster-and-filters.md) — Accessible `#agent-roster`, search box, status filter pills, keyboard focus, narrow sidebar (`380×900` / `460×900`).
3. [output-drawer.md](output-drawer.md) — Slide-over `#drawer`, XSS-safe `textContent`, 200-entry history cap, Escape close & focus restore.
4. [sessions-and-replay.md](sessions-and-replay.md) — Session switcher (`/api/sessions`), replay controls (`/api/replay`), stall watchdog recovery, SSE reconnect.
5. [custom-packs.md](custom-packs.md) — `~/.kirby-agents/packs/<name>/` overrides, `/api/pack-asset/...` path confinement, fallback portraits.
6. [desk-and-meeting-mode.md](desk-and-meeting-mode.md) — Delivery Desk, Star Gate, and browser privacy controls.
7. [mcp.md](mcp.md) — MCP tools, resource rendering, and bridge integration.
