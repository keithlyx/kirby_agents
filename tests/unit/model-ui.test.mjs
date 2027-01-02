import test from "node:test";
import assert from "node:assert/strict";
import { createRosterRow, updateRosterRow } from "../../public/js/roster-rows.js";
import { renderAgentDrawer } from "../../public/js/inspector.js";
import { Worker } from "../../public/js/worker.js";

class Element {
  constructor() {
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.classList = {
      add() {}, remove() {}, toggle() {},
    };
  }
  append() {}
  appendChild() {}
  addEventListener() {}
  setAttribute() {}
}

test("model telemetry appears in roster and drawer, clears and respects Meeting Mode", () => {
  const previousDocument = globalThis.document;
  /** @type {any} */ (globalThis).document = { createElement: () => new Element() };
  try {
    const worker = {
      id: "worker", name: "Worker", displayName: "Worker", character: { id: "kirby" },
      state: "working", activity: "thinking", harness: "codex", workMode: "swe",
      tokens: {}, shortActivityLabel: () => "Thinking", isWaitingForInput: () => false,
      syncGatePosition() {},
    };
    const ctrl = {
      office: { collidingAgentIds: new Set() }, displayMode: "auto", privacyMode: false,
      drawerModelEl: new Element(),
    };
    const row = createRosterRow(ctrl, worker);
    const render = () => {
      updateRosterRow(ctrl, row, worker);
      renderAgentDrawer(ctrl, worker);
    };
    render();
    assert.equal(row.modelEl.textContent, "Model: Unknown");
    assert.equal(ctrl.drawerModelEl.textContent, "Unknown");

    Worker.prototype.applyTelemetry.call(worker, { model: "gpt-example <script>" });
    render();
    assert.equal(row.modelEl.textContent, "Model: gpt-example <script>");
    assert.equal(ctrl.drawerModelEl.textContent, "gpt-example <script>");

    ctrl.privacyMode = true;
    render();
    assert.equal(row.modelEl.textContent, "Model: Hidden in Meeting Mode");
    assert.equal(row.modelEl.title, "Model: Hidden in Meeting Mode");
    assert.equal(ctrl.drawerModelEl.textContent, "Hidden in Meeting Mode");

    ctrl.privacyMode = false;
    render();
    assert.equal(ctrl.drawerModelEl.textContent, "gpt-example <script>");
    Worker.prototype.applyTelemetry.call(worker, { model: null });
    render();
    assert.equal(row.modelEl.textContent, "Model: Unknown");
    assert.equal(ctrl.drawerModelEl.textContent, "Unknown");
  } finally {
    globalThis.document = previousDocument;
  }
});

test("failure reason is visible only for failed workers outside Meeting Mode", () => {
  const previousDocument = globalThis.document;
  /** @type {any} */ (globalThis).document = { createElement: () => new Element() };
  try {
    const failure = new Element();
    let hidden;
    /** @type {any} */ (failure).classList.toggle = (name, value) => {
      if (name === "hidden") hidden = value;
    };
    const ctrl = { privacyMode: false, drawerFailureEl: failure };
    const worker = {
      id: "worker", character: { id: "kirby" }, state: "failed", lastError: "interrupted",
      isWaitingForInput: () => false,
    };
    renderAgentDrawer(ctrl, worker);
    assert.equal(failure.textContent, "Failure reason: interrupted");
    assert.equal(hidden, false);
    ctrl.privacyMode = true;
    renderAgentDrawer(ctrl, worker);
    assert.equal(failure.textContent, "");
    assert.equal(hidden, true);
    ctrl.privacyMode = false;
    worker.state = "recalled";
    renderAgentDrawer(ctrl, worker);
    assert.equal(failure.textContent, "");
    assert.equal(hidden, true);
  } finally {
    globalThis.document = previousDocument;
  }
});
