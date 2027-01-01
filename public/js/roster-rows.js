/* Kirby Agents — keyed DOM builder & updater for Star Ally Roster rows. */

import { sanitizeAssetUrl, fallbackPortraitDataUri } from "./sprites.js";
import {
  contextRatio,
  ctxBarClass,
  formatCharacterBadge,
  formatDuration,
  formatHarnessLabel,
  formatModelName,
  formatTokensCompact,
  getActivityMeta,
  getParcelMeta,
  getStatusMeta,
  isAttentionWorker,
  resolveEffectiveWorkMode,
} from "./ui-format.js";

export function createRosterRow(ctrl, worker) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "roster-row";
    row.setAttribute("role", "listitem");
    row.dataset.agentId = worker.id;

    const img = document.createElement("img");
    img.className = "roster-portrait";
    img.width = 42;
    img.height = 42;
    img.decoding = "async";
    img.addEventListener("error", () => {
      const fallback = fallbackPortraitDataUri(worker.character);
      if (img.src !== fallback) img.src = fallback;
    });

    const main = document.createElement("div");
    main.className = "roster-main";

    const topLine = document.createElement("div");
    topLine.className = "roster-top-line";

    const nameEl = document.createElement("span");
    nameEl.className = "roster-name";

    const statusEl = document.createElement("span");
    statusEl.className = "status-pill";

    topLine.append(nameEl, statusEl);

    const metaLine = document.createElement("div");
    metaLine.className = "roster-meta-line";

    const charEl = document.createElement("span");
    charEl.className = "character-badge";

    const harnessEl = document.createElement("span");
    harnessEl.className = "harness-chip";

    const modelEl = document.createElement("span");
    modelEl.className = "model-chip";

    const projectEl = document.createElement("span");
    projectEl.className = "project-chip hidden";

    const approvalEl = document.createElement("span");
    approvalEl.className = "approval-chip hidden";
    approvalEl.textContent = "✋ Approval";

    const activityEl = document.createElement("span");
    activityEl.className = "activity-chip";

    metaLine.append(charEl, harnessEl, modelEl, projectEl, approvalEl, activityEl);

    const snippetEl = document.createElement("span");
    snippetEl.className = "roster-snippet";

    const barRow = document.createElement("div");
    barRow.className = "roster-bar-row";

    const ctxBar = document.createElement("div");
    ctxBar.className = "ctx-bar";
    const ctxFill = document.createElement("div");
    ctxFill.className = "ctx-bar-fill";
    ctxBar.appendChild(ctxFill);

    const metricEl = document.createElement("span");
    metricEl.className = "roster-metric";

    barRow.append(ctxBar, metricEl);

    main.append(topLine, metaLine, snippetEl, barRow);
    row.append(img, main);

    row.addEventListener("click", () => {
      ctrl.onRowClick(worker.id);
      ctrl.openDrawer(worker.id, { triggerEl: row, moveFocus: true });
    });

    row.addEventListener("mouseenter", () => {
      ctrl.office.hoveredId = worker.id;
    });

    row.addEventListener("mouseleave", () => {
      if (ctrl.office.hoveredId === worker.id) ctrl.office.hoveredId = null;
    });

    return {
      row,
      img,
      nameEl,
      charEl,
      harnessEl,
      modelEl,
      projectEl,
      approvalEl,
      activityEl,
      statusEl,
      snippetEl,
      ctxBar,
      ctxFill,
      metricEl,
      rawPortraitUrl: "",
    };
}

