/* Kirby Agents — accessible Star Ally Roster controller (re-exports formatters & delegates Drawer/Desk rendering). */

import {
  PARCEL_META,
  buildEditorFileUrl,
  contextRatio,
  copyText,
  ctxBarClass,
  formatCharacterBadge,
  formatDuration,
  formatHarnessLabel,
  formatTokensCompact,
  getActivityMeta,
  getParcelMeta,
  getStatusMeta,
  isAttentionWorker,
  postToIdeHost,
  resolveEffectiveWorkMode,
  resolveJumpTarget,
  sanitizeExternalUrl,
} from "./ui-format.js";
import { renderDeliveryDesk } from "./delivery-desk.js";
import { renderAgentDrawer } from "./inspector.js";
import { createRosterRow, updateRosterRow } from "./roster-rows.js";

export {
  PARCEL_META,
  formatCharacterBadge,
  formatDuration,
  formatHarnessLabel,
  formatTokensCompact,
  getActivityMeta,
  getParcelMeta,
  getStatusMeta,
  isAttentionWorker,
  resolveEffectiveWorkMode,
  resolveJumpTarget,
  sanitizeExternalUrl,
};

export class RosterController {
  constructor(office, opts = {}) {
    this.office = office;
    this.onSelectChange = opts.onSelectChange || (() => {});
    this.onRowClick = opts.onRowClick || (() => {});
    this.onNotify = opts.onNotify || (() => {});
    this.onTreatWorker = opts.onTreatWorker || (() => {});
    this.displayMode = opts.displayMode || "auto";
    this.privacyMode = Boolean(opts.privacyMode);

    this.rosterEl = document.getElementById("agent-roster");
    this.summaryEl = document.getElementById("roster-summary");
    this.searchEl = /** @type {HTMLInputElement | null} */ (document.getElementById("roster-search"));
    this.filterBtns = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-filter]")]);
    this.attentionCountEl = document.getElementById("attention-count");
    this.rosterAlertDotEl = document.getElementById("roster-alert-dot");

    this.collisionBannerEl = document.getElementById("collision-banner");
    this.collisionToggleBtn = document.getElementById("collision-toggle");
    this.collisionSummaryEl = document.getElementById("collision-summary");
    this.collisionListEl = document.getElementById("collision-list");

    this.drawerEl = document.getElementById("drawer");
    this.drawerCloseBtn = document.getElementById("drawer-close");
    this.drawerBodyEl = document.getElementById("drawer-body");
    this.drawerPortraitEl = document.getElementById("drawer-portrait");
    this.drawerNameEl = document.getElementById("drawer-name");
    this.drawerCharacterEl = document.getElementById("drawer-character");
    this.drawerParcelEl = document.getElementById("drawer-parcel");
    this.drawerHarnessEl = document.getElementById("drawer-harness");
    this.drawerModelEl = document.getElementById("drawer-model");
    this.drawerStatusEl = document.getElementById("drawer-status");
    this.drawerActivityEl = document.getElementById("drawer-activity");
    this.drawerElapsedEl = document.getElementById("drawer-elapsed");
    this.drawerTokensStatEl = document.getElementById("drawer-tokens-stat");
    this.drawerTokensEl = document.getElementById("drawer-tokens");
    this.drawerCtxBarEl = document.getElementById("drawer-ctx-bar");
    this.drawerCtxFillEl = document.getElementById("drawer-ctx-fill");
    this.drawerToolEl = document.getElementById("drawer-tool");
    this.drawerFailureEl = document.getElementById("drawer-failure");
    this.drawerLinksSectionEl = document.getElementById("drawer-links-section");
    this.drawerLinksCountEl = document.getElementById("drawer-links-count");
    this.drawerLinksEl = document.getElementById("drawer-links");
    this.drawerTaskEl = document.getElementById("drawer-task");
    this.drawerFilesSectionEl = document.getElementById("drawer-files-section");
    this.drawerFilesCountEl = document.getElementById("drawer-files-count");
    this.drawerFilesEl = document.getElementById("drawer-files");
    this.drawerHistoryEl = document.getElementById("drawer-history");
    this.drawerHistoryCountEl = document.getElementById("drawer-history-count");

