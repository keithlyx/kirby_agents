/**
 * Universal lifecycle hook event ingestion for Kirby Agents.
 *
 * Normalizes Codex (`hooks.json`), Claude Code, Antigravity, Gemini CLI, and
 * OpenCode lifecycle payloads into session-store mutations and checks active
 * cross-harness file locks before edit/write tool calls.
 */

import path from "node:path";
import { normalizeModel } from "./store-helpers.mjs";

import {
  HARNESS_NAME_SET,
  PARCEL_KIND_SET,
  WORK_MODE_SET,
  classifyToolActivity,
  extractArtifactLinks,
  extractFilePathsFromToolInput,
} from "./lifecycle-spec.mjs";

function deriveName(payload, project, agentId) {
  const explicit = String(payload.agent_name || payload.agentName || payload.agent_type || "").trim();
  if (explicit) return explicit;
  if (project) return project;
  return String(agentId).slice(-8);
}

function summarizeTool(toolName, files) {
  const cleanTool = String(toolName || "").trim();
  if (!cleanTool) return "";
  if (files.length > 0) return `${cleanTool} ${files[0]}`.slice(0, 140);
  return cleanTool.slice(0, 140);
}

function extractErrorText(payload) {
  if (typeof payload.error === "string" && payload.error.trim()) return payload.error.trim();
  if (payload.error && typeof payload.error === "object" && payload.error.message) {
    return String(payload.error.message).trim();
  }
  const resp = payload.tool_response;
  if (resp && typeof resp === "object") {
    if (resp.isError || resp.is_error) {
      return String(resp.error || resp.message || "Tool error").trim();
    }
    if (typeof resp.exitCode === "number" && resp.exitCode !== 0) {
      return `Command exited with code ${resp.exitCode}`;
    }
  }
  return "";
}

function extractHookProfileHints(payload) {
  const rawMode = String(payload.work_mode || payload.workMode || "").trim().toLowerCase();
  const rawParcel = String(payload.parcel_kind || payload.parcelKind || "").trim().toLowerCase();
  const rawApp = String(payload.source_app || payload.sourceApp || "").trim().toLowerCase().slice(0, 32);
  const hints = {};
  const model = normalizeModel(payload.model) || normalizeModel(payload.agent_model)
    || normalizeModel(payload.model_id) || normalizeModel(payload.modelId);
  if (model) hints.model = model;
  if (WORK_MODE_SET.has(rawMode)) hints.workMode = rawMode;
  if (PARCEL_KIND_SET.has(rawParcel)) hints.parcelKind = rawParcel;
  if (rawApp) hints.sourceApp = rawApp;
  const links = extractArtifactLinks([
    payload.links,
    payload.tool_input,
    payload.toolInput,
    payload.tool_response,
    payload.summary,
    payload.last_assistant_message,
    payload.message,
  ]);
  if (links.length > 0) hints.links = links;
  return hints;
}

function ensureAgent(store, { agentId, workerId, name, harness, project, task, hints = {}, recall = true }) {
  const existing = store.getAgent(agentId);
  if (!existing) {
    return store.spawnAgent({
      id: agentId,
      name,
      threadId: workerId,
      harness,
      project,
      task: task || name,
      state: "working",
      activity: "thinking",
      text: `Active in ${harness}`,
      ...hints,
    });
  }
  if (recall && (existing.state === "completed" || existing.state === "resting" || existing.state === "failed" || existing.state === "failed_idle")) {
    store.recallAgent(agentId);
  }
  if (project && !existing.project) {
    store.updateAgentTelemetry(agentId, { project });
  }
  return existing;
}

/**
 * Ingests one lifecycle hook JSON event into the session store.
 *
 * @param {ReturnType<import("./session-store.mjs").createSessionStore>} store
 * @param {Record<string, any>} payload
 * @param {{ collisionMode?: "warn" | "block" | "off", resolveAgentId?: (harness: string, workerId: string) => string }} [opts]
 */
