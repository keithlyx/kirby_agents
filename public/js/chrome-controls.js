/* Kirby Agents — split-pane resizer, sound toggle, desktop notifications, and stage toasts. */

export function initSplitResizer(splitResizerEl) {
  function applyRosterWidth(px) {
    const clamped = Math.round(Math.max(250, Math.min(window.innerWidth * 0.56, px)));
    document.documentElement.style.setProperty("--roster-width", `${clamped}px`);
    return clamped;
  }

  try {
    const savedW = Number(window.localStorage.getItem("kirbyAgents.rosterWidth"));
    if (Number.isFinite(savedW) && savedW >= 250) {
      applyRosterWidth(savedW);
    }
  } catch {
    /* ignore */
  }

  if (!splitResizerEl) return;

  let dragging = false;
  splitResizerEl.addEventListener("pointerdown", (ev) => {
    dragging = true;
    splitResizerEl.classList.add("dragging");
    document.body.classList.add("is-resizing");
    if (typeof splitResizerEl.setPointerCapture === "function") {
      splitResizerEl.setPointerCapture(ev.pointerId);
    }
  });
  splitResizerEl.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    applyRosterWidth(window.innerWidth - ev.clientX);
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    splitResizerEl.classList.remove("dragging");
    document.body.classList.remove("is-resizing");
    try {
      const raw = getComputedStyle(document.documentElement).getPropertyValue("--roster-width");
      const num = parseInt(raw, 10);
      if (Number.isFinite(num) && num >= 250) {
        window.localStorage.setItem("kirbyAgents.rosterWidth", String(num));
      }
    } catch {
      /* ignore */
    }
  };
  splitResizerEl.addEventListener("pointerup", endDrag);
  splitResizerEl.addEventListener("pointercancel", endDrag);
  splitResizerEl.addEventListener("dblclick", () => {
    document.documentElement.style.removeProperty("--roster-width");
    try {
      window.localStorage.removeItem("kirbyAgents.rosterWidth");
    } catch {
      /* ignore */
    }
  });
  splitResizerEl.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    ev.preventDefault();
    const cur = document.getElementById("roster-panel")?.getBoundingClientRect().width || 360;
    const next = applyRosterWidth(cur + (ev.key === "ArrowLeft" ? 28 : -28));
    try {
      window.localStorage.setItem("kirbyAgents.rosterWidth", String(next));
    } catch {
      /* ignore */
    }
  });
}

export function initSoundToggle(soundToggleBtn, soundLabelEl, chimes) {
  function syncSoundButton() {
    if (!soundToggleBtn) return;
    const on = chimes.isEnabled();
    soundToggleBtn.setAttribute("aria-pressed", String(on));
    if (soundLabelEl) soundLabelEl.textContent = on ? "Sound" : "Muted";
  }
  syncSoundButton();
  if (soundToggleBtn) {
    soundToggleBtn.addEventListener("click", () => {
      chimes.toggle();
      syncSoundButton();
    });
  }
}

export function createDesktopNotifier(notifyToggleBtn, notifyLabelEl, isDemo) {
  let notifyEnabled = false;
  try {
    notifyEnabled = window.localStorage.getItem("kirbyAgents.notifyEnabled") === "true";
  } catch {
    notifyEnabled = false;
  }

  function syncNotifyButton() {
    if (!notifyToggleBtn) return;
    notifyToggleBtn.setAttribute("aria-pressed", String(notifyEnabled));
    if (notifyLabelEl) notifyLabelEl.textContent = notifyEnabled ? "Alerts On" : "Alerts Off";
  }

  function send(title, body, tag = "kirby-agents") {
    if (!notifyEnabled || isDemo()) return;
    if (typeof window.Notification !== "function") return;
    if (window.Notification.permission !== "granted") return;
    try {
      new window.Notification(title, { body, tag });
    } catch {
      /* ignore blocked notification */
    }
  }

  syncNotifyButton();
  if (notifyToggleBtn) {
    notifyToggleBtn.addEventListener("click", () => {
      if (notifyEnabled) {
        notifyEnabled = false;
        try { window.localStorage.setItem("kirbyAgents.notifyEnabled", "false"); } catch { /* ignore */ }
        syncNotifyButton();
        return;
      }
      if (typeof window.Notification === "function" && window.Notification.permission === "default") {
        window.Notification.requestPermission().then((perm) => {
          notifyEnabled = perm === "granted";
          try { window.localStorage.setItem("kirbyAgents.notifyEnabled", String(notifyEnabled)); } catch { /* ignore */ }
          syncNotifyButton();
        }).catch(() => {});
      } else {
        notifyEnabled = typeof window.Notification === "function" && window.Notification.permission === "granted";
        try { window.localStorage.setItem("kirbyAgents.notifyEnabled", String(notifyEnabled)); } catch { /* ignore */ }
        syncNotifyButton();
      }
    });
  }

  return send;
}

export function createToastNotifier(toastRegionEl, onInspectAgent) {
  return function showToast(kind, message, agentId = null) {
    if (!toastRegionEl || !message) return;
    while (toastRegionEl.children.length >= 2) {
      toastRegionEl.firstElementChild.remove();
    }
    const toast = document.createElement("div");
    toast.className = `stage-toast toast-${kind}`;
    const span = document.createElement("span");
    span.textContent = message;
    toast.appendChild(span);
    if (agentId) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action";
      btn.textContent = "Inspect";
      btn.addEventListener("click", () => {
        onInspectAgent(agentId);
        toast.remove();
      });
      toast.appendChild(btn);
    }
    toastRegionEl.appendChild(toast);
    window.setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 4500);
  };
}
