/**
 * Canonical agent lifecycle state specification & spatial invariant validator
 * for Kirby Agents.
 *
 * Single source of truth checked by:
 *   - server/session-store.mjs (runtime state validation)
 *   - scripts/check-guardrails.mjs (docs/ARCHITECTURE.md diagram sync)
 *   - tests/unit/state-machine.prop.test.mjs (property-based fuzzing)
 *   - scripts/verify-cli.mjs & tests/e2e/verify-kirby-agents.mjs (live UI invariants)
 */

export const SERVER_STATES = Object.freeze([
  "working",
  "stalled",
  "completed",
  "resting",
  "failed",
  "failed_idle",
]);

export const CLIENT_STATES = Object.freeze([
  "spawning",
  "working",
  "stalled",
  "delivering",
  "celebrating",
  "rest_walk",
  "resting",
  "recalled",
  "failed",
  "failed_back",
  "failed_idle",
]);

export const SERVER_STATE_SET = new Set(SERVER_STATES);
export const CLIENT_STATE_SET = new Set(CLIENT_STATES);

export const FAILURE_STATES = new Set(["failed", "failed_back", "failed_idle"]);
export const INACTIVE_STATES = new Set(["resting", "failed", "failed_back", "failed_idle"]);

export const ACTIVITY_STATES = Object.freeze([
  "idle",
  "thinking",
  "reading",
  "editing",
  "running",
  "waiting",
  "done",
  "error",
]);
export const ACTIVITY_STATE_SET = new Set(ACTIVITY_STATES);

export const HARNESS_NAMES = Object.freeze([
  "codex",
  "antigravity",
  "opencode",
  "claude-code",
  "gemini-cli",
  "hook",
  "demo",
  "replay",
]);
export const HARNESS_NAME_SET = new Set(HARNESS_NAMES);

export const WORK_MODES = Object.freeze(["swe", "knowledge"]);
export const WORK_MODE_SET = new Set(WORK_MODES);

export const PARCEL_KINDS = Object.freeze([
  "code",
  "doc",
  "sheet",
  "deck",
  "mail",
  "research",
]);
export const PARCEL_KIND_SET = new Set(PARCEL_KINDS);

export const MAX_FILES_TOUCHED = 50;
export const MAX_ARTIFACT_LINKS = 8;

/**
 * Classifies a tool/function call name into a canonical activity bucket.
 * Works across Codex, Antigravity, OpenCode (V1 + V2), Claude Code, and Gemini CLI tool names.
 *
 * @param {string} toolName
 * @returns {"reading" | "editing" | "running" | "waiting" | "thinking"}
 */
export function classifyToolActivity(toolName) {
  const n = String(toolName || "").toLowerCase();
  if (/ask_question|question|confirm|approval|permission|prompt_user/.test(n)) return "waiting";
  if (/edit|write|patch|replace|create_file|delete_file|multiedit|multi_replace|apply_patch|gdocs|gsheets|gslides|draft|compose/.test(n)) {
    return "editing";
  }
  if (/shell|bash|exec|run_command|run_shell_command|command|terminal|pty|test|build/.test(n)) {
    return "running";
  }
  if (/read|view|list|ls|glob|grep|find|search|inspect|browse|fetch|webfetch|websearch|gdrive|gmail|gcalendar/.test(n)) {
    return "reading";
  }
  return "thinking";
}

