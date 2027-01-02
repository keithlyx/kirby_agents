import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBrowserLaunchArgs,
  buildWidgetUrl,
  findAppBrowser,
  parseWidgetArgs,
} from "../../scripts/launch-widget.mjs";

test("parseWidgetArgs handles defaults, --demo, explicit sizes, --browser, --active-only, and invalid ports", () => {
  assert.deepEqual(parseWidgetArgs([]), {
    port: 8793,
    width: 420,
    height: 860,
    demo: false,
    activeOnly: false,
    noBrowser: false,
    browser: "auto",
  });

  assert.equal(parseWidgetArgs(["--demo"]).port, 8792);
  assert.equal(parseWidgetArgs(["--demo", "--port", "9001"]).port, 9001);
  assert.equal(parseWidgetArgs(["--port=8800"]).port, 8800);
  assert.equal(parseWidgetArgs(["--port", "not-a-number"]).port, 8793);
  assert.equal(parseWidgetArgs(["--port", "80"]).port, 8793);
  assert.equal(parseWidgetArgs(["--browser", "edge"]).browser, "edge");
  assert.equal(parseWidgetArgs(["--browser=chrome"]).browser, "chrome");
  assert.equal(parseWidgetArgs(["--browser", "unknown"]).browser, "auto");

  const custom = parseWidgetArgs(["--width", "390", "--height=780", "--active-only", "--no-browser"]);
  assert.equal(custom.width, 390);
  assert.equal(custom.height, 780);
  assert.equal(custom.activeOnly, true);
  assert.equal(custom.noBrowser, true);
});

test("buildWidgetUrl formats loopback URL with optional activeOnly query param", () => {
  assert.equal(buildWidgetUrl({ port: 8793, activeOnly: false }), "http://127.0.0.1:8793/");
  assert.equal(buildWidgetUrl({ port: 8792, activeOnly: true }), "http://127.0.0.1:8792/?activeOnly=1");
});

test("buildBrowserLaunchArgs builds Chromium app-mode flags with isolated profile", () => {
  assert.deepEqual(
    buildBrowserLaunchArgs("C:\\chrome.exe", "http://127.0.0.1:8793/", 420, 860, "C:\\tmp\\kirby-profile"),
    [
      "--app=http://127.0.0.1:8793/",
      "--window-size=420,860",
      "--new-window",
      "--user-data-dir=C:\\tmp\\kirby-profile",
      "--no-first-run",
      "--no-default-browser-check",
    ],
  );
});

test("findAppBrowser prefers Chrome before Edge on Windows and honors explicit preference", () => {
  const winChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const winEdge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  const env = {
    PROGRAMFILES: "C:\\Program Files",
    "PROGRAMFILES(X86)": "C:\\Program Files (x86)",
    LOCALAPPDATA: "C:\\Users\\test\\AppData\\Local",
  };
  const bothInstalled = (p) => p === winChrome || p === winEdge;

  assert.equal(findAppBrowser("win32", bothInstalled, env), winChrome);
  assert.equal(findAppBrowser("win32", bothInstalled, env, "edge"), winEdge);
  assert.equal(findAppBrowser("win32", (p) => p === winEdge, env), winEdge);

  const macChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  assert.equal(findAppBrowser("darwin", (p) => p === macChrome, {}), macChrome);
  assert.equal(findAppBrowser("darwin", () => false, {}), null);
});
