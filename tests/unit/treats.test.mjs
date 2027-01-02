import test from "node:test";
import assert from "node:assert/strict";

import {
  TREAT_DURATION_MS,
  TREAT_KINDS,
  TREAT_POP_MS,
  createTreatReaction,
  getTreatHopOffset,
  isTreatHopping,
  pickRandomTreat,
} from "../../public/js/treats.js";
import { Office, Coordinator } from "../../public/js/actors.js";

function stubBrowserGlobals(t) {
  const prevImage = globalThis.Image;
  const prevWindow = globalThis.window;
  /** @type {any} */ (globalThis).Image = class FakeImage {
    constructor() {
      this.onload = null;
      this.onerror = null;
    }
    set src(_v) {
      // no-op for headless unit tests
    }
  };
  globalThis.window = /** @type {any} */ ({
    matchMedia: () => ({ matches: false }),
  });
  t.after(() => {
    globalThis.Image = prevImage;
    globalThis.window = prevWindow;
  });
}

test("pickRandomTreat always returns a valid treat kind", () => {
  for (const val of [0, 0.15, 0.34, 0.67, 0.9999, 1.5]) {
    const kind = pickRandomTreat(() => val);
    assert.ok(TREAT_KINDS.includes(kind), `unexpected treat kind: ${kind}`);
  }
  assert.equal(pickRandomTreat(() => 0), "coffee");
  assert.equal(pickRandomTreat(() => 0.4), "tomato");
  assert.equal(pickRandomTreat(() => 0.9), "star");
});

test("getTreatHopOffset and isTreatHopping respect reduced motion and timing window", () => {
  const treat = createTreatReaction("tomato", 1000);
  assert.equal(treat.kind, "tomato");
  assert.equal(createTreatReaction("unknown", 1000).kind, "coffee");

  assert.equal(getTreatHopOffset(null, 1500, false), 0);
  assert.equal(getTreatHopOffset(treat, 1000 + TREAT_POP_MS - 1, false), 0);
  assert.equal(getTreatHopOffset(treat, 1000 + TREAT_DURATION_MS, false), 0);
  assert.equal(getTreatHopOffset(treat, 1000 + TREAT_POP_MS + 180, true), 0);

  const midHop = getTreatHopOffset(treat, 1000 + TREAT_POP_MS + 200, false);
  assert.ok(midHop < 0, `expected negative hop offset, got ${midHop}`);

  assert.equal(isTreatHopping(treat, 1000 + TREAT_POP_MS - 1), false);
  assert.equal(isTreatHopping(treat, 1000 + TREAT_POP_MS + 100), true);
  assert.equal(isTreatHopping(treat, 1000 + TREAT_POP_MS + 450), false);
});

test("Worker.giveTreat triggers visual FX without mutating worker state and expires cleanly", (t) => {
  stubBrowserGlobals(t);
  const office = new Office();
  const worker = office.spawn("w-coffee-1", "Scout", {
    id: "bandana-waddle-dee",
    displayName: "Bandana Waddle Dee",
    slot: 1,
  });
  worker.state = "stalled";

  const now = 5000;
  worker.giveTreat("coffee", now);
  assert.equal(worker.state, "stalled");
  assert.equal(worker.treatFx?.kind, "coffee");
  assert.ok(worker.sparkles.length >= 2);

  worker.update(now + TREAT_DURATION_MS - 50, 16);
  assert.ok(worker.treatFx !== null);

  worker.update(now + TREAT_DURATION_MS + 10, 16);
  assert.equal(worker.treatFx, null);
});

test("Coordinator.giveTreat sets treatFx and nodUntil and expires cleanly", (t) => {
  stubBrowserGlobals(t);
  const coord = new Coordinator();
  const now = 2000;
  coord.giveTreat("tomato", now);

  assert.equal(coord.treatFx?.kind, "tomato");
  assert.ok(coord.nodUntil >= now + 780);
  assert.ok(coord.sparkles.length >= 2);

  coord.update(now + TREAT_DURATION_MS - 10, 16);
  assert.ok(coord.treatFx !== null);

  coord.update(now + TREAT_DURATION_MS + 5, 16);
  assert.equal(coord.treatFx, null);
});
