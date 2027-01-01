# MCP

Run `node --test tests/unit/mcp-app-and-setup.test.mjs`.
The tests exercise the JSON-RPC server and its bridge-backed tools and
resource responses. Check the test output for setup, status and MCP App
resource coverage. `server/mcp.mjs` is the stdio entry point and
`server/mcp-app-ui.mjs` supplies the embedded UI resource.

For native host verification, connect the configured MCP server in a
compatible host, invoke `kirby_open_plaza`, and check that the host renders
the Plaza and receives bridge updates. The automated test does not launch
a native MCP host or verify its embedded rendering.
