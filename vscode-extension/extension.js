/**
 * Thin zero-dependency VS Code / Antigravity IDE / Cursor wrapper for Kirby Agents.
 *
 * Hosts http://127.0.0.1:<port>/ inside a strict-CSP webview iframe, probes
 * /api/health, optionally starts the local bridge, and handles `openFile` /
 * `runResume` messages from the webview.
 */
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const vscode = require("vscode");

function getConfig() {
  const cfg = vscode.workspace.getConfiguration("kirbyAgents");
  return {
    port: Number(cfg.get("port", 8793)) || 8793,
    autoStart: Boolean(cfg.get("autoStart", true)),
    serverPath: String(cfg.get("serverPath", "") || "").trim(),
  };
}

function resolveBridgeScript(configuredPath) {
  if (configuredPath && fs.existsSync(configuredPath)) return configuredPath;
  const sibling = path.resolve(__dirname, "..", "server", "server.mjs");
  if (fs.existsSync(sibling)) return sibling;
  return "";
}

function probeHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: "127.0.0.1", port, path: "/api/health", timeout: 500 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("timeout", () => { req.destroy(); resolve(false); });
    req.on("error", () => resolve(false));
  });
}

async function ensureBridge({ port, demo = false, agents = 30, serverPath = "" }) {
  if (!demo && (await probeHealth(port))) return true;
  const script = resolveBridgeScript(serverPath);
  if (!script) {
    vscode.window.showErrorMessage("Kirby Agents: set kirbyAgents.serverPath to server/server.mjs.");
    return false;
  }
  const args = [script, "--port", String(port)];
  if (demo) args.push("--demo", "--agents", String(agents));
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  for (let i = 0; i < 16; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await probeHealth(port)) return true;
  }
  return false;
}

function buildWebviewHtml(port) {
  const nonce = crypto.randomBytes(16).toString("base64");
  const url = `http://127.0.0.1:${port}/`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http://127.0.0.1:${port} http://localhost:${port}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <style>
    html, body, iframe { margin: 0; padding: 0; width: 100%; height: 100%; border: 0; overflow: hidden; background: #F3F8F1; }
  </style>
</head>
<body>
  <iframe id="plaza-frame" src="${url}" title="Kirby Agents Plaza"></iframe>
  <script nonce="${nonce}">
    const vscodeApi = acquireVsCodeApi();
    window.addEventListener("message", (ev) => {
      if (!ev.data || typeof ev.data !== "object") return;
      if (ev.data.type === "openFile" || ev.data.type === "runResume" || ev.data.type === "openExternal") {
        vscodeApi.postMessage(ev.data);
      }
    });
  </script>
</body>
</html>`;
}

async function handleWebviewMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "openFile" && typeof msg.filePath === "string") {
    try {
      let target = msg.filePath;
      if (!path.isAbsolute(target) && vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
        const candidate = path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, target);
        if (fs.existsSync(candidate)) target = candidate;
      }
      const doc = await vscode.workspace.openTextDocument(target);
      await vscode.window.showTextDocument(doc, { preview: true });
    } catch {
      vscode.window.showWarningMessage(`Kirby Agents: Could not open ${msg.filePath}`);
    }
  } else if (msg.type === "runResume" && typeof msg.command === "string") {
    const term = vscode.window.createTerminal("Kirby Agents Resume");
    term.show();
    term.sendText(msg.command, false);
  } else if (msg.type === "openExternal" && typeof msg.url === "string" && /^https?:\/\//i.test(msg.url)) {
    try {
      await vscode.env.openExternal(vscode.Uri.parse(msg.url));
    } catch {
      vscode.window.showWarningMessage("Kirby Agents: Could not open external link.");
    }
  }
}

function activate(context) {
  const provider = {
    async resolveWebviewView(webviewView) {
      const cfg = getConfig();
      if (cfg.autoStart) {
        await ensureBridge({ port: cfg.port, serverPath: cfg.serverPath });
      }
      webviewView.webview.options = { enableScripts: true };
      webviewView.webview.html = buildWebviewHtml(cfg.port);
      webviewView.webview.onDidReceiveMessage(handleWebviewMessage);
    },
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("kirbyAgents.plazaView", provider),
    vscode.commands.registerCommand("kirbyAgents.openPlaza", async () => {
      const cfg = getConfig();
      if (cfg.autoStart) {
        await ensureBridge({ port: cfg.port, serverPath: cfg.serverPath });
      }
      const panel = vscode.window.createWebviewPanel(
        "kirbyAgents.plazaPanel",
        "Kirby Agents Plaza",
        vscode.ViewColumn.Beside,
        { enableScripts: true, retainContextWhenHidden: true }
      );
      panel.webview.html = buildWebviewHtml(cfg.port);
      panel.webview.onDidReceiveMessage(handleWebviewMessage);
    }),
    vscode.commands.registerCommand("kirbyAgents.startBridge", async () => {
      const cfg = getConfig();
      const ok = await ensureBridge({ port: cfg.port, serverPath: cfg.serverPath });
      vscode.window.showInformationMessage(
        ok ? `Kirby Agents live on http://127.0.0.1:${cfg.port}/` : "Kirby Agents failed to start."
      );
    }),
    vscode.commands.registerCommand("kirbyAgents.runDemo", async () => {
      const ok = await ensureBridge({ port: 8792, demo: true, agents: 30, serverPath: getConfig().serverPath });
      if (ok) {
        const panel = vscode.window.createWebviewPanel(
          "kirbyAgents.demoPanel",
          "Kirby Agents Demo (30)",
          vscode.ViewColumn.Beside,
          { enableScripts: true, retainContextWhenHidden: true }
        );
        panel.webview.html = buildWebviewHtml(8792);
      }
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