/**
 * Strictly validates an external http(s) URL (rejects javascript:, data:, file:, etc.).
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function sanitizeHttpUrl(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().replace(/[),.;:!?]+$/, "");
  if (!cleaned || cleaned.length > 500 || /[\s\r\n\0<>]/.test(cleaned)) return "";
  try {
    const u = new URL(cleaned);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

function inferLinkMeta(urlStr, explicitLabel = "", explicitKind = "") {
  let host = "";
  let pathname = "";
  try {
    const u = new URL(urlStr);
    host = u.hostname.toLowerCase();
    pathname = u.pathname.toLowerCase();
  } catch {
    return null;
  }

  let label = String(explicitLabel || "").trim().slice(0, 48);
  let kind = PARCEL_KIND_SET.has(explicitKind) ? explicitKind : "";

  if (host === "docs.google.com") {
    if (pathname.includes("/document")) {
      if (!label) label = "Google Doc";
      if (!kind) kind = "doc";
    } else if (pathname.includes("/spreadsheets")) {
      if (!label) label = "Google Sheet";
      if (!kind) kind = "sheet";
    } else if (pathname.includes("/presentation")) {
      if (!label) label = "Google Slides";
      if (!kind) kind = "deck";
    } else {
      if (!label) label = "Google Docs";
      if (!kind) kind = "doc";
    }
  } else if (host === "drive.google.com") {
    if (!label) label = "Google Drive";
    if (!kind) kind = "research";
  } else if (host === "mail.google.com") {
    if (!label) label = "Gmail";
    if (!kind) kind = "mail";
  } else if (host === "calendar.google.com") {
    if (!label) label = "Calendar";
    if (!kind) kind = "mail";
  } else if (host === "github.com") {
    const prMatch = pathname.match(/\/pull\/(\d+)/);
    const issueMatch = pathname.match(/\/issues\/(\d+)/);
    if (!label) {
      label = prMatch ? `PR #${prMatch[1]}` : issueMatch ? `Issue #${issueMatch[1]}` : "GitHub";
    }
    if (!kind) kind = "code";
  } else if (host.endsWith("figma.com")) {
    if (!label) label = "Figma";
    if (!kind) kind = "deck";
  } else if (host.endsWith("notion.so") || host.endsWith("notion.site")) {
    if (!label) label = "Notion";
    if (!kind) kind = "doc";
  } else {
    if (!label) label = host.replace(/^www\./, "").slice(0, 32) || "Link";
    if (!kind) kind = "research";
  }

  return { url: urlStr, label, kind };
}

/**
 * Extracts validated, deduplicated http(s) artifact links from strings, arrays,
 * or tool input objects.
 *
 * @param {unknown} input
 * @param {number} [maxLinks]
 * @returns {Array<{ url: string, label: string, kind: string }>}
 */
export function extractArtifactLinks(input, maxLinks = MAX_ARTIFACT_LINKS) {
  const out = [];
  const seen = new Set();

  function addLink(rawUrl, label = "", kind = "") {
    if (out.length >= maxLinks) return;
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (!safeUrl || seen.has(safeUrl)) return;
    const meta = inferLinkMeta(safeUrl, label, kind);
    if (!meta) return;
    seen.add(safeUrl);
    out.push(meta);
  }

  function scanString(str) {
    if (typeof str !== "string" || !str) return;
    const re = /https?:\/\/[^\s"'<>)\]]+/gi;
    let m;
    while ((m = re.exec(str)) !== null && out.length < maxLinks) {
      addLink(m[0]);
    }
  }

  function walk(val, depth = 0) {
    if (!val || depth > 3 || out.length >= maxLinks) return;
    if (typeof val === "string") {
      scanString(val);
      return;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === "object" && typeof item.url === "string") {
          addLink(item.url, item.label || item.title || "", item.kind || "");
        } else {
          walk(item, depth + 1);
        }
      }
      return;
    }
    if (typeof val === "object") {
      const obj = /** @type {Record<string, unknown>} */ (val);
      if (typeof obj.url === "string") {
        addLink(obj.url, String(obj.label || obj.title || ""), String(obj.kind || ""));
      }
      for (const key of ["links", "urls", "href", "html_url", "webViewLink", "documentUrl", "summary", "text", "output", "message"]) {
        if (obj[key]) walk(obj[key], depth + 1);
      }
    }
  }

  walk(input, 0);
  return out;
}

