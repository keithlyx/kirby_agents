/**
 * Synthetic multi-agent swarm demo adapter for Kirby Agents.
 *
 * Supports arbitrary agent counts (1, 8, 16, 24, 30, 35+), seeds realistic
 * mixed initial states (working, completed, failed, stalled) immediately on
 * load so every state badge/animation is visible, and runs a gentle interval
 * advancing agent lifecycles cleanly around Waddle Dee Town Plaza.
 */

export const DEMO_ROLES = Object.freeze([
  {
    name: "Scout",
    task: "Audit repository layout and index Codex JSONL rollout formats",
    lines: [
      "Scanning rollout headers for 256KB session_meta lines...",
      "Mapped parent_thread_id links across 4 active subagent trees.",
      "Verified fork-context bornAt filter against historical logs.",
    ],
    final: "Repository audit complete: 3 fixtures verified and indexed.",
  },
  {
    name: "Reviewer",
    task: "Review SSE event schema and cross-channel deduplication rules",
    lines: [
      "Checking response_item vs agent_message 1000ms twin suppression...",
      "Confirmed task_complete echo guard leaves real repeats intact.",
      "Verified CSP headers and textContent-only drawer rendering.",
    ],
    final: "Code review approved: zero XSS vectors and zero duplicate events.",
  },
  {
    name: "Builder",
    task: "Implement loopback HTTP/SSE bridge and REST control endpoints",
    lines: [
      "Wiring /api/state, /api/cast, and /api/sessions endpoints...",
      "Added /api/sessions/select for live multi-session switching.",
      "Hardened static file resolver with path traversal guards.",
    ],
    final: "Bridge server ready on loopback with strict security headers.",
  },
  {
    name: "Navigator",
    task: "Tune cobblestone trail waypoints between Craft Stalls, Star Meadow Pads, and Waddle Dee Café",
    lines: [
      "Computing plaza trail waypoints around Craft Stalls 1-8 and Star Meadow Pads...",
      "Eliminated sprite overlap for standby workers 9-30 across Green Greens.",
      "Smoothed delivery walk path to Kirby's Warp Star Pavilion.",
    ],
    final: "Waddle Dee Town Plaza navigation graph verified with zero coordinate collisions.",
  },
  {
    name: "Animator",
    task: "Choreograph 9-frame sprite poses, crafting cadence, and celebratory hops",
    lines: [
      "Syncing sit_work_a / sit_work_b crafting rhythm to live SSE output...",
      "Added joyful celebrate_hop bounce on Warp Star Pavilion handoff.",
      "Tuned reduced-motion fallback for prefers-reduced-motion users.",
    ],
    final: "Animation state machine running under 2.4ms/frame at 60Hz.",
  },
  {
    name: "Illustrator",
    task: "Generate 39 canonical Kirby pixel sprites and Waddle Dee Town Plaza scenery",
    lines: [
      "Rendering 24 distinct Kirby characters with 1px autoline...",
      "Applied 6 canonical Kirby color palettes for slots 25-30 plus 8 Spray Paint overflows.",
      "Painted sunlit Green Greens hills, Craft Stalls, Waddle Dee Café, and Warp Star Pavilion.",
    ],
    final: "All 39 cast sprites + Waddle Dee Town tiles passed pixel-integrity QA.",
  },
  {
    name: "Architect",
    task: "Finalize deterministic 30-permutation cast allocation contract",
    lines: [
      "Enforcing Tiers 1-3 Kirby cast before Tier 4 Spray Paint Kirby variants...",
      "Verified sticky assignment survives SSE reconnects and recalls.",
      "Documented overflow #31+ numeric badge guarantee.",
    ],
    final: "Cast allocation contract locked and covered by unit tests.",
  },
  {
    name: "Archivist",
    task: "Assemble anonymized rollout replay fixtures and session snapshots",
    lines: [
      "Redacting workspace paths from multi-agent replay logs...",
      "Verifying idle-gap compression (>120s -> 1.2s) during replay.",
      "Packaged 24-agent stress replay archive.",
    ],
    final: "Replay fixtures committed and validated end-to-end.",
  },
  {
    name: "Tester",
    task: "Run lifecycle regression suite across spawn, deliver, fail, and recall",
    lines: [
      "Executing node --test unit suites for store and JSONL parser...",
      "Checking late task_complete does not revive a failed worker.",
      "Verifying stall watchdog timeout and automatic output recovery.",
    ],
    final: "All unit and integration assertions passed with 0 flakiness.",
  },
  {
    name: "Accessibility",
    task: "Audit keyboard navigation, ARIA roles, and 4.5:1 status contrast",
    lines: [
      "Testing Tab/Enter/Escape focus loop between roster and drawer...",
      "Verified non-color icons + text labels on every status pill.",
      "Checked screen-reader announcements for state transitions.",
    ],
    final: "WCAG 2.1 AA checklist passed across desktop and 380px sidebar.",
  },
  {
    name: "Stylist",
    task: "Polish Green Greens sky-meadow CSS tokens, cloud bubbles, and roster badges",
    lines: [
      "Refining Kirby rose, meadow-green, and Warp Star gold theme tokens...",
      "Tuning two-pass cloud speech bubble wrapping for long snippets.",
      "Checked zero horizontal overflow at 360px narrow sidebar width.",
    ],
    final: "Theme tokens and responsive breakpoints finalized.",
  },
  {
    name: "Layout",
    task: "Balance Waddle Dee Town stage canvas, agent roster, and collapsible output drawer",
    lines: [
      "Testing 1440x930 desktop and 460x900 Codex sidebar viewports...",
      "Verified every Star Meadow Pad agent is 1-click reachable in the roster.",
      "Locked canvas aspect scaling without blurry pixel interpolation.",
    ],
    final: "Responsive plaza + roster layout verified across all viewports.",
  },
  {
    name: "Integrator",
    task: "Connect MCP stdio launcher and cross-platform Codex sidebar registration",
    lines: [
      "Testing Windows %APPDATA% and macOS Application Support sidebar paths...",
      "Validating ensureBridge() health check against /api/state.",
      "Confirmed graceful fallback when Codex app is not installed.",
    ],
    final: "Cross-platform sidebar registration and MCP bridge verified.",
  },
  {
    name: "Observer",
    task: "Monitor stall watchdog thresholds and SSE heartbeat reliability",
    lines: [
      "Tracking lastActivityAt deltas across active working agents...",
      "Verified stalled -> working recovery upon next progress event.",
      "Confirmed dead SSE sockets are pruned without memory leaks.",
    ],
    final: "Watchdog telemetry stable across simulated 2-hour swarm.",
  },
  {
    name: "Copy Editor",
    task: "Refine UI empty states, status labels, and README quickstart copy",
    lines: [
      "Tightening Kirby Warp Star Pavilion callouts and replay bar tooltips...",
      "Clarified --demo, --agents, and --pack CLI flag documentation.",
      "Checked MIT attribution to upstream frankshane/pixel-office.",
    ],
    final: "Documentation and microcopy polished for v1.0 release.",
  },
  {
    name: "Release Check",
    task: "Verify npm scripts, syntax checks, and clean release archives",
    lines: [
      "Running npm run check across server/, public/js/, and tests/...",
      "Validating zero runtime dependencies in package.json.",
      "Checking Windows and macOS archive file lists.",
    ],
    final: "Release candidate passed all automated pre-flight checks.",
  },
  {
    name: "Security",
    task: "Verify loopback binding, pack path traversal defense, and CSP rules",
    lines: [
      "Fuzzing /api/pack-asset/ with .. and encoded traversal payloads...",
      "Confirmed non-PNG files and symlink escapes are rejected.",
      "Verified read-only access to ~/.codex/sessions rollouts.",
    ],
    final: "Security audit passed: strict loopback and path confinement active.",
  },
  {
    name: "Profiler",
    task: "Benchmark Canvas 2D draw time and keyed roster DOM reconciliation",
    lines: [
      "Measuring frame budget with 30 concurrent animated workers...",
      "Confirmed offscreen Waddle Dee Town backdrop cache eliminates per-frame redraws.",
      "Verified history ring buffer caps RAM under long output bursts.",
    ],
    final: "Performance budget met: 2.1ms average frame time at 30 agents.",
  },
  {
    name: "Spriter",
    task: "Verify 936x128 sprite strip alignment and bottom foot anchors",
    lines: [
      "Checking 104x128 frame slicing across all 30 primary characters...",
      "Verified clean RGBA alpha channel on every portrait and sheet.",
      "Computed perceptual hash distance across slots 01-24.",
    ],
    final: "All 30 primary sprites + 8 overflow Spray Paint Kirbys passed QA.",
  },
  {
    name: "Packager",
    task: "Build portable Windows/macOS install scripts and plugin manifest",
    lines: [
      "Checking .codex-plugin/plugin.json and .mcp.json wiring...",
      "Testing install.sh and install.ps1 dry-run verification paths.",
      "Generated SHA-256 release checksums for kirby-agents archive.",
    ],
    final: "Installers and plugin metadata verified cleanly.",
  },
  {
    name: "DevOps",
    task: "Configure GitHub Actions CI matrix for lint, tests, and art QA",
    lines: [
      "Setting up Node 22 + Python Pillow workflow steps...",
      "Caching headless browser dependencies for visual E2E checks.",
      "Verified clean exit codes on every CI job.",
    ],
    final: "CI workflow green across unit, syntax, and sprite QA jobs.",
  },
  {
    name: "Migrator",
    task: "Ensure smooth upgrade path from legacy 8-sprite Pixel Office configs",
    lines: [
      "Checking backward compatibility of SSE spawn/output/state payloads...",
      "Preserved --sessions-dir, --replay, and --speed CLI flags.",
      "Verified custom pack fallback when pack.json omits optional fields.",
    ],
    final: "Backward compatibility verified with zero breaking CLI changes.",
  },
  {
    name: "Linter",
    task: "Enforce ESM syntax hygiene and zero unused imports across modules",
    lines: [
      "Running node --check on all .mjs and .js source files...",
      "Auditing module boundaries between adapters and session store.",
      "Confirmed clean zero-warning execution under Node 18+.",
    ],
    final: "All source and test modules passed static syntax verification.",
  },
  {
    name: "Documenter",
    task: "Update ARCHITECTURE.md, SPRITE_PACK_SPEC.md, and TESTING.md guides",
    lines: [
      "Syncing API endpoint tables with server/server.mjs...",
      "Documented local ~/.kirby-agents/packs/<name>/pack.json format.",
      "Added troubleshooting tips for Codex session discovery.",
    ],
    final: "Technical docs updated to match implementation 1:1.",
  },
  {
    name: "Benchmark",
    task: "Stress-test 450ms output throttling under rapid multi-agent streams",
    lines: [
      "Injecting 120 rapid progress messages across 24 active workers...",
      "Verified progress events stream immediately while bubbles throttle.",
      "Checked memory ceiling at 200-entry history cap per agent.",
    ],
    final: "Throttling benchmark passed with steady SSE frame pacing.",
  },
  {
    name: "Debugger",
    task: "Trace edge cases in subagent thread discovery and partial JSON lines",
    lines: [
      "Replaying mid-write incomplete JSONL line across consecutive polls...",
      "Verified depth-2 nested subagent parent chain resolution.",
      "Confirmed encrypted gAAAA... spawn hints fall back to task_name.",
    ],
    final: "Edge-case trace clean: zero dropped or corrupted JSONL events.",
  },
  {
    name: "QA Lead",
    task: "Coordinate 1, 8, 16, 24, and 30-agent visual verification runs",
    lines: [
      "Checking Craft Stall promotion when an active worker finishes and rests at Waddle Dee Café...",
      "Verified overflow badges #31+ render legibly on canvas and roster.",
      "Inspecting desktop + narrow sidebar screenshots for clipping.",
    ],
    final: "QA sign-off complete across all agent-count scenarios.",
  },
  {
    name: "Schema",
    task: "Validate REST JSON contracts for /api/state, /api/cast, /api/sessions",
    lines: [
      "Checking snapshot agent character metadata fields...",
      "Verified /api/replay pause/resume/speed payloads and error codes.",
      "Confirmed catalog exposes Kirby coordinator, 30 primary, and 8 overflow.",
    ],
    final: "All REST API response schemas verified and stable.",
  },
  {
    name: "Telemetry",
    task: "Track session counts, active workers, and replay progress counters",
    lines: [
      "Computing live active/stalled/failed/completed summary metrics...",
      "Syncing replay progress ratio into session metadata events.",
      "Verified zero external network calls or telemetry leaks.",
    ],
    final: "Local-only session metrics verified with zero outbound traffic.",
  },
  {
    name: "Pavilion Aid",
    task: "Assist Kirby with deliverable intake and Craft Stall promotion",
    lines: [
      "Queuing completed star scrolls for celebratory handoff at Kirby's Warp Star Pavilion...",
      "Promoting next waiting Star Meadow Pad worker into open Craft Stall #3.",
      "Updating Kirby's pavilion banner for latest completed batch.",
    ],
    final: "Handoff queue balanced and Craft Stall promotions running smoothly.",
  },
]);

