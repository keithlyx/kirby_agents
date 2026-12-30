#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { checkRepoGuardrails } from "./check-guardrails.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = ["server", "public/js", "scripts", "tests", "hooks", "opencode-plugin", "vscode-extension", "plugins"];
const files = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".mjs") || entry.name.endsWith(".js")) files.push(full);
  }
}

for (const d of dirs) walk(path.join(root, d));
for (const file of files) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}
console.log(`Syntax OK (${files.length} JS/MJS files verified)`);

const violations = checkRepoGuardrails(root);
if (violations.length > 0) {
  console.error(`Guardrails FAILED (${violations.length} violation${violations.length === 1 ? "" : "s"}):`);
  for (const v of violations) {
    console.error(`  [${v.rule}] ${v.file}:${v.line} — ${v.message}`);
  }
  process.exit(1);
}
console.log("Guardrails OK (XSS-safe DOM, module boundaries, zero runtime deps, loopback CSP, lifecycle doc sync)");
