/* Kirby Agents — accessible Star Ally Roster (attention-first triage sorting,
   activity/harness/elapsed/context-HP telemetry, file-collision radar,
   keyed DOM reconciliation) + XSS-safe Agent Drawer & Pavilion Deliverable Inbox.
   All dynamic strings are rendered strictly via textContent. */

import { sanitizeAssetUrl, fallbackPortraitDataUri } from "./sprites.js";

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

function contextRatio(tokens) {
  const total = Number(tokens?.total) || 0;
  const limit = Number(tokens?.contextLimit) || 128000;
  if (total <= 0 || limit <= 0) return 0;
  return Math.min(100, Math.round((total / limit) * 100));
}

function ctxBarClass(pct) {
  if (pct >= 85) return "ctx-high";
  if (pct >= 60) return "ctx-warn";
  return "ctx-ok";
}

function copyText(text, btnEl, defaultLabel) {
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

export class RosterController {
  constructor(office, opts = {}) {
    this.office = office;
    this.onSelectChange = opts.onSelectChange || (() => {});

    this.rosterEl = document.getElementById("agent-roster");
    this.summaryEl = document.getElementById("roster-summary");
    this.searchEl = document.getElementById("roster-search");
    this.filterBtns = [...document.querySelectorAll("[data-filter]")];
    this.attentionCountEl = document.getElementById("attention-count");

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
    this.drawerHarnessEl = document.getElementById("drawer-harness");
    this.drawerStatusEl = document.getElementById("drawer-status");
    this.drawerActivityEl = document.getElementById("drawer-activity");
    this.drawerElapsedEl = document.getElementById("drawer-elapsed");
    this.drawerTokensEl = document.getElementById("drawer-tokens");
    this.drawerCtxBarEl = document.getElementById("drawer-ctx-bar");
    this.drawerCtxFillEl = document.getElementById("drawer-ctx-fill");
    this.drawerToolEl = document.getElementById("drawer-tool");
    this.drawerTaskEl = document.getElementById("drawer-task");
    this.drawerFilesSectionEl = document.getElementById("drawer-files-section");
    this.drawerFilesCountEl = document.getElementById("drawer-files-count");
    this.drawerFilesEl = document.getElementById("drawer-files");
    this.drawerHistoryEl = document.getElementById("drawer-history");
    this.drawerHistoryCountEl = document.getElementById("drawer-history-count");

    this.copyOutputBtn = document.getElementById("copy-output-btn");
    this.copyErrorBtn = document.getElementById("copy-error-btn");
    this.copyResumeBtn = document.getElementById("copy-resume-btn");

    this.inboxBtn = document.getElementById("inbox-btn");
    this.inboxCountEl = document.getElementById("inbox-count");
    this.inboxDrawerEl = document.getElementById("inbox-drawer");
    this.inboxCloseBtn = document.getElementById("inbox-close");
    this.inboxListEl = document.getElementById("inbox-list");

    this.activeFilter = "all";
    this.searchQuery = "";
    this.selectedAgentId = null;
    this.inboxOpen = false;
    this.lastTriggerEl = null;

    this.deliverables = [];
    this.collisions = [];

    // Keyed DOM cache: agentId -> row elements
    this.rowMap = new Map();
    this.emptyEl = null;
    this._lastHistoryKey = "";
    this._lastFilesKey = "";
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
        if (!w) return;
        const text = w.history.at(-1) || w.bubble?.text || w.task || "";
        copyText(text, this.copyOutputBtn, "Copy Output");
      });
    }

    if (this.copyErrorBtn) {
      this.copyErrorBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w || !w.lastError) return;
        copyText(w.lastError, this.copyErrorBtn, "Copy Error");
      });
    }

    if (this.copyResumeBtn) {
      this.copyResumeBtn.addEventListener("click", () => {
        const w = this.selectedAgentId ? this.office.get(this.selectedAgentId) : null;
        if (!w) return;
        const text = w.resumeCommand || w.sessionPath || "";
        copyText(text, this.copyResumeBtn, "Copy Resume Cmd");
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

  setFilter(nextFilter) {
    this.activeFilter = nextFilter;
    for (const other of this.filterBtns) {
      const isActive = (other.dataset.filter || "all") === nextFilter;
      other.classList.toggle("active", isActive);
      other.setAttribute("aria-pressed", String(isActive));
    }
    this.sync();
  }

  setDeliverables(list) {
    this.deliverables = Array.isArray(list) ? list : [];
    this.office.deliverablesCount = this.deliverables.length;
    if (this.inboxCountEl) {
      this.inboxCountEl.textContent = String(this.deliverables.length);
    }
    this._renderInbox();
  }

  prependDeliverable(item) {
    if (!item || typeof item !== "object") return;
    this.deliverables = [item, ...this.deliverables.filter((d) => d.id !== item.id)].slice(0, 100);
    this.office.deliverablesCount = this.deliverables.length;
    if (this.inboxCountEl) {
      this.inboxCountEl.textContent = String(this.deliverables.length);
    }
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

    this.collisionListEl.replaceChildren();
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

    const projectEl = document.createElement("span");
    projectEl.className = "project-chip hidden";

    const approvalEl = document.createElement("span");
    approvalEl.className = "approval-chip hidden";
    approvalEl.textContent = "✋ Approval";

    const activityEl = document.createElement("span");
    activityEl.className = "activity-chip";

    metaLine.append(charEl, harnessEl, projectEl, approvalEl, activityEl);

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
      this.openDrawer(worker.id, { triggerEl: row, moveFocus: true });
    });

    row.addEventListener("mouseenter", () => {
      this.office.hoveredId = worker.id;
    });

    row.addEventListener("mouseleave", () => {
      if (this.office.hoveredId === worker.id) this.office.hoveredId = null;
    });

    return {
      row,
      img,
      nameEl,
      charEl,
      harnessEl,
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

  _updateRow(entry, worker) {
    const meta = getStatusMeta(worker.state);
    const actMeta = getActivityMeta(worker.activity);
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

    const harnessLabel = formatHarnessLabel(worker.harness);
    const harnessClass = `harness-chip harness-${String(worker.harness || "codex").toLowerCase()}`;
    if (entry.harnessEl.textContent !== harnessLabel) entry.harnessEl.textContent = harnessLabel;
    if (entry.harnessEl.className !== harnessClass) entry.harnessEl.className = harnessClass;

    if (worker.project) {
      if (entry.projectEl.textContent !== worker.project) entry.projectEl.textContent = worker.project;
      entry.projectEl.classList.remove("hidden");
    } else {
      entry.projectEl.classList.add("hidden");
    }
    entry.approvalEl.classList.toggle("hidden", !worker.needsApproval);

    const actText = `${actMeta.icon} ${actMeta.label}`;
    if (entry.activityEl.textContent !== actText) entry.activityEl.textContent = actText;

    const statusText = `${meta.icon} ${meta.label}`;
    const statusClass = `status-pill ${meta.cls}`;
    if (entry.statusEl.textContent !== statusText) entry.statusEl.textContent = statusText;
    if (entry.statusEl.className !== statusClass) entry.statusEl.className = statusClass;

    const latestSnippet = worker.needsApproval && worker.approvalPrompt
      ? `✋ ${worker.approvalPrompt}`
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

    const endMs = worker.completedAt || Date.now();
    const elapsed = formatDuration(endMs - (worker.spawnedAt || endMs));
    const metricText = worker.tokens?.total > 0
      ? `${estPrefix}${formatTokensCompact(worker.tokens.total)} · ${elapsed}`
      : elapsed;
    if (entry.metricEl.textContent !== metricText) entry.metricEl.textContent = metricText;

    const hasCollision = this.office.collidingAgentIds.has(worker.id);
    entry.row.classList.toggle("has-collision", hasCollision);
    entry.row.classList.toggle("needs-approval", Boolean(worker.needsApproval));
    entry.row.classList.toggle("needs-attention", isAttentionWorker(worker));

    const isSelected = this.selectedAgentId === worker.id;
    entry.row.classList.toggle("selected", isSelected);
    entry.row.setAttribute("aria-expanded", String(isSelected));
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
  }

  openInbox({ triggerEl = null, moveFocus = false } = {}) {
    if (!this.inboxDrawerEl) return;
    if (this.selectedAgentId) this.closeDrawer(false);
    this.inboxOpen = true;
    if (triggerEl) this.lastTriggerEl = triggerEl;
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
    if (!this.inboxListEl) return;
    const key = this.deliverables.map((d) => `${d.id}:${d.status}`).join("|");
    if (key === this._lastInboxKey) return;
    this._lastInboxKey = key;

    this.inboxListEl.replaceChildren();
    if (this.deliverables.length === 0) {
      const empty = document.createElement("p");
      empty.className = "drawer-empty";
      empty.textContent = "No deliverables delivered to Kirby's Warp Star Pavilion yet.";
      this.inboxListEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const d of this.deliverables) {
      const card = document.createElement("article");
      card.className = `inbox-card ${d.status === "failed" ? "inbox-failed" : "inbox-completed"}`;
      card.setAttribute("role", "listitem");

      const top = document.createElement("div");
      top.className = "inbox-card-top";

      const title = document.createElement("strong");
      title.className = "inbox-card-name";
      title.textContent = d.agentName || d.agentId;

      const status = document.createElement("span");
      status.className = `status-pill ${d.status === "failed" ? "st-failed" : "st-completed"}`;
      status.textContent = d.status === "failed" ? "✕ Failed" : "✓ Delivered";

      top.append(title, status);

      const meta = document.createElement("div");
      meta.className = "inbox-card-meta";
      const hChip = document.createElement("span");
      hChip.className = `harness-chip harness-${String(d.harness || "codex").toLowerCase()}`;
      hChip.textContent = formatHarnessLabel(d.harness);
      const stats = document.createElement("span");
      stats.className = "roster-metric";
      const dur = formatDuration(d.durationMs || 0);
      stats.textContent = d.tokensTotal > 0 ? `${formatTokensCompact(d.tokensTotal)} tok · ${dur}` : dur;
      meta.append(hChip, stats);

      const sum = document.createElement("p");
      sum.className = "inbox-card-summary";
      sum.textContent = d.error ? d.error : (d.summary || d.task || "Completed");

      card.append(top, meta, sum);

      if (Array.isArray(d.files) && d.files.length > 0) {
        const filesWrap = document.createElement("div");
        filesWrap.className = "file-chip-list";
        for (const f of d.files.slice(0, 5)) {
          const chip = document.createElement("span");
          chip.className = "file-chip";
          chip.textContent = f;
          filesWrap.appendChild(chip);
        }
        card.appendChild(filesWrap);
      }

      const actions = document.createElement("div");
      actions.className = "drawer-actions";
      const inspectBtn = document.createElement("button");
      inspectBtn.type = "button";
      inspectBtn.className = "btn-action";
      inspectBtn.textContent = "Inspect Agent";
      inspectBtn.addEventListener("click", () => {
        if (this.office.get(d.agentId)) {
          this.openDrawer(d.agentId, { moveFocus: true });
        }
      });
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn-action";
      copyBtn.textContent = "Copy Summary";
      copyBtn.addEventListener("click", () => {
        copyText(d.error || d.summary || d.task || "", copyBtn, "Copy Summary");
      });
      actions.append(inspectBtn, copyBtn);
      card.appendChild(actions);

      fragment.appendChild(card);
    }
    this.inboxListEl.appendChild(fragment);
  }

  openDrawer(agentId, { triggerEl = null, moveFocus = false } = {}) {
    const worker = this.office.get(agentId);
    if (!worker || !this.drawerEl) return;
    if (this.inboxOpen) this.closeInbox(false);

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
    this._lastFilesKey = "";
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
    const actMeta = getActivityMeta(worker.activity);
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

    if (this.drawerNameEl) this.drawerNameEl.textContent = worker.name;
    if (this.drawerCharacterEl) this.drawerCharacterEl.textContent = charLabel;
    if (this.drawerHarnessEl) {
      this.drawerHarnessEl.textContent = formatHarnessLabel(worker.harness);
      this.drawerHarnessEl.className = `harness-chip harness-${String(worker.harness || "codex").toLowerCase()}`;
    }
    if (this.drawerStatusEl) {
      this.drawerStatusEl.textContent = `${meta.icon} ${meta.label}`;
      this.drawerStatusEl.className = `status-pill ${meta.cls}`;
    }
    if (this.drawerActivityEl) {
      this.drawerActivityEl.textContent = `${actMeta.icon} ${actMeta.label}`;
    }
    if (this.drawerElapsedEl) {
      const endMs = worker.completedAt || Date.now();
      this.drawerElapsedEl.textContent = formatDuration(endMs - (worker.spawnedAt || endMs));
    }
    const pct = contextRatio(worker.tokens);
    const estPrefix = worker.tokens?.estimated ? "~" : "";
    if (this.drawerTokensEl) {
      this.drawerTokensEl.textContent = `${estPrefix}${formatTokensCompact(worker.tokens?.total)} / ${formatTokensCompact(worker.tokens?.contextLimit)} (${pct}%)`;
    }
    if (this.drawerCtxBarEl) {
      this.drawerCtxBarEl.setAttribute("aria-valuenow", String(pct));
    }
    if (this.drawerCtxFillEl) {
      this.drawerCtxFillEl.className = `ctx-bar-fill ${ctxBarClass(pct)}`;
      this.drawerCtxFillEl.style.width = `${pct}%`;
    }
    if (this.drawerToolEl) {
      if (worker.needsApproval && worker.approvalPrompt) {
        this.drawerToolEl.textContent = `✋ Approval requested: ${worker.approvalPrompt}`;
        this.drawerToolEl.classList.remove("hidden");
      } else if (worker.lastTool) {
        this.drawerToolEl.textContent = `Last tool: ${worker.lastTool}`;
        this.drawerToolEl.classList.remove("hidden");
      } else {
        this.drawerToolEl.classList.add("hidden");
      }
    }
    if (this.copyErrorBtn) {
      this.copyErrorBtn.classList.toggle("hidden", !worker.lastError);
    }
    if (this.copyResumeBtn) {
      this.copyResumeBtn.classList.toggle("hidden", !(worker.resumeCommand || worker.sessionPath));
    }
    if (this.drawerTaskEl) {
      this.drawerTaskEl.textContent = worker.task || "No task description provided.";
    }

    this._renderFiles(worker);
    this._renderHistory(worker);
  }

  _renderFiles(worker) {
    if (!this.drawerFilesSectionEl || !this.drawerFilesEl) return;
    const files = worker.filesTouched || [];
    const key = `${worker.id}:${files.join("|")}`;
    if (key === this._lastFilesKey) return;
    this._lastFilesKey = key;

    if (files.length === 0) {
      this.drawerFilesSectionEl.classList.add("hidden");
      return;
    }
    this.drawerFilesSectionEl.classList.remove("hidden");
    if (this.drawerFilesCountEl) this.drawerFilesCountEl.textContent = String(files.length);
    this.drawerFilesEl.replaceChildren();
    for (const f of files) {
      const chip = document.createElement("button");
      chip.type = "button";
      const isConflict = this.collisions.some((c) => c.file === f && c.agentIds.includes(worker.id));
      chip.className = isConflict ? "file-chip file-chip-conflict" : "file-chip";
      const label = isConflict ? `⚠ ${f}` : f;
      chip.textContent = label;
      chip.title = "Click to copy file path";
      chip.addEventListener("click", () => copyText(f, chip, label));
      this.drawerFilesEl.appendChild(chip);
    }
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
