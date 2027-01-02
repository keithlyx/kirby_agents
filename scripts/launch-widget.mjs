#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Parse a bounded integer flag value, falling back to defaultValue when invalid.
 * @param {string | undefined} raw
 * @param {number} defaultValue
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function parseBoundedInt(raw, defaultValue, min, max) {
  if (raw === undefined) return defaultValue;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) return defaultValue;
  return n;
}

/**
 * Parse CLI arguments for the chromeless widget launcher.
 * @param {string[]} [argv]
 * @returns {{ port: number, width: number, height: number, demo: boolean, activeOnly: boolean, noBrowser: boolean, browser: "auto" | "chrome" | "edge" }}
 */
export function parseWidgetArgs(argv = process.argv.slice(2)) {
  let explicitPort = false;
  let port = 8793;
  let width = 420;
  let height = 860;
  let demo = false;
  let activeOnly = false;
  let noBrowser = false;
  /** @type {"auto" | "chrome" | "edge"} */
  let browser = "auto";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--demo") {
      demo = true;
    } else if (arg === "--active-only") {
      activeOnly = true;
    } else if (arg === "--no-browser") {
      noBrowser = true;
    } else if (arg === "--browser") {
      const next = (argv[++i] || "").toLowerCase();
      if (next === "chrome" || next === "edge") browser = next;
    } else if (arg.startsWith("--browser=")) {
      const val = arg.slice("--browser=".length).toLowerCase();
      if (val === "chrome" || val === "edge") browser = val;
    } else if (arg === "--port") {
      const next = argv[++i];
      explicitPort = true;
      port = parseBoundedInt(next, 8793, 1024, 65535);
    } else if (arg.startsWith("--port=")) {
      explicitPort = true;
      port = parseBoundedInt(arg.slice("--port=".length), 8793, 1024, 65535);
    } else if (arg === "--width") {
      width = parseBoundedInt(argv[++i], 420, 280, 3840);
    } else if (arg.startsWith("--width=")) {
      width = parseBoundedInt(arg.slice("--width=".length), 420, 280, 3840);
    } else if (arg === "--height") {
      height = parseBoundedInt(argv[++i], 860, 360, 2160);
    } else if (arg.startsWith("--height=")) {
      height = parseBoundedInt(arg.slice("--height=".length), 860, 360, 2160);
    }
  }

  if (demo && !explicitPort) {
    port = 8792;
  }

  return { port, width, height, demo, activeOnly, noBrowser, browser };
}

/**
 * Build the loopback URL for the mini-window widget.
 * @param {{ port: number, activeOnly?: boolean }} opts
 * @returns {string}
 */
export function buildWidgetUrl(opts) {
  const query = opts.activeOnly ? "?activeOnly=1" : "";
  return `http://127.0.0.1:${opts.port}/${query}`;
}

/**
 * Build Chromium --app mode launch flags for a chromeless mini-window.
 * Uses a dedicated --user-data-dir so --window-size is respected even when Chrome/Edge is already running.
 * @param {string} _browserPath
 * @param {string} url
 * @param {number} width
 * @param {number} height
 * @param {string} [profileDir]
 * @returns {string[]}
 */
export function buildBrowserLaunchArgs(
  _browserPath,
  url,
  width,
  height,
  profileDir = path.join(os.homedir(), ".kirby-agents", "widget-profile"),
) {
  return [
    `--app=${url}`,
    `--window-size=${width},${height}`,
    "--new-window",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
  ];
}

/**
 * Locate an installed Chrome, Edge, or Chromium executable for --app mode.
 * @param {NodeJS.Platform} [platform]
 * @param {(p: string) => boolean} [existsFn]
 * @param {NodeJS.ProcessEnv} [env]
 * @param {"auto" | "chrome" | "edge"} [preferred]
 * @returns {string | null}
 */
