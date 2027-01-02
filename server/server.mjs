#!/usr/bin/env node
/**
 * Kirby Agents HTTP + SSE bridge server (zero runtime dependencies).
 *
 * Usage:
 *   node server/server.mjs [--port 8793] [--host 127.0.0.1]
 *                          [--demo [--agents 16]]
 *                          [--replay FILE [--speed 20]]
 *                          [--sessions-dir DIR] [--stall-minutes 5]
 *                          [--pack NAME | --pack-dir DIR] [--no-sidebar]
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createCastAllocator } from "./cast-allocator.mjs";
import { loadSpritePack } from "./pack-loader.mjs";
import { createSessionStore } from "./session-store.mjs";
import { serializeReplayMeta, serializeSessionMeta } from "./store-helpers.mjs";
import { createMultiHarnessAdapter } from "./adapters/multi-harness.mjs";
import { defaultOpenCodeDir } from "./adapters/opencode.mjs";
import { createDemoSwarmAdapter } from "./adapters/demo-swarm.mjs";
import { createReplayAdapter } from "./adapters/replay.mjs";
import { ingestHookEvent } from "./hook-ingest.mjs";
import { createWebhookNotifier } from "./notifier.mjs";
import { registerSidebar } from "./sidebar-register.mjs";
import { runDoctor } from "./setup-cli.mjs";

export { registerSidebar };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, "..", "public");

const MIME = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
});

const SECURITY_HEADERS = Object.freeze({
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self';",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "no-referrer",
});

export function parseArgs(argv = []) {
  function opt(name, dflt) {
    const flag = `--${name}`;
    const idx = argv.indexOf(flag);
    if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1];
    const eq = argv.find(a => a.startsWith(`${flag}=`));
    if (eq) return eq.slice(flag.length + 1);
    return dflt;
  }

  const rawCollisionMode = String(opt("collision-mode", process.env.KIRBY_AGENTS_COLLISION_MODE || "warn")).toLowerCase();
  const collisionMode = ["warn", "block", "off"].includes(rawCollisionMode) ? rawCollisionMode : "warn";
  const harness = String(opt("harness", "auto")).toLowerCase();

  return {
    port: Number(opt("port", 8793)),
    host: String(opt("host", "127.0.0.1")),
    demo: argv.includes("--demo"),
    agents: Number(opt("agents", 16)),
    scenario: opt("scenario", null),
    replay: opt("replay", null),
    speed: Number(opt("speed", 20)),
    harness,
    sessionsDir: opt("sessions-dir", path.join(os.homedir(), ".codex", "sessions")),
    antigravityDir: opt("antigravity-dir", null),
    opencodeDir: opt("opencode-dir", defaultOpenCodeDir()),
    claudeDir: opt("claude-dir", path.join(os.homedir(), ".claude", "projects")),
    geminiDir: opt("gemini-dir", path.join(os.homedir(), ".gemini", "tmp")),
    allSessions: argv.includes("--all-sessions") || (harness === "auto" && !argv.includes("--single-session")),
    redact: argv.includes("--redact") || process.env.KIRBY_AGENTS_REDACT === "1",
    webhookUrl: String(opt("webhook-url", process.env.KIRBY_AGENTS_WEBHOOK_URL || "")),
    collisionMode,
    stallMinutes: Number(opt("stall-minutes", 5)),
    pack: opt("pack", null),
    packDir: opt("pack-dir", null),
    noSidebar: argv.includes("--no-sidebar"),
  };
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function isLoopbackHost(host) {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

export async function startServer(options = {}) {
  const {
    port = 8793,
    host = "127.0.0.1",
    demo = false,
    agents = 16,
    scenario = null,
    replay = null,
    speed = 20,
    harness = "auto",
    sessionsDir = path.join(os.homedir(), ".codex", "sessions"),
    antigravityDir = null,
    opencodeDir = defaultOpenCodeDir(),
    claudeDir = path.join(os.homedir(), ".claude", "projects"),
    geminiDir = path.join(os.homedir(), ".gemini", "tmp"),
    allSessions = false,
    redact = false,
    webhookUrl = "",
    collisionMode = "warn",
    stallMinutes = 5,
    pack = null,
    packDir = null,
    noSidebar = false,
    publicDir = DEFAULT_PUBLIC_DIR,
    quiet = false,
  } = options;

  const startedAtMs = Date.now();
  let doctorCache = null;
  let doctorCacheAt = 0;
  const resolvedPublicDir = path.resolve(publicDir);
  const packLoader = loadSpritePack({ packName: pack, packDir });
  const castAllocator = createCastAllocator({
    packOverrides: packLoader.enabled ? packLoader.overrides : null,
  });

  const stallTimeoutMs = Number.isFinite(stallMinutes) && stallMinutes > 0
    ? stallMinutes * 60 * 1000
    : 300000;

  const notifier = createWebhookNotifier({ webhookUrl, redact });
  const store = createSessionStore({
    castAllocator,
    stallTimeoutMs,
    redact,
    onAlert: notifier.enabled ? (evt) => { notifier.notify(evt); } : null,
  });

  let mode = "live";
  let liveAdapter = null;
  let demoAdapter = null;
  let replayAdapter = null;
  let activeAdapter = null;

  if (demo) {
    mode = "demo";
    demoAdapter = createDemoSwarmAdapter({ store, agents, scenario });
    activeAdapter = demoAdapter;
  } else if (replay) {
    mode = "replay";
    replayAdapter = createReplayAdapter({ store, file: replay, speed, sessionsDir });
    activeAdapter = replayAdapter;
  } else {
    mode = "live";
    liveAdapter = createMultiHarnessAdapter({
      store,
      harness,
      sessionsDir,
      antigravityDir,
      opencodeDir,
      claudeDir,
      geminiDir,
      allSessions,
    });
    activeAdapter = liveAdapter;
  }

  const server = http.createServer(async (req, res) => {
    const method = req.method || "GET";
    let url;
    try {
      url = new URL(req.url || "/", `http://${host}`);
    } catch {
      sendJson(res, 400, { error: "Bad request URL" });
      return;
    }

    const pathname = url.pathname;

    // --------------------------------------------------- SSE event stream
    if (method === "GET" && pathname === "/events") {
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      const detach = store.addSseClient(res);
      req.on("close", detach);
      return;
    }

    // ----------------------------------------------------------- REST API
    if (method === "GET" && pathname === "/api/state") {
      sendJson(res, 200, store.getSnapshot());
      return;
    }

    if (method === "GET" && pathname === "/api/cast") {
      sendJson(res, 200, {
        ...castAllocator.listCatalog(),
        pack: packLoader.enabled
          ? { name: packLoader.name, version: packLoader.version }
          : null,
      });
      return;
    }

    if (method === "GET" && pathname === "/api/deliverables") {
      sendJson(res, 200, {
        deliverables: store.getDeliverables(),
        collisions: store.getFileCollisions(),
      });
      return;
    }

    if (method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        version: "1.1.0",
        mode,
        harness,
        redact: Boolean(redact),
        collisionMode,
        agents: store.getSnapshot().agents.length,
        uptimeMs: Math.max(0, Date.now() - startedAtMs),
      });
      return;
    }

    if (method === "GET" && pathname === "/api/collisions") {
      sendJson(res, 200, { collisions: store.getFileCollisions() });
      return;
    }

    if (method === "POST" && pathname === "/api/collisions/check") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
      const filePath = String(body?.filePath || "").trim();
      if (!filePath) {
        sendJson(res, 400, { ok: false, error: "Missing filePath" });
        return;
      }
      const result = store.checkFileLock({
        filePath,
        cwd: String(body?.cwd || ""),
        agentId: String(body?.agentId || ""),
        sessionId: String(body?.sessionId || ""),
      });
      sendJson(res, 200, { ok: true, ...result, policy: collisionMode });
      return;
    }

    if (method === "POST" && pathname === "/api/events") {
      let body;
      try {
        body = await readJsonBody(req, 131072);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
      const result = liveAdapter
        ? liveAdapter.ingestHook(body, { collisionMode })
        : ingestHookEvent(store, body, { collisionMode });
      sendJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (method === "POST" && pathname === "/api/agents/dismiss") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
      const agentId = typeof body?.agentId === "string" ? body.agentId.trim() : "";
      if (!agentId) {
        sendJson(res, 400, { ok: false, error: "Missing agentId" });
        return;
      }
      const result = store.dismissAgent(agentId);
      sendJson(res, result.ok ? 200 : (result.error === "Agent not found" ? 404 : 400), result);
      return;
    }

    if (method === "GET" && pathname === "/api/doctor") {
      const nowMs = Date.now();
      if (!doctorCache || nowMs - doctorCacheAt > 30000) {
        const currentAddr = server.address();
        const currentPort = typeof currentAddr === "object" && currentAddr ? currentAddr.port : port;
        doctorCache = await runDoctor({ port: currentPort, skipHealthProbe: true });
        doctorCacheAt = nowMs;
      }
      if (redact) {
        const { repoRoot: _omit, ...safeDoctor } = doctorCache;
        sendJson(res, 200, { ok: true, ...safeDoctor });
      } else {
        sendJson(res, 200, { ok: true, ...doctorCache });
      }
      return;
    }

    if (method === "GET" && pathname === "/api/sessions") {
      if (liveAdapter) {
        sendJson(res, 200, {
          sessions: liveAdapter.listRootSessions().map((meta) => serializeSessionMeta(meta, { redact })),
          currentSessionId: liveAdapter.getCurrentSessionId(),
          currentHarness: liveAdapter.getCurrentHarness(),
          mode,
          harness,
        });
        return;
      }
      const snap = store.getSnapshot();
      sendJson(res, 200, {
        sessions: snap.sessionId
          ? [serializeSessionMeta({
            id: snap.sessionId,
            label: snap.sessionLabel || snap.sessionId,
            file: replay || null,
            mtime: Date.now(),
            active: true,
          }, { redact })]
          : [],
        currentSessionId: snap.sessionId,
        mode,
      });
      return;
    }

    if (method === "POST" && pathname === "/api/sessions/select") {
      if (!liveAdapter) {
        sendJson(res, 400, { ok: false, error: "Session switching is only available in live mode" });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
      const targetId = body && ("sessionId" in body) ? body.sessionId : undefined;
      if (targetId === undefined) {
        sendJson(res, 400, { ok: false, error: "Missing sessionId" });
        return;
      }
      const result = liveAdapter.selectRootSession(targetId);
      if (!result.ok) {
        sendJson(res, 404, redact ? { ok: false, error: "Root session not found" } : result);
        return;
      }
      sendJson(res, 200, {
        ...serializeSessionMeta(result, { redact }),
        currentSessionId: liveAdapter.getCurrentSessionId(),
        snapshot: store.getSnapshot(),
      });
      return;
    }

    if (method === "POST" && pathname === "/api/replay") {
      if (!replayAdapter) {
        sendJson(res, 400, { ok: false, error: "Replay controls are only available in replay mode" });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
      const action = String(body?.action || "").toLowerCase();
      if (action === "pause") {
        sendJson(res, 200, { ok: true, status: serializeReplayMeta(replayAdapter.pause(), { redact }) });
        return;
      }
      if (action === "resume") {
        sendJson(res, 200, { ok: true, status: serializeReplayMeta(replayAdapter.resume(), { redact }) });
        return;
      }
      if (action === "speed") {
        const nextSpeed = Number(body?.speed);
        if (!Number.isFinite(nextSpeed) || nextSpeed <= 0) {
          sendJson(res, 400, { ok: false, error: "Invalid speed value" });
          return;
        }
        sendJson(res, 200, { ok: true, status: serializeReplayMeta(replayAdapter.setSpeed(nextSpeed), { redact }) });
        return;
      }
      sendJson(res, 400, { ok: false, error: redact ? "Unsupported replay action" : `Unsupported replay action: ${action}` });
      return;
    }

    // --------------------------------------------------- Pack PNG serving
    if (method === "GET" && pathname.startsWith("/api/pack-asset/")) {
      const rel = pathname.slice("/api/pack-asset/".length);
      const absPath = packLoader.resolvePackAsset(rel);
      if (!absPath) {
        res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        res.end("Pack asset not found");
        return;
      }
      fs.readFile(absPath, (err, data) => {
        if (err) {
          res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
          res.end("Pack asset not found");
          return;
        }
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=60",
        });
        res.end(data);
      });
      return;
    }

    if (pathname === "/favicon.ico") {
      res.writeHead(204, SECURITY_HEADERS);
      res.end();
      return;
    }

    // ------------------------------------------------ Static file serving
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method not allowed");
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad request");
      return;
    }

    if (decodedPath.includes("\0")) {
      res.writeHead(403, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    const relStatic = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
    const absFile = path.resolve(resolvedPublicDir, relStatic);
    const insidePublic = absFile === resolvedPublicDir || absFile.startsWith(resolvedPublicDir + path.sep);
    if (!insidePublic) {
      res.writeHead(403, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    fs.readFile(absFile, (err, data) => {
      if (err) {
        res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      const ext = path.extname(absFile).toLowerCase();
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": MIME[ext] || "application/octet-stream",
      });
      if (method === "HEAD") res.end();
      else res.end(data);
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve(undefined);
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const displayHost = host === "127.0.0.1" ? "localhost" : host;
  const url = `http://${displayHost}:${actualPort}`;

  if (!quiet) {
    if (!isLoopbackHost(host)) {
      console.warn(`[kirby-agents] WARNING: binding to non-loopback host "${host}". Prefer 127.0.0.1.`);
    }
    console.log(`[kirby-agents] ready -> ${url} (mode=${mode})`);
    if (packLoader.enabled) {
      console.log(`[kirby-agents] loaded sprite pack "${packLoader.name}" (${Object.keys(packLoader.overrides).length} overrides)`);
    }
    for (const w of packLoader.warnings) {
      console.warn(`[kirby-agents] pack warning: ${w}`);
    }
  }

  if (!noSidebar) {
    registerSidebar({ port: actualPort, host });
  }

  // Periodic stall watchdog (for live mode) & SSE keepalive heartbeat
  const watchdogTimer = mode === "live"
    ? setInterval(() => store.checkStalls(), 10000)
    : null;
  if (watchdogTimer && typeof watchdogTimer.unref === "function") watchdogTimer.unref();

  const heartbeatTimer = setInterval(() => {
    for (const client of store.sseClients) {
      try {
        client.write(": ping\n\n");
      } catch {
        store.sseClients.delete(client);
      }
    }
  }, 25000);
  if (typeof heartbeatTimer.unref === "function") heartbeatTimer.unref();

  if (activeAdapter) {
    activeAdapter.start();
  }

  async function close() {
    if (activeAdapter && typeof activeAdapter.stop === "function") {
      activeAdapter.stop();
    }
    if (watchdogTimer) clearInterval(watchdogTimer);
    clearInterval(heartbeatTimer);
    store.closeAllSseClients();
    await new Promise(resolve => server.close(() => resolve(undefined)));
  }

  return {
    server,
    url,
    port: actualPort,
    host,
    mode,
    store,
    castAllocator,
    packLoader,
    adapter: activeAdapter,
    close,
  };
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);

if (isMain) {
  const argv = process.argv.slice(2);
  const subcmd = argv[0];
  if (subcmd === "setup" || subcmd === "uninstall" || subcmd === "doctor") {
    import("./setup-cli.mjs")
      .then(({ runSetupCli }) => runSetupCli(argv))
      .then((code) => {
        if (typeof code === "number" && code !== 0) process.exitCode = code;
      })
      .catch(err => {
        console.error("[kirby-agents] setup error:", err);
        process.exitCode = 1;
      });
  } else {
    const opts = parseArgs(argv);
    startServer(opts).then((handle) => {
      let shuttingDown = false;
      const shutdown = () => {
        if (shuttingDown) return;
        shuttingDown = true;
        handle.close()
          .catch(() => {})
          .finally(() => { process.exitCode = 0; });
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
    }).catch(err => {
      console.error("[kirby-agents] fatal startup error:", err);
      process.exitCode = 1;
    });
  }
}
