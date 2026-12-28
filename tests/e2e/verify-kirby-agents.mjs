#!/usr/bin/env node
/**
 * Kirby Agents — Headless Chrome CDP End-to-End & Visual Verification Matrix
 *
 * Verifies 1-, 8-, 16-, and 30-agent Waddle Dee Town demo sessions across:
 *   - Desktop viewport (1440x930)
 *   - Narrow sidebar viewports (460x900 and 380x900)
 *
 * Asserts:
 *   - Zero console / runtime exceptions
 *   - Zero horizontal overflow at all viewports
 *   - Exact distinct portrait URLs matching agent count (up to 30 unique permutations)
 *   - Every portrait <img> loads cleanly with naturalWidth > 0
 *   - Clicking the final Star Meadow Pad roster row (e.g. #16 or #30) opens #drawer with exact agent info
 *   - Keyboard Escape closes #drawer cleanly
 *   - Captures verification screenshots to tests/e2e/artifacts/:
 *       kirby-agents-16-desktop.png
 *       kirby-agents-30-desktop.png
 *       kirby-agents-30-sidebar.png
 *       kirby-agents-30-drawer.png
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const ARTIFACT_DIR = path.join(__dirname, "artifacts");
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function findChrome() {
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

async function waitForHttp(url, timeoutMs = 10000) {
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

async function launchChrome(debugPort) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-agents-e2e-"));
  const chrome = spawn(
    findChrome(),
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--no-first-run",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let tabs;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      tabs = await res.json();
      if (tabs?.[0]?.webSocketDebuggerUrl) break;
    } catch {
      /* retry */
    }
    await sleep(200);
  }
  assert(tabs?.[0]?.webSocketDebuggerUrl, "Chrome CDP debugger did not start");

  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl);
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

  await call("Runtime.enable");
  await call("Page.enable");

  return {
    call,
    evaluate,
    waitFor,
    errors,
    async close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      chrome.kill("SIGKILL");
      await sleep(150);
      fs.rmSync(profile, { recursive: true, force: true });
    },
  };
}

