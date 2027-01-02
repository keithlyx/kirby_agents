/**
 * One-command idempotent installer, uninstaller, and doctor CLI for Kirby Agents.
 *
 * Configures MCP servers & lifecycle hooks cleanly across:
 *   - Codex / ChatGPT Desktop (~/.codex/config.toml + hooks.json)
 *   - Claude Code (~/.claude/settings.json)
 *   - Antigravity (~/.gemini/antigravity & antigravity-cli mcp_config.json + hooks.json)
 *   - OpenCode (~/.config/opencode/opencode.json plugins array)
 *
 * Creates `<file>.kirby-agents.bak` before first modification, supports `--dry-run`,
 * is safe to re-run (idempotent), and `uninstall` removes only Kirby Agents entries.
 */

import fs from "node:fs";
import { randomUUID } from "node:crypto";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..");

const BEGIN_MARKER = "# BEGIN kirby-agents";
const END_MARKER = "# END kirby-agents";
function isKirbyHookCommand(cmd) {
  const script = normalizePosix(String(cmd || "")).match(/^node\s+(?:"([^"]+)"|'([^']+)'|(\S+))/);
  const target = script?.[1] || script?.[2] || script?.[3] || "";
  return /(?:^|\/)hooks\/kirby-hook\.mjs$|(?:^|\/)plugins\/antigravity\/hook-entry\.mjs$/.test(target);
}

function normalizePosix(p) {
  return String(p || "").replaceAll("\\", "/");
}

