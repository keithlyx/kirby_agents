# Kirby Agents — VS Code / Antigravity IDE / Cursor Extension

Thin zero-dependency webview wrapper that hosts the live Kirby Agents Waddle Dee Town Plaza right beside your integrated terminal.

## Run in Extension Development Host

1. Open `vscode-extension/` in VS Code, Cursor, or Antigravity IDE.
2. Press `F5` to launch the Extension Development Host.
3. Click the **Kirby Agents** star icon in the Activity Bar, or run **Kirby Agents: Open Plaza Panel** (`Cmd/Ctrl+Shift+P`).

## Settings

- `kirbyAgents.port` (default `8793`): loopback bridge port.
- `kirbyAgents.autoStart` (default `true`): launches `server/server.mjs` automatically if offline.
- `kirbyAgents.serverPath`: optional override path to `server/server.mjs`.
