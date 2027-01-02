#!/usr/bin/env node
/**
 * Kirby Agents MCP server (zero-dependency, stdio JSON-RPC + MCP Apps UI).
 *
 * Ensures the Kirby Agents local loopback bridge is running on port 8793
 * (keeping port 8791 free for upstream Pixel Office) and exposes:
 *   - Data tools: kirby_agents_status, kirby_agents_demo,
 *                 kirby_list_active_agents, kirby_check_file_lock
 *   - Render tool: kirby_open_plaza (ui://kirby-agents/plaza.html MCP App)
 */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { MCP_APP_MIME, MCP_APP_URI, buildMcpAppHtml } from "./mcp-app-ui.mjs";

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

function fetchJson(urlPath, { method = "GET", body = null } = {}) {
  return new Promise((resolve) => {
    const payload = body ? Buffer.from(JSON.stringify(body), "utf8") : null;
    const req = http.request(
      `${BASE}${urlPath}`,
      {
        method,
        headers: payload
          ? { "Content-Type": "application/json", "Content-Length": payload.length }
          : undefined,
        timeout: 2000,
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); resolve(null); });
    req.on("error", () => resolve(null));
    if (payload) req.write(payload);
    req.end();
  });
}

export const RESOURCES = [
  {
    uri: MCP_APP_URI,
    name: "Kirby Agents Plaza UI",
    description: "Interactive Waddle Dee Town mini-plaza, Star Ally cards, collision radar, and Deliverable Inbox.",
    mimeType: MCP_APP_MIME,
    _meta: { ui: { prefersBorder: true } },
  },
];

export const TOOLS = [
  {
    name: "kirby_agents_status",
    description:
      "Ensure the Kirby Agents loopback bridge is running and return the live Waddle Dee Town Plaza URL plus current subagent workers, deliverables, and active file collisions.",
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
  {
    name: "kirby_list_active_agents",
    description:
      "List active Star Ally agents across Codex, Antigravity, OpenCode, Claude Code, and Gemini CLI with activities, files touched, and approval flags.",
    inputSchema: {
      type: "object",
      properties: {
        harness: { type: "string", description: "Optional harness filter (codex, antigravity, opencode, claude-code, gemini-cli)." },
        attentionOnly: { type: "boolean", description: "If true, return only failed, stalled, or approval-waiting agents." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kirby_check_file_lock",
    description:
      "Check whether another active agent holds an edit lock for this file.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "File path about to be edited." },
        cwd: { type: "string", description: "Absolute working directory for a relative file path." },
        agentId: { type: "string", description: "Optional calling agent ID to exclude from self-conflicts." },
      },
      required: ["filePath"],
      additionalProperties: false,
    },
  },
  {
    name: "kirby_open_plaza",
    description:
      "Open the interactive Kirby Agents Plaza MCP App view (inline, side panel, or full page) showing live agents, approvals, collisions, and deliverables.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    _meta: {
      ui: { resourceUri: MCP_APP_URI },
      "openai/outputTemplate": MCP_APP_URI,
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Kirby Agents Plaza", tabKey: "resourceUri" },
          { type: "global", title: "Kirby Agents Plaza" },
        ],
      },
    },
  },
];

function structuredResult(obj, summaryText) {
  return {
    content: [{ type: "text", text: summaryText || JSON.stringify(obj, null, 2) }],
    structuredContent: obj,
  };
}

function summarizeStatus(state) {
  const agents = state?.agents || [];
  const needsApproval = agents.filter((a) => a.needsApproval).length;
  const failed = agents.filter((a) => a.state === "failed" || a.state === "failed_idle").length;
  const stalled = agents.filter((a) => a.state === "stalled").length;
  const collisions = (state?.collisions || []).length;
  const deliverables = (state?.deliverables || []).length;
  return `Kirby Agents Plaza (${BASE}/): ${agents.length} agent(s), ${needsApproval} awaiting approval, ${stalled} stalled, ${failed} failed, ${collisions} file conflict(s), ${deliverables} deliverable(s).`;
}

