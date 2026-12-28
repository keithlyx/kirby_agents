/* Kirby Agents — accessible Star Ally Roster (keyed DOM reconciliation,
   search & status filters, high-contrast status pills) & XSS-safe Drawer.
   NEVER uses innerHTML; all dynamic strings are rendered via textContent. */

import { sanitizeAssetUrl, fallbackPortraitDataUri } from "./sprites.js";

const STATUS_META = {
  spawning:    { icon: "✦", label: "Joining",    bucket: "working",   cls: "st-working" },
  working:     { icon: "●", label: "Working",    bucket: "working",   cls: "st-working" },
  recalled:    { icon: "↻", label: "Recalled",   bucket: "working",   cls: "st-working" },
  delivering:  { icon: "★", label: "Delivering", bucket: "completed", cls: "st-delivering" },
  celebrating: { icon: "★", label: "Done",       bucket: "completed", cls: "st-celebrating" },
  rest_walk:   { icon: "✓", label: "Completed",  bucket: "completed", cls: "st-completed" },
  resting:     { icon: "☾", label: "Resting",    bucket: "completed", cls: "st-resting" },
  completed:   { icon: "✓", label: "Completed",  bucket: "completed", cls: "st-completed" },
  stalled:     { icon: "⏱", label: "Stalled",    bucket: "stalled",   cls: "st-stalled" },
  failed:      { icon: "✕", label: "Failed",     bucket: "failed",    cls: "st-failed" },
  failed_back: { icon: "✕", label: "Failed",     bucket: "failed",    cls: "st-failed" },
  failed_idle: { icon: "✕", label: "Failed",     bucket: "failed",    cls: "st-failed" },
};

