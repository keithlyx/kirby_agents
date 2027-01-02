/* Kirby Agents — pure UI formatters, metadata maps, safe URL sanitization, and IDE jump helpers. */

export function privateWorkerName(character) {
  return Number.isInteger(character?.slot) && character.slot > 0 ? `Worker #${character.slot}` : "Private worker";
}

const STATUS_META = {
  spawning:    { icon: "✦", label: "Joining",    bucket: "working",   cls: "st-working",     priority: 3 },
  working:     { icon: "●", label: "Working",    bucket: "working",   cls: "st-working",     priority: 3 },
  recalled:    { icon: "↻", label: "Recalled",   bucket: "working",   cls: "st-working",     priority: 3 },
  delivering:  { icon: "★", label: "Delivering", bucket: "completed", cls: "st-delivering",  priority: 4 },
  celebrating: { icon: "★", label: "Done",       bucket: "completed", cls: "st-celebrating", priority: 4 },
  rest_walk:   { icon: "✓", label: "Completed",  bucket: "completed", cls: "st-completed",   priority: 4 },
  resting:     { icon: "☾", label: "Resting",    bucket: "completed", cls: "st-resting",     priority: 5 },
  completed:   { icon: "✓", label: "Completed",  bucket: "completed", cls: "st-completed",   priority: 4 },
  stalled:     { icon: "⏱", label: "Stalled",    bucket: "stalled",   cls: "st-stalled",     priority: 1 },
  failed:      { icon: "✕", label: "Failed",     bucket: "failed",    cls: "st-failed",      priority: 0 },
  failed_back: { icon: "✕", label: "Failed",     bucket: "failed",    cls: "st-failed",      priority: 0 },
  failed_idle: { icon: "✕", label: "Failed",     bucket: "failed",    cls: "st-failed",      priority: 0 },
};

const ACTIVITY_META = {
  idle:     { icon: "·", label: "Idle" },
  thinking: { icon: "◌", label: "Thinking" },
  reading:  { icon: "▤", label: "Reading" },
  editing:  { icon: "✎", label: "Editing" },
  running:  { icon: "⚙", label: "Running" },
  waiting:  { icon: "✋", label: "Waiting" },
  done:     { icon: "✓", label: "Done" },
  error:    { icon: "✕", label: "Error" },
};

const HARNESS_LABELS = {
  codex: "Codex",
  antigravity: "Antigravity",
  opencode: "OpenCode",
  "claude-code": "Claude Code",
  "gemini-cli": "Gemini CLI",
  hook: "Hook",
  demo: "Demo",
  replay: "Replay",
};

export const PARCEL_META = Object.freeze({
  doc:      { icon: "▤", label: "Doc",      cls: "parcel-doc" },
  sheet:    { icon: "▦", label: "Sheet",    cls: "parcel-sheet" },
  deck:     { icon: "▣", label: "Slides",   cls: "parcel-deck" },
  mail:     { icon: "✉", label: "Email",    cls: "parcel-mail" },
  research: { icon: "◎", label: "Research", cls: "parcel-research" },
  code:     { icon: "⌘", label: "Code",     cls: "parcel-code" },
});

export function getParcelMeta(kind) {
  return PARCEL_META[kind] || PARCEL_META.code;
}

export function resolveEffectiveWorkMode(workerMode, displayMode) {
  if (displayMode === "knowledge") return "knowledge";
  if (displayMode === "swe") return "swe";
  return workerMode === "knowledge" ? "knowledge" : "swe";
}

export function sanitizeExternalUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.href;
  } catch {
    return "";
  }
}

export function getStatusMeta(state) {
  return STATUS_META[state] || { icon: "●", label: String(state || "Idle"), bucket: "working", cls: "st-working", priority: 3 };
}

export function getActivityMeta(activity) {
  return ACTIVITY_META[activity] || ACTIVITY_META.thinking;
}

export function formatHarnessLabel(harness) {
  const key = String(harness || "codex").toLowerCase();
  return HARNESS_LABELS[key] || key;
}

export function formatModelName(model, privacyMode = false) {
  if (privacyMode) return "Hidden in Meeting Mode";
  return typeof model === "string" && model.trim() ? model.trim() : "Unknown";
}

