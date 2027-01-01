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

  return {
    port: Number(opt("port", 8793)),
    host: String(opt("host", "127.0.0.1")),
    demo: argv.includes("--demo"),
    agents: Number(opt("agents", 16)),
    scenario: opt("scenario", null),
    replay: opt("replay", null),
    speed: Number(opt("speed", 20)),
    harness: String(opt("harness", "auto")),
    sessionsDir: opt("sessions-dir", path.join(os.homedir(), ".codex", "sessions")),
    antigravityDir: opt("antigravity-dir", null),
    opencodeDir: opt("opencode-dir", defaultOpenCodeDir()),
    claudeDir: opt("claude-dir", path.join(os.homedir(), ".claude", "projects")),
    geminiDir: opt("gemini-dir", path.join(os.homedir(), ".gemini", "tmp")),
    allSessions: argv.includes("--all-sessions"),
    redact: argv.includes("--redact") || process.env.KIRBY_AGENTS_REDACT === "1",
    webhookUrl: String(opt("webhook-url", process.env.KIRBY_AGENTS_WEBHOOK_URL || "")),
    collisionMode,
    stallMinutes: Number(opt("stall-minutes", 5)),
    pack: opt("pack", null),
    packDir: opt("pack-dir", null),
    noSidebar: argv.includes("--no-sidebar"),
  };
}

/**
 * Best-effort cross-platform registration for the Codex desktop sidebar
 * (Windows %APPDATA%/Codex* and macOS ~/Library/Application Support/Codex*).
 * Never fatal.
 */
export function registerSidebar({ port, host = "127.0.0.1" } = {}) {
  const displayHost = host === "127.0.0.1" ? "localhost" : host;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="150" viewBox="0 0 240 150">',
    '<rect width="240" height="150" rx="12" fill="#8fd6ff"/>',
    '<ellipse cx="52" cy="30" rx="22" ry="10" fill="#ffffff" opacity="0.9"/>',
    '<ellipse cx="192" cy="28" rx="26" ry="11" fill="#ffffff" opacity="0.9"/>',
    '<ellipse cx="64" cy="136" rx="96" ry="42" fill="#7dd677"/>',
    '<ellipse cx="188" cy="138" rx="98" ry="44" fill="#5ec467"/>',
    '<polygon points="168,36 173,46 184,48 176,55 178,66 168,60 158,66 160,55 152,48 163,46" fill="#ffd94a" stroke="#5c3918" stroke-width="2.5"/>',
    '<ellipse cx="106" cy="94" rx="11" ry="6" fill="#d93268" stroke="#472840" stroke-width="3"/>',
    '<ellipse cx="134" cy="94" rx="11" ry="6" fill="#d93268" stroke="#472840" stroke-width="3"/>',
    '<circle cx="120" cy="68" r="26" fill="#ff9ec4" stroke="#472840" stroke-width="4"/>',
    '<ellipse cx="111" cy="63" rx="3.5" ry="6" fill="#2b1b2e"/>',
    '<ellipse cx="129" cy="63" rx="3.5" ry="6" fill="#2b1b2e"/>',
    '<circle cx="111" cy="60" r="1.5" fill="#ffffff"/>',
    '<circle cx="129" cy="60" r="1.5" fill="#ffffff"/>',
    '<ellipse cx="102" cy="72" rx="5" ry="3" fill="#ff5f96"/>',
    '<ellipse cx="138" cy="72" rx="5" ry="3" fill="#ff5f96"/>',
    '<text x="16" y="120" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="14" font-weight="700" fill="#253428">Kirby Agents</text>',
    `<text x="16" y="136" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="10" fill="#2f4a36">Waddle Dee Town · ${displayHost}:${port}</text>`,
    "</svg>",
  ].join("");

  const now = Date.now();
  const entry = {
    hiddenRouteUrls: [],
    lastOpenedAt: null,
    lastRunningAt: now,
    lastSeenAt: now,
    previewImageDataUrl: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"),
    routes: [],
    title: "Kirby Agents · Waddle Dee Town Plaza",
    url: `http://${displayHost}:${port}/`,
  };

  const candidates = [];
  if (process.platform === "win32" || process.env.APPDATA || process.env.LOCALAPPDATA) {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    candidates.push(
      { label: "Windows Codex", file: path.join(appData, "Codex", "browser-sidebar-local-servers.json") },
      { label: "Windows Codex (Dev)", file: path.join(appData, "Codex (Dev)", "browser-sidebar-local-servers.json") },
      { label: "Windows ChatGPT", file: path.join(appData, "ChatGPT", "browser-sidebar-local-servers.json") },
      { label: "Windows ChatGPT (Local)", file: path.join(localAppData, "ChatGPT", "browser-sidebar-local-servers.json") }
    );
  }
  const macBase = path.join(os.homedir(), "Library", "Application Support");
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  candidates.push(
    { label: "macOS Codex", file: path.join(macBase, "Codex", "browser-sidebar-local-servers.json") },
    { label: "macOS Codex (Dev)", file: path.join(macBase, "Codex (Dev)", "browser-sidebar-local-servers.json") },
    { label: "macOS ChatGPT", file: path.join(macBase, "ChatGPT", "browser-sidebar-local-servers.json") },
    { label: "Linux ChatGPT", file: path.join(xdgConfig, "ChatGPT", "browser-sidebar-local-servers.json") },
    { label: "Linux Codex", file: path.join(xdgConfig, "Codex", "browser-sidebar-local-servers.json") }
  );

  const registered = [];
  for (const { label, file } of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!Array.isArray(data.servers)) data.servers = [];
      const idx = data.servers.findIndex(s => s && s.url === entry.url);
      if (idx >= 0) {
        data.servers[idx] = {
          ...data.servers[idx],
          lastRunningAt: entry.lastRunningAt,
          lastSeenAt: entry.lastSeenAt,
          title: entry.title,
          previewImageDataUrl: entry.previewImageDataUrl,
        };
      } else {
        data.servers.push(entry);
      }
      const tmp = `${file}.kirby-agents-tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, file);
      registered.push(label);
    } catch {
      /* best-effort, never fatal */
    }
  }
  return registered;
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
      resolve();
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
    await new Promise(resolve => server.close(() => resolve()));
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
    startServer(opts).catch(err => {
      console.error("[kirby-agents] fatal startup error:", err);
      process.exitCode = 1;
    });
  }
}
