import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_CSS_LINES,
  MAX_JS_LINES,
  checkDomIdParity,
  checkFileGuardrails,
  stripJsComments,
} from "../../scripts/check-guardrails.mjs";

test("stripJsComments strips line and block comments without breaking strings or line count", () => {
  const src = [
    "// NEVER uses innerHTML",
    'const ok = "/* not a comment */";',
    "/* block",
    "   innerHTML comment */",
    "const x = 1;",
  ].join("\n");
  const stripped = stripJsComments(src);
  assert.equal(stripped.split("\n").length, src.split("\n").length);
  assert.equal(stripped.includes("innerHTML"), false);
  assert.equal(stripped.includes('"/* not a comment */"'), true);
});

test("checkFileGuardrails catches XSS sinks in public/js while allowing comments", () => {
  const cleanWithComment = `// NEVER uses innerHTML; textContent only\nel.textContent = value;\n`;
  assert.deepEqual(checkFileGuardrails("public/js/roster.js", cleanWithComment), []);

  const badHtml = `export function render(el, v) {\n  el.innerHTML = v;\n  el.insertAdjacentHTML("beforeend", v);\n  eval("1+1");\n}\n`;
  const hits = checkFileGuardrails("public/js/bad.js", badHtml);
  assert.equal(hits.length, 3);
  assert.ok(hits.every((h) => h.rule === "no-unsafe-dom-xss"));
});

test("checkFileGuardrails enforces client/server/adapter module boundaries", () => {
  const clientImportingServer = `import { createSessionStore } from "../server/session-store.mjs";\nimport fs from "node:fs";\n`;
  const clientHits = checkFileGuardrails("public/js/leak.js", clientImportingServer);
  assert.equal(clientHits.length, 2);
  assert.ok(clientHits.every((h) => h.rule === "client-server-boundary"));

  const serverImportingClient = `import { Office } from "../public/js/actors.js";\n`;
  const serverHits = checkFileGuardrails("server/leak.mjs", serverImportingClient);
  assert.equal(serverHits.length, 1);
  assert.equal(serverHits[0].rule, "server-client-boundary");

  const adapterImportingServer = `import { startServer } from "../server.mjs";\n`;
  const adapterHits = checkFileGuardrails("server/adapters/bad.mjs", adapterImportingServer);
  assert.equal(adapterHits.length, 1);
  assert.equal(adapterHits[0].rule, "adapter-boundary");
});

test("checkFileGuardrails flags debugger statements and TODO/FIXME/HACK markers", () => {
  const messy = `export function run() {\n  // TODO: fix timing later\n  debugger;\n}\n`;
  const hits = checkFileGuardrails("server/messy.mjs", messy);
  const rules = hits.map((h) => h.rule).sort();
  assert.deepEqual(rules, ["no-debugger", "no-workaround-markers"]);
});

test("checkFileGuardrails enforces max-file-lines cap on JS/MJS and CSS files", () => {
  const okJs = `${"const x = 1;\n".repeat(MAX_JS_LINES)}`;
  assert.deepEqual(checkFileGuardrails("public/js/ok.js", okJs), []);

  const hugeJs = `${"const x = 1;\n".repeat(MAX_JS_LINES + 1)}`;
  const jsHits = checkFileGuardrails("server/huge.mjs", hugeJs);
  assert.equal(jsHits.length, 1);
  assert.equal(jsHits[0].rule, "max-file-lines");

  const okCss = `${".a { color: pink; }\n".repeat(MAX_CSS_LINES)}`;
  assert.deepEqual(checkFileGuardrails("public/css/ok.css", okCss), []);

  const hugeCss = `${".a { color: pink; }\n".repeat(MAX_CSS_LINES + 1)}`;
  const cssHits = checkFileGuardrails("public/css/huge.css", hugeCss);
  assert.equal(cssHits.length, 1);
  assert.equal(cssHits[0].rule, "max-file-lines");
});

test("checkDomIdParity validates literal getElementById calls against HTML ids and ignores comments", () => {
  const html = `<main><canvas id="office-canvas"></canvas><button id='mode-toggle'></button></main>`;
  const okJs = [
    {
      file: "public/js/ok.js",
      source: [
        'const c = document.getElementById("office-canvas");',
        "const b = document.getElementById('mode-toggle');",
        '// document.getElementById("commented-out-id");',
      ].join("\n"),
    },
  ];
  assert.deepEqual(checkDomIdParity(html, okJs), []);

  const badJs = [
    {
      file: "public/js/bad.js",
      source: [
        'const c = document.getElementById("office-canvas");',
        'const missing = document.getElementById("renamed-control");',
      ].join("\n"),
    },
  ];
  const hits = checkDomIdParity(html, badJs);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].rule, "dom-id-parity");
  assert.equal(hits[0].file, "public/js/bad.js");
  assert.equal(hits[0].line, 2);
  assert.match(hits[0].message, /renamed-control/);
});