function roleForIndex(index) {
  if (index < DEMO_ROLES.length) {
    return DEMO_ROLES[index];
  }
  const num = index + 1;
  return {
    name: `Swarm Worker #${num}`,
    task: `Execute parallel shard #${num} verification and artifact checks`,
    lines: [
      `Processing shard #${num} workspace slice...`,
      `Validating deterministic outputs for worker #${num}...`,
      `Syncing shard #${num} results with Kirby at the Warp Star Pavilion...`,
    ],
    final: `Shard #${num} completed and verified cleanly.`,
  };
}

function initialStatePlan(count) {
  const states = new Array(count).fill("working");
  if (count >= 4) {
    const completedCount = count >= 24 ? Math.max(4, Math.floor(count * 0.16))
      : count >= 16 ? 3
        : count >= 8 ? 2
          : 1;
    // Place completed agents spread near the middle/end
    for (let i = 0; i < completedCount; i++) {
      const idx = Math.max(1, count - 1 - i * 2);
      if (states[idx] === "working") states[idx] = "completed";
    }
  }
  if (count >= 6) {
    const failedCount = count >= 16 ? 2 : 1;
    let placed = 0;
    for (let idx = count - 2; idx >= 1 && placed < failedCount; idx--) {
      if (states[idx] === "working") {
        states[idx] = "failed";
        placed++;
      }
    }
    if (placed === 0) states[count - 2] = "failed";
  }
  if (count >= 8) {
    const stalledCount = count >= 20 ? 2 : 1;
    let placed = 0;
    for (let idx = count - 1; idx >= 1 && placed < stalledCount; idx--) {
      if (states[idx] === "working") {
        states[idx] = "stalled";
        placed++;
      }
    }
    if (placed === 0) states[count - 3] = "stalled";
  }
  return states;
}