export function ingestHookEvent(store, payload = {}, { collisionMode = "warn", resolveAgentId = (_harness, id) => id } = {}) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid hook payload" };
  }

  const eventName = String(payload.hook_event_name || payload.event || payload.type || "").trim();
  if (!eventName) {
    return { ok: false, error: "Missing hook_event_name" };
  }

  const rawHarness = String(payload.harness || "hook").trim().toLowerCase();
  const harness = HARNESS_NAME_SET.has(rawHarness) ? rawHarness : "hook";
  const sessionId = String(payload.session_id || payload.sessionId || "").trim();
  const workerId = String(
    payload.agent_id
      || payload.agentId
      || payload.subagent_id
      || payload.subagentId
      || payload.thread_id
      || payload.threadId
      || sessionId
      || "hook-agent"
  ).trim() || "hook-agent";
  const agentId = resolveAgentId(harness, workerId);
  const cwd = String(payload.cwd || "").trim();
  const project = String(payload.project || (cwd ? path.basename(cwd) : "")).trim().slice(0, 80);
  const name = deriveName(payload, project, workerId);
  const toolName = String(payload.tool_name || payload.toolName || payload.tool || "").trim();
  const toolInput = payload.tool_input ?? payload.toolInput ?? payload.input ?? null;
  const configuredMode = ["warn", "block", "off"].includes(collisionMode) ? collisionMode : "warn";
  // A relay may request stronger protection, but cannot weaken server policy.
  const effectiveCollisionMode = configuredMode === "block" || payload.kirby_guard_mode === "block" ? "block"
    : configuredMode === "warn" || payload.kirby_guard_mode === "warn" ? "warn" : "off";
  const hints = { ...extractHookProfileHints(payload), ...(cwd ? { workspaceRoot: cwd } : {}) };
  const workspaceRoot = cwd || store.getAgent(agentId)?.workspaceRoot || "";
  const toolId = String(payload.tool_use_id || payload.toolUseId || payload.tool_call_id || payload.call_id || "").trim();
  const lockPaths = () => extractFilePathsFromToolInput(toolName, toolInput, { preservePaths: true });

  const base = { agentId, workerId, name, harness, project, hints };

  switch (eventName) {
    case "SessionStart": {
      const snap = store.getSnapshot();
      store.setSessionMeta({
        sessionActive: true,
        ...(snap.sessionLabel ? {} : { sessionLabel: project ? `${project} (live hooks)` : "Live Hook Session" }),
      });
      ensureAgent(store, { ...base, task: payload.task || `Session in ${project || harness}` });
      store.updateAgentTelemetry(agentId, { harness, project, activity: "thinking", needsApproval: false, approvalPrompt: "", ...hints }, { forceBroadcast: true });
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    case "SubagentStart": {
      ensureAgent(store, { ...base, task: payload.task || payload.prompt || name });
      store.updateAgentTelemetry(agentId, { harness, project, activity: "thinking", needsApproval: false, approvalPrompt: "", ...hints }, { forceBroadcast: true });
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    case "UserPromptSubmit": {
      const prompt = String(payload.prompt || payload.user_prompt || "").trim();
      ensureAgent(store, { ...base, task: prompt || name });
      if (prompt) store.updateTask(agentId, prompt.slice(0, 400));
      store.updateAgentTelemetry(agentId, {
        harness,
        project,
        activity: "thinking",
        needsApproval: false,
        approvalPrompt: "",
        ...hints,
      }, { forceBroadcast: true });
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    case "PreToolUse": {
      ensureAgent(store, { ...base, task: payload.task || name });
      const activity = classifyToolActivity(toolName);
      const files = extractFilePathsFromToolInput(toolName, toolInput);
      const rawFiles = lockPaths();
      const isEdit = activity === "editing";
      const conflicts = [];
      const seenConflicts = new Set();

      // Check active file locks BEFORE recording this agent's edit so we catch pre-existing owners
      if (isEdit && files.length > 0 && effectiveCollisionMode !== "off") {
        for (const filePath of rawFiles) {
          const check = store.checkFileLock({ filePath, cwd: workspaceRoot, agentId, sessionId });
          if (check.locked) {
            for (const c of check.conflicts) {
              const key = `${check.file}:${c.id}`;
              if (!seenConflicts.has(key)) {
                seenConflicts.add(key);
                conflicts.push({ file: check.file, ...c });
              }
            }
          }
        }
      }

      const blocked = effectiveCollisionMode === "block" && conflicts.length > 0;
      const lock = { files: rawFiles, cwd: workspaceRoot, toolName, toolId };
      if (isEdit) {
        if (blocked) store.releaseEditLock(agentId, lock);
        else store.beginEditLock(agentId, lock);
      }
      const lastTool = summarizeTool(toolName, files);
      store.updateAgentTelemetry(agentId, {
        harness,
        project,
        activity: blocked ? "thinking" : activity,
        lastTool,
        files: rawFiles,
        editing: isEdit && !blocked,
        needsApproval: false,
        approvalPrompt: "",
        ...hints,
      });

      const collisionWarning = conflicts.length > 0
        ? `File collision detected on ${[...new Set(conflicts.map((c) => c.file))].join(", ")} — actively touched by ${[...new Set(conflicts.map((c) => `${c.name} [${c.harness}]`))].join(", ")}. Coordinate before overwriting.`
        : "";

      return {
        ok: true,
        agentId,
        eventName,
        harness,
        collisionMode: effectiveCollisionMode,
        collisionWarning,
        conflicts,
      };
    }

    case "PermissionRequest": {
      ensureAgent(store, { ...base, task: payload.task || name });
      store.releaseEditLock(agentId, { files: lockPaths(), cwd: workspaceRoot, toolName, toolId });
      const desc = (
        (toolInput && typeof toolInput === "object" && typeof toolInput.description === "string" && toolInput.description.trim())
        || payload.message
        || toolName
        || "Approval requested"
      );
      store.updateAgentTelemetry(agentId, {
        harness,
        project,
        activity: "waiting",
        lastTool: toolName || "permission",
        needsApproval: true,
        approvalPrompt: String(desc).slice(0, 220),
        ...hints,
      }, { forceBroadcast: true });
      return { ok: true, agentId, eventName, harness, needsApproval: true, conflicts: [] };
    }

    case "PostToolUse": {
      ensureAgent(store, { ...base, task: payload.task || name });
      const files = extractFilePathsFromToolInput(toolName, toolInput);
      store.releaseEditLock(agentId, { files: lockPaths(), cwd: workspaceRoot, toolName, toolId });
      const activity = classifyToolActivity(toolName);
      const errText = extractErrorText(payload);
      store.updateAgentTelemetry(agentId, {
        harness,
        project,
        activity: errText || activity === "editing" ? "thinking" : activity,
        lastTool: summarizeTool(toolName, files),
        files: lockPaths(),
        needsApproval: false,
        approvalPrompt: "",
        ...hints,
      });
      if (errText) {
        store.pushAgentText(agentId, `${toolName || "Tool"} warning: ${errText}`, { source: "hook" });
      }
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    case "PostToolUseFailure":
    case "PermissionDenied":
    case "ToolUseDenied": {
      store.releaseEditLock(agentId, { files: lockPaths(), cwd: workspaceRoot, toolName, toolId, all: !toolName && !toolId });
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    case "SubagentStop":
    case "Stop": {
      ensureAgent(store, { ...base, task: payload.task || name, recall: false });
      store.updateAgentTelemetry(agentId, { needsApproval: false, approvalPrompt: "", ...hints });
      const errText = extractErrorText(payload);
      const summary = String(payload.summary || payload.last_assistant_message || payload.message || "").trim();
      if (errText || String(payload.status || "").toLowerCase() === "failed") {
        store.failAgent(agentId, errText || summary || "Task failed");
      } else {
        store.completeAgent(agentId, summary || "Finished turn");
      }
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    case "SessionEnd": {
      const existing = store.getAgent(agentId);
      if (existing) {
        store.updateAgentTelemetry(agentId, { needsApproval: false, approvalPrompt: "", ...hints });
        if (existing.state === "working" || existing.state === "stalled") {
          store.completeAgent(agentId, "Session ended");
        }
      }
      return { ok: true, agentId, eventName, harness, conflicts: [] };
    }

    default: {
      ensureAgent(store, { ...base, task: payload.task || name });
      store.updateAgentTelemetry(agentId, { harness, project, ...hints });
      return { ok: true, agentId, eventName, harness, ignored: true, conflicts: [] };
    }
  }
}
