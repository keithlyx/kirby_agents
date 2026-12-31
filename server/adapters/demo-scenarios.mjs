/**
 * Static role scripts and curated demo scenarios (sidebar, hybrid, knowledge)
 * for the Kirby Agents synthetic demo adapter.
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

export function roleForIndex(index) {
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

export function initialStatePlan(count) {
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

const SIDEBAR_SCENARIO_AGENTS = Object.freeze([
  {
    id: "demo-01",
    name: "Scout",
    harness: "codex",
    activity: "reading",
    lastTool: "view_file server/session-store.mjs",
    task: "Read session store and check snapshot invariants",
    filesTouched: ["server/session-store.mjs"],
    lines: [
      "Scanning session state transitions...",
      "Checking stall watchdog rules...",
      "Verifying deliverable snapshot fields...",
    ],
  },
  {
    id: "demo-02",
    name: "Builder",
    harness: "codex",
    activity: "editing",
    lastTool: "apply_patch public/js/camera.js",
    task: "Refine steady close-up camera framing",
    filesTouched: ["public/js/camera.js"],
    lines: [
      "Tuning Town Square framing scale...",
      "Checking clamp bounds across districts...",
      "Polishing smooth district jump ease...",
    ],
  },
  {
    id: "demo-03",
    name: "Tester",
    harness: "codex",
    activity: "running",
    lastTool: "npm test",
    task: "Run unit and lifecycle verification suite",
    filesTouched: ["tests/unit/state-machine.prop.test.mjs"],
    lines: [
      "Running 300-seed state-machine fuzz...",
      "Checking cast allocator invariants...",
      "Confirming zero console errors...",
    ],
  },
  {
    id: "demo-04",
    name: "Helper",
    harness: "codex",
    activity: "thinking",
    lastTool: "",
    task: "Assist crew with active background checks",
    filesTouched: [],
    lines: [
      "Working on active subtask...",
      "Checking next step for the crew...",
      "Keeping notes tidy for Kirby...",
    ],
  },
  {
    id: "demo-05",
    name: "Courier",
    harness: "codex",
    workMode: "swe",
    parcelKind: "code",
    sourceApp: "github",
    activity: "done",
    lastTool: "finish_task",
    task: "Deliver completed summary to Kirby's Pavilion",
    filesTouched: ["public/js/scene.js"],
    links: [{ url: "https://github.com/keithlyx/kirby_agents/pull/42", label: "PR #42", kind: "code" }],
    lines: [
      "Bundling finished Star Gate patch...",
      "Carrying star scroll to Kirby!",
    ],
    final: "Star Gate & Town Square layout ready for review!",
  },
  {
    id: "demo-06",
    name: "Reviewer",
    harness: "codex",
    workMode: "swe",
    parcelKind: "code",
    sourceApp: "github",
    activity: "waiting",
    needsApproval: true,
    approvalPrompt: "Approve git push to main?",
    lastTool: "ask_approval",
    task: "Wait by the Star Gate for user approval before pushing",
    filesTouched: ["public/index.html"],
    lines: [
      "Waiting at the Star Gate for your go-ahead...",
    ],
  },
]);

const HYBRID_SCENARIO_AGENTS = Object.freeze([
  {
    id: "demo-01",
    name: "Scout",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "research",
    sourceApp: "web",
    activity: "reading",
    lastTool: "google_search competitor pricing Q3",
    task: "Synthesize Q3 competitor launch notes",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/document/d/q3-competitor-notes/edit", label: "Competitor Notes", kind: "research" },
    ],
    priorDeliverable: {
      parcelKind: "sheet",
      sourceApp: "sheets",
      summary: "Q3 KPI forecast sheet updated with latest retention cohorts and sensitivity checks.",
      links: [{ url: "https://docs.google.com/spreadsheets/d/q3-kpi-forecast/edit", label: "Open Google Sheet", kind: "sheet" }],
    },
    lines: [
      "Comparing 4 competitor launch announcements...",
      "Pulling pricing tiers into summary table...",
      "Cross-checking customer interview quotes...",
    ],
  },
  {
    id: "demo-02",
    name: "Writer",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "doc",
    sourceApp: "docs",
    activity: "editing",
    lastTool: "gdocs update launch-memo",
    task: "Draft launch memo and customer FAQ",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/document/d/launch-memo-v2/edit", label: "Open Google Doc", kind: "doc" },
    ],
    lines: [
      "Drafting executive overview section...",
      "Tightening top 5 customer FAQ answers...",
      "Polishing rollout timeline bullets...",
    ],
  },
  {
    id: "demo-03",
    name: "Builder",
    harness: "codex",
    workMode: "swe",
    parcelKind: "code",
    sourceApp: "github",
    activity: "editing",
    lastTool: "apply_patch server/session-store.mjs",
    task: "Implement checkout retry guard and webhook checks",
    filesTouched: ["server/session-store.mjs"],
    links: [
      { url: "https://github.com/keithlyx/kirby_agents/pull/42", label: "Open PR #42", kind: "code" },
    ],
    priorDeliverable: {
      parcelKind: "code",
      sourceApp: "github",
      summary: "PR #42 opened with retry guard, unit tests, and clean CI checks.",
      links: [{ url: "https://github.com/keithlyx/kirby_agents/pull/42", label: "Open PR #42", kind: "code" }],
    },
    lines: [
      "Patching idempotency key validation...",
      "Verifying store snapshot invariants...",
      "Cleaning up retry backoff helper...",
    ],
  },
  {
    id: "demo-04",
    name: "Tester",
    harness: "codex",
    workMode: "swe",
    parcelKind: "code",
    sourceApp: "terminal",
    activity: "running",
    lastTool: "npm test",
    task: "Run API regression and sidebar viewport checks",
    filesTouched: ["tests/unit/sidebar-prototype.test.mjs"],
    links: [],
    lines: [
      "Running 46 unit & property checks...",
      "Checking 400px sidebar layout invariants...",
      "Confirming zero console errors...",
    ],
  },
  {
    id: "demo-05",
    name: "Designer",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "deck",
    sourceApp: "slides",
    activity: "done",
    lastTool: "gslides export exec-deck",
    task: "Polish Friday executive pitch deck",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/presentation/d/friday-exec-deck/edit", label: "Open Google Slides", kind: "deck" },
    ],
    lines: [
      "Refining Q3 milestone visual slides...",
      "Bringing finished deck to Kirby's Desk!",
    ],
    final: "Friday executive pitch deck (12 slides) is updated with Q3 KPIs and ready to review.",
  },
  {
    id: "demo-06",
    name: "Strategist",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "doc",
    sourceApp: "docs",
    activity: "waiting",
    needsApproval: true,
    approvalPrompt: "Pick 1 of 3 slide directions for Friday's review?",
    lastTool: "ask_decision",
    task: "Confirm narrative angle before finalizing launch story",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/document/d/story-options/edit", label: "Compare 3 Options", kind: "doc" },
    ],
    lines: [
      "Waiting at the Star Gate for your pick on Friday's narrative...",
    ],
  },
]);

const KNOWLEDGE_SCENARIO_AGENTS = Object.freeze([
  {
    id: "demo-01",
    name: "Researcher",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "research",
    sourceApp: "web",
    activity: "reading",
    lastTool: "google_search market benchmarks",
    task: "Gather market benchmarks and user interview takeaways",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/document/d/market-research-brief/edit", label: "Open Research Brief", kind: "research" },
    ],
    priorDeliverable: {
      parcelKind: "research",
      sourceApp: "web",
      summary: "Synthesized 14 customer interviews into 3 recurring onboarding friction themes.",
      links: [{ url: "https://docs.google.com/document/d/interview-synthesis/edit", label: "Open Synthesis Doc", kind: "research" }],
    },
    lines: [
      "Reviewing 6 competitor pricing pages...",
      "Highlighting key customer interview quotes...",
      "Checking benchmark citations...",
    ],
  },
  {
    id: "demo-02",
    name: "Writer",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "doc",
    sourceApp: "docs",
    activity: "editing",
    lastTool: "gdocs draft prd-q3",
    task: "Write Q3 product strategy memo and FAQ",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/document/d/q3-strategy-memo/edit", label: "Open Google Doc", kind: "doc" },
    ],
    lines: [
      "Drafting problem statement and goals...",
      "Adding customer proof points to memo...",
      "Editing launch FAQ for clarity...",
    ],
  },
  {
    id: "demo-03",
    name: "Analyst",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "sheet",
    sourceApp: "sheets",
    activity: "running",
    lastTool: "gsheets update revenue-model",
    task: "Model Q3 adoption scenarios and cohort retention",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/spreadsheets/d/q3-adoption-model/edit", label: "Open Google Sheet", kind: "sheet" },
    ],
    priorDeliverable: {
      parcelKind: "sheet",
      sourceApp: "sheets",
      summary: "Cohort retention table refreshed with May actuals and Q3 scenario toggles.",
      links: [{ url: "https://docs.google.com/spreadsheets/d/q3-adoption-model/edit", label: "Open Google Sheet", kind: "sheet" }],
    },
    lines: [
      "Updating upside and conservative scenarios...",
      "Verifying funnel conversion formulas...",
      "Summarizing top 3 KPI movements...",
    ],
  },
  {
    id: "demo-04",
    name: "Coordinator",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "mail",
    sourceApp: "gmail",
    activity: "editing",
    lastTool: "gmail draft stakeholder-update",
    task: "Prepare weekly stakeholder update email and agenda",
    filesTouched: [],
    links: [
      { url: "https://mail.google.com/mail/u/0/#drafts", label: "Open Email Draft", kind: "mail" },
    ],
    lines: [
      "Drafting Friday stakeholder summary email...",
      "Linking deck and KPI sheet for leadership...",
      "Checking meeting agenda timeboxes...",
    ],
  },
  {
    id: "demo-05",
    name: "Designer",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "deck",
    sourceApp: "slides",
    activity: "done",
    lastTool: "gslides polish keynote-deck",
    task: "Deliver Q3 board review slide deck",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/presentation/d/q3-board-deck/edit", label: "Open Google Slides", kind: "deck" },
    ],
    lines: [
      "Finalizing executive summary slide...",
      "Carrying finished slide deck to Kirby!",
    ],
    final: "Q3 board review deck (14 slides) is polished and ready for your quick pass.",
  },
  {
    id: "demo-06",
    name: "Strategist",
    harness: "antigravity",
    workMode: "knowledge",
    parcelKind: "doc",
    sourceApp: "docs",
    activity: "waiting",
    needsApproval: true,
    approvalPrompt: "Approve Q3 launch brief before sharing with leadership?",
    lastTool: "ask_decision",
    task: "Wait for sign-off on launch brief distribution",
    filesTouched: [],
    links: [
      { url: "https://docs.google.com/document/d/q3-launch-brief/edit", label: "Review Launch Brief", kind: "doc" },
    ],
    lines: [
      "Waiting at the Star Gate for your sign-off...",
    ],
  },
]);

export const CURATED_SCENARIOS = Object.freeze({
  sidebar: {
    sessionId: "demo-sidebar-6",
    sessionLabel: "Waddle Dee Town · Sidebar Crew",
    agents: SIDEBAR_SCENARIO_AGENTS,
  },
  hybrid: {
    sessionId: "demo-hybrid-6",
    sessionLabel: "Waddle Dee Town · Hybrid Crew",
    agents: HYBRID_SCENARIO_AGENTS,
  },
  knowledge: {
    sessionId: "demo-knowledge-6",
    sessionLabel: "Waddle Dee Town · Studio Crew",
    agents: KNOWLEDGE_SCENARIO_AGENTS,
  },
});
