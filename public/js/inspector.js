/* Kirby Agents — Mode-adaptive Agent Inspector drawer renderer (Knowledge Work & SWE). */

import { sanitizeAssetUrl, fallbackPortraitDataUri } from "./sprites.js";
import {
  contextRatio,
  copyText,
  createArtifactLinkAnchor,
  ctxBarClass,
  formatCharacterBadge,
  formatDuration,
  formatHarnessLabel,
  formatModelName,
  formatTokensCompact,
  getActivityMeta,
  getParcelMeta,
  getStatusMeta,
  resolveEffectiveWorkMode,
  resolveJumpTarget,
} from "./ui-format.js";

export function renderAgentLinks(ctrl, worker) {
    if (!ctrl.drawerLinksSectionEl || !ctrl.drawerLinksEl) return;
    const links = ctrl.privacyMode ? [] : (Array.isArray(worker.links) ? worker.links : []);
    const key = `${worker.id}:${ctrl.privacyMode ? 1 : 0}:${links.map((l) => `${l.url}:${l.label}`).join("|")}`;
    if (key === ctrl._lastLinksKey) return;
    ctrl._lastLinksKey = key;

    const anchors = links.map((l) => createArtifactLinkAnchor(l)).filter(Boolean);
    if (anchors.length === 0) {
      ctrl.drawerLinksSectionEl.classList.add("hidden");
      ctrl.drawerLinksEl.replaceChildren();
      return;
    }
    ctrl.drawerLinksSectionEl.classList.remove("hidden");
    if (ctrl.drawerLinksCountEl) ctrl.drawerLinksCountEl.textContent = String(anchors.length);
    ctrl.drawerLinksEl.replaceChildren(...anchors);
}

export function renderAgentFiles(ctrl, worker, showFiles = true) {
    if (!ctrl.drawerFilesSectionEl || !ctrl.drawerFilesEl) return;
    const files = showFiles ? (worker.filesTouched || []) : [];
    const key = `${worker.id}:${showFiles ? 1 : 0}:${files.join("|")}`;
    if (key === ctrl._lastFilesKey) return;
    ctrl._lastFilesKey = key;

    if (files.length === 0) {
      ctrl.drawerFilesSectionEl.classList.add("hidden");
      return;
    }
    ctrl.drawerFilesSectionEl.classList.remove("hidden");
    if (ctrl.drawerFilesCountEl) ctrl.drawerFilesCountEl.textContent = String(files.length);
    ctrl.drawerFilesEl.replaceChildren();
    for (const f of files) {
      const chip = document.createElement("button");
      chip.type = "button";
      const isConflict = ctrl.collisions.some((c) => c.file === f && c.agentIds.includes(worker.id));
      chip.className = isConflict ? "file-chip file-chip-conflict" : "file-chip";
      const label = isConflict ? `⚠ ${f}` : f;
      chip.textContent = label;
      chip.title = "Click to open in IDE or copy file path";
      chip.addEventListener("click", () => ctrl.jumpToSource({ files: [f] }, chip));
      ctrl.drawerFilesEl.appendChild(chip);
    }
}

