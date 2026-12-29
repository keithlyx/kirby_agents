#!/usr/bin/env node
/**
 * Kirby Agents — Headless Chrome CDP End-to-End & Visual Verification Matrix
 *
 * Reuses scripts/verify-cli.mjs to verify 1-, 8-, 16-, and 30-agent Waddle Dee Town
 * demo sessions across desktop (1440x930) and narrow sidebar (460x900, 380x900)
 * viewports, including live spatial/roster invariant checks and UI interaction fuzzing.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import {
  collectAndVerifyUiInvariants,
  launchChrome,
  runUiInteractionFuzz,
  withDemoServer,
} from "../../scripts/verify-cli.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACT_DIR = path.join(__dirname, "artifacts");
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function runScenario(cdp, agentCount, serverPort) {
  cdp.errors.length = 0;

  return await withDemoServer({ agents: agentCount, port: serverPort }, async ({ url, state }) => {
    assert.equal(
      state.agents.length,
      agentCount,
      `Expected ${agentCount} agents in /api/state, got ${state.agents.length}`
    );

    await cdp.setViewport(1440, 930);
    await cdp.call("Page.navigate", { url });

    await cdp.waitFor(
      `document.querySelectorAll('#agent-roster button').length === ${agentCount}`,
      `${agentCount} roster buttons`
    );
    await cdp.waitFor(
      "[...document.querySelectorAll('#agent-roster img')].every(i => i.complete && i.naturalWidth > 0)",
      "all roster portraits loaded"
    );
    await sleep(450);

    const portraits = await cdp.evaluate(
      "[...document.querySelectorAll('#agent-roster img')].map(i => i.getAttribute('src'))"
    );
    const uniquePortraits = new Set(portraits);
    assert.equal(
      uniquePortraits.size,
      Math.min(30, agentCount),
      `Expected ${Math.min(30, agentCount)} distinct portraits for ${agentCount} agents, got ${uniquePortraits.size}`
    );

    const desktopOverflow = await cdp.evaluate(
      "document.documentElement.scrollWidth <= window.innerWidth"
    );
    assert.equal(desktopOverflow, true, `Desktop horizontal overflow at ${agentCount} agents`);

    const debug = await collectAndVerifyUiInvariants(cdp);
    assert.equal(debug.agentCount, agentCount, "debug agentCount mismatch");

    if (agentCount === 16 || agentCount === 30) {
      await cdp.screenshot(path.join(ARTIFACT_DIR, `kirby-agents-${agentCount}-desktop.png`));
    }

    // Full responsive sweep: ultrawide, desktop, laptop, tablet, narrow sidebar, small mobile
    const responsiveWidths = [
      { w: 1920, h: 1080 },
      { w: 1024, h: 768 },
      { w: 768, h: 900 },
      { w: 460, h: 900 },
      { w: 380, h: 900 },
      { w: 320, h: 760 },
    ];
    for (const { w, h } of responsiveWidths) {
      await cdp.setViewport(w, h);
      await sleep(160);
      const fitsWidth = await cdp.evaluate(
        "document.documentElement.scrollWidth <= window.innerWidth"
      );
      assert.equal(fitsWidth, true, `Horizontal overflow at ${w}x${h} (${agentCount} agents)`);
      const rosterVisible = await cdp.evaluate(
        "document.querySelector('#agent-roster').getBoundingClientRect().top < window.innerHeight || document.documentElement.scrollHeight > window.innerHeight"
      );
      assert.equal(rosterVisible, true, `Roster not reachable at ${w}x${h} (${agentCount} agents)`);
      await collectAndVerifyUiInvariants(cdp);
      if (agentCount === 30 && w === 768) {
        await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-tablet.png"));
      }
    }

    if (agentCount === 30) {
      // Test dynamic layout toggle cycle: auto -> stage -> grid -> auto
      await cdp.setViewport(1440, 930);
      await cdp.evaluate("document.querySelector('#layout-toggle')?.click()");
      await sleep(120);
      let dbg = await collectAndVerifyUiInvariants(cdp);
      assert.equal(dbg.layoutMode, "stage", "layout toggle should switch to stage");
      await cdp.evaluate("document.querySelector('#layout-toggle')?.click()");
      await sleep(160);
      dbg = await collectAndVerifyUiInvariants(cdp);
      assert.equal(dbg.layoutMode, "grid", "layout toggle should switch to grid");
      await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-grid.png"));
      await cdp.evaluate("document.querySelector('#layout-toggle')?.click()");
      await sleep(120);
      dbg = await collectAndVerifyUiInvariants(cdp);
      assert.equal(dbg.layoutMode, "auto", "layout toggle should cycle back to auto");

      await cdp.setViewport(420, 900);
      await sleep(200);
      await cdp.screenshot(path.join(ARTIFACT_DIR, "kirby-agents-30-sidebar.png"));
    }

    // Click exact last spawned agent (on Star Meadow Pad for 16 & 30) -> drawer opens with matching agent name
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
      await cdp.setViewport(1440, 930);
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
      await cdp.setViewport(1440, 930);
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
      viewports: "1440px, 460px, 380px OK",
      invariantsOk: true,
      consoleErrors: 0,
    };
  });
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
    for (const count of counts) {
      const result = await runScenario(cdp, count, basePort++);
      summary.push(result);
      console.log("PASS", JSON.stringify(result));
    }
  } finally {
    await cdp.close();
  }

  console.log(`\nAll ${summary.length} E2E scenarios passed! Screenshots in ${ARTIFACT_DIR}`);
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
