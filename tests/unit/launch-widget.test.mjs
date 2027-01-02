import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBrowserLaunchArgs,
  buildWidgetUrl,
  findAppBrowser,
  parseWidgetArgs,
} from "../../scripts/launch-widget.mjs";

test("parseWidgetArgs handles defaults, --demo, explicit sizes, --active-only, and invalid ports", () => {
  assert.deepEqual(parseWidgetArgs([]), {
    port: 8793,
    width: 420,
    height: 860,
    demo: false,
    activeOnly: false,
    noBrowser: false,
  });

  assert.equal(parseWidgetArgs(["--demo"]).port, 8792);
  assert.equal(parseWidgetArgs(["--demo", "--port", "9001"]).port, 9001);
  assert.equal(parseWidgetArgs(["--port=8800"]).port, 8800);
  assert.equal(parseWidgetArgs(["--port", "not-a-number"]).port, 8793);
  assert.equal(parseWidgetArgs(["--port", "80"]).port, 8793);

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

test("buildBrowserLaunchArgs builds Chromium app-mode flags", () => {
  assert.deepEqual(
    buildBrowserLaunchArgs("C:\\msedge.exe", "http://127.0.0.1:8793/", 420, 860),
    ["--app=http://127.0.0.1:8793/", "--window-size=420,860", "--new-window"],
  );
});

test("findAppBrowser locates Edge or Chrome on mocked Windows and macOS paths", () => {
  const winEdge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  assert.equal(
    findAppBrowser("win32", (p) => p === winEdge, {
      PROGRAMFILES: "C:\\Program Files",
      "PROGRAMFILES(X86)": "C:\\Program Files (x86)",
      LOCALAPPDATA: "C:\\Users\\test\\AppData\\Local",
    }),
    winEdge,
  );

  const macChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  assert.equal(
    findAppBrowser("darwin", (p) => p === macChrome, {}),
    macChrome,
  );

  assert.equal(findAppBrowser("darwin", () => false, {}), null);
});