export async function callTool(name, args = {}) {
  if (name === "kirby_agents_status") {
    const st = await ensureBridge();
    const state = st.running ? await fetchJson("/api/state") : null;
    const agents = state ? state.agents : [];
    const payload = {
      running: st.running,
      justStarted: st.started,
      url: `${BASE}/`,
      sessionLabel: state ? state.sessionLabel : "",
      demo: state ? state.demo : false,
      redact: state ? Boolean(state.redact) : false,
      needsApprovalCount: agents.filter((a) => a.needsApproval).length,
      agents,
      deliverables: state ? (state.deliverables || []) : [],
      collisions: state ? (state.collisions || []) : [],
    };
    return structuredResult(payload, JSON.stringify(payload, null, 2));
  }

  if (name === "kirby_open_plaza") {
    const st = await ensureBridge();
    const state = st.running ? await fetchJson("/api/state") : null;
    const agents = state ? state.agents : [];
    const payload = {
      running: st.running,
      justStarted: st.started,
      url: `${BASE}/`,
      sessionLabel: state ? state.sessionLabel : "",
      demo: state ? state.demo : false,
      redact: state ? Boolean(state.redact) : false,
      needsApprovalCount: agents.filter((a) => a.needsApproval).length,
      agents,
      deliverables: state ? (state.deliverables || []) : [],
      collisions: state ? (state.collisions || []) : [],
    };
    return structuredResult(payload, summarizeStatus(state));
  }

  if (name === "kirby_agents_demo") {
    const count = Number(args?.agents || 16);
    const payload = {
      command: `node ${JSON.stringify(BRIDGE)} --demo --agents ${count} --port 8792`,
      url: "http://127.0.0.1:8792/",
      agents: count,
    };
    return structuredResult(payload, JSON.stringify(payload, null, 2));
  }

  if (name === "kirby_list_active_agents") {
    const st = await ensureBridge();
    const state = st.running ? await fetchJson("/api/state") : null;
    let agents = state ? state.agents : [];
    if (args?.harness) {
      const target = String(args.harness).toLowerCase();
      agents = agents.filter((a) => String(a.harness || "").toLowerCase() === target);
    }
    if (args?.attentionOnly) {
      agents = agents.filter((a) => a.needsApproval || a.state === "stalled" || a.state === "failed" || a.state === "failed_idle");
    }
    const payload = {
      url: `${BASE}/`,
      count: agents.length,
      agents: agents.map((a) => ({
        id: a.id,
        name: a.name,
        harness: a.harness,
        project: a.project || "",
        state: a.state,
        activity: a.activity,
        needsApproval: Boolean(a.needsApproval),
        approvalPrompt: a.approvalPrompt || "",
        lastTool: a.lastTool || "",
        filesTouched: a.filesTouched || [],
      })),
    };
    return structuredResult(payload, JSON.stringify(payload, null, 2));
  }

  if (name === "kirby_check_file_lock") {
    const filePath = String(args?.filePath || "").trim();
    if (!filePath) throw new Error("filePath is required");
    const st = await ensureBridge();
    if (!st.running) {
      const payload = { file: filePath, locked: false, conflicts: [], policy: "offline" };
      return structuredResult(payload, `Bridge offline; no lock information for ${filePath}.`);
    }
    const res = await fetchJson("/api/collisions/check", {
      method: "POST",
      body: { filePath, cwd: String(args?.cwd || ""), agentId: String(args?.agentId || "") },
    });
    const payload = res && typeof res === "object"
      ? { file: res.file ?? filePath, locked: Boolean(res.locked), conflicts: res.conflicts || [], policy: res.policy || "warn" }
      : { file: filePath, locked: false, conflicts: [], policy: "warn" };
    const summary = payload.locked
      ? `LOCKED: ${payload.file} is being edited by ${payload.conflicts.map((c) => `${c.name} [${c.harness}]`).join(", ")}. Coordinate before editing.`
      : `CLEAR: No active conflicts on ${payload.file}.`;
    return structuredResult(payload, summary);
  }

  throw new Error("unknown tool: " + name);
}

/**
 * @param {any} msg
 * @param {(response: any) => void} [sendFn]
 */
export async function handleMessage(msg, sendFn = () => {}) {
  const { id, method, params } = msg;
  if (!msg || msg.jsonrpc !== "2.0") return;
  const isRequest = id !== undefined && id !== null;

  switch (method) {
    case "initialize":
      sendFn({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: (params && params.protocolVersion) || "2024-11-05",
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: "kirby-agents", version: "1.1.0" },
        },
      });
      return;
    case "notifications/initialized":
    case "initialized":
      return;
    case "ping":
      if (isRequest) sendFn({ jsonrpc: "2.0", id, result: {} });
      return;
    case "tools/list":
      sendFn({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    case "resources/list":
      sendFn({ jsonrpc: "2.0", id, result: { resources: RESOURCES } });
      return;
    case "resources/read": {
      const uri = String(params?.uri || "");
      if (uri !== MCP_APP_URI) {
        sendFn({
          jsonrpc: "2.0",
          id,
          error: { code: -32002, message: "resource not found: " + uri },
        });
        return;
      }
      sendFn({
        jsonrpc: "2.0",
        id,
        result: {
          contents: [
            {
              uri: MCP_APP_URI,
              mimeType: MCP_APP_MIME,
              text: buildMcpAppHtml({ baseUrl: BASE }),
              _meta: { ui: { prefersBorder: true } },
            },
          ],
        },
      });
      return;
    }
    case "tools/call": {
      try {
        const result = await callTool(params?.name, params?.arguments);
        sendFn({ jsonrpc: "2.0", id, result });
      } catch (e) {
        sendFn({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: String(e) }], isError: true },
        });
      }
      return;
    }
    default:
      if (isRequest) {
        sendFn({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: "method not found: " + method },
        });
      }
  }
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);

if (isMain) {
  let buffer = "";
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
        await handleMessage(msg, send);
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
}
