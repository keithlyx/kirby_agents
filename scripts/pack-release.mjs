#!/usr/bin/env node
/**
 * Build a clean distribution archive + SHA-256 checksum into dist/.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const distDir = path.join(root, "dist");
fs.mkdirSync(distDir, { recursive: true });

const include = [
  "server",
  "public",
  "hooks",
  "plugins",
  "opencode-plugin",
  "scripts",
  "skills",
  ".codex-plugin",
  ".mcp.json",
  "docs",
  "package.json",
  "README.md",
  "LICENSE",
];

const archiveName = `kirby-agents-v${pkg.version}.tar.gz`;
const archivePath = path.join(distDir, archiveName);

execFileSync("tar", ["-czf", archivePath, "--exclude=*.local.md", ...include], { cwd: root, stdio: "inherit" });
const hash = crypto.createHash("sha256").update(fs.readFileSync(archivePath)).digest("hex");
fs.writeFileSync(path.join(distDir, `${archiveName}.sha256`), `${hash}  ${archiveName}\n`, "utf8");
console.log(`Packaged ${archivePath} (${fs.statSync(archivePath).size} bytes)`);
console.log(`SHA-256: ${hash}`);
