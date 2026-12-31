/* Kirby Agents — lightweight Web Audio API chimes for completion and alert events. */

export function createChimePlayer() {
  let enabled = false;
  let audioCtx = null;
  try {
    enabled = window.localStorage.getItem("kirbyAgents.soundEnabled") === "true";
  } catch {
    enabled = false;
  }

  function ensureCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctor();
    }
    return audioCtx;
  }

  function play(kind) {
    if (!enabled) return;
    try {
      const ctx = ensureCtx();
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (kind === "complete") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(196, now + 0.18);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.start(now);
        osc.stop(now + 0.27);
      }
    } catch {
      /* audio blocked or unsupported */
    }
  }

  return {
    isEnabled: () => enabled,
    toggle() {
      enabled = !enabled;
      try {
        window.localStorage.setItem("kirbyAgents.soundEnabled", String(enabled));
      } catch {
        /* ignore */
      }
      if (enabled) play("complete");
      return enabled;
    },
    play,
  };
}
