/**
 * Self-contained MCP Apps (`ui://kirby-agents/plaza.html`) HTML builder.
 *
 * Compatible with Google Antigravity App (`aux_pane` + `global`), ChatGPT /
 * OpenAI Plugins, Claude Desktop, and other `io.modelcontextprotocol/ui` hosts.
 * Uses strictly `textContent` and `document.createElement` (no HTML injection).
 */

export const MCP_APP_URI = "ui://kirby-agents/plaza.html";
export const MCP_APP_MIME = "text/html;profile=mcp-app";

export function buildMcpAppHtml({ baseUrl = "http://127.0.0.1:8793" } = {}) {
  const safeBase = JSON.stringify(String(baseUrl || "http://127.0.0.1:8793")).replace(/<\//g, "<\\/");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kirby Agents Plaza</title>
  <style>
    :root {
      --ink: #2A1938;
      --muted: #544068;
      --outline: #3C244D;
      --bg: #F3F8F1;
      --panel: #FFFCF6;
      --card: #FFFFFF;
      --rose: #B42265;
      --mint: #125E40;
      --gold: #734400;
      --crimson: #8F1722;
      --sky: #17497A;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 10px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background:
        radial-gradient(rgba(60, 36, 77, 0.05) 1px, transparent 1px) 0 0 / 10px 10px,
        linear-gradient(180deg, #DDF4FF 0%, #F1FAE9 55%, #E2F5DC 100%);
      color: var(--ink);
      font-size: 12px;
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 7px 9px;
      background: linear-gradient(90deg, #FFEBF5 0%, #FFF7E2 55%, #E4F8EA 100%);
      border: 2px solid var(--outline);
      border-radius: 6px;
      box-shadow: 2px 2px 0 rgba(60, 36, 77, 0.22);
    }
    .brand { display: flex; align-items: center; gap: 6px; font-weight: 900; font-size: 13px; }
    .emblem {
      width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, #FF99C8, #FFD44D);
      border: 2px solid var(--outline); border-radius: 4px; font-size: 12px;
    }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
    button, a.btn {
      font: inherit; font-size: 10.5px; font-weight: 800; padding: 3px 7px;
      border: 2px solid var(--outline); border-radius: 4px;
      background: var(--card); color: var(--ink); cursor: pointer; text-decoration: none;
      box-shadow: 1px 1px 0 rgba(60, 36, 77, 0.2);
    }
    button:hover, a.btn:hover { background: #FDEBF3; color: var(--rose); }
    button.active { background: var(--rose); color: #FFF; }
    .stats { display: flex; flex-wrap: wrap; gap: 5px; margin: 8px 0; }
    .pill {
      font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10px; font-weight: 800;
      padding: 2px 6px; border: 1.5px solid var(--outline); border-radius: 4px; background: var(--card);
    }
    .pill.ok { background: #D7F7E8; color: var(--mint); }
    .pill.warn { background: #FFF1C2; color: var(--gold); }
    .pill.err { background: #FFE0E4; color: var(--crimson); }
    .stage-box {
      border: 2px solid var(--outline); border-radius: 6px; overflow: hidden;
      background: linear-gradient(180deg, #B5E8FF 0%, #D9F5FF 28%, #8ED478 29%, #74C162 100%);
      box-shadow: 2px 2px 0 rgba(60, 36, 77, 0.24);
      margin-bottom: 8px;
    }
    canvas { display: block; width: 100%; height: auto; image-rendering: pixelated; }
    .banner {
      display: none; margin-bottom: 8px; padding: 6px 8px;
      border: 2px solid #A85700; background: #FFF1C2; color: #5C3100;
      border-radius: 5px; font-weight: 800; font-size: 11px;
    }
    .banner.show { display: block; }
    .tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 7px; }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 6px; }
    .card {
      background: var(--card); border: 2px solid var(--outline); border-radius: 6px;
      padding: 7px 8px; box-shadow: 2px 2px 0 rgba(60, 36, 77, 0.16);
      display: flex; flex-direction: column; gap: 4px; min-width: 0;
    }
    .card.alert { border-color: #A85700; box-shadow: inset 3px 0 0 #E08A1A, 2px 2px 0 rgba(168, 87, 0, 0.2); }
    .card.err { border-color: #9A1E2A; box-shadow: inset 3px 0 0 #D63B47, 2px 2px 0 rgba(154, 30, 42, 0.2); }
    .row-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .name { font-weight: 900; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .badge {
      font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 9.5px; font-weight: 800;
      padding: 1px 5px; border: 1.5px solid var(--outline); border-radius: 3px; white-space: nowrap;
    }
    .badge.ok { background: #D7F7E8; color: var(--mint); }
    .badge.warn { background: #FFF1C2; color: var(--gold); }
    .badge.err { background: #FFE0E4; color: var(--crimson); }
    .badge.done { background: #DCEEFF; color: var(--sky); }
    .meta { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; font-size: 10px; color: var(--muted); }
    .snippet {
      font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10px; color: var(--muted);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .hp { height: 6px; border: 1.5px solid var(--outline); background: #ECE7F2; border-radius: 2px; overflow: hidden; }
    .hp > div { height: 100%; background: #2BA874; }
    .hp > div.warn { background: #D98218; }
    .hp > div.high { background: #C92A38; }
    .files { display: flex; flex-wrap: wrap; gap: 3px; }
    .file-chip {
      font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 9.5px; font-weight: 700;
      padding: 1px 5px; border: 1px solid #8C769C; background: #FFFDF8; border-radius: 3px;
    }
    .empty { padding: 14px; text-align: center; color: var(--muted); border: 2px dashed #8C769C; border-radius: 6px; background: var(--panel); }
  </style>
</head>
<body>
  <div class="bar">
    <div class="brand"><span class="emblem">★</span><span id="title">Kirby Agents Plaza</span></div>
    <div class="actions">
      <button id="refresh-btn" type="button">↻ Refresh</button>
      <button id="auto-btn" type="button" class="active">Auto: ON</button>
      <button id="inbox-btn" type="button">Inbox</button>
      <a id="open-full" class="btn" target="_blank" rel="noopener">Full UI ↗</a>
    </div>
  </div>
  <div id="stats" class="stats"></div>
  <div id="collision-banner" class="banner"></div>
  <div class="stage-box"><canvas id="mini-stage" width="640" height="220"></canvas></div>
  <div class="tabs" id="filter-tabs">
    <button type="button" data-f="all" class="active">All</button>
    <button type="button" data-f="alerts">Alerts</button>
    <button type="button" data-f="working">Working</button>
    <button type="button" data-f="completed">Done</button>
  </div>
  <div id="content-list" class="list"></div>
  <script>
    (function () {
      var BASE_URL = ${safeBase};
      var openFull = document.getElementById("open-full");
      if (openFull) openFull.href = BASE_URL + "/";

      var state = {
        agents: [],
        deliverables: [],
        collisions: [],
        sessionLabel: "Kirby Agents Plaza",
        filter: "all",
        view: "agents",
        autoRefresh: true,
        url: BASE_URL + "/",
      };

      var nextRpcId = 1;
      var pending = {};

      function postRpc(method, params) {
        var id = nextRpcId++;
        return new Promise(function (resolve, reject) {
          pending[id] = { resolve: resolve, reject: reject };
          try {
            window.parent.postMessage({ jsonrpc: "2.0", id: id, method: method, params: params || {} }, "*");
          } catch (err) {
            delete pending[id];
            reject(err);
          }
          setTimeout(function () {
            if (pending[id]) {
              delete pending[id];
              reject(new Error("timeout"));
            }
          }, 4000);
        });
      }

      function sendNotification(method, params) {
        try {
          window.parent.postMessage({ jsonrpc: "2.0", method: method, params: params || {} }, "*");
        } catch (err) {
          /* standalone preview */
        }
      }

      function reportSize() {
        sendNotification("ui/notifications/size-changed", {
          width: document.documentElement.scrollWidth,
          height: Math.min(800, document.documentElement.scrollHeight),
        });
      }

      function applyPayload(data) {
        if (!data || typeof data !== "object") return;
        if (Array.isArray(data.agents)) state.agents = data.agents;
        if (Array.isArray(data.deliverables)) state.deliverables = data.deliverables;
        if (Array.isArray(data.collisions)) state.collisions = data.collisions;
        if (data.sessionLabel) state.sessionLabel = String(data.sessionLabel);
        if (data.url) {
          state.url = String(data.url);
          if (openFull) openFull.href = state.url;
        }
        render();
      }

      window.addEventListener("message", function (ev) {
        var msg = ev.data;
        if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;
        if (msg.id && pending[msg.id]) {
          var p = pending[msg.id];
          delete pending[msg.id];
          if (msg.error) p.reject(msg.error);
          else p.resolve(msg.result);
          return;
        }
        if (msg.method === "ui/notifications/tool-result" && msg.params) {
          applyPayload(msg.params.structuredContent || msg.params);
        }
      });

      function callRefresh() {
        postRpc("tools/call", { name: "kirby_agents_status", arguments: {} })
          .then(function (res) {
            if (res && res.structuredContent) applyPayload(res.structuredContent);
          })
          .catch(function () {
            /* keep current state */
          });
      }

      function openFileInHost(filePath) {
        postRpc("com.google.antigravity/toggle-aux-pane", {
          tabType: "fileView",
          uri: "file:///" + String(filePath).replace(/^\\/+/, ""),
        }).catch(function () {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(filePath).catch(function () {});
          }
        });
      }

      function makeEl(tag, cls, text) {
        var el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text !== undefined) el.textContent = text;
        return el;
      }

      function isAlert(a) {
        return a.needsApproval || a.state === "stalled" || a.state === "failed" || a.state === "failed_idle";
      }

      function drawMiniStage() {
        var canvas = document.getElementById("mini-stage");
        if (!canvas) return;
        var ctx = canvas.getContext("2d");
        var W = canvas.width;
        var H = canvas.height;
        ctx.clearRect(0, 0, W, H);

        // Cobblestone plaza ground
        ctx.fillStyle = "#E9D2B0";
        ctx.fillRect(18, 72, W - 36, 76);
        ctx.strokeStyle = "#52321E";
        ctx.lineWidth = 2;
        ctx.strokeRect(18, 72, W - 36, 76);

        // 8 Craft Stalls
        for (var i = 0; i < 8; i++) {
          var sx = 46 + (i % 4) * 95;
          var sy = i < 4 ? 82 : 118;
          ctx.fillStyle = i % 2 === 0 ? "#F57CB1" : "#4BC290";
          ctx.fillRect(sx - 26, sy - 8, 52, 11);
          ctx.strokeStyle = "#3C244D";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(sx - 26, sy - 8, 52, 11);
          ctx.fillStyle = "#F4DFC0";
          ctx.fillRect(sx - 22, sy + 3, 44, 13);
          ctx.strokeRect(sx - 22, sy + 3, 44, 13);
        }

        // Kirby's Warp Star Pavilion
        ctx.fillStyle = "#FF86B8";
        ctx.fillRect(468, 78, 128, 22);
        ctx.strokeStyle = "#3C244D";
        ctx.strokeRect(468, 78, 128, 22);
        ctx.fillStyle = "#FFE6A8";
        ctx.fillRect(476, 100, 112, 34);
        ctx.strokeRect(476, 100, 112, 34);
        ctx.fillStyle = "#2A1938";
        ctx.font = "bold 11px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText("★ Kirby Pavilion (" + state.deliverables.length + ")", 532, 121);

        // Plot Star Allies
        var colSet = {};
        for (var c = 0; c < state.collisions.length; c++) {
          var ids = state.collisions[c].agentIds || [];
          for (var j = 0; j < ids.length; j++) colSet[ids[j]] = true;
        }
        var active = state.agents;
        for (var k = 0; k < active.length; k++) {
          var a = active[k];
          var px;
          var py;
          if (k < 8 && (a.state === "working" || a.state === "stalled")) {
            px = 46 + (k % 4) * 95;
            py = k < 4 ? 95 : 131;
          } else {
            var idx = Math.max(0, k - 8);
            px = 42 + (idx % 14) * 42;
            py = 168 + Math.floor(idx / 14) * 26;
          }
          var color = "#2BA874";
          if (a.state === "failed" || a.state === "failed_idle") color = "#D63B47";
          else if (a.needsApproval || a.state === "stalled") color = "#E08A1A";
          else if (a.state === "completed" || a.state === "resting") color = "#4A90E2";

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(px, py, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#3C244D";
          ctx.lineWidth = 2;
          ctx.stroke();

          if (a.needsApproval || colSet[a.id]) {
            ctx.fillStyle = "#FFF0C2";
            ctx.fillRect(px + 5, py - 14, 11, 11);
            ctx.strokeRect(px + 5, py - 14, 11, 11);
            ctx.fillStyle = "#753800";
            ctx.font = "bold 9px monospace";
            ctx.fillText(a.needsApproval ? "✋" : "!", px + 10.5, py - 5.5);
          }
        }
      }

      function render() {
        var titleEl = document.getElementById("title");
        if (titleEl) titleEl.textContent = state.sessionLabel || "Kirby Agents Plaza";

        var working = 0, approvals = 0, stalled = 0, failed = 0;
        for (var i = 0; i < state.agents.length; i++) {
          var ag = state.agents[i];
          if (ag.needsApproval) approvals++;
          if (ag.state === "stalled") stalled++;
          else if (ag.state === "failed" || ag.state === "failed_idle") failed++;
          else if (ag.state === "working") working++;
        }

        var statsEl = document.getElementById("stats");
        statsEl.replaceChildren(
          makeEl("span", "pill ok", "Working " + working),
          makeEl("span", "pill " + (approvals ? "warn" : ""), "Approval " + approvals),
          makeEl("span", "pill " + (stalled ? "warn" : ""), "Stalled " + stalled),
          makeEl("span", "pill " + (failed ? "err" : ""), "Failed " + failed),
          makeEl("span", "pill " + (state.collisions.length ? "warn" : ""), "Conflicts " + state.collisions.length),
          makeEl("span", "pill", "Inbox " + state.deliverables.length)
        );

        var banner = document.getElementById("collision-banner");
        if (state.collisions.length > 0) {
          banner.classList.add("show");
          var files = state.collisions.slice(0, 3).map(function (c) { return c.file; }).join(", ");
          banner.textContent = "⚠ " + state.collisions.length + " file conflict(s): " + files;
        } else {
          banner.classList.remove("show");
        }

        drawMiniStage();

        var listEl = document.getElementById("content-list");
        listEl.replaceChildren();

        if (state.view === "inbox") {
          if (state.deliverables.length === 0) {
            listEl.appendChild(makeEl("div", "empty", "No deliverables yet."));
            reportSize();
            return;
          }
          for (var d = 0; d < state.deliverables.length; d++) {
            var item = state.deliverables[d];
            var dCard = makeEl("div", "card " + (item.status === "failed" ? "err" : ""));
            var dTop = makeEl("div", "row-top");
            dTop.append(
              makeEl("span", "name", item.agentName || item.agentId),
              makeEl("span", "badge " + (item.status === "failed" ? "err" : "done"), item.status === "failed" ? "Failed" : "Delivered")
            );
            dCard.appendChild(dTop);
            dCard.appendChild(makeEl("div", "snippet", item.summary || item.error || ""));
            if (Array.isArray(item.files) && item.files.length) {
              var df = makeEl("div", "files");
              for (var fi = 0; fi < Math.min(4, item.files.length); fi++) {
                (function (fp) {
                  var chip = makeEl("button", "file-chip", fp);
                  chip.type = "button";
                  chip.addEventListener("click", function () { openFileInHost(fp); });
                  df.appendChild(chip);
                })(item.files[fi]);
              }
              dCard.appendChild(df);
            }
            listEl.appendChild(dCard);
          }
          reportSize();
          return;
        }

        var filtered = state.agents.filter(function (a) {
          if (state.filter === "alerts") return isAlert(a);
          if (state.filter === "working") return a.state === "working";
          if (state.filter === "completed") return a.state === "completed" || a.state === "resting";
          return true;
        });

        if (filtered.length === 0) {
          listEl.appendChild(makeEl("div", "empty", "No matching Star Allies right now."));
          reportSize();
          return;
        }

        for (var m = 0; m < filtered.length; m++) {
          var a = filtered[m];
          var cls = "card";
          if (a.state === "failed" || a.state === "failed_idle") cls += " err";
          else if (a.needsApproval || a.state === "stalled") cls += " alert";
          var card = makeEl("div", cls);
          var top = makeEl("div", "row-top");
          var badgeCls = "ok";
          var badgeLabel = a.state;
          if (a.state === "failed" || a.state === "failed_idle") { badgeCls = "err"; badgeLabel = "Failed"; }
          else if (a.needsApproval) { badgeCls = "warn"; badgeLabel = "✋ Approval"; }
          else if (a.state === "stalled") { badgeCls = "warn"; badgeLabel = "Stalled"; }
          else if (a.state === "completed" || a.state === "resting") { badgeCls = "done"; badgeLabel = "Done"; }
          else { badgeLabel = "Working"; }

          top.append(makeEl("span", "name", a.name || a.id), makeEl("span", "badge " + badgeCls, badgeLabel));
          card.appendChild(top);

          var meta = makeEl("div", "meta");
          meta.appendChild(makeEl("span", "badge", String(a.harness || "codex").toUpperCase()));
          if (a.activity) meta.appendChild(makeEl("span", "", a.activity));
          if (a.project) meta.appendChild(makeEl("span", "", a.project));
          card.appendChild(meta);

          card.appendChild(makeEl("div", "snippet", a.approvalPrompt || a.lastTool || a.text || a.task || ""));

          var totalTok = (a.tokens && a.tokens.total) || 0;
          var limitTok = (a.tokens && a.tokens.contextLimit) || 128000;
          var pct = limitTok > 0 ? Math.min(100, Math.round((totalTok / limitTok) * 100)) : 0;
          var hp = makeEl("div", "hp");
          var fill = makeEl("div", pct >= 85 ? "high" : (pct >= 60 ? "warn" : ""));
          fill.style.width = pct + "%";
          hp.appendChild(fill);
          card.appendChild(hp);

          if (Array.isArray(a.filesTouched) && a.filesTouched.length) {
            var filesRow = makeEl("div", "files");
            for (var fx = 0; fx < Math.min(3, a.filesTouched.length); fx++) {
              (function (fp) {
                var fBtn = makeEl("button", "file-chip", fp);
                fBtn.type = "button";
                fBtn.addEventListener("click", function () { openFileInHost(fp); });
                filesRow.appendChild(fBtn);
              })(a.filesTouched[fx]);
            }
            card.appendChild(filesRow);
          }

          listEl.appendChild(card);
        }
        reportSize();
      }

      document.getElementById("refresh-btn").addEventListener("click", callRefresh);
      var autoBtn = document.getElementById("auto-btn");
      autoBtn.addEventListener("click", function () {
        state.autoRefresh = !state.autoRefresh;
        autoBtn.classList.toggle("active", state.autoRefresh);
        autoBtn.textContent = state.autoRefresh ? "Auto: ON" : "Auto: OFF";
      });
      var inboxBtn = document.getElementById("inbox-btn");
      inboxBtn.addEventListener("click", function () {
        state.view = state.view === "inbox" ? "agents" : "inbox";
        inboxBtn.classList.toggle("active", state.view === "inbox");
        render();
      });
      var tabBtns = document.querySelectorAll("#filter-tabs button");
      for (var t = 0; t < tabBtns.length; t++) {
        tabBtns[t].addEventListener("click", function () {
          state.view = "agents";
          inboxBtn.classList.remove("active");
          state.filter = this.getAttribute("data-f") || "all";
          for (var b = 0; b < tabBtns.length; b++) {
            tabBtns[b].classList.toggle("active", tabBtns[b] === this);
          }
          render();
        });
      }

      postRpc("ui/initialize", {
        protocolVersion: "2026-01-26",
        clientInfo: { name: "kirby-agents-plaza-ui", version: "1.1.0" },
        appCapabilities: {},
      }).then(function () {
        sendNotification("ui/notifications/initialized", {});
        callRefresh();
      }).catch(function () {
        callRefresh();
      });

      setInterval(function () {
        if (state.autoRefresh) callRefresh();
      }, 3000);

      render();
    })();
  </script>
</body>
</html>`;
}
