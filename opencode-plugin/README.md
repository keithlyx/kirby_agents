# Kirby Agents — OpenCode Plugin (`opencode-kirby-agents`)

Native OpenCode v2.2+ server + experimental GUI plugin that forwards live OpenCode session/tool/permission events to the Kirby Agents loopback bridge and embeds Waddle Dee Town Plaza directly in OpenCode Desktop/Web.

## Install

Run the one-command installer from the `kirby_agents` repo root:

```bash
node server/server.mjs setup --harness opencode
```

Or add the folder path manually to `~/.config/opencode/opencode.json`:

```json
{
  "plugins": ["/path/to/kirby_agents/opencode-plugin"]
}
```

## Usage

- Toggle the embedded side panel with `/kirby` or `Cmd/Ctrl+Shift+K`, or click **Kirby** in the titlebar.
- Start the bridge with `npm start` (port `8793` by default).
