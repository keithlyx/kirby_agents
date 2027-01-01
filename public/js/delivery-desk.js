/* Kirby Agents — Kirby's Delivery Desk renderer (While You Were Away banner, Star Gate queue, typed deliverable cards). */

import {
  copyText,
  createArtifactLinkAnchor,
  formatDuration,
  formatHarnessLabel,
  formatTokensCompact,
  getParcelMeta,
  privateWorkerName,
  resolveEffectiveWorkMode,
} from "./ui-format.js";

export function matchesInboxFilter(ctrl, d) {
    if (ctrl.inboxFilter === "all") return true;
    if (ctrl.inboxFilter === "ready") return d.status !== "failed";
    if (ctrl.inboxFilter === "failed") return d.status === "failed";
    const isKnowledge = d.workMode === "knowledge"
      || ["doc", "sheet", "deck", "mail", "research"].includes(d.parcelKind);
    if (ctrl.inboxFilter === "knowledge") return isKnowledge;
    if (ctrl.inboxFilter === "code") return !isKnowledge;
    return true;
}

export function renderDeliveryDesk(ctrl) {
    if (!ctrl.inboxListEl) return;

    const gateWorkers = [...ctrl.office.workers.values()].filter((w) => w.isWaitingForInput());
    const unreadCount = ctrl.getUnreadDeliverablesCount();
    const filtered = ctrl.deliverables.filter((d) => matchesInboxFilter(ctrl, d));

    const gateKey = gateWorkers.map((w) => `${w.id}:${w.approvalPrompt || ""}:${w.links?.length || 0}`).join("|");
    const dlvKey = filtered.map((d) => `${d.id}:${d.status}:${ctrl.seenDeliverableIds.has(d.id) ? 1 : 0}:${d.links?.length || 0}`).join("|");
    const key = `${ctrl.displayMode}|${ctrl.privacyMode ? 1 : 0}|${ctrl.awayBannerText}|${ctrl.inboxFilter}|${unreadCount}|${gateKey}||${dlvKey}`;
    if (key === ctrl._lastInboxKey) return;
    ctrl._lastInboxKey = key;

    if (ctrl.inboxSummaryTextEl) {
      const readyPart = unreadCount > 0
        ? `${unreadCount} new ready`
        : `${ctrl.deliverables.length} ready`;
      const gatePart = `${gateWorkers.length} at gate`;
      ctrl.inboxSummaryTextEl.textContent = `${readyPart} · ${gatePart}`;
    }
    if (ctrl.inboxMarkSeenBtn) {
      ctrl.inboxMarkSeenBtn.classList.toggle("hidden", unreadCount === 0);
    }

    if (ctrl.inboxAwayBannerEl) {
      const bannerText = ctrl.awayBannerText
        || (unreadCount > 0 && gateWorkers.length > 0
          ? `While you were away: ${unreadCount} ready · ${gateWorkers.length} waiting at Star Gate`
          : "");
      if (bannerText) {
        ctrl.inboxAwayBannerEl.textContent = bannerText;
        ctrl.inboxAwayBannerEl.classList.remove("hidden");
      } else {
        ctrl.inboxAwayBannerEl.classList.add("hidden");
      }
    }

    // 1. Waiting at Star Gate (decisions & approvals needing user input)
    if (ctrl.inboxGateSectionEl && ctrl.inboxGateListEl) {
      if (gateWorkers.length === 0) {
        ctrl.inboxGateSectionEl.classList.add("hidden");
        ctrl.inboxGateListEl.replaceChildren();
      } else {
        ctrl.inboxGateSectionEl.classList.remove("hidden");
        if (ctrl.inboxGateCountEl) ctrl.inboxGateCountEl.textContent = String(gateWorkers.length);
        ctrl.inboxGateListEl.replaceChildren();
        const gateFrag = document.createDocumentFragment();
        for (const w of gateWorkers) {
          const gCard = document.createElement("article");
          gCard.className = "inbox-gate-card";
          gCard.setAttribute("role", "listitem");

          const top = document.createElement("div");
          top.className = "inbox-card-top";
          const left = document.createElement("div");
          left.className = "inbox-card-title-wrap";
          const nameEl = document.createElement("strong");
          nameEl.className = "inbox-card-name";
          nameEl.textContent = w.displayName;
          const pMeta = getParcelMeta(w.parcelKind);
          const pChip = document.createElement("span");
          pChip.className = `parcel-chip ${pMeta.cls}`;
          pChip.textContent = `${pMeta.icon} ${pMeta.label}`;
          left.append(nameEl, pChip);

          const statusEl = document.createElement("span");
          statusEl.className = "status-pill st-stalled";
          const eff = resolveEffectiveWorkMode(w.workMode, ctrl.displayMode);
          statusEl.textContent = eff === "knowledge" ? "✋ Decision" : "✋ Input";
          top.append(left, statusEl);

          const prompt = document.createElement("p");
          prompt.className = "inbox-gate-prompt";
          prompt.textContent = ctrl.privacyMode
            ? "Waiting at Star Gate (prompt hidden in Meeting Mode)"
            : (w.approvalPrompt || w.task || "Waiting at Star Gate for your input");

          gCard.append(top, prompt);

          if (!ctrl.privacyMode) {
            const validLinks = (w.links || []).map((l) => createArtifactLinkAnchor(l)).filter(Boolean);
            if (validLinks.length > 0) {
              const linksWrap = document.createElement("div");
              linksWrap.className = "artifact-link-list";
              for (const a of validLinks.slice(0, 3)) linksWrap.appendChild(a);
              gCard.appendChild(linksWrap);
            }
          }

          const actions = document.createElement("div");
          actions.className = "drawer-actions";
          const jumpBtn = document.createElement("button");
          jumpBtn.type = "button";
          jumpBtn.className = "btn-action";
          jumpBtn.textContent = "Jump & Inspect";
          jumpBtn.addEventListener("click", () => {
            ctrl.onRowClick(w.id);
            ctrl.openDrawer(w.id, { moveFocus: true });
          });
          actions.appendChild(jumpBtn);

          if (!ctrl.privacyMode && w.resumeCommand) {
            const threadBtn = document.createElement("button");
            threadBtn.type = "button";
            threadBtn.className = "btn-action btn-action-accent";
            threadBtn.textContent = "↗ Jump to Thread";
            threadBtn.addEventListener("click", () => {
              ctrl.jumpToSource({ resumeCommand: w.resumeCommand }, threadBtn);
            });
            actions.appendChild(threadBtn);
          }

          gCard.appendChild(actions);

          gateFrag.appendChild(gCard);
        }
        ctrl.inboxGateListEl.appendChild(gateFrag);
      }
    }

    // 2. Typed Deliverable Cards
    ctrl.inboxListEl.replaceChildren();
    if (filtered.length === 0) {
      const empty = document.createElement("p");
      empty.className = "drawer-empty";
      empty.textContent = ctrl.deliverables.length === 0
        ? "Nothing on Kirby's Desk yet — finished work will arrive here with clickable links."
        : "No deliverables match this filter.";
      ctrl.inboxListEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const d of filtered) {
      const isUnread = !ctrl.seenDeliverableIds.has(d.id);
      const effMode = resolveEffectiveWorkMode(d.workMode, ctrl.displayMode);
      const pMeta = getParcelMeta(d.parcelKind);

      const card = document.createElement("article");
      card.className = `inbox-card ${d.status === "failed" ? "inbox-failed" : "inbox-completed"}${isUnread ? " inbox-card-unread" : ""}`;
      card.setAttribute("role", "listitem");

      const top = document.createElement("div");
      top.className = "inbox-card-top";

      const titleWrap = document.createElement("div");
      titleWrap.className = "inbox-card-title-wrap";

      const title = document.createElement("strong");
      title.className = "inbox-card-name";
      title.textContent = ctrl.privacyMode ? privateWorkerName(d.character) : (d.agentName || d.agentId);
      titleWrap.appendChild(title);

      if (isUnread) {
        const newBadge = document.createElement("span");
        newBadge.className = "unread-pill";
        newBadge.textContent = "New";
        titleWrap.appendChild(newBadge);
      }

      const status = document.createElement("span");
      status.className = `status-pill ${d.status === "failed" ? "st-failed" : "st-completed"}`;
      status.textContent = d.status === "failed" ? "✕ Needs attention" : "✓ Ready";

      top.append(titleWrap, status);

      const meta = document.createElement("div");
      meta.className = "inbox-card-meta";
      const parcelChip = document.createElement("span");
      parcelChip.className = `parcel-chip ${pMeta.cls}`;
      parcelChip.textContent = `${pMeta.icon} ${pMeta.label}`;

      const hChip = document.createElement("span");
      hChip.className = `harness-chip harness-${String(d.harness || "codex").toLowerCase()}`;
      hChip.textContent = formatHarnessLabel(d.harness);

      const stats = document.createElement("span");
      stats.className = "roster-metric";
      const dur = formatDuration(d.durationMs || 0);
      stats.textContent = (effMode === "swe" && !ctrl.privacyMode && d.tokensTotal > 0)
        ? `${formatTokensCompact(d.tokensTotal)} tok · ${dur}`
        : dur;
      meta.append(parcelChip, hChip, stats);

      const sum = document.createElement("p");
      sum.className = "inbox-card-summary";
      sum.textContent = ctrl.privacyMode
        ? "Details & links hidden in Meeting Mode — turn off Share Safe to inspect."
        : (d.error ? d.error : (d.summary || d.task || "Completed"));

      card.append(top, meta, sum);

      if (!ctrl.privacyMode) {
        const validLinks = Array.isArray(d.links)
          ? d.links.map((l) => createArtifactLinkAnchor(l, () => ctrl.markDeliverableSeen(d.id))).filter(Boolean)
          : [];
        if (validLinks.length > 0) {
          const linksWrap = document.createElement("div");
          linksWrap.className = "artifact-link-list";
          for (const a of validLinks.slice(0, 4)) linksWrap.appendChild(a);
          card.appendChild(linksWrap);
        }

        if (effMode === "swe" && Array.isArray(d.files) && d.files.length > 0) {
          const filesWrap = document.createElement("div");
          filesWrap.className = "file-chip-list";
          for (const f of d.files.slice(0, 5)) {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "file-chip";
            chip.textContent = f;
            chip.title = "Open in IDE or copy path";
            chip.addEventListener("click", () => {
              ctrl.markDeliverableSeen(d.id);
              ctrl.jumpToSource({ files: [f] }, chip);
            });
            filesWrap.appendChild(chip);
          }
          card.appendChild(filesWrap);
        }
      }

      const actions = document.createElement("div");
      actions.className = "drawer-actions";
      const inspectBtn = document.createElement("button");
      inspectBtn.type = "button";
      inspectBtn.className = "btn-action";
      inspectBtn.textContent = "Inspect Agent";
      inspectBtn.addEventListener("click", () => {
        ctrl.markDeliverableSeen(d.id);
        if (ctrl.office.get(d.agentId)) {
          ctrl.onRowClick(d.agentId);
          ctrl.openDrawer(d.agentId, { moveFocus: true });
        }
      });
      actions.appendChild(inspectBtn);

      if (!ctrl.privacyMode && d.resumeCommand) {
        const threadBtn = document.createElement("button");
        threadBtn.type = "button";
        threadBtn.className = "btn-action btn-action-accent";
        threadBtn.textContent = "↗ Jump to Thread";
        threadBtn.addEventListener("click", () => {
          ctrl.markDeliverableSeen(d.id);
          ctrl.jumpToSource({ resumeCommand: d.resumeCommand }, threadBtn);
        });
        actions.appendChild(threadBtn);
      }

      if (!ctrl.privacyMode) {
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "btn-action";
        copyBtn.textContent = "Copy Summary";
        copyBtn.addEventListener("click", () => {
          ctrl.markDeliverableSeen(d.id);
          copyText(d.error || d.summary || d.task || "", copyBtn, "Copy Summary");
        });
        actions.appendChild(copyBtn);
      }
      card.appendChild(actions);

      fragment.appendChild(card);
    }
    ctrl.inboxListEl.appendChild(fragment);
}
