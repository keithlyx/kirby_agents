#!/usr/bin/env node
/**
 * Deterministic static guardrails for Kirby Agents.
 *
 * Enforces architectural, security, boundary, and doc-parity invariants
 * without external dependencies so every correction becomes a permanent check.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CLIENT_STATES } from "../server/lifecycle-spec.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");

export const MAX_JS_LINES = 800;
export const MAX_CSS_LINES = 850;

/**
 * Strips JS/MJS comments while preserving line numbers so pattern checks
 * only inspect executable code (not prose comments).
 *
 * @param {string} source
 * @returns {string}
 */
export function stripJsComments(source) {
  let out = "";
  let i = 0;
  const n = source.length;
  let quote = null;

  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : "";

    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < n) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < n && source[i] !== "\n") i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
    }
    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Checks a single runtime JS/MJS/CSS file's content against security, boundary,
 * and maintainability (file-size) rules.
 *
 * @param {string} relPath POSIX-style path relative to repo root
 * @param {string} rawSource
 * @returns {Array<{ rule: string, file: string, line: number, message: string }>}
 */
export function checkFileGuardrails(relPath, rawSource) {
  const normalizedPath = relPath.replaceAll("\\", "/");
  const violations = [];
  const rawLines = rawSource.split("\n");
  const lineCount = rawSource.endsWith("\n") ? rawLines.length - 1 : rawLines.length;

  const isClientJs = normalizedPath.startsWith("public/js/");
  const isServerJs = normalizedPath.startsWith("server/");
  const isAdapterJs = normalizedPath.startsWith("server/adapters/");
  const isClientCss = normalizedPath.startsWith("public/css/") && normalizedPath.endsWith(".css");

  if (isClientCss) {
    if (lineCount > MAX_CSS_LINES) {
      violations.push({
        rule: "max-file-lines",
        file: normalizedPath,
        line: MAX_CSS_LINES + 1,
        message: `Stylesheet has ${lineCount} lines (limit ${MAX_CSS_LINES}); split into modular @import stylesheets.`,
      });
    }
    return violations;
  }

  if ((isClientJs || isServerJs) && lineCount > MAX_JS_LINES) {
    violations.push({
      rule: "max-file-lines",
      file: normalizedPath,
      line: MAX_JS_LINES + 1,
      message: `Module has ${lineCount} lines (limit ${MAX_JS_LINES}); split by responsibility into focused modules.`,
    });
  }

  const codeOnly = stripJsComments(rawSource);
  const codeLines = codeOnly.split("\n");

  // 1. XSS & dynamic-eval ban in browser UI modules
  if (isClientJs) {
    const xssPatterns = [
      { re: /\.\s*innerHTML\b/, label: "innerHTML" },
      { re: /\.\s*outerHTML\b/, label: "outerHTML" },
      { re: /\.\s*insertAdjacentHTML\s*\(/, label: "insertAdjacentHTML" },
      { re: /\bdocument\s*\.\s*write\s*\(/, label: "document.write" },
      { re: /\beval\s*\(/, label: "eval()" },
      { re: /\bnew\s+Function\s*\(/, label: "new Function()" },
    ];
    codeLines.forEach((line, idx) => {
      for (const { re, label } of xssPatterns) {
        if (re.test(line)) {
          violations.push({
            rule: "no-unsafe-dom-xss",
            file: normalizedPath,
            line: idx + 1,
            message: `Forbidden ${label} in client UI; use textContent and DOM builders instead.`,
          });
        }
      }
    });
  }

  // 2. Module & process boundary enforcement
  const importRegex = /\b(?:import|export)\b[^"'\n]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  codeLines.forEach((line, idx) => {
    let match;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(line)) !== null) {
      const spec = match[1] || match[2] || "";
      if (isClientJs && (spec.startsWith("node:") || spec.includes("/server/") || spec.includes("../server"))) {
        violations.push({
          rule: "client-server-boundary",
          file: normalizedPath,
          line: idx + 1,
          message: `Client module must not import server/Node module "${spec}".`,
        });
      }
      if (isServerJs && (spec.includes("/public/") || spec.includes("../public"))) {
        violations.push({
          rule: "server-client-boundary",
          file: normalizedPath,
          line: idx + 1,
          message: `Server module must not import browser UI module "${spec}".`,
        });
      }
      if (isAdapterJs && /(?:^|\/)(?:server|mcp)\.mjs$/.test(spec)) {
        violations.push({
          rule: "adapter-boundary",
          file: normalizedPath,
          line: idx + 1,
          message: `Adapter must not depend on HTTP/MCP entrypoint "${spec}".`,
        });
      }
    }
  });

  // 3. No debugger statements in runtime code
  if (isClientJs || isServerJs) {
    codeLines.forEach((line, idx) => {
      if (/\bdebugger\b/.test(line)) {
        violations.push({
          rule: "no-debugger",
          file: normalizedPath,
          line: idx + 1,
          message: "Remove leftover debugger statement.",
        });
      }
    });
  }

  // 4. No unresolved TODO/FIXME/HACK markers in runtime code
  if (isClientJs || isServerJs) {
    rawLines.forEach((line, idx) => {
      if (/\/\/\s*(?:TODO|FIXME|HACK)\b/i.test(line)) {
        violations.push({
          rule: "no-workaround-markers",
          file: normalizedPath,
          line: idx + 1,
          message: "Resolve or encode workaround markers (TODO/FIXME/HACK) instead of leaving them in runtime code.",
        });
      }
    });
  }

  return violations;
}

/**
 * Checks that every literal `document.getElementById("...")` call in client JS
 * resolves to an `id="..."` declared in `public/index.html`.
 *
 * @param {string} htmlSource
 * @param {Array<{ file: string, source: string }>} jsFiles
 * @returns {Array<{ rule: string, file: string, line: number, message: string }>}
 */
export function checkDomIdParity(htmlSource, jsFiles) {
  const htmlIds = new Set();
  const idAttrRe = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/g;
  let m;
  while ((m = idAttrRe.exec(htmlSource)) !== null) {
    const id = m[1] || m[2];
    if (id) htmlIds.add(id);
  }

  const violations = [];
  const getByIdRe = /\bdocument\s*\.\s*getElementById\s*\(\s*(?:"([^"]+)"|'([^']+)')\s*\)/g;
  for (const { file, source } of jsFiles) {
    const normalizedFile = file.replaceAll("\\", "/");
    const codeLines = stripJsComments(source).split("\n");
    codeLines.forEach((line, idx) => {
      getByIdRe.lastIndex = 0;
      let match;
      while ((match = getByIdRe.exec(line)) !== null) {
        const id = match[1] || match[2];
        if (id && !htmlIds.has(id)) {
          violations.push({
            rule: "dom-id-parity",
            file: normalizedFile,
            line: idx + 1,
            message: `Element ID "${id}" referenced via getElementById() does not exist in public/index.html.`,
          });
        }
      }
    });
  }
  return violations;
}

/**
 * Checks repo-level invariants (package.json zero runtime deps, loopback default,
 * CSP header, DOM-ID parity, and ARCHITECTURE.md state-diagram parity).
 *
 * @param {string} [rootDir]
 * @returns {Array<{ rule: string, file: string, line: number, message: string }>}
 */
export function checkRepoGuardrails(rootDir = DEFAULT_ROOT) {
  const violations = [];
  const clientJsFiles = [];

  // 1. Walk runtime JS/MJS/CSS files
  const scanDirs = ["server", "public/js", "public/css"];
  for (const dir of scanDirs) {
    const absDir = path.join(rootDir, dir);
    if (!fs.existsSync(absDir)) continue;
    const stack = [absDir];
    while (stack.length) {
      const current = stack.pop();
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.name.endsWith(".mjs") || entry.name.endsWith(".js") || entry.name.endsWith(".css")) {
          const rel = path.relative(rootDir, full);
          const raw = fs.readFileSync(full, "utf8");
          violations.push(...checkFileGuardrails(rel, raw));
          if (rel.replaceAll("\\", "/").startsWith("public/js/") && entry.name.endsWith(".js")) {
            clientJsFiles.push({ file: rel, source: raw });
          }
        }
      }
    }
  }

  // 1b. Client JS getElementById() literals must exist in public/index.html
  const indexHtmlPath = path.join(rootDir, "public", "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    const htmlSource = fs.readFileSync(indexHtmlPath, "utf8");
    violations.push(...checkDomIdParity(htmlSource, clientJsFiles));
  }

  // 2. Zero runtime dependencies in package.json
  const pkgPath = path.join(rootDir, "package.json");
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    const runtimeDeps = Object.keys(pkg.dependencies || {});
    if (runtimeDeps.length > 0) {
      violations.push({
        rule: "zero-runtime-deps",
        file: "package.json",
        line: 1,
        message: `Core bridge must stay zero-dependency; found runtime dependencies: ${runtimeDeps.join(", ")}`,
      });
    }
  }

  // 3. Security defaults in server/server.mjs (loopback host + CSP)
  const serverPath = path.join(rootDir, "server", "server.mjs");
  if (fs.existsSync(serverPath)) {
    const serverSrc = fs.readFileSync(serverPath, "utf8");
    if (!/opt\(\s*["']host["']\s*,\s*["']127\.0\.0\.1["']\s*\)/.test(serverSrc)) {
      violations.push({
        rule: "loopback-default",
        file: "server/server.mjs",
        line: 1,
        message: 'Default bind host must remain strictly "127.0.0.1".',
      });
    }
    if (!/Content-Security-Policy["']?\s*:\s*["'][^"']*default-src 'self'/.test(serverSrc)) {
      violations.push({
        rule: "strict-csp",
        file: "server/server.mjs",
        line: 1,
        message: "server/server.mjs must send a Content-Security-Policy header with default-src 'self'.",
      });
    }
  }

  // 4. Lifecycle spec <-> docs/ARCHITECTURE.md state diagram sync
  const archPath = path.join(rootDir, "docs", "ARCHITECTURE.md");
  if (fs.existsSync(archPath)) {
    const archSrc = fs.readFileSync(archPath, "utf8");
    const diagramMatch = archSrc.match(/```mermaid\s*\n\s*stateDiagram-v2([\s\S]*?)```/);
    if (!diagramMatch) {
      violations.push({
        rule: "lifecycle-doc-sync",
        file: "docs/ARCHITECTURE.md",
        line: 1,
        message: "Missing mermaid stateDiagram-v2 block in docs/ARCHITECTURE.md.",
      });
    } else {
      const diagramBody = diagramMatch[1];
      for (const state of CLIENT_STATES) {
        const stateRe = new RegExp(`\\b${state}\\b`);
        if (!stateRe.test(diagramBody)) {
          violations.push({
            rule: "lifecycle-doc-sync",
            file: "docs/ARCHITECTURE.md",
            line: 1,
            message: `Client lifecycle state "${state}" from server/lifecycle-spec.mjs is missing from docs/ARCHITECTURE.md stateDiagram-v2.`,
          });
        }
      }
    }
  }

  return violations;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = checkRepoGuardrails(DEFAULT_ROOT);
  if (violations.length > 0) {
    console.error(`Guardrails FAILED (${violations.length} violation${violations.length === 1 ? "" : "s"}):`);
    for (const v of violations) {
      console.error(`  [${v.rule}] ${v.file}:${v.line} — ${v.message}`);
    }
    process.exit(1);
  }
  console.log("Guardrails OK (XSS-safe DOM, DOM-ID parity, module boundaries, file-size cap, zero runtime deps, loopback CSP, lifecycle doc sync)");
}
