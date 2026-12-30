/**
 * OpenCode server plugin for Kirby Agents (zero runtime dependencies).
 *
 * Forwards OpenCode session/tool/permission events to the local Kirby Agents
 * loopback bridge (`POST http://127.0.0.1:<port>/api/events`) and checks active
 * cross-harness file locks before edit/write tool calls.
 */

import http from "node:http";

const DEFAULT_PORT = Number(process.env.KIRBY_AGENTS_PORT || 8793);

function postEvent(port, payload, timeoutMs = 250) {
  return new Promise((resolve) => {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/api/events",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": body.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        let out = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { out += chunk; });
        res.on("end", () => {
          try {
            resolve(JSON.parse(out));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); resolve(null); });
    req.on("error", () => resolve(null));
    req.write(body);
    req.end();
  });
}

function mapEventName(type) {
  switch (type) {
    case "session.created":
      return "SessionStart";
    case "session.updated":
      return "UserPromptSubmit";
    case "session.error":
      return "Stop";
    case "permission.asked":
      return "PermissionRequest";
    case "session.idle":
      return "Stop";
    default:
      return type;
  }
}

export default async function KirbyAgentsOpenCodePlugin(ctx = {}) {
  const port = Number(ctx?.options?.port || DEFAULT_PORT) || 8793;
  const cwd = ctx?.directory || process.cwd();

  return {
    event: async ({ event } = {}) => {
      if (!event || !event.type) return;
      const props = event.properties || {};
      const hookEvent = mapEventName(event.type);
      const isError = event.type === "session.error";
      await postEvent(port, {
        hook_event_name: hookEvent,
        harness: "opencode",
        session_id: props.sessionID || props.sessionId || props.id || "opencode-session",
        cwd: props.directory || cwd,
        task: props.title || props.prompt || "",
        error: isError ? String(props.error?.message || props.error || "OpenCode error") : undefined,
        message: props.message || props.reason || "",
        tool_name: props.tool || props.permission || "",
      });
    },

    "tool.execute.before": async (input = {}, output = {}) => {
      const toolName = String(input.tool || "");
      const res = await postEvent(port, {
        hook_event_name: "PreToolUse",
        harness: "opencode",
        session_id: input.sessionID || "opencode-session",
        cwd,
        tool_name: toolName,
        tool_input: output?.args || input?.args || {},
      });
      if (res && res.collisionWarning && res.collisionMode === "block") {
        throw new Error(res.collisionWarning);
      }
      if (res && res.collisionWarning && output && typeof output === "object") {
        output.warning = res.collisionWarning;
      }
    },

    "tool.execute.after": async (input = {}, output = {}) => {
      await postEvent(port, {
        hook_event_name: "PostToolUse",
        harness: "opencode",
        session_id: input.sessionID || "opencode-session",
        cwd,
        tool_name: String(input.tool || ""),
        tool_input: input?.args || {},
        tool_response: output?.error ? { isError: true, error: String(output.error) } : { ok: true },
      });
    },
  };
}
