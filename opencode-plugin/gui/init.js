/**
 * OpenCode Desktop / Web GUI plugin (contract 1.22, CommonJS).
 * Registers a /kirby command (mod+shift+k), a live titlebar item, and a
 * side panel embedding the local Kirby Agents Waddle Dee Town Plaza.
 */
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const DEFAULT_PORT = 8793;

module.exports = plugin.defineWindow((ctx) => {
  const port = Number((ctx.options && ctx.options.port) || DEFAULT_PORT) || DEFAULT_PORT;
  const plazaUrl = `http://127.0.0.1:${port}/`;
  const Layout = ctx.GetService("Layout");
  const Server = ctx.GetService("Server");
  const changed = ctx.CreateSignal();
  let agentCount = 0;
  let alertCount = 0;

  async function refreshBadge() {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/state`);
      if (!res.ok) return;
      const snap = await res.json();
      const list = Array.isArray(snap.agents) ? snap.agents : [];
      agentCount = list.length;
      alertCount = list.filter(
        (a) => a.needsApproval || a.state === "stalled" || a.state === "failed" || a.state === "failed_idle"
      ).length;
      changed.Fire();
    } catch {
      /* bridge offline */
    }
  }

  if (Server && typeof Server.OnEvent === "function") {
    Server.OnEvent("session.updated", { allServers: true }).Connect(() => {
      refreshBadge();
    });
  }

  ctx.AddCommand({
    id: "open",
    title: "Kirby Agents: Toggle Plaza",
    bind: "mod+shift+k",
    slash: { name: "kirby" },
    run: () => Layout.TogglePanel("plaza"),
  });

  ctx.AddTitlebarItem({
    id: "plaza-btn",
    alwaysInTitlebar: true,
    show: () => ({
      icon: "sparkles",
      label: alertCount > 0 ? `Kirby (${agentCount} · ${alertCount}!)` : `Kirby (${agentCount})`,
    }),
    run: () => Layout.OpenPanel("plaza"),
  });

  ctx.AddPanel({
    id: "plaza",
    title: "Kirby Agents Plaza",
    render: (view) => {
      const live = Server && typeof Server.IsLive === "function" ? Server.IsLive() : false;
      return view.Memo("kirby-plaza", `${live}:${agentCount}:${alertCount}:${changed.Version()}`, () => {
        if (typeof ui.embed === "function") {
          return ui.embed({ src: plazaUrl, w: "full", h: "full" });
        }
        return ui.col({ w: "full", pad: 12, gap: 8, fill: "bg-base" }, [
          ui.text("Kirby Agents Plaza", { weight: "semibold" }),
          ui.text(`${agentCount} agents (${alertCount} alerts) — ${plazaUrl}`, { size: 12, color: "text-weak" }),
          ui.button({
            text: "Refresh",
            size: "small",
            onPress: view.Handler(() => refreshBadge()),
          }),
        ]);
      });
    },
  });

  refreshBadge();
});