export function findAppBrowser(
  platform = process.platform,
  existsFn = fs.existsSync,
  env = process.env,
  preferred = "auto",
) {
  /** @type {string[]} */
  const chromeCandidates = [];
  /** @type {string[]} */
  const edgeCandidates = [];
  /** @type {string[]} */
  const otherCandidates = [];

  if (platform === "win32") {
    const pf = env.PROGRAMFILES || "C:\\Program Files";
    const pf86 = env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const localApp = env.LOCALAPPDATA || "";
    chromeCandidates.push(
      path.win32.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.win32.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
    );
    edgeCandidates.push(
      path.win32.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.win32.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
    );
    if (localApp) {
      chromeCandidates.push(path.win32.join(localApp, "Google", "Chrome", "Application", "chrome.exe"));
      edgeCandidates.push(path.win32.join(localApp, "Microsoft", "Edge", "Application", "msedge.exe"));
    }
  } else if (platform === "darwin") {
    chromeCandidates.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
    edgeCandidates.push("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
    otherCandidates.push("/Applications/Chromium.app/Contents/MacOS/Chromium");
  } else {
    const dirs = (env.PATH || "").split(path.delimiter).filter(Boolean);
    for (const dir of dirs) chromeCandidates.push(path.posix.join(dir, "google-chrome"));
    for (const dir of dirs) edgeCandidates.push(path.posix.join(dir, "microsoft-edge"));
    for (const bin of ["chromium", "chromium-browser"]) {
      for (const dir of dirs) otherCandidates.push(path.posix.join(dir, bin));
    }
  }

  const ordered = preferred === "edge"
    ? [...edgeCandidates, ...chromeCandidates, ...otherCandidates]
    : [...chromeCandidates, ...edgeCandidates, ...otherCandidates];

  for (const candidate of ordered) {
    if (existsFn(candidate)) return candidate;
  }
  return null;
}

/**
 * Probe /api/health on loopback with a short timeout.
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function isBridgeHealthy(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: "127.0.0.1", port, path: "/api/health", timeout: 1000 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

/**
 * Wait until /api/health responds or timeoutMs elapses.
 * @param {number} port
 * @param {number} timeoutMs
 * @returns {Promise<boolean>}
 */
async function waitForBridge(port, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isBridgeHealthy(port)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

/**
 * Open the URL in the OS default browser as a fallback when no Chromium binary is found.
 * @param {string} url
 */
function openDefaultBrowser(url) {
  if (process.platform === "win32") {
    const child = spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
  } else if (process.platform === "darwin") {
    const child = spawn("open", [url], { detached: true, stdio: "ignore" });
    child.unref();
  } else {
    const child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
    child.unref();
  }
}

async function main() {
  const opts = parseWidgetArgs(process.argv.slice(2));
  const url = buildWidgetUrl(opts);
  const serverPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "server", "server.mjs");

  let started = false;
  if (!(await isBridgeHealthy(opts.port))) {
    const serverArgs = [serverPath, "--port", String(opts.port)];
    if (opts.demo) {
      serverArgs.push("--demo", "--agents", "6", "--scenario", "hybrid");
    }
    const serverProc = spawn(process.execPath, serverArgs, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    serverProc.unref();
    started = await waitForBridge(opts.port, 5000);
    if (!started) {
      console.error(`Kirby Agents bridge did not respond at http://127.0.0.1:${opts.port}/api/health within 5s.`);
      process.exitCode = 1;
      return;
    }
  }

  if (!opts.noBrowser) {
    const browser = findAppBrowser(process.platform, fs.existsSync, process.env, opts.browser);
    if (browser) {
      const profileDir = path.join(os.homedir(), ".kirby-agents", "widget-profile");
      fs.mkdirSync(profileDir, { recursive: true });
      const child = spawn(browser, buildBrowserLaunchArgs(browser, url, opts.width, opts.height, profileDir), {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
    } else {
      openDefaultBrowser(url);
    }
  }

  const action = opts.noBrowser ? "bridge ready" : "widget opened";
  const bridgeNote = started ? " (bridge started)" : " (bridge already running)";
  console.log(`Kirby Agents ${action} -> ${url}${bridgeNote}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
