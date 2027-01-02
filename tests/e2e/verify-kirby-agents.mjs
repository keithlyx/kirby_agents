#!/usr/bin/env node
/**
 * Kirby Agents — Headless Chrome CDP End-to-End & Visual Verification Matrix
 *
 * Verifies the town-first "hamster cage" experience across:
 *   - 6-agent narrow Codex sidebar prototype (400x840, roster hidden, 4 bench + 1 delivering + 1 at Star Gate)
 *   - 1-, 8-, 16-, and 30-agent scenarios across 320x760 through 1920x1080
 *   - Direct canvas character click -> bottom-sheet inspector
 *   - Roster toggle open/close, portraits, filters, search, inbox, and UI fuzzing
 *   - Steady same-scale camera across 6 vs 30 agents, district switching, and off-screen alert jumps
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { startServer } from "../../server/server.mjs";

import {
  collectAndVerifyUiInvariants,
  launchChrome,
  runUiInteractionFuzz,
  withDemoServer,
} from "../../scripts/verify-cli.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACT_DIR = path.join(__dirname, "artifacts");
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function runLiveSourcesScenario(cdp) {
  const sessionsDir = path.resolve(__dirname, "../fixtures/codex-sessions");
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir });
  const rootId = "11111111-1111-4111-8111-111111111111";
  const otherRoot = "44444444-4444-4444-8444-444444444444";
  const workerId = "22222222-2222-4222-8222-aaaa11112222";
  cdp.errors.length = 0;
  try {
    const hook = await fetch(`${srv.url}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hook_event_name: "PermissionRequest",
        harness: "codex",
        model: "gpt-6-luna",
        session_id: rootId,
        agent_id: workerId,
        tool_input: { description: "Approve live fixture" },
      }),
    });
    assert.equal(hook.status, 200);
    const { agentId } = await hook.json();
    const worker = `window.__officeDebug?.().agents.find(a => a.id === ${JSON.stringify(agentId)})`;
    await cdp.setViewport(400, 840);
    await cdp.call("Page.navigate", { url: srv.url });
    await cdp.waitFor(`${worker}?.needsApproval && document.querySelector('#session-select')?.options.length === 3`, "live worker and session options");
    const initial = await cdp.evaluate(worker);
    const pickerLabels = "[...document.querySelector('#session-select').options].map(option => option.textContent)";
    const visibleLabels = await cdp.evaluate(pickerLabels);
    assert.ok(visibleLabels.some((label) => label.includes("kirby-alpha")));
    await cdp.evaluate(`(() => {
      const search = document.querySelector('#roster-search');
      search.value = 'synthetic/private/path';
      search.dispatchEvent(new Event('input'));
    })()`);
    await cdp.evaluate("document.querySelector('#privacy-toggle').click()");
    await cdp.waitFor(
      "document.querySelector('#session-label').textContent === 'Meeting Mode · Private Session' && " +
      `${pickerLabels}.filter(label => label.includes('Private session')).length === 2 &&
        document.querySelector('#roster-search').value === '' &&
        [...document.querySelectorAll('.roster-name')].some(name => name.textContent === 'Worker #${initial.slot}')`,
      "Meeting Mode masks the live title and session options"
    );

    for (const [sessionId, expectedWorker] of [[otherRoot, "builder"], [rootId, "security-bot"]]) {
      const selected = await cdp.evaluate(`(() => {
        const select = document.querySelector('#session-select');
        select.value = ${JSON.stringify(sessionId)};
        select.dispatchEvent(new Event('change'));
        return select.value;
      })()`);
      assert.equal(selected, sessionId);
      const target = JSON.stringify(sessionId);
      await cdp.waitFor(
        `document.querySelector('#session-select')?.value === ${target} &&
          ${worker}?.needsApproval && window.__officeDebug().agentCount === 2 &&
          ${pickerLabels}.filter(label => label.includes('Private session')).length === 2 &&
          window.__officeDebug().agents.some(a => a.name === ${JSON.stringify(expectedWorker)})`,
        `live transcript ${sessionId} switched without clearing approval`
      );
      assert.equal((await cdp.evaluate(worker)).slot, initial.slot);
    }
    await cdp.screenshot(path.join(ARTIFACT_DIR, "live-meeting-mode.png"));
    await cdp.evaluate("document.querySelector('#privacy-toggle').click()");
    await cdp.waitFor(
      `${pickerLabels}.some(label => label.includes('kirby-alpha')) &&
        document.querySelector('#session-label').textContent.includes('kirby-alpha')`,
      "Turning Meeting Mode off restores the live picker and title"
    );

    await cdp.evaluate(`(async () => {
      const fetchOriginal = window.fetch.bind(window);
      const oldSnapshot = await fetchOriginal('/api/state');
      let release;
      const staleSnapshot = new Promise(resolve => { release = resolve; });
      window.releaseOldSnapshot = () => release(oldSnapshot);
      window.fetch = (url, options) => {
        if (url === '/api/state') {
          window.fetch = fetchOriginal;
          window.oldSnapshotHeld = true;
          return staleSnapshot;
        }
        return fetchOriginal(url, options);
      };
      document.querySelector('#reload-btn').click();
    })()`);
    await cdp.waitFor("window.oldSnapshotHeld", "HTTP fallback snapshot is held");
    await cdp.evaluate(`(() => {
      const select = document.querySelector('#session-select');
      select.value = ${JSON.stringify(otherRoot)};
      select.dispatchEvent(new Event('change'));
    })()`);
    await cdp.waitFor(
      "window.__officeDebug().agents.some(agent => agent.name === 'builder')",
      "Live stream receives the newer transcript"
    );
    const afterDelayedSnapshot = await cdp.evaluate(`(async () => {
      window.releaseOldSnapshot();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return window.__officeDebug().agents.map(agent => agent.name);
    })()`);
    assert.ok(afterDelayedSnapshot.includes("builder"), "An older HTTP snapshot cannot replace the live town");
    const stopped = await fetch(`${srv.url}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hook_event_name: "SubagentStop", harness: "codex", session_id: rootId,
        agent_id: workerId, error: "interrupted",
      }),
    });
    assert.equal(stopped.status, 200);
    await cdp.evaluate("document.querySelector('#roster-toggle').click()");
    const row = `[...document.querySelectorAll('.roster-row')].find(row => row.dataset.agentId === ${JSON.stringify(agentId)})`;
    await cdp.waitFor(`${worker}?.state === 'failed' && ${row}?.querySelector('.model-chip')?.textContent.includes('gpt-6-luna')`, "Roster shows the reported model");
    await cdp.evaluate(`${row}.click()`);
    await cdp.waitFor(
      "document.querySelector('#drawer-model')?.textContent === 'gpt-6-luna' && " +
      "document.querySelector('#drawer-failure')?.textContent.includes('interrupted')",
      "Drawer shows model and interruption reason"
    );
    await cdp.screenshot(path.join(ARTIFACT_DIR, "model-and-interruption.png"));
    await cdp.evaluate("document.querySelector('#privacy-toggle').click()");
    await cdp.waitFor(
      "document.querySelector('#drawer-model')?.textContent.includes('Hidden') && " +
      "document.querySelector('#drawer-failure')?.classList.contains('hidden')",
      "Meeting Mode hides model and failure details"
    );
    const debug = await collectAndVerifyUiInvariants(cdp);
    assert.equal(cdp.errors.length, 0, cdp.errors.join("\n"));
    await cdp.screenshot(path.join(ARTIFACT_DIR, "live-hook-fallback.png"));
    return { scenario: "live-hook-fallback", agents: debug.agentCount, needsApproval: debug.needsApprovalCount };
  } finally {
    await cdp.call("Page.navigate", { url: "about:blank" });
    await srv.close();
  }
}

async function dispatchCanvasClick(cdp, clientX, clientY) {
  await cdp.evaluate(`(() => {
    const canvas = document.querySelector('#office-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + ${Number(clientX)};
    const y = rect.top + ${Number(clientY)};
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, clientX: x, clientY: y, bubbles: true }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, button: 0, clientX: x, clientY: y, bubbles: true }));
  })()`);
}

async function runSidebarPrototypeScenario(cdp, serverPort) {
  cdp.errors.length = 0;

  return await withDemoServer({ agents: 6, scenario: "sidebar", port: serverPort }, async ({ url, state }) => {
    assert.equal(state.agents.length, 6, "Expected 6 agents in sidebar prototype");

    await cdp.setViewport(400, 840);
    await cdp.call("Page.navigate", { url });
    await cdp.waitFor(
      "window.__officeDebug && window.__officeDebug().agentCount === 6",
      "6 sidebar prototype agents loaded"
    );
    await sleep(650);

    const overflow = await cdp.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
    assert.equal(overflow, true, "Horizontal overflow in 400x840 sidebar prototype");

    const dbg = await collectAndVerifyUiInvariants(cdp);
    assert.equal(dbg.rosterOpen, false, "Roster must be closed by default in town-first view");

    const rosterHidden = await cdp.evaluate(
      "getComputedStyle(document.querySelector('#roster-panel')).display === 'none'"
    );
    assert.equal(rosterHidden, true, "#roster-panel should be hidden by default");

    const canvasRatio = await cdp.evaluate(
      "document.querySelector('#office-canvas').getBoundingClientRect().height / window.innerHeight"
    );
    assert.ok(canvasRatio >= 0.90, `Expected canvas to fill >=90% height in sidebar, got ${canvasRatio.toFixed(2)}`);

    // Verify narrow-sidebar parity: Controls popover exposes session picker, sound, notify, and resting toggles
    await cdp.evaluate("document.querySelector('#settings-toggle')?.click()");
    await sleep(80);
    const popoverParity = await cdp.evaluate(`(() => {
      const pop = document.querySelector('#settings-popover');
      const slot = document.querySelector('#settings-session-slot');
      return {
        open: Boolean(pop && pop.matches(':popover-open')),
        hasSessionSelect: Boolean(slot && !slot.classList.contains('hidden') && slot.querySelector('#session-select')),
        hasSound: Boolean(pop && pop.querySelector('#sound-toggle')),
        hasNotify: Boolean(pop && pop.querySelector('#notify-toggle')),
        hasResting: Boolean(pop && pop.querySelector('#resting-toggle')),
      };
    })()`);
    assert.equal(popoverParity.open, true, "Controls popover should open at 400x840");
    assert.equal(popoverParity.hasSessionSelect, true, "Session picker should move into Controls popover at 400x840");
    assert.equal(popoverParity.hasSound, true, "Sound toggle should be reachable in Controls popover at 400x840");
    assert.equal(popoverParity.hasNotify, true, "Notify toggle should be reachable in Controls popover at 400x840");
    assert.equal(popoverParity.hasResting, true, "Hide-resting toggle should be reachable in Controls popover at 400x840");
    await cdp.evaluate("document.querySelector('#settings-popover')?.hidePopover?.()");
    await sleep(60);

    const benchWorkers = dbg.agents.filter((a) => a.onDesk && a.state === "working" && !a.waitingForInput);
    const delivering = dbg.agents.filter((a) => a.state === "delivering" || a.state === "celebrating");
    const atGate = dbg.agents.filter((a) => a.waitingForInput && a.atGate);
    assert.equal(benchWorkers.length, 4, `Expected 4 bench workers, got ${benchWorkers.length}`);
    assert.equal(delivering.length, 1, `Expected 1 delivering agent, got ${delivering.length}`);
    assert.equal(atGate.length, 1, `Expected 1 agent waiting at Star Gate, got ${atGate.length}`);

    await cdp.screenshot(path.join(ARTIFACT_DIR, "prototype-sidebar-6.png"));

    // Click directly on a character on the canvas (Star Gate Reviewer or Bench 0 Scout)
    const target = atGate[0];
    await dispatchCanvasClick(cdp, target.screenX, target.screenY - 26);
    await cdp.waitFor(
      "!document.querySelector('#drawer').classList.contains('hidden')",
      "drawer opens after clicking character on canvas"
    );
    await sleep(220);
    const drawerName = await cdp.evaluate("document.querySelector('#drawer-name').textContent");
    assert.ok(drawerName && drawerName.includes(target.name), `Expected drawer for ${target.name}, got ${drawerName}`);
    await cdp.screenshot(path.join(ARTIFACT_DIR, "prototype-sidebar-clicked.png"));

    // Escape closes bottom sheet
    await cdp.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await cdp.waitFor(
      "document.querySelector('#drawer').classList.contains('hidden')",
      "drawer closes on Escape"
    );

    // Desktop town-first check (1440x900)
    await cdp.setViewport(1440, 900);
    await sleep(300);
    const desktopOverflow = await cdp.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
    assert.equal(desktopOverflow, true, "Desktop horizontal overflow in sidebar prototype");
    await cdp.screenshot(path.join(ARTIFACT_DIR, "prototype-desktop-6.png"));

    return {
      scenario: "sidebar-6",
      scaleAt400: dbg.camera.scale,
      canvasHeightRatio: Number(canvasRatio.toFixed(2)),
      benchWorkers: benchWorkers.length,
      delivering: delivering.length,
      atGate: atGate.length,
      canvasClickDrawer: drawerName.trim(),
      consoleErrors: 0,
    };
  });
}

async function runScenario(cdp, agentCount, serverPort, expectedSidebarScale = null) {
  cdp.errors.length = 0;

  return await withDemoServer({ agents: agentCount, port: serverPort }, async ({ url, state }) => {
    assert.equal(
      state.agents.length,
      agentCount,
      `Expected ${agentCount} agents in /api/state, got ${state.agents.length}`
    );

    // Town-first default check on desktop
    await cdp.setViewport(1440, 930);
    await cdp.call("Page.navigate", { url });
    await cdp.waitFor(
      `window.__officeDebug && window.__officeDebug().agentCount === ${agentCount}`,
      `${agentCount} agents loaded`
    );
    await sleep(450);

    let debug = await collectAndVerifyUiInvariants(cdp);
    assert.equal(debug.rosterOpen, false, "Roster should be closed by default");

    const desktopOverflow = await cdp.evaluate(
      "document.documentElement.scrollWidth <= window.innerWidth"
    );
    assert.equal(desktopOverflow, true, `Desktop horizontal overflow at ${agentCount} agents`);

    if (agentCount === 16 || agentCount === 30) {
      await cdp.screenshot(path.join(ARTIFACT_DIR, `kirby-agents-${agentCount}-desktop.png`));
    }

    // Open roster via #roster-toggle and verify portraits
    await cdp.evaluate("document.querySelector('#roster-toggle')?.click()");
    await cdp.waitFor(
      `document.querySelectorAll('#agent-roster button').length === ${agentCount}`,
      `${agentCount} roster buttons`
    );
    await cdp.waitFor(
      "[...document.querySelectorAll('#agent-roster img')].every(i => i.complete && i.naturalWidth > 0)",
      "all roster portraits loaded"
    );
    await sleep(200);

    const portraits = await cdp.evaluate(
      "[...document.querySelectorAll('#agent-roster img')].map(i => i.getAttribute('src'))"
    );
    const uniquePortraits = new Set(portraits);
    assert.equal(
      uniquePortraits.size,
      Math.min(30, agentCount),
      `Expected ${Math.min(30, agentCount)} distinct portraits for ${agentCount} agents, got ${uniquePortraits.size}`
    );

    // Close roster again before responsive town-first sweep
    await cdp.evaluate("document.querySelector('#roster-toggle')?.click()");
    await sleep(160);
    debug = await collectAndVerifyUiInvariants(cdp);
    assert.equal(debug.rosterOpen, false, "Roster should close via #roster-toggle");

    // Full responsive sweep: ultrawide, desktop, laptop, tablet, narrow sidebar, small mobile
    const responsiveWidths = [
      { w: 1920, h: 1080 },
      { w: 1024, h: 768 },
      { w: 768, h: 900 },
      { w: 460, h: 900 },
      { w: 400, h: 840 },
      { w: 380, h: 900 },
      { w: 320, h: 760 },
    ];
    let sidebarScale30 = null;
    for (const { w, h } of responsiveWidths) {
      await cdp.setViewport(w, h);
      await sleep(160);
      const fitsWidth = await cdp.evaluate(
        "document.documentElement.scrollWidth <= window.innerWidth"
      );
      assert.equal(fitsWidth, true, `Horizontal overflow at ${w}x${h} (${agentCount} agents)`);
      const canvasRatio = await cdp.evaluate(
        "document.querySelector('#office-canvas').getBoundingClientRect().height / window.innerHeight"
      );
      assert.ok(canvasRatio >= 0.6, `Canvas should occupy >=60% height at ${w}x${h}, got ${canvasRatio.toFixed(2)}`);
      const vpDbg = await collectAndVerifyUiInvariants(cdp);
      if (agentCount === 30 && w === 400) {
        sidebarScale30 = vpDbg.camera.scale;
        if (expectedSidebarScale !== null) {
          assert.equal(
            sidebarScale30,
            expectedSidebarScale,
            `Expected same camera scale at 400x840 for 30 agents (${sidebarScale30}) vs 6 agents (${expectedSidebarScale})`
          );
        }
        await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-sidebar.png"));

        // Verify district jumping & off-screen alert pills at 30 agents
        await cdp.evaluate("document.querySelector('[data-district=\"west\"]')?.click()");
        await sleep(450);
        const westDbg = await collectAndVerifyUiInvariants(cdp);
        assert.equal(westDbg.camera.district, "west", "Clicking West should jump camera to west district");

        await cdp.evaluate("document.querySelector('[data-district=\"east\"]')?.click()");
        await sleep(450);
        const eastDbg = await collectAndVerifyUiInvariants(cdp);
        assert.equal(eastDbg.camera.district, "east", "Clicking Café should jump camera to east district");

        const hasOffscreenAlert = eastDbg.offscreenAlerts.left > 0 || eastDbg.offscreenAlerts.right > 0;
        assert.equal(hasOffscreenAlert, true, "Expected off-screen attention indicator at 30 agents from East district");
        const alertBtnSel = eastDbg.offscreenAlerts.left > 0 ? "#edge-alert-left" : "#edge-alert-right";
        const beforeX = eastDbg.camera.x;
        await cdp.evaluate(`document.querySelector('${alertBtnSel}')?.click()`);
        await sleep(450);
        const jumpedDbg = await collectAndVerifyUiInvariants(cdp);
        assert.notEqual(jumpedDbg.camera.x, beforeX, "Clicking off-screen alert pill should jump camera");

        // Return to Town Square
        await cdp.evaluate("document.querySelector('[data-district=\"square\"]')?.click()");
        await sleep(400);
      }
      if (agentCount === 30 && w === 768) {
        await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-tablet.png"));
      }
    }

    if (agentCount === 30) {
      // Test dynamic layout toggle cycle on desktop: stage -> auto -> grid -> stage
      await cdp.setViewport(1440, 930);
      await sleep(160);
      await cdp.evaluate("document.querySelector('#layout-toggle')?.click()");
      await sleep(140);
      let dbg = await collectAndVerifyUiInvariants(cdp);
      assert.equal(dbg.layoutMode, "auto", "layout toggle should switch to auto split");
      assert.equal(dbg.rosterOpen, true, "auto split should open roster");
      await cdp.evaluate("document.querySelector('#layout-toggle')?.click()");
      await sleep(200);
      dbg = await collectAndVerifyUiInvariants(cdp);
      assert.equal(dbg.layoutMode, "grid", "layout toggle should switch to grid");
      await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-grid.png"));
      await cdp.evaluate("document.querySelector('#layout-toggle')?.click()");
      await sleep(160);
      dbg = await collectAndVerifyUiInvariants(cdp);
      assert.equal(dbg.layoutMode, "stage", "layout toggle should cycle back to stage");
      assert.equal(dbg.rosterOpen, false, "stage mode should hide roster");
    }

    // Open roster and click exact last spawned agent -> drawer opens with matching agent name
    await cdp.setViewport(1440, 930);
    await sleep(150);
    await cdp.evaluate("document.querySelector('#roster-toggle')?.click()");
    await cdp.waitFor(
      `document.querySelectorAll('#agent-roster button').length === ${agentCount}`,
      "roster reopened"
    );
    const lastAgent = state.agents.at(-1);
    await cdp.evaluate(
      `document.querySelector('#agent-roster button[data-agent-id=' + ${JSON.stringify(JSON.stringify(lastAgent.id))} + ']')?.click()`
    );
    await cdp.waitFor(
      "!document.querySelector('#drawer').classList.contains('hidden')",
      "drawer opens"
    );
    const drawerName = await cdp.evaluate("document.querySelector('#drawer-name').textContent");
    assert(
      drawerName && drawerName.includes(lastAgent.name),
      `Drawer name "${drawerName}" did not include "${lastAgent.name}"`
    );

    if (agentCount === 30) {
      await sleep(200);
      await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-drawer.png"));
    }

    // Keyboard Escape closes drawer
    await cdp.evaluate(
      "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"
    );
    await cdp.waitFor(
      "document.querySelector('#drawer').classList.contains('hidden')",
      "drawer closes on Escape"
    );

    // Open Pavilion Deliverable Inbox via topbar button and close on Escape
    await cdp.evaluate("document.querySelector('#inbox-btn')?.click()");
    await cdp.waitFor(
      "!document.querySelector('#inbox-drawer').classList.contains('hidden')",
      "inbox drawer opens"
    );
    const inboxState = await collectAndVerifyUiInvariants(cdp);
    assert.equal(inboxState.inboxOpen, true, "debug hook should report inboxOpen=true");
    if (agentCount >= 16) {
      assert.ok(inboxState.deliverablesCount >= 1, "expected seeded deliverables in inbox for 16+ agents");
      assert.ok(inboxState.collisionCount >= 1, "expected seeded file collision alert for 16+ agents");
    }
    if (agentCount === 30) {
      await sleep(150);
      await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-inbox.png"));
    }
    await cdp.evaluate(
      "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"
    );
    await cdp.waitFor(
      "document.querySelector('#inbox-drawer').classList.contains('hidden')",
      "inbox drawer closes on Escape"
    );

    // Live UI interaction & invariant fuzz pass (filters, search, multi-drawer cycling)
    await runUiInteractionFuzz(cdp);

    return {
      agents: agentCount,
      distinctPortraits: uniquePortraits.size,
      lastAgentDrawer: drawerName.trim(),
      deliverables: inboxState.deliverablesCount,
      collisions: inboxState.collisionCount,
      sidebarScale30,
      viewports: "1920..320 OK",
      invariantsOk: true,
      consoleErrors: 0,
    };
  });
}

async function runHybridDeskScenario(cdp, serverPort, expectedSidebarScale = null) {
  cdp.errors.length = 0;

  return await withDemoServer({ agents: 6, scenario: "hybrid", port: serverPort }, async ({ url, state }) => {
    assert.equal(state.agents.length, 6, "Expected 6 agents in hybrid scenario");
    assert.ok(state.deliverables.length >= 3, `Expected >= 3 seeded deliverables in hybrid, got ${state.deliverables.length}`);

    await cdp.setViewport(400, 840);
    await cdp.call("Page.navigate", { url });
    await cdp.waitFor(
      "window.__officeDebug && window.__officeDebug().agentCount === 6",
      "6 hybrid scenario agents loaded"
    );
    await sleep(650);

    const overflow = await cdp.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
    assert.equal(overflow, true, "Horizontal overflow in 400x840 hybrid sidebar");

    const dbg = await collectAndVerifyUiInvariants(cdp);
    assert.equal(dbg.rosterOpen, false, "Roster must stay hidden by default in hybrid scenario");
    assert.equal(dbg.displayMode, "auto", "Default displayMode should be auto");
    assert.equal(dbg.privacyMode, false, "Meeting Mode should be off by default");
    assert.equal(dbg.focusPacing, "calm", "Default Focus Pacing should be calm");
    assert.equal(dbg.gateWaitingCount, 1, "Expected 1 agent waiting at Star Gate");
    assert.ok(
      dbg.pavilionCatchUpLabel.includes("ready") && dbg.pavilionCatchUpLabel.includes("gate"),
      `Expected Pavilion catch-up pill to show ready + gate, got "${dbg.pavilionCatchUpLabel}"`
    );
    if (expectedSidebarScale !== null) {
      assert.equal(dbg.camera.scale, expectedSidebarScale, "Hybrid scenario must share the same steady camera scale");
    }
    assert.ok(dbg.agents.some((a) => a.workMode === "knowledge"), "Expected Knowledge Work agents");
    assert.ok(dbg.agents.some((a) => a.workMode === "swe"), "Expected SWE agents");
    assert.ok(dbg.unreadDeliverablesCount >= 3, `Expected >= 3 unread deliverables, got ${dbg.unreadDeliverablesCount}`);

    await cdp.screenshot(path.join(ARTIFACT_DIR, "prototype-hybrid-sidebar.png"));

    // Click directly on Kirby's Pavilion on the canvas to open Kirby's Delivery Desk
    const pavPos = await cdp.evaluate(`(() => {
      const dbg = window.__officeDebug();
      const canvas = document.querySelector('#office-canvas');
      const rect = canvas.getBoundingClientRect();
      const cx = (840 - dbg.camera.x) * dbg.camera.scale + rect.width / 2;
      const cy = (165 - dbg.camera.y) * dbg.camera.scale + rect.height / 2;
      return { x: Math.round(cx), y: Math.round(cy) };
    })()`);
    await dispatchCanvasClick(cdp, pavPos.x, pavPos.y);
    await cdp.waitFor(
      "!document.querySelector('#inbox-drawer').classList.contains('hidden')",
      "Kirby's Delivery Desk opens when clicking Pavilion"
    );
    await sleep(240);

    const deskOverflow = await cdp.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
    assert.equal(deskOverflow, true, "Horizontal overflow with Delivery Desk open at 400x840");

    const awayBannerText = await cdp.evaluate(`(() => {
      const el = document.querySelector('#inbox-away-banner');
      return el && !el.classList.contains('hidden') ? el.textContent.trim() : '';
    })()`);
    assert.ok(awayBannerText.includes("While you were away"), `Expected While You Were Away banner, got "${awayBannerText}"`);

    const gateVisible = await cdp.evaluate("!document.querySelector('#inbox-gate-section').classList.contains('hidden')");
    assert.equal(gateVisible, true, "Waiting at Star Gate section should be visible inside Delivery Desk");

    const linkInfo = await cdp.evaluate(`(() => {
      const links = [...document.querySelectorAll('#inbox-drawer a.artifact-link-btn')];
      return links.map(a => ({
        href: a.getAttribute('href'),
        target: a.getAttribute('target'),
        rel: a.getAttribute('rel'),
        text: a.textContent.trim(),
      }));
    })()`);
    assert.ok(linkInfo.length >= 3, `Expected >= 3 clickable artifact links in Delivery Desk, got ${linkInfo.length}`);
    for (const l of linkInfo) {
      assert.ok(/^https?:\/\//.test(l.href || ""), `Unsafe link href in Delivery Desk: ${l.href}`);
      assert.equal(l.target, "_blank");
      assert.ok((l.rel || "").includes("noopener"));
    }

    await cdp.screenshot(path.join(ARTIFACT_DIR, "prototype-pavilion-desk.png"));

    // Test 1-click Meeting / Screen-Share Mode toggle (masks prompts/links & keeps 0 overflow)
    await cdp.evaluate("document.querySelector('#privacy-toggle')?.click()");
    await sleep(160);
    const privDbg = await collectAndVerifyUiInvariants(cdp);
    assert.equal(privDbg.privacyMode, true, "Meeting Mode should activate via #privacy-toggle");
    const privCheck = await cdp.evaluate(`(() => ({
      overflow: document.documentElement.scrollWidth <= window.innerWidth,
      pillVisible: !document.querySelector('#privacy-pill')?.classList.contains('hidden'),
      linksCount: document.querySelectorAll('#inbox-drawer a.artifact-link-btn').length,
      gatePrompt: document.querySelector('.inbox-gate-prompt')?.textContent?.trim() || '',
    }))()`);
    assert.equal(privCheck.overflow, true, "Horizontal overflow with Meeting Mode pill active at 400x840");
    assert.equal(privCheck.pillVisible, true, "#privacy-pill should be visible in Meeting Mode");
    assert.equal(privCheck.linksCount, 0, "Clickable artifact links must be hidden in Meeting Mode");
    assert.ok(privCheck.gatePrompt.includes("Meeting Mode"), "Star Gate prompt should be masked in Meeting Mode");
    await cdp.screenshot(path.join(ARTIFACT_DIR, "prototype-meeting-mode.png"));

    // Turn Meeting Mode back off and verify links return
    await cdp.evaluate("document.querySelector('#privacy-toggle')?.click()");
    await sleep(120);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).privacyMode, false, "Meeting Mode should toggle back off");
    const restoredLinks = await cdp.evaluate("document.querySelectorAll('#inbox-drawer a.artifact-link-btn').length");
    assert.ok(restoredLinks >= 3, "Artifact links should restore after turning Meeting Mode off");

    // Open unified Controls popover (works at 400x840 sidebar width!) and cycle Focus Pacing: calm -> all -> quiet -> calm
    await cdp.evaluate("document.querySelector('#settings-toggle')?.click()");
    await sleep(80);
    await cdp.evaluate("document.querySelector('#pacing-toggle')?.click()");
    await sleep(80);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).focusPacing, "all");
    await cdp.evaluate("document.querySelector('#pacing-toggle')?.click()");
    await sleep(80);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).focusPacing, "quiet");
    await cdp.evaluate("document.querySelector('#pacing-toggle')?.click()");
    await sleep(80);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).focusPacing, "calm");
    await cdp.evaluate("document.querySelector('#settings-popover')?.hidePopover?.()");
    await sleep(60);

    // Test 1-click Jump to Thread on Star Gate card
    const jumpThreadResult = await cdp.evaluate(`(() => {
      const btn = document.querySelector('#inbox-gate-list .btn-action-accent');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(jumpThreadResult, true, "Expected 1-click Jump to Thread button on Star Gate card");
    await sleep(100);

    // Test Delivery Desk filters (Docs & Decks vs Code vs All)
    await cdp.evaluate("document.querySelector('[data-inbox-filter=\"code\"]')?.click()");
    await sleep(100);
    const codeCardCount = await cdp.evaluate("document.querySelectorAll('#inbox-list .inbox-card').length");
    assert.equal(codeCardCount, 1, `Expected 1 code deliverable in hybrid scenario, got ${codeCardCount}`);

    await cdp.evaluate("document.querySelector('[data-inbox-filter=\"knowledge\"]')?.click()");
    await sleep(100);
    const kwCardCount = await cdp.evaluate("document.querySelectorAll('#inbox-list .inbox-card').length");
    assert.ok(kwCardCount >= 2, `Expected >= 2 Docs & Decks deliverables, got ${kwCardCount}`);

    await cdp.evaluate("document.querySelector('[data-inbox-filter=\"all\"]')?.click()");
    await sleep(100);

    // Mark seen clears unread count and updates Pavilion catch-up pill to gate-only
    await cdp.evaluate("document.querySelector('#inbox-mark-seen')?.click()");
    await sleep(100);
    const afterSeen = await collectAndVerifyUiInvariants(cdp);
    assert.equal(afterSeen.unreadDeliverablesCount, 0, "Mark seen should clear unread count");
    assert.ok(afterSeen.pavilionCatchUpLabel.includes("gate"), `Expected gate-only catch-up pill after Mark seen, got "${afterSeen.pavilionCatchUpLabel}"`);

    // Cycle display mode Auto -> Studio -> Code -> Auto via unified Controls popover
    await cdp.evaluate("document.querySelector('#settings-toggle')?.click()");
    await sleep(80);
    await cdp.evaluate("document.querySelector('#mode-toggle')?.click()");
    await sleep(80);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).displayMode, "knowledge");
    await cdp.evaluate("document.querySelector('#mode-toggle')?.click()");
    await sleep(80);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).displayMode, "swe");
    await cdp.evaluate("document.querySelector('#mode-toggle')?.click()");
    await sleep(80);
    assert.equal((await collectAndVerifyUiInvariants(cdp)).displayMode, "auto");
    await cdp.evaluate("document.querySelector('#settings-popover')?.hidePopover?.()");
    await sleep(60);

    // Jump & Inspect on Star Gate card opens adaptive Knowledge Work drawer with Jump to Source button
    await cdp.evaluate("document.querySelector('#inbox-gate-list .btn-action')?.click()");
    await cdp.waitFor(
      "!document.querySelector('#drawer').classList.contains('hidden')",
      "drawer opens from Star Gate Jump & Inspect"
    );
    await sleep(180);
    const kwDrawerCheck = await cdp.evaluate(`(() => ({
      name: document.querySelector('#drawer-name')?.textContent?.trim(),
      linksVisible: !document.querySelector('#drawer-links-section')?.classList.contains('hidden'),
      jumpBtnVisible: !document.querySelector('#jump-source-btn')?.classList.contains('hidden'),
      tokensHiddenByDefault: document.querySelector('#drawer-tokens-stat')?.classList.contains('hidden'),
      techToggleVisible: !document.querySelector('#drawer-tech-toggle')?.classList.contains('hidden'),
    }))()`);
    assert.equal(kwDrawerCheck.name, "Strategist");
    assert.equal(kwDrawerCheck.linksVisible, true, "Knowledge Work drawer should show clickable links");
    assert.equal(kwDrawerCheck.jumpBtnVisible, true, "Agent drawer should show 1-click Jump to Source button");
    assert.equal(kwDrawerCheck.tokensHiddenByDefault, true, "Knowledge Work drawer should hide raw token meter by default");
    assert.equal(kwDrawerCheck.techToggleVisible, true, "Knowledge Work drawer should offer Technical Details toggle");

    await cdp.evaluate("document.querySelector('#drawer-tech-toggle')?.click()");
    await sleep(80);
    const tokensShownAfterToggle = await cdp.evaluate("!document.querySelector('#drawer-tokens-stat')?.classList.contains('hidden')");
    assert.equal(tokensShownAfterToggle, true, "Technical Details toggle should reveal Context/Tokens");

    // Dismiss Alert on the Star Gate worker clears needsApproval and moves it to resting.
    const dismissVisible = await cdp.evaluate("!document.querySelector('#dismiss-agent-btn')?.classList.contains('hidden')");
    assert.equal(dismissVisible, true, "Star Gate worker drawer should show Dismiss Alert button");
    await cdp.evaluate("document.querySelector('#dismiss-agent-btn')?.click()");
    await cdp.waitFor(
      "(() => { const a = window.__officeDebug?.().agents.find(x => x.name === 'Strategist'); return a && !a.waitingForInput && a.state === 'resting'; })()",
      "Dismiss Alert clears Star Gate approval and rests worker"
    );

    return {
      scenario: "hybrid-6",
      scaleAt400: dbg.camera.scale,
      pavilionPill: dbg.pavilionCatchUpLabel,
      clickableLinks: linkInfo.length,
      meetingModeVerified: true,
      focusPacingVerified: true,
      codeDeliverables: codeCardCount,
      knowledgeDeliverables: kwCardCount,
      gateJumpTarget: kwDrawerCheck.name,
      consoleErrors: 0,
    };
  });
}

async function runMultiHarnessDropdownCheck(cdp) {
  const sessionsDir = path.resolve(__dirname, "../fixtures/codex-sessions");
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-e2e-multi-"));
  const emptyAntigravity = path.join(tempRoot, "antigravity");
  const emptyOpencode = path.join(tempRoot, "opencode");
  const emptyClaude = path.join(tempRoot, "claude");
  const geminiRoot = path.join(tempRoot, "gemini");
  const geminiChats = path.join(geminiRoot, "demo-proj", "chats");
  fs.mkdirSync(emptyAntigravity, { recursive: true });
  fs.mkdirSync(emptyOpencode, { recursive: true });
  fs.mkdirSync(emptyClaude, { recursive: true });
  fs.mkdirSync(geminiChats, { recursive: true });
  const geminiSessionId = "gem-e2e-dropdown-01";
  fs.writeFileSync(
    path.join(geminiChats, `session-${geminiSessionId}.json`),
    JSON.stringify({
      sessionId: geminiSessionId,
      messages: [
        { type: "user", content: "Verify multi-harness dropdown refresh" },
        { type: "gemini", content: "Ready to test", model: "gemini-2.5-pro", toolCalls: [] },
      ],
    })
  );

  const srv = await startServer({
    port: 0,
    noSidebar: true,
    quiet: true,
    harness: "auto",
    sessionsDir,
    antigravityDir: emptyAntigravity,
    opencodeDir: emptyOpencode,
    claudeDir: emptyClaude,
    geminiDir: geminiRoot,
  });
  cdp.errors.length = 0;

  try {
    await cdp.setViewport(1280, 800);
    await cdp.call("Page.navigate", { url: srv.url });
    await cdp.evaluate("try { localStorage.removeItem('kirbyAgents.harnessFilter'); localStorage.removeItem('kirbyAgents.hideResting'); } catch {}");
    await cdp.call("Page.navigate", { url: srv.url });

    await cdp.waitFor(
      "(() => { const f = document.querySelector('#harness-filter'); return f && !f.classList.contains('hidden') && f.options.length === 3; })()",
      "harness filter shows All tools + Codex + Gemini CLI"
    );

    const optgroups = await cdp.evaluate("[...document.querySelector('#session-select').querySelectorAll('optgroup')].map(g => g.label)");
    assert.deepEqual(optgroups.sort(), ["Codex", "Gemini CLI"]);

    // Gemini CLI is the newest fixture file, so filtering to Codex tests switching to a non-active harness.
    const initialSession = await cdp.evaluate("document.querySelector('#session-select').value");
    assert.equal(initialSession, geminiSessionId);

    await cdp.evaluate(`(() => {
      const f = document.querySelector('#harness-filter');
      f.value = 'codex';
      f.dispatchEvent(new Event('change'));
    })()`);
    const filteredState = await cdp.evaluate(`(() => {
      const s = document.querySelector('#session-select');
      return {
        value: s.value,
        disabled: s.disabled,
        optgroups: s.querySelectorAll('optgroup').length,
        options: [...s.options].map(o => [o.value, o.textContent]),
      };
    })()`);
    assert.equal(filteredState.value, "");
    assert.equal(filteredState.disabled, false);
    assert.equal(filteredState.optgroups, 0);
    assert.ok(filteredState.options.length >= 2);
    assert.equal(filteredState.options[0][0], "");
    assert.match(filteredState.options[0][1], /Switch to Codex/);
    assert.equal(filteredState.options.some(([v]) => v === geminiSessionId), false);

    // Selecting a Codex session loads it and switches the live stage.
    const codexSessionId = filteredState.options[1][0];
    await cdp.evaluate(`(() => {
      const s = document.querySelector('#session-select');
      s.value = ${JSON.stringify(codexSessionId)};
      s.dispatchEvent(new Event('change'));
    })()`);
    await cdp.waitFor(
      `document.querySelector('#session-select')?.value === ${JSON.stringify(codexSessionId)} &&
        window.__officeDebug?.().agents?.some(a => a.harness === 'codex')`,
      "selected Codex session loads on stage"
    );

    // Switching back to All tools restores optgroups and keeps Codex selected.
    await cdp.evaluate(`(() => {
      const f = document.querySelector('#harness-filter');
      f.value = 'all';
      f.dispatchEvent(new Event('change'));
    })()`);
    const restored = await cdp.evaluate(`(() => ({
      value: document.querySelector('#session-select').value,
      optgroups: [...document.querySelector('#session-select').querySelectorAll('optgroup')].map(g => g.label),
    }))()`);
    assert.equal(restored.value, codexSessionId);
    assert.deepEqual(restored.optgroups.sort(), ["Codex", "Gemini CLI"]);

    // Verify resting-toggle switches All -> Active cleanly inside the Controls popover.
    await cdp.evaluate("document.querySelector('#settings-toggle').click()");
    await sleep(60);
    await cdp.evaluate("document.querySelector('#resting-toggle').click()");
    const restingState = await cdp.evaluate(`({
      label: document.querySelector('#resting-label').textContent,
      pressed: document.querySelector('#resting-toggle').getAttribute('aria-pressed'),
    })`);
    assert.deepEqual(restingState, { label: "Active", pressed: "true" });

    assert.equal(cdp.errors.length, 0, `Console errors: ${cdp.errors.join("; ")}`);
    return { scenario: "multi-harness-dropdown", codexSelected: true, optgroupsRestored: true, restingToggle: "Active", consoleErrors: 0 };
  } finally {
    await srv.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

async function main() {
  const counts = process.argv.slice(2).length
    ? process.argv.slice(2).map(Number)
    : [1, 8, 16, 30];
  const cdpPort = 9240 + Math.floor(Math.random() * 40);
  const cdp = await launchChrome(cdpPort);
  const summary = [];

  try {
    let basePort = 18790;
    const protoResult = await runSidebarPrototypeScenario(cdp, basePort++);
    summary.push(protoResult);
    console.log("PASS", JSON.stringify(protoResult));

    const hybridResult = await runHybridDeskScenario(cdp, basePort++, protoResult.scaleAt400);
    summary.push(hybridResult);
    console.log("PASS", JSON.stringify(hybridResult));

    for (const count of counts) {
      const result = await runScenario(cdp, count, basePort++, protoResult.scaleAt400);
      summary.push(result);
      console.log("PASS", JSON.stringify(result));
    }
    const liveResult = await runLiveSourcesScenario(cdp);
    summary.push(liveResult);
    console.log("PASS", JSON.stringify(liveResult));

    const multiDropdownResult = await runMultiHarnessDropdownCheck(cdp);
    summary.push(multiDropdownResult);
    console.log("PASS", JSON.stringify(multiDropdownResult));
  } finally {
    await cdp.close();
  }

  console.log(`\nAll ${summary.length} E2E scenarios passed! Screenshots in ${ARTIFACT_DIR}`);
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