/**
 * Classifies an agent's work mode ("swe" vs "knowledge"), deliverable parcel
 * kind ("code"|"doc"|"sheet"|"deck"|"mail"|"research"), and source app cue
 * from tool names, touched files, links, and task/text descriptions.
 *
 * @param {{ toolName?: string, toolInput?: unknown, files?: string[], task?: string, text?: string, links?: Array<{ url?: string, kind?: string }> }} [ctx]
 * @returns {{ workMode: "swe" | "knowledge", parcelKind: "code" | "doc" | "sheet" | "deck" | "mail" | "research", sourceApp: string }}
 */
export function classifyWorkProfile({
  toolName = "",
  toolInput = null,
  files = [],
  task = "",
  text = "",
  links = [],
} = {}) {
  const tool = String(toolName || "").toLowerCase();
  const fileStr = Array.isArray(files) ? files.join(" ").toLowerCase() : "";
  const prose = `${String(task || "")} ${String(text || "")}`.toLowerCase();
  const linkUrls = Array.isArray(links)
    ? links.map((l) => String(typeof l === "string" ? l : (l?.url || ""))).join(" ").toLowerCase()
    : "";
  const inputStr = typeof toolInput === "string"
    ? toolInput.toLowerCase()
    : (toolInput && typeof toolInput === "object" ? JSON.stringify(toolInput).slice(0, 600).toLowerCase() : "");
  const combined = `${tool} ${fileStr} ${linkUrls} ${inputStr}`;

  // 1. High-signal Knowledge Work apps & document types
  if (/gslides|docs\.google\.com\/presentation|\.pptx\b|\.key\b|figma\.com/.test(combined)) {
    return { workMode: "knowledge", parcelKind: "deck", sourceApp: "slides" };
  }
  if (/gsheets|docs\.google\.com\/spreadsheets|\.xlsx\b|\.csv\b/.test(combined)) {
    return { workMode: "knowledge", parcelKind: "sheet", sourceApp: "sheets" };
  }
  if (/gdocs|docs\.google\.com\/document|\.docx\b|notion\.so|notion\.site/.test(combined)) {
    return { workMode: "knowledge", parcelKind: "doc", sourceApp: "docs" };
  }
  if (/gmail|mail\.google\.com/.test(combined)) {
    return { workMode: "knowledge", parcelKind: "mail", sourceApp: "gmail" };
  }
  if (/gcalendar|calendar\.google\.com/.test(combined)) {
    return { workMode: "knowledge", parcelKind: "mail", sourceApp: "calendar" };
  }
  if (/gdrive|drive\.google\.com/.test(combined)) {
    return { workMode: "knowledge", parcelKind: "research", sourceApp: "drive" };
  }
  if (/google_search|websearch|webfetch|\bbrowse\b|\bbrowser\b/.test(tool)) {
    return { workMode: "knowledge", parcelKind: "research", sourceApp: "web" };
  }

  // 2. High-signal Software Engineering tools & code files
  const hasCodeExt = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|kt|swift|rb|php|c|cpp|h|hpp|cs|css|scss|html|sql|toml|yaml|yml|json|sh|ps1)\b|dockerfile|makefile/.test(fileStr);
  const hasSweTool = /apply_patch|replace_file_content|multi_replace|run_command|run_shell_command|\bbash\b|\bshell\b|\bexec\b|\bgit\b|\bgh\b|\bnpm\b|\bpytest\b|\bcargo\b|\bdocker\b/.test(tool);
  const hasGithub = /github\.com/.test(linkUrls);

  if (hasGithub) {
    return { workMode: "swe", parcelKind: "code", sourceApp: "github" };
  }
  if (hasCodeExt || hasSweTool) {
    return { workMode: "swe", parcelKind: "code", sourceApp: /bash|shell|exec|run_command|npm|pytest|cargo|test|build/.test(tool) ? "terminal" : "" };
  }

  // 3. Prose / task fallback for Knowledge Work workflows when no code files/tools are present
  if (/\b(slide|slides|deck|pitch deck|presentation|keynote)\b/.test(prose)) {
    return { workMode: "knowledge", parcelKind: "deck", sourceApp: "slides" };
  }
  if (/\b(spreadsheet|forecast|kpi|budget|financial model|metrics table)\b/.test(prose)) {
    return { workMode: "knowledge", parcelKind: "sheet", sourceApp: "sheets" };
  }
  if (/\b(email|newsletter|outreach|calendar|meeting brief|agenda|invite)\b/.test(prose)) {
    return { workMode: "knowledge", parcelKind: "mail", sourceApp: /\b(calendar|meeting|agenda|invite)\b/.test(prose) ? "calendar" : "gmail" };
  }
  if (/\b(competitor|market research|interview|synthesis|literature review|research brief|user study)\b/.test(prose)) {
    return { workMode: "knowledge", parcelKind: "research", sourceApp: "web" };
  }
  if (/\b(prd|memo|proposal|strategy doc|launch brief|press release|blog post|executive summary)\b/.test(prose)) {
    return { workMode: "knowledge", parcelKind: "doc", sourceApp: "docs" };
  }

  return { workMode: "swe", parcelKind: "code", sourceApp: "" };
}