function backupOnce(filePath) {
  const bak = `${filePath}.kirby-agents.bak`;
  try {
    fs.copyFileSync(filePath, bak, fs.constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

function writeFileSafe(filePath, content, original) {
  if (readConfig(filePath) !== original) {
    throw new Error(`Config changed during setup: ${filePath}. Re-run the command.`);
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (original !== null) backupOnce(filePath);
  const tmp = `${filePath}.kirby-agents-${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, content, { encoding: "utf8", flag: "wx" });
    fs.renameSync(tmp, filePath);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function readConfig(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`Cannot read config ${filePath}: ${error.message}`, { cause: error });
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseConfig(filePath, raw, field, validateField) {
  if (raw === null) return {};
  try {
    const config = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (!isObject(config)) throw new Error("Expected a JSON object");
    if (Object.hasOwn(config, field) && !validateField(config[field])) {
      throw new Error(`Invalid "${field}" field`);
    }
    return config;
  } catch (error) {
    throw new Error(`Cannot update config ${filePath}: ${error.message}`, { cause: error });
  }
}

function buildHookEntries({ hookScript, harness, port, guard }) {
  const baseCmd = `node "${normalizePosix(hookScript)}" --harness ${harness} --port ${port}`;
  const guardFlag = guard ? ` --guard ${guard}` : "";
  return {
    SessionStart: [
      { hooks: [{ type: "command", command: `${baseCmd} --auto-start`, async: true, timeout: 5 }] },
    ],
    SubagentStart: [
      { hooks: [{ type: "command", command: `${baseCmd} --auto-start`, async: true, timeout: 3 }] },
    ],
    PreToolUse: [
      {
        matcher: "apply_patch|Edit|Write|MultiEdit|replace_file_content|write_to_file",
        hooks: [{ type: "command", command: `${baseCmd}${guardFlag}`, timeout: 3, statusMessage: "Checking Kirby Agents file locks" }],
      },
      {
        matcher: "Bash|run_command|Read|view_file",
        hooks: [{ type: "command", command: baseCmd, async: true, timeout: 3 }],
      },
    ],
    PermissionRequest: [
      { hooks: [{ type: "command", command: baseCmd, async: true, timeout: 3 }] },
    ],
    PostToolUse: [
      { hooks: [{ type: "command", command: baseCmd, async: true, timeout: 3 }] },
    ],
    SubagentStop: [
      { hooks: [{ type: "command", command: baseCmd, async: true, timeout: 3 }] },
    ],
    Stop: [
      { hooks: [{ type: "command", command: baseCmd, async: true, timeout: 3 }] },
    ],
    SessionEnd: [
      { hooks: [{ type: "command", command: baseCmd, timeout: 2 }] },
    ],
  };
}

function stripKirbyHooks(existingHooks) {
  const out = { ...existingHooks };
  for (const [eventName, groups] of Object.entries(out)) {
    if (!Array.isArray(groups)) continue;
    const filtered = groups.flatMap((group) => {
      if (!Array.isArray(group?.hooks)) return [group];
      const inner = group.hooks.filter((h) => !isKirbyHookCommand(h?.command));
      if (inner.length === group.hooks.length) return [group];
      return inner.length ? [{ ...group, hooks: inner }] : [];
    });
    if (filtered.length > 0) out[eventName] = filtered;
    else if (groups.length > 0) delete out[eventName];
  }
  return out;
}

function mergeKirbyHooks(existingHooks, nextKirbyHooks) {
  const clean = stripKirbyHooks(existingHooks);
  for (const [eventName, groups] of Object.entries(nextKirbyHooks)) {
    clean[eventName] = [...(clean[eventName] || []), ...groups];
  }
  return clean;
}

function updateCodexToml(raw, mcpScript, port, remove = false) {
  const markerRe = new RegExp(`^${BEGIN_MARKER}\\r?\\n[\\s\\S]*?^${END_MARKER}[ \\t]*(?:\\r?\\n|$)`, "gm");
  const legacyTable = /^[ \t]*\[mcp_servers\.kirby-agents(?:\.[^\]\r\n]+)?\][ \t]*(?:#[^\r\n]*)?(?:\r?\n|$)[\s\S]*?(?=^[ \t]*\[|$(?![\s\S]))/gm;
  const cleaned = raw.replace(markerRe, "").replace(legacyTable, "");

  if (remove) return cleaned;

  const block = [
    BEGIN_MARKER,
    "[mcp_servers.kirby-agents]",
    'command = "node"',
    `args = [${JSON.stringify(normalizePosix(mcpScript))}]`,
    `env = { KIRBY_AGENTS_PORT = "${port}" }`,
    END_MARKER,
  ].join("\n");

  const separator = !cleaned || /\n\r?\n$/.test(cleaned) ? "" : (cleaned.endsWith("\n") ? "\n" : "\n\n");
  return `${cleaned}${separator}${block}\n`;
}

function probeHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: "127.0.0.1", port, path: "/api/health", timeout: 800 },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c) => { data += c; });
        res.on("end", () => {
          try {
            resolve({ ok: res.statusCode === 200, status: res.statusCode, data: JSON.parse(data) });
          } catch {
            resolve({ ok: false, status: res.statusCode, data: null });
          }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, error: "timeout" }); });
    req.on("error", (/** @type {any} */ err) => resolve({ ok: false, error: err?.code || String(err) }));
  });
}

function parseTargetHarnesses(raw) {
  const val = String(raw || "all").toLowerCase();
  if (val === "all" || val === "auto") {
    return new Set(["codex", "claude-code", "antigravity", "opencode"]);
  }
  return new Set(val.split(",").map((s) => s.trim()).filter(Boolean));
}

export function runSetup({
  action = "setup",
  harness = "all",
  dryRun = false,
  installHooks = true,
  guard = "warn",
  port = 8793,
  homeDir = os.homedir(),
  repoRoot = DEFAULT_REPO_ROOT,
} = {}) {
  const remove = action === "uninstall";
  const targets = parseTargetHarnesses(harness);
  const explicit = harness !== "all" && harness !== "auto";
  const mcpScript = path.join(repoRoot, "server", "mcp.mjs");
  const hookScript = path.join(repoRoot, "hooks", "kirby-hook.mjs");
  const opencodePluginDir = normalizePosix(path.join(repoRoot, "opencode-plugin"));
  const writes = [];

  function queueWrite(harness, file, kind, content, original) {
    writes.push({
      content,
      original,
      change: { harness, file, action: `${remove ? "removed" : "configured"}-${kind}`, dryRun },
    });
  }

  function planJson(harness, file, kind, field, validateField, update) {
    const raw = readConfig(file);
    if (raw === null && remove) return;
    const current = parseConfig(file, raw, field, validateField);
    const next = update(current[field]);
    if (JSON.stringify(next) === JSON.stringify(current[field] ?? (field === "plugins" ? [] : {}))) return;
    queueWrite(harness, file, kind, `${JSON.stringify({ ...current, [field]: next }, null, 2)}\n`, raw);
  }

  function planHooks(harness, hookPath) {
    planJson(harness, hookPath, "hooks", "hooks",
      (hooks) => isObject(hooks) && Object.values(hooks).every(Array.isArray),
      (hooks) => remove
        ? stripKirbyHooks(hooks)
        : mergeKirbyHooks(hooks, buildHookEntries({ hookScript, harness, port, guard })));
  }

  // 1. Codex / ChatGPT Desktop (~/.codex/config.toml + hooks.json)
  const codexDir = path.join(homeDir, ".codex");
  if (targets.has("codex") && (explicit || fs.existsSync(codexDir))) {
    const tomlPath = path.join(codexDir, "config.toml");
    const rawToml = readConfig(tomlPath);
    const nextToml = updateCodexToml(rawToml ?? "", mcpScript, port, remove);
    if (nextToml !== (rawToml ?? "")) {
      queueWrite("codex", tomlPath, "mcp", nextToml, rawToml);
    }

    if (installHooks || remove) {
      planHooks("codex", path.join(codexDir, "hooks.json"));
    }
  }

  // 2. Claude Code (~/.claude/settings.json)
  const claudeDir = path.join(homeDir, ".claude");
  if (targets.has("claude-code") && (explicit || fs.existsSync(claudeDir))) {
    if (installHooks || remove) planHooks("claude-code", path.join(claudeDir, "settings.json"));
  }

  // 3. Antigravity (~/.gemini/antigravity and ~/.gemini/antigravity-cli)
  if (targets.has("antigravity")) {
    const agvCandidates = [
      path.join(homeDir, ".gemini", "antigravity"),
      path.join(homeDir, ".gemini", "antigravity-cli"),
    ];
    const dirsToUpdate = agvCandidates.filter((d) => fs.existsSync(d));
    if (dirsToUpdate.length === 0 && explicit) {
      dirsToUpdate.push(agvCandidates[0]);
    }
    for (const dir of dirsToUpdate) {
      planJson("antigravity", path.join(dir, "mcp_config.json"), "mcp", "mcpServers", isObject, (current) => {
        const servers = { ...current };
        if (remove) {
          delete servers["kirby-agents"];
        } else {
          servers["kirby-agents"] = {
            command: "node",
            args: [normalizePosix(mcpScript)],
            env: { KIRBY_AGENTS_PORT: String(port) },
          };
        }
        return servers;
      });

      if (installHooks || remove) {
        planHooks("antigravity", path.join(dir, "hooks.json"));
      }
    }
  }

  // 4. OpenCode (~/.config/opencode/opencode.json)
  const opencodeDir = path.join(homeDir, ".config", "opencode");
  if (targets.has("opencode") && (explicit || fs.existsSync(opencodeDir))) {
    planJson("opencode", path.join(opencodeDir, "opencode.json"), "plugin", "plugins", Array.isArray, (list = []) => {
      const isInstalledPath = (entry) => typeof entry === "string" && normalizePosix(entry) === opencodePluginDir;
      if (remove) return list.filter((entry) => !isInstalledPath(entry) && entry !== "opencode-kirby-agents");
      return list.some(isInstalledPath) ? list : [...list, opencodePluginDir];
    });
  }

  if (!dryRun) {
    for (const { content, change, original } of writes) {
      writeFileSafe(change.file, content, original);
    }
  }
  return { ok: true, action, dryRun, changes: writes.map(({ change }) => change) };
}

export async function runDoctor({
  port = 8793,
  homeDir = os.homedir(),
  repoRoot = DEFAULT_REPO_ROOT,
  skipHealthProbe = false,
} = {}) {
  const [major, minor] = process.versions.node.split(".").map(Number);
  const nodeOk = major >= 18;
  const sqliteOk = major > 22 || (major === 22 && minor >= 5);

  const codexDir = path.join(homeDir, ".codex");
  const claudeDir = path.join(homeDir, ".claude");
  const agvDir = path.join(homeDir, ".gemini", "antigravity");
  const agvCliDir = path.join(homeDir, ".gemini", "antigravity-cli");
  const ocDir = path.join(homeDir, ".config", "opencode");

  const hasKirbyToml = (p) => fs.existsSync(p) && fs.readFileSync(p, "utf8").includes("[mcp_servers.kirby-agents]");
  function hasKirbyHooks(file) {
    try {
      const { hooks = {} } = parseConfig(file, readConfig(file), "hooks", isObject);
      return Object.values(hooks).some((groups) => Array.isArray(groups) && groups.some(
        (group) => Array.isArray(group?.hooks) && group.hooks.some((entry) => isKirbyHookCommand(entry?.command)),
      ));
    } catch {
      return false;
    }
  }
  function hasKirbyPlugin(file) {
    try {
      const { plugins = [] } = parseConfig(file, readConfig(file), "plugins", Array.isArray);
      const installedPath = normalizePosix(path.join(repoRoot, "opencode-plugin"));
      return plugins.some((entry) => entry === "opencode-kirby-agents" ||
        (typeof entry === "string" && normalizePosix(entry) === installedPath));
    } catch {
      return false;
    }
  }

  const health = skipHealthProbe
    ? { ok: true, running: true, status: 200 }
    : await probeHealth(port);
  return {
    node: { version: process.versions.node, ok: nodeOk, sqliteOk },
    repoRoot,
    harnesses: {
      codex: {
        present: fs.existsSync(codexDir),
        mcpConfigured: hasKirbyToml(path.join(codexDir, "config.toml")),
        hooksConfigured: hasKirbyHooks(path.join(codexDir, "hooks.json")),
      },
      "claude-code": {
        present: fs.existsSync(claudeDir),
        hooksConfigured: hasKirbyHooks(path.join(claudeDir, "settings.json")),
      },
      antigravity: {
        present: fs.existsSync(agvDir) || fs.existsSync(agvCliDir),
        mcpConfigured:
          (fs.existsSync(path.join(agvDir, "mcp_config.json")) && fs.readFileSync(path.join(agvDir, "mcp_config.json"), "utf8").includes("kirby-agents"))
          || (fs.existsSync(path.join(agvCliDir, "mcp_config.json")) && fs.readFileSync(path.join(agvCliDir, "mcp_config.json"), "utf8").includes("kirby-agents")),
        hooksConfigured: hasKirbyHooks(path.join(agvDir, "hooks.json")) || hasKirbyHooks(path.join(agvCliDir, "hooks.json")),
      },
      opencode: {
        present: fs.existsSync(ocDir),
        pluginConfigured: hasKirbyPlugin(path.join(ocDir, "opencode.json")),
      },
      "gemini-cli": {
        present: fs.existsSync(path.join(homeDir, ".gemini", "tmp")),
        hooksConfigured: false,
      },
    },
    bridge: { port, url: `http://127.0.0.1:${port}/`, ...health },
  };
}

export async function runSetupCli(argv = []) {
  const action = argv[0] || "setup";
  function opt(name, dflt) {
    const flag = `--${name}`;
    const idx = argv.indexOf(flag);
    if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1];
    const eq = argv.find((a) => a.startsWith(`${flag}=`));
    if (eq) return eq.slice(flag.length + 1);
    return dflt;
  }

  const port = Number(opt("port", process.env.KIRBY_AGENTS_PORT || 8793)) || 8793;
  const harness = opt("harness", "all");
  const guard = opt("guard", "warn");
  const dryRun = argv.includes("--dry-run");
  const installHooks = !argv.includes("--no-hooks");
  const jsonOut = argv.includes("--json");

  if (action === "doctor") {
    const report = await runDoctor({ port });
    if (jsonOut) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`Kirby Agents Doctor (Node ${report.node.version}${report.node.sqliteOk ? ", SQLite ready" : ", upgrade to >=22.5 for OpenCode SQLite"})`);
      for (const [name, info] of Object.entries(report.harnesses)) {
        const flags = Object.entries(info)
          .filter(([k]) => k !== "present")
          .map(([k, v]) => `${k}=${v ? "yes" : "no"}`)
          .join(", ");
        console.log(`  ${name.padEnd(12)} present=${info.present ? "yes" : "no"}  ${flags}`);
      }
      console.log(`  bridge       ${report.bridge.url}  ${report.bridge.ok ? "UP" : `DOWN (${report.bridge.error || report.bridge.status})`}`);
    }
    return report.node.ok ? 0 : 1;
  }

  const res = runSetup({ action, harness, dryRun, installHooks, guard, port });
  if (jsonOut) {
    console.log(JSON.stringify(res, null, 2));
  } else if (res.changes.length === 0) {
    console.log(`[kirby-agents] ${action}: no changes needed${dryRun ? " (dry-run)" : ""}.`);
  } else {
    console.log(`[kirby-agents] ${action}${dryRun ? " (dry-run)" : ""}:`);
    for (const c of res.changes) {
      console.log(`  [${c.harness}] ${c.action} -> ${c.file}`);
    }
  }
  return 0;
}
