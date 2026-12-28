#!/usr/bin/env node
/**
 * Kirby Agents MCP server (zero-dependency, stdio JSON-RPC).
 *
 * Ensures the Kirby Agents local loopback bridge is running on port 8793
 * (keeping port 8791 free for upstream Pixel Office) and exposes status/demo tools.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE = path.join(__dirname, "server.mjs");
const PORT = Number(process.env.KIRBY_AGENTS_PORT || 8793);
const BASE = `http://127.0.0.1:${PORT}`;

function bridgeUp() {
  return new Promise((resolve) => {
    const req = http.get(`${BASE}/api/state`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1200, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBridge() {
  if (await bridgeUp()) return { started: false, running: true };
  const child = spawn(process.execPath, [BRIDGE, "--port", String(PORT)], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: { ...process.env },
  });
  child.unref();
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await bridgeUp()) return { started: true, running: true };
  }
  return { started: true, running: false };
}

function fetchState() {
  return new Promise((resolve) => {
    http
      .get(`${BASE}/api/state`, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      })
      .on("error", () => resolve(null));
  });
}

const TOOLS = [
  {
    name: "kirby_agents_status",
    description:
      "Ensure the Kirby Agents loopback bridge is running and return the live Waddle Dee Town Plaza URL plus current subagent workers (with canonical Kirby character assignments and states).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "kirby_agents_demo",
    description:
      "Return commands and URLs to launch Kirby Agents in 8-, 16-, or 30-agent Waddle Dee Town demo mode on port 8792 without disturbing live monitoring.",
    inputSchema: {
      type: "object",
      properties: {
        agents: { type: "integer", minimum: 1, maximum: 40, default: 16 },
      },
      additionalProperties: false,
    },
  },
];

function textResult(obj) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] };
}

async function callTool(name, args = {}) {
  if (name === "kirby_agents_status") {
    const st = await ensureBridge();
    const state = st.running ? await fetchState() : null;
    return textResult({
      running: st.running,
      justStarted: st.started,
      url: `${BASE}/`,
      agents: state ? state.agents : [],
      sessionLabel: state ? state.sessionLabel : "",
      demo: state ? state.demo : false,
    });
  }
  if (name === "kirby_agents_demo") {
    const count = Number(args?.agents || 16);
    return textResult({
      command: `node ${JSON.stringify(BRIDGE)} --demo --agents ${count} --port 8792`,
      url: "http://127.0.0.1:8792/",
      agents: count,
    });
  }
  throw new Error("unknown tool: " + name);
}

let buffer = "";

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

async function handle(msg) {
  const { id, method, params } = msg;
  if (msg.jsonrpc !== "2.0") return;
  const isRequest = id !== undefined && id !== null;

  switch (method) {
    case "initialize":
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: (params && params.protocolVersion) || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "kirby-agents", version: "1.0.0" },
        },
      });
      return;
    case "notifications/initialized":
    case "initialized":
      return;
    case "ping":
      if (isRequest) send({ jsonrpc: "2.0", id, result: {} });
      return;
    case "tools/list":
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    case "tools/call": {
      try {
        const result = await callTool(params?.name, params?.arguments);
        send({ jsonrpc: "2.0", id, result });
      } catch (e) {
        send({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: String(e) }], isError: true },
        });
      }
      return;
    }
    default:
      if (isRequest) {
        send({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: "method not found: " + method },
        });
      }
  }
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", async (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    try {
      await handle(msg);
    } catch {
      /* keep serving */
    }
  }
});

ensureBridge().then((st) => {
  process.stderr.write(
    `[kirby-agents] mcp ready; bridge running=${st.running} started=${st.started} url=${BASE}/\n`
  );
});