/**
 * Normalizes a file path to a compact display path (last 3 segments max).
 *
 * @param {string} rawPath
 * @returns {string}
 */
export function normalizeTouchedPath(rawPath) {
  if (typeof rawPath !== "string") return "";
  const cleaned = rawPath.replaceAll("\\", "/").replace(/^file:\/\//, "").trim();
  if (!cleaned || cleaned.length > 260) return "";
  if (/[\r\n\0]/.test(cleaned)) return "";
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return parts.length <= 3 ? parts.join("/") : parts.slice(-3).join("/");
}

/**
 * Extracts normalized file paths from a tool call's name and arguments across
 * Codex (including apply_patch), Claude Code, Antigravity, OpenCode, and Gemini CLI.
 *
 * @param {string} toolName
 * @param {unknown} toolInput
 * @param {{preservePaths?: boolean}} [options]
 * @returns {string[]}
 */
export function extractFilePathsFromToolInput(toolName, toolInput, { preservePaths = false } = {}) {
  const found = [];
  const seen = new Set();

  function addPath(candidate) {
    if (typeof candidate !== "string") return;
    const raw = candidate.trim();
    const norm = preservePaths
      ? (raw.length <= 4096 && !/[\r\n\0]/.test(raw) ? raw : "")
      : normalizeTouchedPath(raw);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      found.push(norm);
    }
  }

  function scanPatchText(text) {
    if (typeof text !== "string" || !text) return;
    const re = /^\*\*\*\s+(?:Update File|Add File|Delete File|Move to):\s*(.+)$/gm;
    let m;
    while ((m = re.exec(text)) !== null) {
      addPath(m[1]);
    }
  }

  const lowerTool = String(toolName || "").toLowerCase();
  if (typeof toolInput === "string") {
    if (lowerTool.includes("patch") || toolInput.includes("*** ")) {
      scanPatchText(toolInput);
    } else {
      addPath(toolInput);
    }
    return found;
  }

  if (toolInput && typeof toolInput === "object") {
    const obj = /** @type {Record<string, unknown>} */ (toolInput);
    for (const key of ["file_path", "filePath", "TargetFile", "AbsolutePath", "path", "File", "absolute_path", "file", "SearchPath", "target_file"]) {
      if (typeof obj[key] === "string") addPath(obj[key]);
    }
    if (Array.isArray(obj.paths)) {
      for (const p of obj.paths) addPath(p);
    }
    if (typeof obj.command === "string" && (lowerTool.includes("patch") || obj.command.includes("*** "))) {
      scanPatchText(obj.command);
    }
    if (typeof obj.patch === "string") {
      scanPatchText(obj.patch);
    }
  }

  return found;
}

/**
 * Redacts arbitrary user/prompt/error text when `--redact` kiosk mode is active.
 *
 * @param {unknown} text
 * @param {string} [placeholder]
 * @returns {string}
 */
