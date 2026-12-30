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
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..");

const BEGIN_MARKER = "# BEGIN kirby-agents";
const END_MARKER = "# END kirby-agents";
const HOOK_SIGNATURE = "kirby-hook.mjs";
const ANGV_HOOK_SIGNATURE = "hook-entry.mjs";

function isKirbyHookCommand(cmd) {
  const s = String(cmd || "");
  return s.includes(HOOK_SIGNATURE) || s.includes(ANGV_HOOK_SIGNATURE);
}

function normalizePosix(p) {
  return String(p || "").replaceAll("\\", "/");
}

function backupOnce(filePath, dryRun) {
  if (dryRun || !fs.existsSync(filePath)) return null;
  const bak = `${filePath}.kirby-agents.bak`;
  if (!fs.existsSync(bak)) {
    fs.copyFileSync(filePath, bak);
    return bak;
  }
  return null;
}

function writeFileSafe(filePath, content, dryRun) {
  if (dryRun) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  backupOnce(filePath, dryRun);
  const tmp = `${filePath}.kirby-agents-tmp`;
  fs.writeFileSync(tmp, content, "utf8");
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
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
  const out = {};
  if (!existingHooks || typeof existingHooks !== "object") return out;
  for (const [eventName, groups] of Object.entries(existingHooks)) {
    if (!Array.isArray(groups)) continue;
    const filtered = groups
      .map((group) => {
        if (!group || typeof group !== "object") return null;
        if (!Array.isArray(group.hooks)) return group;
        const inner = group.hooks.filter((h) => !isKirbyHookCommand(h?.command));
        if (inner.length === 0) return null;
        return { ...group, hooks: inner };
      })
      .filter(Boolean);
    if (filtered.length > 0) out[eventName] = filtered;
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
  const markerRe = new RegExp(`\\n?${BEGIN_MARKER}[\\s\\S]*?${END_MARKER}\\n?`, "g");
  let cleaned = raw.replace(markerRe, "\n");
  // Also strip any unmarked [mcp_servers.kirby-agents] table to stay idempotent
  cleaned = cleaned.replace(/\n?\[mcp_servers\.kirby-agents\][\s\S]*?(?=\n\[|$)/g, "\n");
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trimEnd();

  if (remove) {
    return cleaned ? `${cleaned}\n` : "";
  }

  const block = [
    BEGIN_MARKER,
    "[mcp_servers.kirby-agents]",
    'command = "node"',
    `args = ["${normalizePosix(mcpScript)}"]`,
    `env = { KIRBY_AGENTS_PORT = "${port}" }`,
    END_MARKER,
  ].join("\n");

  return cleaned ? `${cleaned}\n\n${block}\n` : `${block}\n`;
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
    req.on("error", (err) => resolve({ ok: false, error: err?.code || String(err) }));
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
  const changes = [];

  // 1. Codex / ChatGPT Desktop (~/.codex/config.toml + hooks.json)
  const codexDir = path.join(homeDir, ".codex");
  if (targets.has("codex") && (explicit || fs.existsSync(codexDir))) {
    const tomlPath = path.join(codexDir, "config.toml");
    const rawToml = fs.existsSync(tomlPath) ? fs.readFileSync(tomlPath, "utf8") : "";
    const nextToml = updateCodexToml(rawToml, mcpScript, port, remove);
    if (nextToml !== rawToml && (!remove || fs.existsSync(tomlPath))) {
      writeFileSafe(tomlPath, nextToml, dryRun);
      changes.push({ harness: "codex", file: tomlPath, action: remove ? "removed-mcp" : "configured-mcp", dryRun });
    }

    if (installHooks || remove) {
      const hooksPath = path.join(codexDir, "hooks.json");
      if (!remove || fs.existsSync(hooksPath)) {
        const current = readJsonSafe(hooksPath);
        const nextHooks = remove
          ? stripKirbyHooks(current.hooks)
          : mergeKirbyHooks(current.hooks, buildHookEntries({ hookScript, harness: "codex", port, guard }));
        const nextObj = { ...current, hooks: nextHooks };
        const serialized = JSON.stringify(nextObj, null, 2) + "\n";
        const prevRaw = fs.existsSync(hooksPath) ? fs.readFileSync(hooksPath, "utf8") : "";
        if (serialized !== prevRaw) {
          writeFileSafe(hooksPath, serialized, dryRun);
          changes.push({ harness: "codex", file: hooksPath, action: remove ? "removed-hooks" : "configured-hooks", dryRun });
        }
      }
    }
  }

  // 2. Claude Code (~/.claude/settings.json)
  const claudeDir = path.join(homeDir, ".claude");
  if (targets.has("claude-code") && (explicit || fs.existsSync(claudeDir))) {
    const settingsPath = path.join(claudeDir, "settings.json");
    if (!remove || fs.existsSync(settingsPath)) {
      const current = readJsonSafe(settingsPath);
      const nextHooks = remove
        ? stripKirbyHooks(current.hooks)
        : mergeKirbyHooks(current.hooks, buildHookEntries({ hookScript, harness: "claude-code", port, guard }));
      const nextObj = { ...current, hooks: nextHooks };
      const serialized = JSON.stringify(nextObj, null, 2) + "\n";
      const prevRaw = fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, "utf8") : "";
      if (serialized !== prevRaw) {
        writeFileSafe(settingsPath, serialized, dryRun);
        changes.push({ harness: "claude-code", file: settingsPath, action: remove ? "removed-hooks" : "configured-hooks", dryRun });
      }
    }
  }

  // 3. Antigravity (~/.gemini/antigravity and ~/.gemini/antigravity-cli)
  if (targets.has("antigravity")) {
    const agvCandidates = [
      path.join(homeDir, ".gemini", "antigravity"),
      path.join(homeDir, ".gemini", "antigravity-cli"),
    ];
    let matchedAny = false;
    const dirsToUpdate = agvCandidates.filter((d) => fs.existsSync(d));
    if (dirsToUpdate.length === 0 && explicit) {
      dirsToUpdate.push(agvCandidates[0]);
    }
    for (const dir of dirsToUpdate) {
      matchedAny = true;
      const mcpPath = path.join(dir, "mcp_config.json");
      if (!remove || fs.existsSync(mcpPath)) {
        const current = readJsonSafe(mcpPath);
        const servers = { ...(current.mcpServers && typeof current.mcpServers === "object" ? current.mcpServers : {}) };
        if (remove) {
          delete servers["kirby-agents"];
        } else {
          servers["kirby-agents"] = {
            command: "node",
            args: [normalizePosix(mcpScript)],
            env: { KIRBY_AGENTS_PORT: String(port) },
          };
        }
        const serialized = JSON.stringify({ ...current, mcpServers: servers }, null, 2) + "\n";
        const prevRaw = fs.existsSync(mcpPath) ? fs.readFileSync(mcpPath, "utf8") : "";
        if (serialized !== prevRaw) {
          writeFileSafe(mcpPath, serialized, dryRun);
          changes.push({ harness: "antigravity", file: mcpPath, action: remove ? "removed-mcp" : "configured-mcp", dryRun });
        }
      }

      if (installHooks || remove) {
        const hooksPath = path.join(dir, "hooks.json");
        if (!remove || fs.existsSync(hooksPath)) {
          const current = readJsonSafe(hooksPath);
          const nextHooks = remove
            ? stripKirbyHooks(current.hooks)
            : mergeKirbyHooks(current.hooks, buildHookEntries({ hookScript, harness: "antigravity", port, guard }));
          const serialized = JSON.stringify({ ...current, hooks: nextHooks }, null, 2) + "\n";
          const prevRaw = fs.existsSync(hooksPath) ? fs.readFileSync(hooksPath, "utf8") : "";
          if (serialized !== prevRaw) {
            writeFileSafe(hooksPath, serialized, dryRun);
            changes.push({ harness: "antigravity", file: hooksPath, action: remove ? "removed-hooks" : "configured-hooks", dryRun });
          }
        }
      }
    }
    void matchedAny;
  }

  // 4. OpenCode (~/.config/opencode/opencode.json)
  const opencodeDir = path.join(homeDir, ".config", "opencode");
  if (targets.has("opencode") && (explicit || fs.existsSync(opencodeDir))) {
    const ocPath = path.join(opencodeDir, "opencode.json");
    if (!remove || fs.existsSync(ocPath)) {
      const current = readJsonSafe(ocPath);
      const list = Array.isArray(current.plugins) ? [...current.plugins] : [];
      let nextList;
      if (remove) {
        nextList = list.filter((p) => !String(p || "").includes("opencode-plugin") && !String(p || "").includes("opencode-kirby-agents"));
      } else {
        const already = list.some((p) => normalizePosix(p) === opencodePluginDir);
        nextList = already ? list : [...list, opencodePluginDir];
      }
      const nextObj = { ...current, plugins: nextList };
      const serialized = JSON.stringify(nextObj, null, 2) + "\n";
      const prevRaw = fs.existsSync(ocPath) ? fs.readFileSync(ocPath, "utf8") : "";
      if (serialized !== prevRaw) {
        writeFileSafe(ocPath, serialized, dryRun);
        changes.push({ harness: "opencode", file: ocPath, action: remove ? "removed-plugin" : "configured-plugin", dryRun });
      }
    }
  }

  return { ok: true, action, dryRun, changes };
}

export async function runDoctor({
  port = 8793,
  homeDir = os.homedir(),
  repoRoot = DEFAULT_REPO_ROOT,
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
  const hasKirbyHooks = (p) => fs.existsSync(p) && isKirbyHookCommand(fs.readFileSync(p, "utf8"));
  const hasKirbyPlugin = (p) => fs.existsSync(p) && fs.readFileSync(p, "utf8").includes("opencode-plugin");

  const health = await probeHealth(port);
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
