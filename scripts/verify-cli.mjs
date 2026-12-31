#!/usr/bin/env node
/**
 * Reusable Chrome CDP verification driver for Kirby Agents.
 *
 * Designed for targeted agent and developer verification:
 *   node scripts/verify-cli.mjs doctor [--agents 16] [--viewport 1440x930]
 *   node scripts/verify-cli.mjs state [--agents 16 | --url http://127.0.0.1:8793]
 *   node scripts/verify-cli.mjs filter --status stalled [--search foo] [--agents 30] [--out proof.png]
 *   node scripts/verify-cli.mjs click-agent [--slot 30 | --index -1] [--agents 30] [--out proof.png]
 *   node scripts/verify-cli.mjs invariants [--agents 30] [--viewports 1440x930,460x900,380x900]
 *   node scripts/verify-cli.mjs screenshot --out proof.png [--agents 16] [--viewport 1440x930] [--click-last]
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { checkUiDebugInvariants } from "../server/lifecycle-spec.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Could not find Chrome/Chromium binary. Set CHROME_PATH.");
}

export async function waitForHttp(url, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function removeProfileDir(profile) {
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* best-effort temp directory cleanup */
  }
}

async function spawnChromeAttempt(debugPort) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-agents-cdp-"));
  let stderrTail = "";
  const chrome = spawn(
    findChrome(),
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-dev-shm-usage",
      "--remote-debugging-address=127.0.0.1",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );

  chrome.stderr?.on("data", (chunk) => {
    stderrTail = (stderrTail + String(chunk)).slice(-2000);
  });

  let pageTab = null;
  for (let i = 0; i < 125; i++) {
    if (chrome.exitCode !== null) break;
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const tabs = await res.json();
      if (Array.isArray(tabs)) {
        pageTab = tabs.find((t) => t.type === "page" && t.webSocketDebuggerUrl)
          || tabs.find((t) => t.webSocketDebuggerUrl)
          || null;
        if (pageTab) break;
      }
    } catch {
      /* retry */
    }
    await sleep(200);
  }

  if (!pageTab?.webSocketDebuggerUrl) {
    const detail = `exitCode=${chrome.exitCode}${stderrTail ? ` stderr=${stderrTail.trim().slice(-400)}` : ""}`;
    try { chrome.kill("SIGKILL"); } catch { /* ignore */ }
    await sleep(150);
    removeProfileDir(profile);
    throw new Error(`Chrome CDP debugger did not start on port ${debugPort} (${detail})`);
  }

  return { chrome, profile, wsUrl: pageTab.webSocketDebuggerUrl };
}