async function runScenario(cdp, agentCount, serverPort) {
  cdp.errors.length = 0;
  const server = spawn(
    process.execPath,
    [
      path.join(ROOT, "server", "server.mjs"),
      "--port",
      String(serverPort),
      "--demo",
      "--agents",
      String(agentCount),
      "--no-sidebar",
    ],
    { stdio: "pipe" }
  );

  let stderr = "";
  server.stderr.on("data", (d) => (stderr += d.toString()));

  try {
    const state = await waitForHttp(`http://127.0.0.1:${serverPort}/api/state`);
    assert.equal(
      state.agents.length,
      agentCount,
      `Expected ${agentCount} agents in /api/state, got ${state.agents.length}`
    );

    const setViewport = (width, height) =>
      cdp.call("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });

    await setViewport(1440, 930);
    await cdp.call("Page.navigate", { url: `http://127.0.0.1:${serverPort}/` });

    await cdp.waitFor(
      `document.querySelectorAll('#agent-roster button').length === ${agentCount}`,
      `${agentCount} roster buttons`
    );
    await cdp.waitFor(
      "[...document.querySelectorAll('#agent-roster img')].every(i => i.complete && i.naturalWidth > 0)",
      "all roster portraits loaded"
    );
    // Allow a couple animation frames for Canvas 2D Waddle Dee Town stage to draw sprites
    await sleep(450);

    const portraits = await cdp.evaluate(
      "[...document.querySelectorAll('#agent-roster img')].map(i => i.getAttribute('src'))"
    );
    const uniquePortraits = new Set(portraits);
    assert.equal(
      uniquePortraits.size,
      Math.min(30, agentCount),
      `Expected ${Math.min(30, agentCount)} distinct portraits for ${agentCount} agents, got ${uniquePortraits.size}`
    );

    const desktopOverflow = await cdp.evaluate(
      "document.documentElement.scrollWidth <= window.innerWidth"
    );
    assert.equal(desktopOverflow, true, `Desktop horizontal overflow at ${agentCount} agents`);

    const debug = await cdp.evaluate(
      "(window.__kirbyDebug || window.__officeDebug) ? (window.__kirbyDebug || window.__officeDebug)() : null"
    );
    assert(debug && debug.agentCount === agentCount, "debug hook missing or mismatched");

    if (agentCount === 16 || agentCount === 30) {
      const shot = await cdp.call("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(
        path.join(ARTIFACT_DIR, `kirby-agents-${agentCount}-desktop.png`),
        Buffer.from(shot.data, "base64")
      );
    }

    // Narrow sidebar checks: 460px and 380px
    for (const width of [460, 380]) {
      await setViewport(width, 900);
      await sleep(200);
      const fitsWidth = await cdp.evaluate(
        "document.documentElement.scrollWidth <= window.innerWidth"
      );
      assert.equal(fitsWidth, true, `Horizontal overflow at ${width}px (${agentCount} agents)`);
      const rosterVisible = await cdp.evaluate(
        "document.querySelector('#agent-roster').getBoundingClientRect().top < window.innerHeight"
      );
      assert.equal(rosterVisible, true, `Roster not visible at ${width}px (${agentCount} agents)`);
    }

    if (agentCount === 30) {
      await setViewport(420, 900);
      await sleep(200);
      const shot = await cdp.call("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(
        path.join(ARTIFACT_DIR, "kirby-agents-30-sidebar.png"),
        Buffer.from(shot.data, "base64")
      );
    }

    // Click last agent (on Star Meadow Pad for 16 & 30) -> drawer opens with matching agent name
    await cdp.evaluate("[...document.querySelectorAll('#agent-roster button')].at(-1).click()");
    await cdp.waitFor(
      "!document.querySelector('#drawer').classList.contains('hidden')",
      "drawer opens"
    );
    const drawerName = await cdp.evaluate("document.querySelector('#drawer-name').textContent");
    const lastAgent = state.agents.at(-1);
    assert(
      drawerName && drawerName.includes(lastAgent.name),
      `Drawer name "${drawerName}" did not include "${lastAgent.name}"`
    );

    if (agentCount === 30) {
      await setViewport(1440, 930);
      await sleep(200);
      const shot = await cdp.call("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(
        path.join(ARTIFACT_DIR, "kirby-agents-30-drawer.png"),
        Buffer.from(shot.data, "base64")
      );
    }

    // Keyboard Escape closes drawer
    await cdp.evaluate(
      "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"
    );
    await cdp.waitFor(
      "document.querySelector('#drawer').classList.contains('hidden')",
      "drawer closes on Escape"
    );

    assert.deepEqual(cdp.errors, [], `Runtime console errors: ${cdp.errors.join("; ")}`);

    return {
      agents: agentCount,
      distinctPortraits: uniquePortraits.size,
      lastAgentDrawer: drawerName.trim(),
      viewports: "1440px, 460px, 380px OK",
      consoleErrors: 0,
    };
  } finally {
    server.kill("SIGTERM");
    await sleep(150);
    if (!server.killed) server.kill("SIGKILL");
    if (stderr.trim()) {
      /* keep quiet unless failed */
    }
  }
}

async function main() {
  const counts = process.argv.slice(2).length
    ? process.argv.slice(2).map(Number)
    : [1, 8, 16, 30];
  const cdpPort = 9240 + Math.floor(Math.random() * 40);
  const cdp = await launchChrome(cdpPort);
  const summary = [];

  try {
    let basePort = 18790;
    for (const count of counts) {
      const result = await runScenario(cdp, count, basePort++);
      summary.push(result);
      console.log("PASS", JSON.stringify(result));
    }
  } finally {
    await cdp.close();
  }

  console.log(`\nAll ${summary.length} E2E scenarios passed! Screenshots in ${ARTIFACT_DIR}`);
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