export function redactText(text, placeholder = "[redacted]") {
  if (text === null || text === undefined) return "";
  const s = String(text).trim();
  return s ? placeholder : "";
}

/**
 * Computes a deterministic short placeholder for a file path in `--redact` mode
 * using dependency-free 32-bit FNV-1a hashing while preserving its extension.
 *
 * @param {string} rawPath
 * @returns {string}
 */
export function redactPath(rawPath) {
  const norm = normalizeTouchedPath(rawPath);
  if (!norm) return "";
  let hash = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  const base = norm.split("/").pop() || "";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : "";
  return `file-${hex}${ext}`;
}

/** @type {Readonly<Record<string, readonly string[]>>} */
export const ALLOWED_SERVER_TRANSITIONS = Object.freeze({
  working: Object.freeze(["working", "stalled", "completed", "resting", "failed", "failed_idle"]),
  stalled: Object.freeze(["working", "stalled", "completed", "resting", "failed", "failed_idle"]),
  completed: Object.freeze(["completed", "resting", "failed", "failed_idle"]),
  resting: Object.freeze(["resting", "failed", "failed_idle"]),
  failed: Object.freeze(["failed", "failed_idle"]),
  failed_idle: Object.freeze(["failed", "failed_idle"]),
});

/** @type {Readonly<Record<string, readonly string[]>>} */
export const ALLOWED_CLIENT_TRANSITIONS = Object.freeze({
  spawning: Object.freeze(["working", "stalled", "delivering", "failed", "recalled", "resting"]),
  working: Object.freeze(["working", "stalled", "delivering", "failed", "recalled", "resting"]),
  stalled: Object.freeze(["working", "delivering", "failed", "recalled", "resting"]),
  delivering: Object.freeze(["celebrating", "failed", "recalled", "resting"]),
  celebrating: Object.freeze(["rest_walk", "failed", "recalled", "resting"]),
  rest_walk: Object.freeze(["resting", "failed", "recalled"]),
  resting: Object.freeze(["recalled", "failed"]),
  recalled: Object.freeze(["working", "stalled", "delivering", "failed", "resting"]),
  failed: Object.freeze(["failed_back", "recalled"]),
  failed_back: Object.freeze(["failed_idle", "recalled"]),
  failed_idle: Object.freeze(["recalled"]),
});

/**
 * Checks whether a server state transition is permitted.
 * Explicit recall (`viaRecall: true`) may return any agent to `working`.
 *
 * @param {string} fromState
 * @param {string} toState
 * @param {{ viaRecall?: boolean }} [opts]
 * @returns {boolean}
 */
export function isValidServerTransition(fromState, toState, { viaRecall = false } = {}) {
  if (!SERVER_STATE_SET.has(fromState) || !SERVER_STATE_SET.has(toState)) {
    return false;
  }
  if (viaRecall && toState === "working") {
    return true;
  }
  const allowed = ALLOWED_SERVER_TRANSITIONS[fromState];
  return Array.isArray(allowed) && allowed.includes(toState);
}

/**
 * Checks whether a client animation state transition is permitted.
 *
 * @param {string} fromState
 * @param {string} toState
 * @returns {boolean}
 */
export function isValidClientTransition(fromState, toState) {
  if (!CLIENT_STATE_SET.has(fromState) || !CLIENT_STATE_SET.has(toState)) {
    return false;
  }
  const allowed = ALLOWED_CLIENT_TRANSITIONS[fromState];
  return Array.isArray(allowed) && allowed.includes(toState);
}

/**
 * Evaluates structural invariants on a session-store snapshot.
 * Returns an array of human-readable violation strings (empty means valid).
 *
 * @param {Record<string, any>} snapshot
 * @param {{ maxHistory?: number, maxText?: number }} [limits]
 * @returns {string[]}
 */
