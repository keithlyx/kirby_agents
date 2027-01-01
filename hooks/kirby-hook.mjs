#!/usr/bin/env node
/**
 * Zero-dependency lifecycle hook relay for Kirby Agents.
 *
 * Reads hook JSON on stdin (Codex, Claude Code, Antigravity, Gemini CLI, OpenCode),
 * forwards it to http://127.0.0.1:<port>/api/events with a 250ms timeout, optionally
 * auto-starts the bridge on SessionStart/SubagentStart, and surfaces PreToolUse
 * cross-harness file-collision warnings or blocks via hookSpecificOutput JSON.
 *
 * Always exits 0 on transport errors or timeouts so an offline bridge never disrupts
 * a coding harness.
 */

import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_PATH = path.resolve(__dirname, "..", "server", "server.mjs");

function parseArgs(argv) {
  function opt(name, dflt) {
    const flag = `--${name}`;
    const idx = argv.indexOf(flag);
    if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1];
    const eq = argv.find((a) => a.startsWith(`${flag}=`));
    if (eq) return eq.slice(flag.length + 1);
    return dflt;
  }

  const rawPort = Number(opt("port", process.env.KIRBY_AGENTS_PORT || 8793));
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 8793;
  const harness = String(opt("harness", "hook")).trim().toLowerCase() || "hook";
  const autoStart = argv.includes("--auto-start") && process.env.KIRBY_AGENTS_AUTOSTART !== "0";
  const explicitGuard = opt("guard", "");
  const rawGuard = String(explicitGuard || process.env.KIRBY_AGENTS_COLLISION_MODE || "").toLowerCase();
  const guard = ["warn", "block", "off"].includes(rawGuard) ? rawGuard : "";
  return { port, harness, autoStart, guard };
}

function readStdin(timeoutMs = 300) {
  return new Promise((resolve) => {
    let data = "";
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(data);
    };
    const timer = setTimeout(finish, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
      if (data.length > 131072) finish();
    });
    process.stdin.on("end", finish);
    process.stdin.on("error", finish);
    process.stdin.resume();
  });
}

function postJson(port, urlPath, payload, timeoutMs = 250) {
  return new Promise((resolve) => {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: urlPath,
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
            resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, json: JSON.parse(out) });
          } catch {
            resolve({ ok: false, status: res.statusCode, json: null });
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, code: "ETIMEDOUT", json: null });
    });
    req.on("error", (err) => {
      resolve({ ok: false, code: err?.code || "ERROR", json: null });
    });
    req.write(body);
    req.end();
  });
}

function checkHealth(port, timeoutMs = 150) {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: "127.0.0.1", port, path: "/api/health", timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("timeout", () => { req.destroy(); resolve(false); });
    req.on("error", () => resolve(false));
  });
}

async function autoStartBridge(port) {
  try {
    const child = spawn(process.execPath, [BRIDGE_PATH, "--port", String(port)], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env },
    });
    child.unref();
  } catch {
    return false;
  }
  const deadline = Date.now() + 600;
  while (Date.now() < deadline) {
    if (await checkHealth(port, 120)) return true;
    await new Promise((r) => setTimeout(r, 80));
  }
  return false;
}

export async function runHookRelay(argv = process.argv.slice(2)) {
  const { port, harness, autoStart, guard } = parseArgs(argv);
  const raw = (await readStdin(300)).trim();
  if (!raw) return 0;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return 0;
  }
  if (!payload || typeof payload !== "object") return 0;

  const eventName = String(payload.hook_event_name || payload.event || payload.type || "").trim();
  const body = {
    ...payload,
    harness: payload.harness || harness,
    ...(guard === "block" || guard === "warn" ? { kirby_guard_mode: guard } : {}),
  };

  let resp = await postJson(port, "/api/events", body, 250);
  if (
    !resp.ok
    && resp.code === "ECONNREFUSED"
    && autoStart
    && (eventName === "SessionStart" || eventName === "SubagentStart")
  ) {
    const started = await autoStartBridge(port);
    if (started) {
      resp = await postJson(port, "/api/events", body, 250);
    }
  }

  if (
    eventName === "PreToolUse"
    && resp.ok
    && resp.json
    && Array.isArray(resp.json.conflicts)
    && resp.json.conflicts.length > 0
  ) {
    const effectiveMode = resp.json.collisionMode === "block" ? "block" : guard || resp.json.collisionMode || "warn";
    const reason = resp.json.collisionWarning || "File collision detected with another active Kirby Agents worker.";
    if (effectiveMode === "block") {
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: reason,
        },
      }) + "\n");
    } else if (effectiveMode === "warn") {
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: reason,
        },
      }) + "\n");
    }
  }

  return 0;
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);

if (isMain) {
  runHookRelay().then(() => process.exit(0)).catch(() => process.exit(0));
}