export function renderAgentHistory(ctrl, worker) {
    if (!ctrl.drawerHistoryEl) return;
    const len = worker.history.length;
    const lastEntry = len ? worker.history[len - 1] : "";
    const historyKey = `${worker.id}:${ctrl.privacyMode ? 1 : 0}:${len}:${lastEntry}`;
    if (historyKey === ctrl._lastHistoryKey) return;
    ctrl._lastHistoryKey = historyKey;

    const stickToBottom = ctrl.drawerBodyEl
      ? ctrl.drawerBodyEl.scrollTop + ctrl.drawerBodyEl.clientHeight >= ctrl.drawerBodyEl.scrollHeight - 28
      : false;

    if (ctrl.drawerHistoryCountEl) {
      ctrl.drawerHistoryCountEl.textContent = len === 1 ? "1 update" : `${len} updates`;
    }

    ctrl.drawerHistoryEl.replaceChildren();
    if (ctrl.privacyMode) {
      const hiddenMsg = document.createElement("p");
      hiddenMsg.className = "drawer-empty";
      hiddenMsg.textContent = "Progress updates hidden while Meeting / Screen-Share Mode is active.";
      ctrl.drawerHistoryEl.appendChild(hiddenMsg);
      return;
    }
    if (len === 0) {
      const empty = document.createElement("p");
      empty.className = "drawer-empty";
      empty.textContent = "No progress updates recorded yet.";
      ctrl.drawerHistoryEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    worker.history.forEach((line, idx) => {
      const article = document.createElement("article");
      article.className = "history-entry";
      article.setAttribute("role", "listitem");

      const indexEl = document.createElement("span");
      indexEl.className = "history-index";
      indexEl.textContent = `Update #${idx + 1}`;

      const pre = document.createElement("pre");
      pre.textContent = line;

      article.append(indexEl, pre);
      fragment.appendChild(article);
    });
    ctrl.drawerHistoryEl.appendChild(fragment);

    if (stickToBottom && ctrl.drawerBodyEl) {
      ctrl.drawerBodyEl.scrollTop = ctrl.drawerBodyEl.scrollHeight;
    }
}

export function renderAgentDrawer(ctrl, worker) {
    const meta = getStatusMeta(worker.state);
    const actMeta = getActivityMeta(worker.activity);
    const effectiveMode = resolveEffectiveWorkMode(worker.workMode, ctrl.displayMode);
    const isKnowledge = effectiveMode === "knowledge";
    const showTech = !isKnowledge || ctrl.showTechDetailsForAgentId === worker.id;
    const pMeta = getParcelMeta(worker.parcelKind);
    const charLabel = formatCharacterBadge(worker.character);
    const portraitUrl = sanitizeAssetUrl(worker.character?.portraitUrl) || fallbackPortraitDataUri(worker.character);

    if (ctrl.drawerPortraitEl) {
      if (ctrl.drawerPortraitEl.dataset.rawSrc !== portraitUrl) {
        ctrl.drawerPortraitEl.dataset.rawSrc = portraitUrl;
        ctrl.drawerPortraitEl.onerror = () => {
          const fb = fallbackPortraitDataUri(worker.character);
          if (ctrl.drawerPortraitEl.src !== fb) ctrl.drawerPortraitEl.src = fb;
        };
        ctrl.drawerPortraitEl.src = portraitUrl;
      }
      ctrl.drawerPortraitEl.alt = `${ctrl.privacyMode ? worker.displayName : (worker.character?.displayName || worker.name)} portrait`;
    }

    if (ctrl.drawerNameEl) ctrl.drawerNameEl.textContent = worker.displayName;
    if (ctrl.drawerCharacterEl) ctrl.drawerCharacterEl.textContent = charLabel;
    if (ctrl.drawerParcelEl) {
      ctrl.drawerParcelEl.textContent = `${pMeta.icon} ${pMeta.label}`;
      ctrl.drawerParcelEl.className = `parcel-chip ${pMeta.cls}`;
    }
    if (ctrl.drawerHarnessEl) {
      ctrl.drawerHarnessEl.textContent = formatHarnessLabel(worker.harness);
      ctrl.drawerHarnessEl.className = `harness-chip harness-${String(worker.harness || "codex").toLowerCase()}`;
    }
    if (ctrl.drawerModelEl) ctrl.drawerModelEl.textContent = formatModelName(worker.model, ctrl.privacyMode);
    if (ctrl.drawerStatusEl) {
      if (worker.isWaitingForInput()) {
        ctrl.drawerStatusEl.textContent = isKnowledge ? "✋ Needs Decision" : "✋ Needs Input";
        ctrl.drawerStatusEl.className = "status-pill st-stalled";
      } else {
        ctrl.drawerStatusEl.textContent = `${meta.icon} ${meta.label}`;
        ctrl.drawerStatusEl.className = `status-pill ${meta.cls}`;
      }
    }
    if (ctrl.drawerActivityEl) {
      ctrl.drawerActivityEl.textContent = isKnowledge
        ? worker.shortActivityLabel(ctrl.displayMode)
        : `${actMeta.icon} ${actMeta.label}`;
    }
    if (ctrl.drawerElapsedEl) {
      const endMs = worker.completedAt || Date.now();
      ctrl.drawerElapsedEl.textContent = formatDuration(endMs - (worker.spawnedAt || endMs));
    }

    const pct = contextRatio(worker.tokens);
    const estPrefix = worker.tokens?.estimated ? "~" : "";
    if (ctrl.drawerTokensStatEl) {
      ctrl.drawerTokensStatEl.classList.toggle("hidden", !showTech);
    }
    if (ctrl.drawerTokensEl) {
      ctrl.drawerTokensEl.textContent = `${estPrefix}${formatTokensCompact(worker.tokens?.total)} / ${formatTokensCompact(worker.tokens?.contextLimit)} (${pct}%)`;
    }
    if (ctrl.drawerCtxBarEl) {
      ctrl.drawerCtxBarEl.setAttribute("aria-valuenow", String(pct));
    }
    if (ctrl.drawerCtxFillEl) {
      ctrl.drawerCtxFillEl.className = `ctx-bar-fill ${ctxBarClass(pct)}`;
      ctrl.drawerCtxFillEl.style.width = `${pct}%`;
    }
    if (ctrl.drawerToolEl) {
      if (worker.needsApproval && worker.approvalPrompt) {
        if (ctrl.privacyMode) {
          ctrl.drawerToolEl.textContent = isKnowledge
            ? "✋ Decision needed (hidden in Meeting Mode)"
            : "✋ Approval requested (hidden in Meeting Mode)";
        } else {
          const prefix = isKnowledge ? "✋ Decision needed:" : "✋ Approval requested:";
          ctrl.drawerToolEl.textContent = `${prefix} ${worker.approvalPrompt}`;
        }
        ctrl.drawerToolEl.classList.remove("hidden");
      } else if (!ctrl.privacyMode && showTech && worker.lastTool) {
        ctrl.drawerToolEl.textContent = `Last tool: ${worker.lastTool}`;
        ctrl.drawerToolEl.classList.remove("hidden");
      } else {
        ctrl.drawerToolEl.classList.add("hidden");
      }
    }
    if (ctrl.drawerFailureEl) {
      const failed = ["failed", "failed_back", "failed_idle"].includes(worker.state);
      const reason = failed && !ctrl.privacyMode && typeof worker.lastError === "string"
        ? worker.lastError.trim()
        : "";
      const label = reason ? `Failure reason: ${reason}` : "";
      if (ctrl.drawerFailureEl.textContent !== label) ctrl.drawerFailureEl.textContent = label;
      ctrl.drawerFailureEl.classList.toggle("hidden", !label);
    }
    if (ctrl.jumpSourceBtn) {
      const target = ctrl.privacyMode ? null : resolveJumpTarget(worker);
      if (target) {
        ctrl.jumpSourceBtn.textContent = target.label.startsWith("↗") ? target.label : `↗ ${target.label}`;
        ctrl.jumpSourceBtn.classList.remove("hidden");
      } else {
        ctrl.jumpSourceBtn.classList.add("hidden");
      }
    }
    if (ctrl.copyOutputBtn) {
      ctrl.copyOutputBtn.classList.toggle("hidden", ctrl.privacyMode);
    }
    if (ctrl.copyErrorBtn) {
      ctrl.copyErrorBtn.classList.toggle("hidden", ctrl.privacyMode || !worker.lastError);
    }
    if (ctrl.copyResumeBtn) {
      ctrl.copyResumeBtn.classList.toggle("hidden", ctrl.privacyMode || !(showTech && (worker.resumeCommand || worker.sessionPath)));
    }
    if (ctrl.dismissAgentBtn) {
      const dismissible = ["stalled", "failed", "failed_back", "failed_idle"].includes(worker.state) || worker.isWaitingForInput();
      ctrl.dismissAgentBtn.classList.toggle("hidden", !dismissible);
    }
    if (ctrl.drawerTechToggleBtn) {
      ctrl.drawerTechToggleBtn.classList.toggle("hidden", ctrl.privacyMode || !isKnowledge);
      ctrl.drawerTechToggleBtn.setAttribute("aria-pressed", String(showTech));
      ctrl.drawerTechToggleBtn.textContent = showTech ? "Hide Technical" : "Technical Details";
    }
    if (ctrl.drawerTaskEl) {
      ctrl.drawerTaskEl.textContent = ctrl.privacyMode
        ? "Task details hidden in Meeting Mode."
        : (worker.task || "No task description provided.");
    }

    renderAgentLinks(ctrl, worker);
    renderAgentFiles(ctrl, worker, showTech && !ctrl.privacyMode);
    renderAgentHistory(ctrl, worker);
}