export function checkStoreSnapshotInvariants(
  snapshot,
  { maxHistory = 200, maxText = 2400 } = {}
) {
  const violations = [];
  if (!snapshot || typeof snapshot !== "object" || !Array.isArray(snapshot.agents)) {
    return ["Snapshot must be an object containing an agents array"];
  }

  const seenIds = new Set();
  const seenPrimarySlots = new Map();

  for (const agent of snapshot.agents) {
    if (!agent || typeof agent.id !== "string" || !agent.id) {
      violations.push("Agent entry missing non-empty string id");
      continue;
    }
    if (seenIds.has(agent.id)) {
      violations.push(`Duplicate agent id in snapshot: ${agent.id}`);
    }
    seenIds.add(agent.id);

    if (!SERVER_STATE_SET.has(agent.state)) {
      violations.push(`Agent ${agent.id} has invalid server state "${agent.state}"`);
    }
    if (!Array.isArray(agent.history)) {
      violations.push(`Agent ${agent.id} missing history array`);
    } else if (agent.history.length > maxHistory) {
      violations.push(
        `Agent ${agent.id} history length ${agent.history.length} exceeds cap ${maxHistory}`
      );
    }
    if (typeof agent.text === "string" && agent.text.length > maxText) {
      violations.push(`Agent ${agent.id} text length ${agent.text.length} exceeds cap ${maxText}`);
    }
    if (agent.activity !== undefined && !ACTIVITY_STATE_SET.has(agent.activity)) {
      violations.push(`Agent ${agent.id} has invalid activity "${agent.activity}"`);
    }
    if (agent.harness !== undefined && !HARNESS_NAME_SET.has(agent.harness)) {
      violations.push(`Agent ${agent.id} has invalid harness "${agent.harness}"`);
    }
    if (agent.workMode !== undefined && !WORK_MODE_SET.has(agent.workMode)) {
      violations.push(`Agent ${agent.id} has invalid workMode "${agent.workMode}"`);
    }
    if (agent.parcelKind !== undefined && !PARCEL_KIND_SET.has(agent.parcelKind)) {
      violations.push(`Agent ${agent.id} has invalid parcelKind "${agent.parcelKind}"`);
    }
    if (agent.tokens && typeof agent.tokens === "object") {
      const total = Number(agent.tokens.total ?? 0);
      if (!Number.isFinite(total) || total < 0) {
        violations.push(`Agent ${agent.id} has invalid token total: ${agent.tokens.total}`);
      }
    }
    if (Array.isArray(agent.filesTouched) && agent.filesTouched.length > MAX_FILES_TOUCHED) {
      violations.push(
        `Agent ${agent.id} filesTouched (${agent.filesTouched.length}) exceeds cap ${MAX_FILES_TOUCHED}`
      );
    }
    if (!agent.character || !Number.isInteger(agent.character.slot) || agent.character.slot < 1) {
      violations.push(`Agent ${agent.id} missing valid character slot`);
    } else {
      const slot = agent.character.slot;
      if (seenPrimarySlots.has(slot)) {
        violations.push(
          `Duplicate character slot #${slot} shared by ${seenPrimarySlots.get(slot)} and ${agent.id}`
        );
      }
      seenPrimarySlots.set(slot, agent.id);
    }
  }

  return violations;
}

/**
 * Evaluates spatial & UI parity invariants on a live `window.__officeDebug()` payload.
 * Returns an array of violation strings (empty means valid).
 *
 * @param {Record<string, any>} debugState
 * @param {{ deskCount?: number, padCount?: number, restSpotCount?: number }} [capacity]
 * @returns {string[]}
 */