export function createDemoSwarmAdapter({
  store,
  agents: agentCount = 16,
  tickMs = 2600,
} = {}) {
  const count = Math.max(1, Math.min(200, Math.floor(Number(agentCount) || 16)));
  const cursors = new Map(); // id -> { role, lineIndex, cycle }
  let timer = null;
  let tickIndex = 0;

  function seedInitialAgents() {
    store.resetSession({
      sessionId: `demo-swarm-${count}`,
      sessionLabel: `Waddle Dee Town Demo · ${count} agent${count === 1 ? "" : "s"}`,
      sessionActive: true,
      demo: true,
      replay: null,
    });

    const plan = initialStatePlan(count);
    const now = Date.now();

    const harnesses = ["codex", "antigravity", "opencode"];
    const demoActivities = ["reading", "editing", "running", "thinking"];
    const demoTools = {
      reading: "view_file server/session-store.mjs",
      editing: "replace_file_content public/js/roster.js",
      running: "npm test",
      thinking: "plan architecture",
    };
    const demoFiles = [
      "server/session-store.mjs",
      "server/server.mjs",
      "public/js/roster.js",
      "public/js/main.js",
      "public/js/actors.js",
      "public/css/kirby-agents.css",
      "scripts/verify-cli.mjs",
      "tests/unit/state-machine.prop.test.mjs",
    ];

    for (let i = 0; i < count; i++) {
      const role = roleForIndex(i);
      const id = `demo-${String(i + 1).padStart(2, "0")}`;
      const targetState = plan[i];
      const baseTime = now - (count - i) * 18000 - 12000;
      const harness = harnesses[i % harnesses.length];
      const activity = targetState === "completed" ? "done"
        : targetState === "failed" ? "error"
          : targetState === "stalled" ? "waiting"
            : demoActivities[i % demoActivities.length];
      const contextLimit = harness === "codex" ? 128000 : 200000;
      const inputTok = 14000 + ((i * 19731) % Math.floor(contextLimit * 0.72));
      const outputTok = 2200 + ((i * 3197) % 14000);
      const primaryFile = demoFiles[i % demoFiles.length];
      // Seed one intentional overlap between the first two active workers so File-Collision Radar is demoable
      const filesTouched = (count >= 4 && i === 2)
        ? ["server/session-store.mjs", primaryFile]
        : [primaryFile, demoFiles[(i + 3) % demoFiles.length]];
      const resumeCommand = harness === "antigravity"
        ? `agy --conversation demo-conv-${String(i + 1).padStart(2, "0")}`
        : harness === "opencode"
          ? `opencode -s ses_demo_${String(i + 1).padStart(2, "0")}`
          : `codex resume demo-thread-${String(i + 1).padStart(2, "0")}`;

      store.spawnAgent({
        id,
        name: role.name,
        threadId: `demo-thread-${String(i + 1).padStart(2, "0")}`,
        task: role.task,
        state: "working",
        activity,
        harness,
        lastTool: demoTools[activity] || "",
        resumeCommand,
        tokens: { input: inputTok, output: outputTok, cached: Math.round(inputTok * 0.35), total: inputTok + outputTok, contextLimit },
        filesTouched,
        text: role.lines[0],
        spawnedAt: baseTime,
        lastActivityAt: baseTime,
      });

      // Seed 1-2 initial history entries with spaced timestamps so drawer & bubble are populated
      store.pushAgentText(id, role.lines[0], { now: baseTime + 200, at: baseTime + 200, source: "demo" });
      if (role.lines[1] && targetState !== "working") {
        store.pushAgentText(id, role.lines[1], { now: baseTime + 800, at: baseTime + 800, source: "demo" });
      }

      if (targetState === "completed") {
        store.completeAgent(id, role.final, baseTime + 1400);
        cursors.set(id, { role, lineIndex: role.lines.length, cycle: 1 });
      } else if (targetState === "failed") {
        store.failAgent(id, "Assertion mismatch in narrow sidebar viewport");
        cursors.set(id, { role, lineIndex: 2, cycle: 1 });
      } else if (targetState === "stalled") {
        store.setAgentState(id, "stalled", {
          activity: "waiting",
          lastActivityAt: now - 360000,
        });
        cursors.set(id, { role, lineIndex: 1, cycle: 1 });
      } else {
        cursors.set(id, { role, lineIndex: 1, cycle: 1 });
      }
    }
  }

  function step() {
    const ids = [...store.agents.keys()];
    if (ids.length === 0) return;

    const id = ids[tickIndex % ids.length];
    tickIndex++;
    const agent = store.getAgent(id);
    const cursor = cursors.get(id);
    if (!agent || !cursor) return;

    const { role } = cursor;

    if (agent.state === "stalled") {
      // Recover stalled agent with fresh output
      const line = role.lines[cursor.lineIndex % role.lines.length];
      cursor.lineIndex++;
      store.pushAgentText(id, `Recovered: ${line}`, { source: "demo" });
      store.updateAgentTelemetry(id, { activity: "running", lastTool: "npm test" });
      return;
    }

    if (agent.state === "failed" || agent.state === "failed_idle") {
      // Recall failed agent for a retry pass
      store.recallAgent(id);
      cursor.cycle++;
      store.pushAgentText(id, `Retrying pass #${cursor.cycle}: applying fix...`, { source: "demo" });
      store.updateAgentTelemetry(id, { activity: "editing", lastTool: "apply_patch" });
      return;
    }

    if (agent.state === "completed" || agent.state === "resting") {
      // Recall completed agent for follow-up work
      store.recallAgent(id);
      cursor.cycle++;
      cursor.lineIndex = 0;
      store.pushAgentText(id, `Follow-up pass #${cursor.cycle}: ${role.lines[0]}`, { source: "demo" });
      store.updateAgentTelemetry(id, { activity: "reading", lastTool: "rg --files" });
      cursor.lineIndex = 1;
      return;
    }

    // Active working agent
    if (cursor.lineIndex < role.lines.length) {
      const line = role.lines[cursor.lineIndex];
      const nextAct = ["reading", "editing", "running"][cursor.lineIndex % 3];
      cursor.lineIndex++;
      store.pushAgentText(id, line, { source: "demo" });
      store.updateAgentTelemetry(id, {
        activity: nextAct,
        tokens: { mode: "add", input: 950, output: 420, cached: 300 },
      });
      return;
    }

    // End of script lines: mostly complete, occasionally simulate a stall or failure when count >= 6
    const mod = (tickIndex + cursor.cycle) % 7;
    if (count >= 8 && mod === 0) {
      store.setAgentState(id, "stalled");
    } else if (count >= 6 && mod === 1) {
      store.failAgent(id, "Transient timeout waiting for upstream check");
    } else {
      store.completeAgent(id, role.final);
    }
  }

  function start() {
    seedInitialAgents();
    if (timer) return;
    timer = setInterval(step, tickMs);
    if (typeof timer.unref === "function") timer.unref();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    step,
    getAgentCount: () => count,
  };
}