export function getStatusMeta(state) {
  return STATUS_META[state] || { icon: "●", label: String(state || "Idle"), bucket: "working", cls: "st-working" };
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

export class RosterController {
  constructor(office, opts = {}) {
    this.office = office;
    this.onSelectChange = opts.onSelectChange || (() => {});

    this.rosterEl = document.getElementById("agent-roster");
    this.summaryEl = document.getElementById("roster-summary");
    this.searchEl = document.getElementById("roster-search");
    this.filterBtns = [...document.querySelectorAll("[data-filter]")];

    this.drawerEl = document.getElementById("drawer");
    this.drawerCloseBtn = document.getElementById("drawer-close");
    this.drawerBodyEl = document.getElementById("drawer-body");
    this.drawerPortraitEl = document.getElementById("drawer-portrait");
    this.drawerNameEl = document.getElementById("drawer-name");
    this.drawerCharacterEl = document.getElementById("drawer-character");
    this.drawerStatusEl = document.getElementById("drawer-status");
    this.drawerTaskEl = document.getElementById("drawer-task");
    this.drawerHistoryEl = document.getElementById("drawer-history");
    this.drawerHistoryCountEl = document.getElementById("drawer-history-count");

    this.activeFilter = "all";
    this.searchQuery = "";
    this.selectedAgentId = null;
    this.lastTriggerEl = null;

    // Keyed DOM cache: agentId -> { row, img, nameEl, charEl, statusEl, snippetEl, rawPortraitUrl }
    this.rowMap = new Map();
    this.emptyEl = null;
    this._lastHistoryKey = "";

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
        const nextFilter = btn.dataset.filter || "all";
        this.activeFilter = nextFilter;
        for (const other of this.filterBtns) {
          const isActive = (other.dataset.filter || "all") === nextFilter;
          other.classList.toggle("active", isActive);
          other.setAttribute("aria-pressed", String(isActive));
        }
        this.sync();
      });
    }

    if (this.drawerCloseBtn) {
      this.drawerCloseBtn.addEventListener("click", () => {
        this.closeDrawer(true);
      });
    }

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.selectedAgentId) {
        ev.preventDefault();
        this.closeDrawer(true);
      }
    });
  }

  _matchesFilter(worker) {
    if (this.activeFilter !== "all") {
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
        worker.task || "",
        worker.bubble?.text || "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }

  _createRow(worker) {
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
    metaLine.append(charEl);

    const snippetEl = document.createElement("span");
    snippetEl.className = "roster-snippet";

    main.append(topLine, metaLine, snippetEl);
    row.append(img, main);

    row.addEventListener("click", () => {
      this.openDrawer(worker.id, { triggerEl: row, moveFocus: true });
    });

    row.addEventListener("mouseenter", () => {
      this.office.hoveredId = worker.id;
    });

    row.addEventListener("mouseleave", () => {
      if (this.office.hoveredId === worker.id) this.office.hoveredId = null;
    });

    return { row, img, nameEl, charEl, statusEl, snippetEl, rawPortraitUrl: "" };
  }

  _updateRow(entry, worker) {
    const meta = getStatusMeta(worker.state);
    const charLabel = formatCharacterBadge(worker.character);
    const portraitUrl = sanitizeAssetUrl(worker.character?.portraitUrl) || fallbackPortraitDataUri(worker.character);

    if (entry.rawPortraitUrl !== portraitUrl) {
      entry.rawPortraitUrl = portraitUrl;
      entry.img.src = portraitUrl;
    }
    entry.img.alt = `${worker.character?.displayName || worker.name} portrait`;

    if (entry.nameEl.textContent !== worker.name) {
      entry.nameEl.textContent = worker.name;
    }

    if (entry.charEl.textContent !== charLabel) {
      entry.charEl.textContent = charLabel;
    }

    const statusText = `${meta.icon} ${meta.label}`;
    const statusClass = `status-pill ${meta.cls}`;
    if (entry.statusEl.textContent !== statusText) {
      entry.statusEl.textContent = statusText;
    }
    if (entry.statusEl.className !== statusClass) {
      entry.statusEl.className = statusClass;
    }

    const latestSnippet = worker.bubble?.text || worker.task || "Ready in Waddle Dee Town";
    if (entry.snippetEl.textContent !== latestSnippet) {
      entry.snippetEl.textContent = latestSnippet;
    }

    const isSelected = this.selectedAgentId === worker.id;
    entry.row.classList.toggle("selected", isSelected);
    entry.row.setAttribute("aria-expanded", String(isSelected));
  }

  getVisibleCount() {
    if (!this.rosterEl) return 0;
    return this.rosterEl.querySelectorAll(".roster-row").length;
  }

  sync() {
    if (!this.rosterEl) return;

    // Sort deterministically by assigned character slot, then insertion order
    const allWorkers = [...this.office.workers.values()].sort((a, b) => {
      const sa = a.character?.slot ?? 9999;
      const sb = b.character?.slot ?? 9999;
      if (sa !== sb) return sa - sb;
      return a.id.localeCompare(b.id);
    });

    const visibleWorkers = allWorkers.filter((w) => this._matchesFilter(w));
    const visibleIds = new Set(visibleWorkers.map((w) => w.id));

    // Remove rows for workers no longer present or filtered out
    for (const [id, entry] of this.rowMap) {
      if (!this.office.workers.has(id)) {
        entry.row.remove();
        this.rowMap.delete(id);
      } else if (!visibleIds.has(id) && entry.row.parentNode === this.rosterEl) {
        entry.row.remove();
      }
    }

    // Reconcile visible rows in order without destroying existing focused buttons
    if (visibleWorkers.length === 0) {
      if (!this.emptyEl) {
        this.emptyEl = document.createElement("p");
        this.emptyEl.className = "roster-empty";
      }
      this.emptyEl.textContent = allWorkers.length === 0
        ? "No active agents yet. Start a session or demo to welcome Star Allies to Waddle Dee Town."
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

    // Keep open drawer synchronized with live worker changes
    if (this.selectedAgentId) {
      const selected = this.office.get(this.selectedAgentId);
      if (selected) {
        this._renderDrawer(selected);
      } else {
        this.closeDrawer(false);
      }
    }
  }

  openDrawer(agentId, { triggerEl = null, moveFocus = false } = {}) {
    const worker = this.office.get(agentId);
    if (!worker || !this.drawerEl) return;

    this.selectedAgentId = worker.id;
    this.office.selectedId = worker.id;
    if (triggerEl) {
      this.lastTriggerEl = triggerEl;
    } else if (!this.lastTriggerEl) {
      const entry = this.rowMap.get(worker.id);
      if (entry) this.lastTriggerEl = entry.row;
    }

    this._lastHistoryKey = "";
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
    this.office.selectedId = null;
    this._lastHistoryKey = "";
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
    const meta = getStatusMeta(worker.state);
    const charLabel = formatCharacterBadge(worker.character);
    const portraitUrl = sanitizeAssetUrl(worker.character?.portraitUrl) || fallbackPortraitDataUri(worker.character);

    if (this.drawerPortraitEl) {
      if (this.drawerPortraitEl.dataset.rawSrc !== portraitUrl) {
        this.drawerPortraitEl.dataset.rawSrc = portraitUrl;
        this.drawerPortraitEl.onerror = () => {
          const fb = fallbackPortraitDataUri(worker.character);
          if (this.drawerPortraitEl.src !== fb) this.drawerPortraitEl.src = fb;
        };
        this.drawerPortraitEl.src = portraitUrl;
      }
      this.drawerPortraitEl.alt = `${worker.character?.displayName || worker.name} portrait`;
    }

    if (this.drawerNameEl) {
      this.drawerNameEl.textContent = worker.name;
    }
    if (this.drawerCharacterEl) {
      this.drawerCharacterEl.textContent = charLabel;
    }
    if (this.drawerStatusEl) {
      this.drawerStatusEl.textContent = `${meta.icon} ${meta.label}`;
      this.drawerStatusEl.className = `status-pill ${meta.cls}`;
    }
    if (this.drawerTaskEl) {
      this.drawerTaskEl.textContent = worker.task || "No task description provided.";
    }

    this._renderHistory(worker);
  }

  _renderHistory(worker) {
    if (!this.drawerHistoryEl) return;
    const len = worker.history.length;
    const lastEntry = len ? worker.history[len - 1] : "";
    const historyKey = `${worker.id}:${len}:${lastEntry}`;
    if (historyKey === this._lastHistoryKey) return;
    this._lastHistoryKey = historyKey;

    const stickToBottom = this.drawerBodyEl
      ? this.drawerBodyEl.scrollTop + this.drawerBodyEl.clientHeight >= this.drawerBodyEl.scrollHeight - 28
      : false;

    if (this.drawerHistoryCountEl) {
      this.drawerHistoryCountEl.textContent = len === 1 ? "1 update" : `${len} updates`;
    }

    this.drawerHistoryEl.replaceChildren();
    if (len === 0) {
      const empty = document.createElement("p");
      empty.className = "drawer-empty";
      empty.textContent = "No progress updates recorded yet.";
      this.drawerHistoryEl.appendChild(empty);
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
    this.drawerHistoryEl.appendChild(fragment);

    if (stickToBottom && this.drawerBodyEl) {
      this.drawerBodyEl.scrollTop = this.drawerBodyEl.scrollHeight;
    }
  }
}