export function checkUiDebugInvariants(
  debugState,
  { deskCount = 8, padCount = 22, restSpotCount = 16 } = {}
) {
  const violations = [];
  if (!debugState || typeof debugState !== "object" || !Array.isArray(debugState.agents)) {
    return ["Debug payload missing agents array"];
  }

  if (debugState.agentCount !== debugState.agents.length) {
    violations.push(
      `agentCount (${debugState.agentCount}) !== agents.length (${debugState.agents.length})`
    );
  }

  const deskOwners = new Map();
  const padOwners = new Map();
  const restOwners = new Map();
  const gateOwners = new Map();
  const slotOwners = new Map();

  for (const a of debugState.agents) {
    if (!CLIENT_STATE_SET.has(a.state)) {
      violations.push(`Agent ${a.id} has undocumented client state "${a.state}"`);
    }

    if (Number.isInteger(a.slot) && a.slot > 0) {
      if (slotOwners.has(a.slot)) {
        violations.push(`Duplicate cast slot #${a.slot}: ${slotOwners.get(a.slot)} & ${a.id}`);
      }
      slotOwners.set(a.slot, a.id);
    }

    const hasDesk = Number.isInteger(a.deskIdx) && a.deskIdx >= 0;
    const hasPad = Number.isInteger(a.padIdx) && a.padIdx >= 0;
    const hasRest = Number.isInteger(a.restSpotIdx) && a.restSpotIdx >= 0;
    const hasGate = Number.isInteger(a.gateSlotIdx) && a.gateSlotIdx >= 0;

    if (hasDesk && hasPad) {
      violations.push(`Agent ${a.id} simultaneously occupies desk ${a.deskIdx} and pad ${a.padIdx}`);
    }
    if ((hasDesk || hasPad) && (hasRest || a.hasRestSpot)) {
      violations.push(`Agent ${a.id} simultaneously holds a workstation and a café rest spot`);
    }

    if (hasDesk) {
      if (a.deskIdx >= deskCount) {
        violations.push(`Agent ${a.id} deskIdx ${a.deskIdx} out of bounds [0, ${deskCount - 1}]`);
      }
      if (deskOwners.has(a.deskIdx)) {
        violations.push(
          `Craft Stall collision on desk ${a.deskIdx}: ${deskOwners.get(a.deskIdx)} & ${a.id}`
        );
      }
      deskOwners.set(a.deskIdx, a.id);
    }

    if (hasPad) {
      if (a.padIdx >= padCount) {
        violations.push(`Agent ${a.id} padIdx ${a.padIdx} out of bounds [0, ${padCount - 1}]`);
      }
      if (padOwners.has(a.padIdx)) {
        violations.push(
          `Star Meadow Pad collision on pad ${a.padIdx}: ${padOwners.get(a.padIdx)} & ${a.id}`
        );
      }
      padOwners.set(a.padIdx, a.id);
    }

    if (hasRest) {
      if (a.restSpotIdx >= restSpotCount) {
        violations.push(
          `Agent ${a.id} restSpotIdx ${a.restSpotIdx} out of bounds [0, ${restSpotCount - 1}]`
        );
      }
      if (restOwners.has(a.restSpotIdx)) {
        violations.push(
          `Waddle Dee Café collision on spot ${a.restSpotIdx}: ${restOwners.get(a.restSpotIdx)} & ${a.id}`
        );
      }
      restOwners.set(a.restSpotIdx, a.id);
    }

    if (hasGate) {
      if (gateOwners.has(a.gateSlotIdx)) {
        violations.push(
          `Star Gate collision on slot ${a.gateSlotIdx}: ${gateOwners.get(a.gateSlotIdx)} & ${a.id}`
        );
      }
      gateOwners.set(a.gateSlotIdx, a.id);
    }
  }

  if (debugState.activeFilter === "all" && !debugState.searchQuery) {
    if (debugState.rosterCount !== debugState.agentCount) {
      violations.push(
        `Unfiltered rosterCount (${debugState.rosterCount}) !== agentCount (${debugState.agentCount})`
      );
    }
  }

  if (debugState.drawerOpen && debugState.selectedAgentId) {
    const exists = debugState.agents.some((a) => a.id === debugState.selectedAgentId);
    if (!exists) {
      violations.push(`Drawer references non-existent agent "${debugState.selectedAgentId}"`);
    }
  }

  return violations;
}
