import assert from "node:assert/strict";
import test from "node:test";

import { Office } from "../../public/js/actors.js";

function makeFakeWorker(id, state, hit = true) {
  return {
    id,
    state,
    hitTest: () => hit,
    hitBounds: () => ({ x: 0, y: 0, w: 40, h: 40 }),
  };
}

test("hideResting hides settled resting workers from stage visibility and hit testing", (t) => {
  const prevImage = globalThis.Image;
  /** @type {any} */ (globalThis).Image = class {
    constructor() {
      this.onload = null;
      this.onerror = null;
    }
    set src(_v) {}
  };
  t.after(() => {
    if (prevImage === undefined) delete globalThis.Image;
    else globalThis.Image = prevImage;
  });

  const office = new Office();
  const states = ["resting", "working", "delivering", "stalled", "failed", "failed_idle"];
  for (const state of states) {
    office.workers.set(state, makeFakeWorker(state, state));
  }

  assert.equal(office.hideResting, false);
  for (const state of states) {
    assert.equal(office.isWorkerVisibleOnStage(office.workers.get(state)), true);
  }
  assert.equal(office.hitTestWorker(10, 10)?.id, "resting");

  office.hideResting = true;
  assert.equal(office.isWorkerVisibleOnStage(office.workers.get("resting")), false);
  for (const state of states.slice(1)) {
    assert.equal(office.isWorkerVisibleOnStage(office.workers.get(state)), true);
  }
  assert.notEqual(office.hitTestWorker(10, 10)?.id, "resting");

  // Selecting a resting worker keeps it visible and hittable until deselected.
  office.selectedId = "resting";
  assert.equal(office.isWorkerVisibleOnStage(office.workers.get("resting")), true);
  assert.equal(office.hitTestWorker(10, 10)?.id, "resting");
});