export function formatTokensCompact(n) {
  const num = Number(n) || 0;
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${Math.round(num / 1000)}k`;
  return String(num);
}

export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m < 60) return `${m}m ${String(s).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, "0")}m`;
}

export function formatCharacterBadge(character) {
  if (!character) return "#00 Star Ally";
  const slot = Number.isFinite(Number(character.slot)) ? Number(character.slot) : 0;
  const rawBadge = String(character.badge || "").trim();
  const numTag = rawBadge.startsWith("#") ? rawBadge : `#${String(slot).padStart(2, "0")}`;
  const name = String(character.displayName || character.id || "Star Ally").trim();
  if (!name) return numTag;
  if (numTag.toLowerCase().includes(name.toLowerCase())) return numTag;
  return `${numTag} ${name}`;
}

export function isAttentionWorker(worker) {
  if (worker.needsApproval) return true;
  const bucket = getStatusMeta(worker.state).bucket;
  return bucket === "failed" || bucket === "stalled" || worker.activity === "waiting";
}

export function contextRatio(tokens) {
  const total = Number(tokens?.total) || 0;
  const limit = Number(tokens?.contextLimit) || 128000;
  if (total <= 0 || limit <= 0) return 0;
  return Math.min(100, Math.round((total / limit) * 100));
}

export function ctxBarClass(pct) {
  if (pct >= 85) return "ctx-high";
  if (pct >= 60) return "ctx-warn";
  return "ctx-ok";
}

export function copyText(text, btnEl, defaultLabel) {
  if (!text) return;
  const done = () => {
    if (!btnEl) return;
    btnEl.textContent = "Copied!";
    window.setTimeout(() => {
      if (btnEl.isConnected) btnEl.textContent = defaultLabel;
    }, 1400);
  };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(text).then(done).catch(() => {});
  } else {
    done();
  }
}

export const EDITOR_SCHEMES = Object.freeze(["vscode", "cursor", "windsurf", "copy"]);

export function buildEditorFileUrl(filePath, scheme = "vscode") {
  const cleanScheme = String(scheme || "vscode").trim().toLowerCase();
  if (!["vscode", "cursor", "windsurf"].includes(cleanScheme)) return "";
  if (typeof filePath !== "string") return "";
  const raw = filePath.trim();
  if (!raw || raw.includes("[redacted]") || /[\r\n\0]/.test(raw)) return "";
  const isWindowsAbs = /^[A-Za-z]:[\\/]/.test(raw);
  const isPosixAbs = raw.startsWith("/");
  if (!isWindowsAbs && !isPosixAbs) return "";

  const normalized = raw.replaceAll("\\", "/").replace(/^\/+/, "");
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  const encoded = parts
    .map((part, idx) => (idx === 0 && isWindowsAbs && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)))
    .join("/");
  return `${cleanScheme}://file/${encoded}`;
}

export function postToIdeHost(msg) {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(msg, "*");
      return true;
    }
  } catch {
    /* ignore cross-origin restrictions */
  }
  return false;
}

export function resolveJumpTarget(source) {
  if (!source || typeof source !== "object") return null;
  const links = Array.isArray(source.links) ? source.links : [];
  for (const l of links) {
    const href = sanitizeExternalUrl(l?.url);
    if (href) {
      return {
        kind: "url",
        url: href,
        label: String(l?.label || "Open Source").trim(),
      };
    }
  }
  const resume = String(source.resumeCommand || "").trim();
  if (resume) {
    return {
      kind: "resume",
      command: resume,
      label: "Jump to Thread",
    };
  }
  const files = Array.isArray(source.filesTouched)
    ? source.filesTouched
    : (Array.isArray(source.files) ? source.files : []);
  if (files.length > 0 && files[0]) {
    return {
      kind: "file",
      filePath: files[0],
      label: `Open ${files[0].split("/").pop()}`,
    };
  }
  return null;
}

export function createArtifactLinkAnchor(link, onClick = null) {
  const href = sanitizeExternalUrl(link?.url);
  if (!href) return null;
  const a = document.createElement("a");
  a.className = "artifact-link-btn";
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  const label = String(link?.label || "Open output").trim();
  a.textContent = label.startsWith("↗") ? label : `↗ ${label}`;
  a.title = href;
  a.addEventListener("click", (ev) => {
    if (typeof onClick === "function") onClick(ev);
    if (window.parent && window.parent !== window) {
      postToIdeHost({ type: "openExternal", url: href });
    }
  });
  return a;
}