export async function launchChrome(debugPort = null) {
  let attempt;
  let lastErr;
  for (let tries = 0; tries < 2; tries++) {
    const port = (tries === 0 && Number.isFinite(debugPort))
      ? debugPort
      : 9300 + Math.floor(Math.random() * 2000);
    try {
      attempt = await spawnChromeAttempt(port);
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!attempt) {
    assert.fail(lastErr?.message || "Chrome CDP debugger did not start");
  }
  const { chrome, profile, wsUrl } = attempt;

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let reqId = 0;
  const pending = new Map();
  const errors = [];

  ws.addEventListener("message", ({ data }) => {
    const msg = JSON.parse(String(data));
    if (msg.method === "Runtime.exceptionThrown") {
      const details = msg.params?.exceptionDetails;
      errors.push(details?.exception?.description || details?.text || "Runtime exception");
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  function call(method, params = {}) {
    const id = ++reqId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const result = await call("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text
      );
    }
    return result.result.value;
  }

  async function waitFor(expression, label = expression, timeoutMs = 12000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(150);
    }
    throw new Error(`Timed out waiting for: ${label}`);
  }

  async function setViewport(width, height) {
    await call("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  async function screenshot(outPath) {
    const shot = await call("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(shot.data, "base64"));
    return path.resolve(outPath);
  }

  await call("Runtime.enable");
  await call("Page.enable");

  return {
    call,
    evaluate,
    waitFor,
    setViewport,
    screenshot,
    errors,
    async close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      try {
        chrome.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      await sleep(200);
      removeProfileDir(profile);
    },
  };
}

export async function withDemoServer({ agents = 16, scenario = null, port = 18820 + Math.floor(Math.random() * 100), replay = null, speed = 20 } = {}, fn) {
  const args = [path.join(ROOT, "server", "server.mjs"), "--port", String(port), "--no-sidebar"];
  if (replay) {
    args.push("--replay", replay, "--speed", String(speed));
  } else {
    args.push("--demo", "--agents", String(agents));
    if (scenario) args.push("--scenario", String(scenario));
  }

  const server = spawn(process.execPath, args, { stdio: "pipe" });
  try {
    const state = await waitForHttp(`http://127.0.0.1:${port}/api/state`);
    return await fn({ url: `http://127.0.0.1:${port}/`, port, state });
  } finally {
    server.kill("SIGTERM");
    await sleep(150);
    if (!server.killed) server.kill("SIGKILL");
  }
}

export async function collectAndVerifyUiInvariants(cdp) {
  const debug = await cdp.evaluate(
    "(window.__kirbyDebug || window.__officeDebug) ? (window.__kirbyDebug || window.__officeDebug)() : null"
  );
  assert(debug, "window.__officeDebug() missing");
  const specViolations = checkUiDebugInvariants(debug);
  const inlineViolations = debug.invariants?.violations || [];
  const allViolations = [...new Set([...specViolations, ...inlineViolations])];
  assert.deepEqual(allViolations, [], `UI invariant violations: ${allViolations.join("; ")}`);
  assert.deepEqual(cdp.errors, [], `Runtime console errors: ${cdp.errors.join("; ")}`);
  return debug;
}

export async function runUiInteractionFuzz(cdp) {
  await cdp.evaluate(`(() => {
    const ws = document.querySelector('#workspace');
    if (ws && ws.dataset.roster !== 'open') {
      document.querySelector('#roster-toggle')?.click();
    }
  })()`);
  await sleep(100);

  const filters = ["attention", "working", "completed", "failed", "stalled", "all"];
  for (const f of filters) {
    await cdp.evaluate(
      `document.querySelector('[data-filter=${JSON.stringify(f)}]')?.click()`
    );
    await sleep(60);
    await collectAndVerifyUiInvariants(cdp);
  }

  // Search box cycle (matching + empty + clear)
  for (const query of ["kirby", "zzzz-no-match", ""]) {
    await cdp.evaluate(`(() => {
      const el = document.querySelector('#roster-search');
      if (!el) return;
      el.value = ${JSON.stringify(query)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(60);
    await collectAndVerifyUiInvariants(cdp);
  }

  // Open first and last roster rows, then Escape
  for (const idx of [0, -1]) {
    const clicked = await cdp.evaluate(`(() => {
      const ws = document.querySelector('#workspace');
      if (ws && ws.dataset.roster !== 'open') {
        document.querySelector('#roster-toggle')?.click();
      }
      const btns = [...document.querySelectorAll('#agent-roster button')];
      const target = btns.at(${idx});
      if (!target) return false;
      target.click();
      return true;
    })()`);
    if (clicked) {
      await cdp.waitFor("!document.querySelector('#drawer').classList.contains('hidden')", "drawer opens");
      await collectAndVerifyUiInvariants(cdp);
      await cdp.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      await cdp.waitFor("document.querySelector('#drawer').classList.contains('hidden')", "drawer closes");
    }
  }

  return await collectAndVerifyUiInvariants(cdp);
}

function parseViewport(spec = "1440x930") {
  const [w, h] = String(spec).split("x").map(Number);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 200 || h < 200) {
    throw new Error(`Invalid viewport "${spec}". Expected WIDTHxHEIGHT (e.g. 1440x930).`);
  }
  return { width: w, height: h };
}

function parseCliArgs(argv) {
  const cmd = argv[0] || "doctor";
  const opts = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq > 0) {
      opts[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      opts[arg.slice(2)] = argv[++i];
    } else {
      opts[arg.slice(2)] = true;
    }
  }
  return { cmd, opts };
}

async function runWithTarget(opts, fn) {
  const cdp = await launchChrome();
  try {
    if (opts.url) {
      const url = opts.url.endsWith("/") ? opts.url : `${opts.url}/`;
      const state = await waitForHttp(`${url}api/state`);
      return await fn({ cdp, url, state });
    }
    const agents = Number(opts.agents || 16);
    return await withDemoServer(
      { agents, scenario: opts.scenario || null, replay: opts.replay || null, speed: Number(opts.speed || 20) },
      async ({ url, state }) => fn({ cdp, url, state })
    );
  } finally {
    await cdp.close();
  }
}

async function openAndWaitReady(cdp, url, expectedAgents, viewportSpec = "1440x930", { dynamic = false } = {}) {
  const { width, height } = parseViewport(viewportSpec);
  await cdp.setViewport(width, height);
  await cdp.call("Page.navigate", { url });
  if (expectedAgents > 0) {
    const op = dynamic ? ">=" : "===";
    await cdp.waitFor(
      `window.__officeDebug && window.__officeDebug().agentCount ${op} ${expectedAgents}`,
      `${op} ${expectedAgents} agents ready`
    );
  }
  await sleep(350);
}

async function main() {
  const { cmd, opts } = parseCliArgs(process.argv.slice(2));
  const dynamic = Boolean(opts.replay || opts.url);
  const result = await runWithTarget(opts, async ({ cdp, url, state }) => {
    const expected = state.agents.length;

    if (cmd === "doctor") {
      await openAndWaitReady(cdp, url, expected, opts.viewport || "1440x930", { dynamic });
      const overflow = await cdp.evaluate("document.documentElement.scrollWidth > window.innerWidth");
      assert.equal(overflow, false, "Horizontal overflow detected");
      const debug = await collectAndVerifyUiInvariants(cdp);
      return {
        ok: true,
        command: "doctor",
        url,
        agentCount: debug.agentCount,
        rosterCount: debug.rosterCount,
        invariants: debug.invariants,
        consoleErrors: cdp.errors.length,
      };
    }

    if (cmd === "state") {
      await openAndWaitReady(cdp, url, expected, opts.viewport || "1440x930", { dynamic });
      return await collectAndVerifyUiInvariants(cdp);
    }

    if (cmd === "filter") {
      const status = String(opts.status || "all");
      await openAndWaitReady(cdp, url, expected, opts.viewport || "1440x930", { dynamic });
      await cdp.evaluate(`document.querySelector('[data-filter=${JSON.stringify(status)}]')?.click()`);
      if (opts.search) {
        await cdp.evaluate(`(() => {
          const el = document.querySelector('#roster-search');
          el.value = ${JSON.stringify(String(opts.search))};
          el.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
      }
      await sleep(120);
      const debug = await collectAndVerifyUiInvariants(cdp);
      const outPath = opts.out ? await cdp.screenshot(String(opts.out)) : null;
      return {
        ok: true,
        command: "filter",
        activeFilter: debug.activeFilter,
        searchQuery: debug.searchQuery,
        rosterCount: debug.rosterCount,
        agentCount: debug.agentCount,
        screenshot: outPath,
      };
    }

    if (cmd === "click-agent") {
      await openAndWaitReady(cdp, url, expected, opts.viewport || "1440x930", { dynamic });
      if (opts.slot) {
        const slotNum = Number(opts.slot);
        const found = await cdp.evaluate(`(() => {
          const debug = window.__officeDebug();
          const target = debug.agents.find(a => a.slot === ${slotNum});
          if (!target) return false;
          const btn = document.querySelector('#agent-roster button[data-agent-id=' + JSON.stringify(target.id) + ']');
          if (!btn) return false;
          btn.click();
          return true;
        })()`);
        assert.equal(found, true, `Could not find roster button for slot #${slotNum}`);
      } else {
        const index = opts.index !== undefined ? Number(opts.index) : -1;
        await cdp.evaluate(`[...document.querySelectorAll('#agent-roster button')].at(${index}).click()`);
      }
      await cdp.waitFor("!document.querySelector('#drawer').classList.contains('hidden')", "drawer opens");
      const drawerName = await cdp.evaluate("document.querySelector('#drawer-name').textContent");
      const debugOpen = await collectAndVerifyUiInvariants(cdp);
      const outPath = opts.out ? await cdp.screenshot(String(opts.out)) : null;
      await cdp.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      await cdp.waitFor("document.querySelector('#drawer').classList.contains('hidden')", "drawer closes");
      return {
        ok: true,
        command: "click-agent",
        drawerName: drawerName.trim(),
        selectedAgentId: debugOpen.selectedAgentId,
        escapeClosed: true,
        screenshot: outPath,
      };
    }

    if (cmd === "invariants") {
      const viewports = String(opts.viewports || "1440x930,460x900,380x900").split(",");
      await openAndWaitReady(cdp, url, expected, viewports[0], { dynamic });
      const checked = [];
      for (const vp of viewports) {
        const { width, height } = parseViewport(vp);
        await cdp.setViewport(width, height);
        await sleep(150);
        const overflow = await cdp.evaluate("document.documentElement.scrollWidth > window.innerWidth");
        assert.equal(overflow, false, `Horizontal overflow at ${vp}`);
        await collectAndVerifyUiInvariants(cdp);
        checked.push(vp);
      }
      const afterFuzz = await runUiInteractionFuzz(cdp);
      return {
        ok: true,
        command: "invariants",
        viewports: checked,
        agentCount: afterFuzz.agentCount,
        invariants: afterFuzz.invariants,
        fuzzPassed: true,
      };
    }

    if (cmd === "screenshot") {
      assert(opts.out, "screenshot command requires --out <path>");
      await openAndWaitReady(cdp, url, expected, opts.viewport || "1440x930", { dynamic });
      if (opts["click-last"]) {
        await cdp.evaluate("[...document.querySelectorAll('#agent-roster button')].at(-1).click()");
        await cdp.waitFor("!document.querySelector('#drawer').classList.contains('hidden')", "drawer opens");
      }
      const debug = await collectAndVerifyUiInvariants(cdp);
      const saved = await cdp.screenshot(String(opts.out));
      return { ok: true, command: "screenshot", screenshot: saved, agentCount: debug.agentCount };
    }

    throw new Error(`Unknown command "${cmd}". Use: doctor | state | filter | click-agent | invariants | screenshot`);
  });

  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("VERIFY CLI FAILED:", err.message || err);
    process.exit(1);
  });
}