    this.jumpSourceBtn = document.getElementById("jump-source-btn");
    this.copyOutputBtn = document.getElementById("copy-output-btn");
    this.sendCoffeeBtn = document.getElementById("send-coffee-btn");
    this.copyErrorBtn = document.getElementById("copy-error-btn");
    this.copyResumeBtn = document.getElementById("copy-resume-btn");
    this.dismissAgentBtn = document.getElementById("dismiss-agent-btn");
    this.drawerTechToggleBtn = document.getElementById("drawer-tech-toggle");

    this.inboxBtn = document.getElementById("inbox-btn");
    this.inboxCountEl = document.getElementById("inbox-count");
    this.inboxDrawerEl = document.getElementById("inbox-drawer");
    this.inboxCloseBtn = document.getElementById("inbox-close");
    this.inboxSummaryTextEl = document.getElementById("inbox-summary-text");
    this.inboxMarkSeenBtn = document.getElementById("inbox-mark-seen");
    this.inboxAwayBannerEl = document.getElementById("inbox-away-banner");
    this.inboxFilterBtns = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-inbox-filter]")]);
    this.inboxGateSectionEl = document.getElementById("inbox-gate-section");
    this.inboxGateCountEl = document.getElementById("inbox-gate-count");
    this.inboxGateListEl = document.getElementById("inbox-gate-list");
    this.inboxListEl = document.getElementById("inbox-list");

    this.activeFilter = "all";
    this.inboxFilter = "all";
    this.searchQuery = "";
    this.selectedAgentId = null;
    this.showTechDetailsForAgentId = null;
    this.awayBannerText = "";
    this._coffeeFlashTimer = 0;
    this.inboxOpen = false;
    this.lastTriggerEl = null;

    this.deliverables = [];
    this.seenDeliverableIds = new Set();
    this.collisions = [];

    // Keyed DOM cache: agentId -> row elements
    this.rowMap = new Map();
    this.emptyEl = null;
    this._lastHistoryKey = "";
    this._lastFilesKey = "";
    this._lastLinksKey = "";
    this._lastInboxKey = "";

    this._bindEvents();
  }

  _bindEvents() {
    if (this.searchEl) {
      this.searchEl.addEventListener("input", () => {
        this.searchQuery = this.searchEl.value.trim().toLowerCase();
        this.sync();
      });
    }

    for (const btn of this.filterBtns) {
      btn.addEventListener("click", () => {
        this.setFilter(btn.dataset.filter || "all");
      });
    }

    for (const btn of this.inboxFilterBtns) {
      btn.addEventListener("click", () => {
        this.setInboxFilter(btn.dataset.inboxFilter || "all");
      });
    }

    if (this.inboxMarkSeenBtn) {
      this.inboxMarkSeenBtn.addEventListener("click", () => {
        this.awayBannerText = "";
    this._coffeeFlashTimer = 0;
        this.markAllDeliverablesSeen();
      });
    }

    if (this.jumpSourceBtn) {
      this.jumpSourceBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w || this.privacyMode) return;
        this.jumpToSource(w, this.jumpSourceBtn);
      });
    }

    if (this.drawerTechToggleBtn) {
      this.drawerTechToggleBtn.addEventListener("click", () => {
        if (!this.selectedAgentId) return;
        this.showTechDetailsForAgentId = this.showTechDetailsForAgentId === this.selectedAgentId
          ? null
          : this.selectedAgentId;
        const w = this.office.get(this.selectedAgentId);
        if (w) this._renderDrawer(w);
      });
    }

    if (this.collisionToggleBtn && this.collisionListEl) {
      this.collisionToggleBtn.addEventListener("click", () => {
        const expanded = this.collisionListEl.classList.toggle("hidden") === false;
        this.collisionToggleBtn.setAttribute("aria-expanded", String(expanded));
      });
    }

    if (this.drawerCloseBtn) {
      this.drawerCloseBtn.addEventListener("click", () => {
        this.closeDrawer(true);
      });
    }

    if (this.inboxBtn) {
      this.inboxBtn.addEventListener("click", () => {
        if (this.inboxOpen) this.closeInbox(true);
        else this.openInbox({ triggerEl: this.inboxBtn, moveFocus: true });
      });
    }

    if (this.inboxCloseBtn) {
      this.inboxCloseBtn.addEventListener("click", () => {
        this.closeInbox(true);
      });
    }

    if (this.copyOutputBtn) {
      this.copyOutputBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w || this.privacyMode) return;
        const text = w.history.at(-1) || w.bubble?.text || w.task || "";
        copyText(text, this.copyOutputBtn, "Copy Output");
      });
    }

    if (this.copyErrorBtn) {
      this.copyErrorBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w || !w.lastError || this.privacyMode) return;
        copyText(w.lastError, this.copyErrorBtn, "Copy Error");
      });
    }

    if (this.copyResumeBtn) {
      this.copyResumeBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w || this.privacyMode) return;
        const text = w.resumeCommand || w.sessionPath || "";
        copyText(text, this.copyResumeBtn, "Copy Resume Cmd");
      });
    }

    if (this.sendCoffeeBtn) {
      this.sendCoffeeBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w) return;
        this.onTreatWorker(w.id, "coffee");
        if (this.sendCoffeeBtn) {
          this.sendCoffeeBtn.textContent = "☕ Sent!";
          if (this._coffeeFlashTimer) clearTimeout(this._coffeeFlashTimer);
          this._coffeeFlashTimer = window.setTimeout(() => {
            if (this.sendCoffeeBtn) this.sendCoffeeBtn.textContent = "☕ Send Coffee";
            this._coffeeFlashTimer = 0;
          }, 1100);
        }
      });
    }

    if (this.dismissAgentBtn) {
      this.dismissAgentBtn.addEventListener("click", async () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w) return;
        try {
          const res = await fetch("/api/agents/dismiss", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agentId: w.id }),
          });
          if (res.ok) {
            this.onNotify("ok", `Dismissed alert for ${w.displayName}`);
          } else {
            const err = await res.json().catch(() => null);
            this.onNotify("warn", err?.error || "Could not dismiss alert");
          }
        } catch {
          this.onNotify("err", "Bridge offline — could not dismiss alert");
        }
      });
    }

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        if (this.inboxOpen) {
          ev.preventDefault();
          this.closeInbox(true);
        } else if (this.selectedAgentId) {
          ev.preventDefault();
          this.closeDrawer(true);
        }
      }
    });
  }

  jumpToSource(source, btnEl = null) {
    if (this.privacyMode || !source) return false;
    const target = resolveJumpTarget(source);
    if (!target) return false;
    const defaultLabel = btnEl ? btnEl.textContent : "";

    if (target.kind === "url") {
      if (!postToIdeHost({ type: "openExternal", url: target.url })) {
        window.open(target.url, "_blank", "noopener,noreferrer");
      }
      this.onNotify("ok", `Opening ${target.label}`);
      return true;
    }

    if (target.kind === "resume") {
      const sentToIde = postToIdeHost({ type: "runResume", command: target.command });
      copyText(target.command, btnEl, defaultLabel || "↗ Jump to Thread");
      this.onNotify(
        "ok",
        sentToIde
          ? `Sent resume command to IDE terminal (${target.command})`
          : `Copied thread command: ${target.command}`
      );
      return true;
    }

    if (target.kind === "file") {
      const sentToIde = postToIdeHost({ type: "openFile", filePath: target.filePath });
      if (sentToIde) {
        copyText(target.filePath, btnEl, defaultLabel || target.label);
        this.onNotify("ok", `Opening ${target.filePath} in editor`);
        return true;
      }
      let editorScheme = "vscode";
      try {
        editorScheme = window.localStorage.getItem("kirbyAgents.editorScheme") || "vscode";
      } catch {
        editorScheme = "vscode";
      }
      const editorUrl = buildEditorFileUrl(target.filePath, editorScheme);
      copyText(target.filePath, btnEl, defaultLabel || target.label);
      if (editorUrl) {
        const a = document.createElement("a");
        a.href = editorUrl;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        const base = target.filePath.split(/[\\/]/).pop() || target.filePath;
        this.onNotify("ok", `Opening ${base} in ${editorScheme} (path copied)`);
      } else {
        this.onNotify("ok", `Copied file path: ${target.filePath}`);
      }
      return true;
    }
    return false;
  }

  setDisplayMode(nextMode) {
    this.displayMode = ["auto", "knowledge", "swe"].includes(nextMode) ? nextMode : "auto";
    this.office.displayMode = this.displayMode;
    this._lastInboxKey = "";
    this.sync();
    this._renderInbox();
  }

  setPrivacyMode(enabled) {
    const changed = this.privacyMode !== Boolean(enabled);
    this.privacyMode = Boolean(enabled);
    this.office.privacyMode = this.privacyMode;
    if (changed && this.privacyMode) {
      this.searchQuery = "";
      if (this.searchEl) this.searchEl.value = "";
    }
    if (changed) this._renderCollisions();
    this._lastInboxKey = "";
    this._lastLinksKey = "";
    this._lastFilesKey = "";
    this._lastHistoryKey = "";
    this.sync();
    this._renderInbox();
  }

  setAwayBannerText(text) {
    this.awayBannerText = String(text || "").trim();
    this._lastInboxKey = "";
    this._renderInbox();
  }

  setFilter(nextFilter) {
    this.activeFilter = nextFilter;
    for (const other of this.filterBtns) {
      const isActive = (other.dataset.filter || "all") === nextFilter;
      other.classList.toggle("active", isActive);
      other.setAttribute("aria-pressed", String(isActive));
    }
    this.sync();
  }

  setInboxFilter(nextFilter) {
    this.inboxFilter = nextFilter;
    for (const other of this.inboxFilterBtns) {
      const isActive = (other.dataset.inboxFilter || "all") === nextFilter;
      other.classList.toggle("active", isActive);
      other.setAttribute("aria-pressed", String(isActive));
    }
    this._lastInboxKey = "";
    this._renderInbox();
  }

  getUnreadDeliverablesCount() {
    let count = 0;
    for (const d of this.deliverables) {
      if (!this.seenDeliverableIds.has(d.id)) count++;
    }
    return count;
  }

  markDeliverableSeen(id) {
    if (!id || this.seenDeliverableIds.has(id)) return;
    this.seenDeliverableIds.add(id);
    this._syncDeliverableBadges();
    this._lastInboxKey = "";
    this._renderInbox();
  }

  markAllDeliverablesSeen() {
    for (const d of this.deliverables) {
      if (d?.id) this.seenDeliverableIds.add(d.id);
    }
    this._syncDeliverableBadges();
    this._lastInboxKey = "";
    this._renderInbox();
  }

  _syncDeliverableBadges() {
    const total = this.deliverables.length;
    const unread = this.getUnreadDeliverablesCount();
    this.office.deliverablesCount = total;
    this.office.unreadDeliverablesCount = unread;
    if (this.inboxCountEl) {
      this.inboxCountEl.textContent = String(unread > 0 ? unread : total);
      this.inboxCountEl.classList.toggle("count-badge-muted", unread === 0);
    }
  }

  setDeliverables(list) {
    this.deliverables = Array.isArray(list) ? list : [];
    const liveIds = new Set(this.deliverables.map((d) => d.id));
    for (const seenId of [...this.seenDeliverableIds]) {
      if (!liveIds.has(seenId)) this.seenDeliverableIds.delete(seenId);
    }
    this._syncDeliverableBadges();
    this._lastInboxKey = "";
    this._renderInbox();
  }

  prependDeliverable(item) {
    if (!item || typeof item !== "object") return;
    this.deliverables = [item, ...this.deliverables.filter((d) => d.id !== item.id)].slice(0, 100);
    this._syncDeliverableBadges();
    this._lastInboxKey = "";
    this._renderInbox();
  }

  setCollisions(list) {
    this.collisions = Array.isArray(list) ? list : [];
    this.office.collidingAgentIds.clear();
    for (const c of this.collisions) {
      for (const id of c.agentIds || []) {
        this.office.collidingAgentIds.add(id);
      }
    }
    this._renderCollisions();
  }

  _recomputeLocalCollisions() {
    const owners = new Map();
    for (const w of this.office.workers.values()) {
      if (w.state !== "working" && w.state !== "stalled") continue;
      for (const f of w.filesTouched || []) {
        if (!owners.has(f)) owners.set(f, []);
        owners.get(f).push({ id: w.id, name: w.name });
      }
    }
    const cols = [];
    for (const [file, list] of owners) {
      if (list.length >= 2) {
        cols.push({
          file,
          agentIds: list.map((x) => x.id),
          agentNames: list.map((x) => x.name),
        });
      }
    }
    cols.sort((a, b) => b.agentIds.length - a.agentIds.length || a.file.localeCompare(b.file));
    this.setCollisions(cols);
  }

  _renderCollisions() {
    if (!this.collisionBannerEl || !this.collisionSummaryEl || !this.collisionListEl) return;
    this.collisionToggleBtn?.classList.toggle("hidden", this.privacyMode);
    this.collisionListEl.replaceChildren();
    if (this.collisions.length === 0) {
      this.collisionBannerEl.classList.add("hidden");
      this.collisionListEl.classList.add("hidden");
      if (this.collisionToggleBtn) this.collisionToggleBtn.setAttribute("aria-expanded", "false");
      return;
    }

    this.collisionBannerEl.classList.remove("hidden");
    this.collisionSummaryEl.textContent = this.collisions.length === 1
      ? "1 file conflict between active agents"
      : `${this.collisions.length} file conflicts between active agents`;

    if (this.privacyMode) {
      this.collisionListEl.classList.add("hidden");
      this.collisionToggleBtn?.setAttribute("aria-expanded", "false");
      return;
    }
    for (const c of this.collisions.slice(0, 6)) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "collision-item-btn";
      btn.textContent = `${c.file} (${c.agentNames.join(", ")})`;
      btn.addEventListener("click", () => {
        if (this.searchEl) {
          this.searchEl.value = c.file;
          this.searchQuery = c.file.toLowerCase();
          this.setFilter("all");
        }
      });
      li.appendChild(btn);
      this.collisionListEl.appendChild(li);
    }
  }

  _matchesFilter(worker) {
    if (this.activeFilter === "attention") {
      if (!isAttentionWorker(worker)) return false;
    } else if (this.activeFilter !== "all") {
      const meta = getStatusMeta(worker.state);
      if (meta.bucket !== this.activeFilter) return false;
    }
    if (this.searchQuery) {
      const q = this.searchQuery;
      const badge = formatCharacterBadge(worker.character).toLowerCase();
      const haystack = [
        worker.name,
        worker.id,
        badge,
        worker.character?.id || "",
        worker.character?.displayName || "",
        worker.harness || "",
        worker.activity || "",
        worker.lastTool || "",
        worker.task || "",
        worker.bubble?.text || "",
        ...(worker.filesTouched || []),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }

  _createRow(worker) {
    return createRosterRow(this, worker);
  }

  _updateRow(entry, worker) {
    updateRosterRow(this, entry, worker);
  }

  getVisibleCount() {
    if (!this.rosterEl) return 0;
    return this.rosterEl.querySelectorAll(".roster-row").length;
  }

  getAttentionCount() {
    let count = 0;
    for (const w of this.office.workers.values()) {
      if (isAttentionWorker(w)) count++;
    }
    return count;
  }

  sync() {
    if (!this.rosterEl) return;

    this._recomputeLocalCollisions();

    const attentionCount = this.getAttentionCount();
    if (this.attentionCountEl) {
      this.attentionCountEl.textContent = String(attentionCount);
    }
    if (this.rosterAlertDotEl) {
      this.rosterAlertDotEl.classList.toggle("hidden", attentionCount === 0);
    }

    // Attention-first sorting: Failed (0) -> Approval/Stalled (1) -> Waiting (2) -> Working (3) -> Completed (4) -> Resting (5), then slot
    const rank = (w) => {
      const base = getStatusMeta(w.state).priority;
      if (base === 0) return 0;
      if (w.needsApproval) return 1;
      return isAttentionWorker(w) && base > 2 ? 2 : base;
    };
    const allWorkers = [...this.office.workers.values()].sort((a, b) => {
      const pa = rank(a);
      const pb = rank(b);
      if (pa !== pb) return pa - pb;
      const sa = a.character?.slot ?? 9999;
      const sb = b.character?.slot ?? 9999;
      if (sa !== sb) return sa - sb;
      return a.id.localeCompare(b.id);
    });

    const visibleWorkers = allWorkers.filter((w) => this._matchesFilter(w));
    const visibleIds = new Set(visibleWorkers.map((w) => w.id));

    for (const [id, entry] of this.rowMap) {
      if (!this.office.workers.has(id)) {
        entry.row.remove();
        this.rowMap.delete(id);
      } else if (!visibleIds.has(id) && entry.row.parentNode === this.rosterEl) {
        entry.row.remove();
      }
    }

    if (visibleWorkers.length === 0) {
      if (!this.emptyEl) {
        this.emptyEl = document.createElement("p");
        this.emptyEl.className = "roster-empty";
      }
      this.emptyEl.textContent = allWorkers.length === 0
        ? "No active agents yet. Start Codex, Antigravity, or OpenCode — or run a demo."
        : "No agents match the current search or status filter.";
      if (this.emptyEl.parentNode !== this.rosterEl) {
        this.rosterEl.appendChild(this.emptyEl);
      }
    } else {
      if (this.emptyEl && this.emptyEl.parentNode === this.rosterEl) {
        this.emptyEl.remove();
      }

      let cursor = this.rosterEl.firstElementChild;
      for (const worker of visibleWorkers) {
        let entry = this.rowMap.get(worker.id);
        if (!entry) {
          entry = this._createRow(worker);
          this.rowMap.set(worker.id, entry);
        }
        this._updateRow(entry, worker);
        if (entry.row !== cursor) {
          this.rosterEl.insertBefore(entry.row, cursor);
        } else {
          cursor = cursor.nextElementSibling;
        }
      }
    }

    if (this.summaryEl) {
      this.summaryEl.textContent = `${visibleWorkers.length} / ${allWorkers.length}`;
    }

    if (this.selectedAgentId) {
      const selected = this.office.get(this.selectedAgentId);
      if (selected) this._renderDrawer(selected);
      else this.closeDrawer(false);
    }

    if (this.inboxOpen) {
      this._renderInbox();
    }
  }

  openInbox({ triggerEl = null, moveFocus = false } = {}) {
    if (!this.inboxDrawerEl) return;
    if (this.selectedAgentId) this.closeDrawer(false);
    this.inboxOpen = true;
    if (triggerEl) this.lastTriggerEl = triggerEl;
    this._lastInboxKey = "";
    this._renderInbox();
    this.inboxDrawerEl.classList.remove("hidden");
    if (this.inboxBtn) this.inboxBtn.setAttribute("aria-expanded", "true");
    if (moveFocus && this.inboxCloseBtn) this.inboxCloseBtn.focus();
  }

  closeInbox(restoreFocus = false) {
    if (!this.inboxDrawerEl) return;
    this.inboxOpen = false;
    this.inboxDrawerEl.classList.add("hidden");
    if (this.inboxBtn) this.inboxBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus && this.lastTriggerEl && this.lastTriggerEl.isConnected) {
      this.lastTriggerEl.focus();
    }
    this.lastTriggerEl = null;
  }


  _renderInbox() {
    renderDeliveryDesk(this);
  }

  openDrawer(agentId, { triggerEl = null, moveFocus = false } = {}) {
    const worker = this.office.get(agentId);
    if (!worker || !this.drawerEl) return;
    if (this.inboxOpen) this.closeInbox(false);

    if (this.selectedAgentId !== worker.id) {
      this.showTechDetailsForAgentId = null;
    }
    this.selectedAgentId = worker.id;
    this.office.selectedId = worker.id;
    if (triggerEl) {
      this.lastTriggerEl = triggerEl;
    } else if (!this.lastTriggerEl) {
      const entry = this.rowMap.get(worker.id);
      if (entry) this.lastTriggerEl = entry.row;
    }

    this._lastHistoryKey = "";
    this._lastFilesKey = "";
    this._lastLinksKey = "";
    this._renderDrawer(worker);
    this.drawerEl.classList.remove("hidden");
    this._syncSelectionHighlight();
    this.onSelectChange(worker.id);

    if (moveFocus && this.drawerCloseBtn) {
      this.drawerCloseBtn.focus();
    }
  }

  closeDrawer(restoreFocus = false) {
    if (!this.drawerEl) return;
    this.drawerEl.classList.add("hidden");
    const prevTrigger = this.lastTriggerEl;
    this.selectedAgentId = null;
    this.showTechDetailsForAgentId = null;
    this.office.selectedId = null;
    this._lastHistoryKey = "";
    this._lastFilesKey = "";
    this._lastLinksKey = "";
    this._syncSelectionHighlight();
    this.onSelectChange(null);

    if (restoreFocus && prevTrigger && prevTrigger.isConnected) {
      prevTrigger.focus();
    }
    this.lastTriggerEl = null;
  }

  _syncSelectionHighlight() {
    for (const [id, entry] of this.rowMap) {
      const isSelected = id === this.selectedAgentId;
      entry.row.classList.toggle("selected", isSelected);
      entry.row.setAttribute("aria-expanded", String(isSelected));
    }
  }


  _renderDrawer(worker) {
    renderAgentDrawer(this, worker);
  }
}

