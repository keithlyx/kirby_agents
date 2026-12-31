/**
 * Pure serialization, redaction, token/file merging, and file-collision helpers
 * for the Kirby Agents session store.
 */

import {
  ACTIVITY_STATE_SET,
  HARNESS_NAME_SET,
  MAX_ARTIFACT_LINKS,
  MAX_FILES_TOUCHED,
  PARCEL_KIND_SET,
  WORK_MODE_SET,
  classifyWorkProfile,
  extractArtifactLinks,
  normalizeTouchedPath,
  redactPath,
  redactText,
} from "./lifecycle-spec.mjs";

export function emptyTokens(contextLimit = 128000) {
  return { input: 0, output: 0, cached: 0, total: 0, contextLimit, estimated: false };
}

export function clampNonNeg(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

export function mergeArtifactLinks(existing = [], incoming = []) {
  const out = [];
  const seen = new Set();
  for (const item of [...existing, ...incoming]) {
    if (!item || typeof item.url !== "string" || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push({ url: item.url, label: item.label || "Link", kind: item.kind || "research" });
  }
  return out.length > MAX_ARTIFACT_LINKS ? out.slice(-MAX_ARTIFACT_LINKS) : out;
}

export function pathsMatch(p1, p2) {
  if (!p1 || !p2) return false;
  if (p1 === p2) return true;
  const shorter = p1.length <= p2.length ? p1 : p2;
  const longer = p1.length <= p2.length ? p2 : p1;
  if (!shorter.includes("/")) return false;
  return longer.endsWith(`/${shorter}`);
}

export function computeRawFileCollisions(agents) {
  const groups = [];
  for (const a of agents.values()) {
    if (a.state !== "working" && a.state !== "stalled") continue;
    for (const file of a.filesTouched) {
      const entry = { id: a.id, name: a.name, editing: a.editingFiles.includes(file) };
      let group = groups.find((g) => pathsMatch(g.file, file));
      if (!group) {
        group = { file, owners: [] };
        groups.push(group);
      } else if (file.length < group.file.length && file.includes("/")) {
        // Prefer concise repo-relative path for display when matching suffix
        group.file = file;
      }
      if (!group.owners.some((o) => o.id === entry.id)) {
        group.owners.push(entry);
      }
    }
  }
  const collisions = [];
  for (const g of groups) {
    if (g.owners.length >= 2) {
      collisions.push({
        file: g.file,
        agentIds: g.owners.map((item) => item.id),
        agentNames: g.owners.map((item) => item.name),
        editing: g.owners.some((item) => item.editing),
      });
    }
  }
  collisions.sort((a, b) => b.agentIds.length - a.agentIds.length || a.file.localeCompare(b.file));
  return collisions;
}

export function checkAgentFileLock(agents, { filePath, agentId = "", sessionId: callerSessionId = "" } = {}, maybePath) {
  const norm = normalizeTouchedPath(filePath);
  if (!norm) return { file: "", locked: false, conflicts: [] };
  const conflicts = [];
  for (const a of agents.values()) {
    if (a.state !== "working" && a.state !== "stalled") continue;
    if (agentId && a.id === agentId) continue;
    if (callerSessionId && a.id === callerSessionId) continue;
    const isEditing = a.editingFiles.some((f) => pathsMatch(f, norm));
    const isTouched = a.filesTouched.some((f) => pathsMatch(f, norm));
    if (!isEditing && !isTouched) continue;
    conflicts.push({
      id: a.id,
      name: a.name,
      harness: a.harness,
      activity: a.activity,
      state: a.state,
      editing: isEditing,
      character: a.character ? { ...a.character } : null,
    });
  }
  return {
    file: maybePath(norm),
    locked: conflicts.length > 0,
    conflicts,
  };
}

export function applyTokenPatch(targetTokens, patchTokens) {
  let changed = false;
  if (Number.isFinite(Number(patchTokens.contextLimit)) && Number(patchTokens.contextLimit) > 0) {
    targetTokens.contextLimit = Math.round(Number(patchTokens.contextLimit));
    changed = true;
  }
  if (patchTokens.mode === "add") {
    const di = clampNonNeg(patchTokens.input);
    const do_ = clampNonNeg(patchTokens.output);
    const dc = clampNonNeg(patchTokens.cached);
    if (di || do_ || dc) {
      targetTokens.input += di;
      targetTokens.output += do_;
      targetTokens.cached += dc;
      targetTokens.total = targetTokens.input + targetTokens.output;
      changed = true;
    }
  } else {
    const nextIn = patchTokens.input !== undefined ? clampNonNeg(patchTokens.input) : targetTokens.input;
    const nextOut = patchTokens.output !== undefined ? clampNonNeg(patchTokens.output) : targetTokens.output;
    const nextCached = patchTokens.cached !== undefined ? clampNonNeg(patchTokens.cached) : targetTokens.cached;
    const nextTotal = patchTokens.total !== undefined
      ? clampNonNeg(patchTokens.total)
      : nextIn + nextOut;
    if (
      nextIn !== targetTokens.input
      || nextOut !== targetTokens.output
      || nextCached !== targetTokens.cached
      || nextTotal !== targetTokens.total
    ) {
      targetTokens.input = nextIn;
      targetTokens.output = nextOut;
      targetTokens.cached = nextCached;
      targetTokens.total = Math.max(nextTotal, nextIn + nextOut);
      changed = true;
    }
  }
  if (patchTokens.estimated !== undefined) {
    targetTokens.estimated = Boolean(patchTokens.estimated);
  }
  return changed;
}

export function appendUniqueNormalizedPaths(list, rawPaths) {
  let changed = false;
  for (const rawFile of rawPaths) {
    const nf = normalizeTouchedPath(rawFile);
    if (!nf || list.includes(nf)) continue;
    list.push(nf);
    if (list.length > MAX_FILES_TOUCHED) {
      list.splice(0, list.length - MAX_FILES_TOUCHED);
    }
    changed = true;
  }
  return changed;
}

export function createStoreSerializers(redact) {
  function maybeText(val, placeholder = "[redacted]") {
    return redact ? redactText(val, placeholder) : val;
  }

  function maybePath(val) {
    return redact ? redactPath(val) : val;
  }

  function maybeLinks(links) {
    if (redact || !Array.isArray(links)) return [];
    return links.map((l) => ({ url: l.url, label: l.label, kind: l.kind }));
  }

  function maybeTool(lastTool) {
    return redact ? (lastTool ? String(lastTool).split(/\s+/)[0] : "") : lastTool;
  }

  function serializeAgent(a) {
    return {
      id: a.id,
      name: a.name,
      threadId: a.threadId,
      state: a.state,
      activity: a.activity,
      harness: a.harness,
      workMode: a.workMode || "swe",
      parcelKind: a.parcelKind || "code",
      sourceApp: a.sourceApp || "",
      links: maybeLinks(a.links),
      project: a.project || "",
      needsApproval: Boolean(a.needsApproval),
      approvalPrompt: maybeText(a.approvalPrompt || ""),
      text: maybeText(a.text),
      task: maybeText(a.task),
      history: redact ? a.history.map((h) => redactText(h)) : [...a.history],
      spawnedAt: a.spawnedAt,
      lastActivityAt: a.lastActivityAt,
      completedAt: a.completedAt,
      lastTool: maybeTool(a.lastTool),
      lastError: maybeText(a.lastError),
      sessionPath: redact ? null : a.sessionPath,
      resumeCommand: redact ? "" : a.resumeCommand,
      tokens: { ...a.tokens },
      filesTouched: a.filesTouched.map(maybePath),
      editingFiles: a.editingFiles.map(maybePath),
      character: a.character ? { ...a.character } : null,
    };
  }

  function serializeDeliverable(d) {
    return {
      ...d,
      workMode: d.workMode || "swe",
      parcelKind: d.parcelKind || "code",
      sourceApp: d.sourceApp || "",
      links: maybeLinks(d.links),
      task: maybeText(d.task),
      summary: maybeText(d.summary),
      error: maybeText(d.error),
      files: d.files.map(maybePath),
      resumeCommand: redact ? "" : d.resumeCommand,
    };
  }

  return {
    maybeText,
    maybePath,
    maybeLinks,
    maybeTool,
    serializeAgent,
    serializeDeliverable,
  };
}

export function applyTelemetryPatch(a, patch) {
  let changed = false;
  let approvalRose = false;
  let filesChanged = false;
  let linksChanged = false;
  let toolChanged = false;

  if (patch.activity && ACTIVITY_STATE_SET.has(patch.activity) && patch.activity !== a.activity) {
    a.activity = patch.activity;
    changed = true;
  }
  if (patch.harness && HARNESS_NAME_SET.has(patch.harness) && patch.harness !== a.harness) {
    a.harness = patch.harness;
    changed = true;
  }
  if (patch.project !== undefined) {
    const nextProj = String(patch.project || "").trim().slice(0, 80);
    if (nextProj !== a.project) {
      a.project = nextProj;
      changed = true;
    }
  }
  if (patch.needsApproval !== undefined) {
    const nextNeeds = Boolean(patch.needsApproval);
    if (nextNeeds !== a.needsApproval) {
      approvalRose = nextNeeds && !a.needsApproval;
      a.needsApproval = nextNeeds;
      changed = true;
    }
  }
  if (patch.approvalPrompt !== undefined) {
    const nextPrompt = String(patch.approvalPrompt || "").replace(/\r|\n/g, " ").trim().slice(0, 220);
    if (nextPrompt !== a.approvalPrompt) {
      a.approvalPrompt = nextPrompt;
      changed = true;
    }
  }
  if (patch.lastTool !== undefined) {
    const nextTool = String(patch.lastTool || "").replace(/\r|\n/g, " ").trim().slice(0, 140);
    if (nextTool && nextTool !== a.lastTool) {
      a.lastTool = nextTool;
      toolChanged = true;
      changed = true;
    }
  }
  if (patch.sessionPath && patch.sessionPath !== a.sessionPath) {
    a.sessionPath = String(patch.sessionPath);
    changed = true;
  }
  if (patch.resumeCommand && patch.resumeCommand !== a.resumeCommand) {
    a.resumeCommand = String(patch.resumeCommand).trim().slice(0, 260);
    changed = true;
  }
  if (patch.links !== undefined) {
    const extracted = extractArtifactLinks(patch.links);
    if (extracted.length > 0) {
      const merged = mergeArtifactLinks(a.links || [], extracted);
      if (merged.length !== (a.links || []).length || merged.some((l, i) => l.url !== a.links[i]?.url)) {
        a.links = merged;
        linksChanged = true;
        changed = true;
      }
    }
  }
  if (patch.tokens && typeof patch.tokens === "object" && applyTokenPatch(a.tokens, patch.tokens)) {
    changed = true;
  }
  if (Array.isArray(patch.files) && patch.files.length > 0) {
    if (appendUniqueNormalizedPaths(a.filesTouched, patch.files)) {
      filesChanged = true;
      changed = true;
    }
    if (patch.editing && appendUniqueNormalizedPaths(a.editingFiles, patch.files)) {
      filesChanged = true;
      changed = true;
    }
  }
  if (Array.isArray(patch.editingFiles) && patch.editingFiles.length > 0) {
    if (appendUniqueNormalizedPaths(a.filesTouched, patch.editingFiles)) {
      filesChanged = true;
      changed = true;
    }
    if (appendUniqueNormalizedPaths(a.editingFiles, patch.editingFiles)) {
      filesChanged = true;
      changed = true;
    }
  }

  const explicitMode = patch.workMode && WORK_MODE_SET.has(patch.workMode) ? patch.workMode : "";
  const explicitParcel = patch.parcelKind && PARCEL_KIND_SET.has(patch.parcelKind) ? patch.parcelKind : "";
  const explicitApp = patch.sourceApp !== undefined ? String(patch.sourceApp || "").trim().slice(0, 32) : undefined;
  if (explicitMode && explicitMode !== a.workMode) {
    a.workMode = explicitMode;
    changed = true;
  }
  if (explicitParcel && explicitParcel !== a.parcelKind) {
    a.parcelKind = explicitParcel;
    changed = true;
  }
  if (explicitApp !== undefined && explicitApp !== a.sourceApp) {
    a.sourceApp = explicitApp;
    changed = true;
  }
  if ((toolChanged || filesChanged || linksChanged) && !explicitMode && !explicitParcel) {
    const inferred = classifyWorkProfile({
      toolName: a.lastTool,
      files: a.filesTouched,
      task: a.task,
      text: a.text,
      links: a.links,
    });
    if (inferred.workMode !== a.workMode) {
      a.workMode = inferred.workMode;
      changed = true;
    }
    if (inferred.parcelKind !== a.parcelKind) {
      a.parcelKind = inferred.parcelKind;
      changed = true;
    }
    if (explicitApp === undefined && inferred.sourceApp && inferred.sourceApp !== a.sourceApp) {
      a.sourceApp = inferred.sourceApp;
      changed = true;
    }
  }

  return { changed, approvalRose, filesChanged, linksChanged };
}
