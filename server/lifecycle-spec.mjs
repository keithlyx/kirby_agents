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

export const MAX_FILES_TOUCHED = 50;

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
  if (/edit|write|patch|replace|create_file|delete_file|multiedit|multi_replace|apply_patch/.test(n)) {
    return "editing";
  }
  if (/shell|bash|exec|run_command|run_shell_command|command|terminal|pty|test|build/.test(n)) {
    return "running";
  }
  if (/read|view|list|ls|glob|grep|find|search|inspect|browse|fetch|webfetch|websearch/.test(n)) {
    return "reading";
  }
  return "thinking";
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
 * @returns {string[]}
 */
export function extractFilePathsFromToolInput(toolName, toolInput) {
  const found = [];
  const seen = new Set();

  function addPath(candidate) {
    if (typeof candidate !== "string") return;
    const norm = normalizeTouchedPath(candidate);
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
    for (const key of ["file_path", "filePath", "TargetFile", "AbsolutePath", "path", "File", "absolute_path"]) {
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
 * @param {object} snapshot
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
 * @param {object} debugState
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