export function updateRosterRow(ctrl, entry, worker) {
    const meta = getStatusMeta(worker.state);
    const actMeta = getActivityMeta(worker.activity);
    const effectiveMode = resolveEffectiveWorkMode(worker.workMode, ctrl.displayMode);
    const charLabel = formatCharacterBadge(worker.character);
    const portraitUrl = sanitizeAssetUrl(worker.character?.portraitUrl) || fallbackPortraitDataUri(worker.character);

    if (entry.rawPortraitUrl !== portraitUrl) {
      entry.rawPortraitUrl = portraitUrl;
      entry.img.src = portraitUrl;
    }
    entry.img.alt = `${ctrl.privacyMode ? worker.displayName : (worker.character?.displayName || worker.name)} portrait`;

    if (entry.nameEl.textContent !== worker.displayName) {
      entry.nameEl.textContent = worker.displayName;
    }

    if (entry.charEl.textContent !== charLabel) {
      entry.charEl.textContent = charLabel;
    }

    const harnessLabel = formatHarnessLabel(worker.harness);
    const harnessClass = `harness-chip harness-${String(worker.harness || "codex").toLowerCase()}`;
    if (entry.harnessEl.textContent !== harnessLabel) entry.harnessEl.textContent = harnessLabel;
    if (entry.harnessEl.className !== harnessClass) entry.harnessEl.className = harnessClass;

    const modelLabel = `Model: ${formatModelName(worker.model, ctrl.privacyMode)}`;
    if (entry.modelEl.textContent !== modelLabel) entry.modelEl.textContent = modelLabel;
    entry.modelEl.title = modelLabel;

    if (worker.project && !ctrl.privacyMode) {
      if (entry.projectEl.textContent !== worker.project) entry.projectEl.textContent = worker.project;
      entry.projectEl.classList.remove("hidden");
    } else {
      entry.projectEl.classList.add("hidden");
    }
    entry.approvalEl.classList.toggle("hidden", !worker.needsApproval);
    if (worker.needsApproval) {
      const approvalTag = effectiveMode === "knowledge" ? "✋ Decision" : "✋ Approval";
      if (entry.approvalEl.textContent !== approvalTag) entry.approvalEl.textContent = approvalTag;
    }

    const parcelMeta = getParcelMeta(worker.parcelKind);
    const actText = effectiveMode === "knowledge"
      ? `${parcelMeta.icon} ${parcelMeta.label}`
      : `${actMeta.icon} ${actMeta.label}`;
    if (entry.activityEl.textContent !== actText) entry.activityEl.textContent = actText;

    const statusText = `${meta.icon} ${meta.label}`;
    const statusClass = `status-pill ${meta.cls}`;
    if (entry.statusEl.textContent !== statusText) entry.statusEl.textContent = statusText;
    if (entry.statusEl.className !== statusClass) entry.statusEl.className = statusClass;

    const latestSnippet = ctrl.privacyMode
      ? `${worker.shortActivityLabel(ctrl.displayMode)} · Hidden in Meeting Mode`
      : worker.needsApproval && worker.approvalPrompt
        ? `✋ ${worker.approvalPrompt}`
        : effectiveMode === "knowledge"
          ? (worker.bubble?.text || worker.shortActivityLabel(ctrl.displayMode) || worker.task || "Working in Waddle Dee Town")
          : (worker.lastTool
            ? `${worker.lastTool} · ${worker.bubble?.text || worker.task || ""}`.trim()
            : (worker.bubble?.text || worker.task || "Ready in Waddle Dee Town"));
    if (entry.snippetEl.textContent !== latestSnippet) {
      entry.snippetEl.textContent = latestSnippet;
    }

    const pct = contextRatio(worker.tokens);
    const fillClass = `ctx-bar-fill ${ctxBarClass(pct)}`;
    if (entry.ctxFill.className !== fillClass) entry.ctxFill.className = fillClass;
    const widthVal = `${pct}%`;
    if (entry.ctxFill.style.width !== widthVal) entry.ctxFill.style.width = widthVal;
    const estPrefix = worker.tokens?.estimated ? "~" : "";
    const tokTitle = `${estPrefix}${formatTokensCompact(worker.tokens?.total)} / ${formatTokensCompact(worker.tokens?.contextLimit)} tokens (${pct}%)`;
    if (entry.ctxBar.title !== tokTitle) entry.ctxBar.title = tokTitle;
    entry.ctxBar.classList.toggle("hidden", effectiveMode === "knowledge");

    const endMs = worker.completedAt || Date.now();
    const elapsed = formatDuration(endMs - (worker.spawnedAt || endMs));
    const metricText = effectiveMode === "knowledge"
      ? `${worker.shortActivityLabel(ctrl.displayMode)} · ${elapsed}`
      : (worker.tokens?.total > 0
        ? `${estPrefix}${formatTokensCompact(worker.tokens.total)} · ${elapsed}`
        : elapsed);
    if (entry.metricEl.textContent !== metricText) entry.metricEl.textContent = metricText;

    const hasCollision = ctrl.office.collidingAgentIds.has(worker.id);
    entry.row.classList.toggle("has-collision", hasCollision);
    entry.row.classList.toggle("needs-approval", Boolean(worker.needsApproval));
    entry.row.classList.toggle("needs-attention", isAttentionWorker(worker));

    const isSelected = ctrl.selectedAgentId === worker.id;
    entry.row.classList.toggle("selected", isSelected);
    entry.row.setAttribute("aria-expanded", String(isSelected));
}
