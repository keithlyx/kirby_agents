/**
 * Best-effort cross-platform registration for the Codex desktop sidebar
 * (Windows %APPDATA%/Codex* and macOS ~/Library/Application Support/Codex*).
 * Never fatal.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function registerSidebar({ port = undefined, host = "127.0.0.1" } = {}) {
  const displayHost = host === "127.0.0.1" ? "localhost" : host;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="150" viewBox="0 0 240 150">',
    '<rect width="240" height="150" rx="12" fill="#8fd6ff"/>',
    '<ellipse cx="52" cy="30" rx="22" ry="10" fill="#ffffff" opacity="0.9"/>',
    '<ellipse cx="192" cy="28" rx="26" ry="11" fill="#ffffff" opacity="0.9"/>',
    '<ellipse cx="64" cy="136" rx="96" ry="42" fill="#7dd677"/>',
    '<ellipse cx="188" cy="138" rx="98" ry="44" fill="#5ec467"/>',
    '<polygon points="168,36 173,46 184,48 176,55 178,66 168,60 158,66 160,55 152,48 163,46" fill="#ffd94a" stroke="#5c3918" stroke-width="2.5"/>',
    '<ellipse cx="106" cy="94" rx="11" ry="6" fill="#d93268" stroke="#472840" stroke-width="3"/>',
    '<ellipse cx="134" cy="94" rx="11" ry="6" fill="#d93268" stroke="#472840" stroke-width="3"/>',
    '<circle cx="120" cy="68" r="26" fill="#ff9ec4" stroke="#472840" stroke-width="4"/>',
    '<ellipse cx="111" cy="63" rx="3.5" ry="6" fill="#2b1b2e"/>',
    '<ellipse cx="129" cy="63" rx="3.5" ry="6" fill="#2b1b2e"/>',
    '<circle cx="111" cy="60" r="1.5" fill="#ffffff"/>',
    '<circle cx="129" cy="60" r="1.5" fill="#ffffff"/>',
    '<ellipse cx="102" cy="72" rx="5" ry="3" fill="#ff5f96"/>',
    '<ellipse cx="138" cy="72" rx="5" ry="3" fill="#ff5f96"/>',
    '<text x="16" y="120" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="14" font-weight="700" fill="#253428">Kirby Agents</text>',
    `<text x="16" y="136" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="10" fill="#2f4a36">Waddle Dee Town · ${displayHost}:${port}</text>`,
    "</svg>",
  ].join("");

  const now = Date.now();
  const entry = {
    hiddenRouteUrls: [],
    lastOpenedAt: null,
    lastRunningAt: now,
    lastSeenAt: now,
    previewImageDataUrl: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"),
    routes: [],
    title: "Kirby Agents · Waddle Dee Town Plaza",
    url: `http://${displayHost}:${port}/`,
  };

  const candidates = [];
  if (process.platform === "win32" || process.env.APPDATA || process.env.LOCALAPPDATA) {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    candidates.push(
      { label: "Windows Codex", file: path.join(appData, "Codex", "browser-sidebar-local-servers.json") },
      { label: "Windows Codex (Dev)", file: path.join(appData, "Codex (Dev)", "browser-sidebar-local-servers.json") },
      { label: "Windows ChatGPT", file: path.join(appData, "ChatGPT", "browser-sidebar-local-servers.json") },
      { label: "Windows ChatGPT (Local)", file: path.join(localAppData, "ChatGPT", "browser-sidebar-local-servers.json") }
    );
  }
  const macBase = path.join(os.homedir(), "Library", "Application Support");
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  candidates.push(
    { label: "macOS Codex", file: path.join(macBase, "Codex", "browser-sidebar-local-servers.json") },
    { label: "macOS Codex (Dev)", file: path.join(macBase, "Codex (Dev)", "browser-sidebar-local-servers.json") },
    { label: "macOS ChatGPT", file: path.join(macBase, "ChatGPT", "browser-sidebar-local-servers.json") },
    { label: "Linux ChatGPT", file: path.join(xdgConfig, "ChatGPT", "browser-sidebar-local-servers.json") },
    { label: "Linux Codex", file: path.join(xdgConfig, "Codex", "browser-sidebar-local-servers.json") }
  );

  const registered = [];
  for (const { label, file } of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!Array.isArray(data.servers)) data.servers = [];
      const idx = data.servers.findIndex(s => s && s.url === entry.url);
      if (idx >= 0) {
        data.servers[idx] = {
          ...data.servers[idx],
          lastRunningAt: entry.lastRunningAt,
          lastSeenAt: entry.lastSeenAt,
          title: entry.title,
          previewImageDataUrl: entry.previewImageDataUrl,
        };
      } else {
        data.servers.push(entry);
      }
      const tmp = `${file}.kirby-agents-tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, file);
      registered.push(label);
    } catch {
      /* best-effort, never fatal */
    }
  }
  return registered;
}
