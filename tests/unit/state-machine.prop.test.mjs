import test from "node:test";
import assert from "node:assert/strict";

import { createSessionStore } from "../../server/session-store.mjs";
import {
  FAILURE_STATES,
  checkStoreSnapshotInvariants,
  checkUiDebugInvariants,
  isValidClientTransition,
  isValidServerTransition,
} from "../../server/lifecycle-spec.mjs";

/** Deterministic Mulberry32 PRNG for reproducible property tests. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

test("property: createSessionStore upholds all lifecycle, memory, and sticky-cast invariants across 300 seeds", () => {
  const MAX_HISTORY = 25;
  const MAX_TEXT = 120;
  const STALL_MS = 5000;

  for (let seed = 1; seed <= 300; seed++) {
    const rng = mulberry32(seed);
    const store = createSessionStore({
      stallTimeoutMs: STALL_MS,
      maxHistory: MAX_HISTORY,
      maxText: MAX_TEXT,
      outputThrottleMs: 100,
    });

    let now = 10000;
    let idSeq = 0;
    const knownSlots = new Map();

    for (let step = 0; step < 150; step++) {
      now += Math.floor(rng() * 1800) + 1;
      const agentIds = [...store.agents.keys()];
      const roll = rng();

      if (agentIds.length === 0 || (roll < 0.2 && agentIds.length < 40)) {
        const id = `agent-${++idSeq}`;
        const spawned = store.spawnAgent({
          id,
          name: `Worker ${idSeq}`,
          task: `Task #${idSeq}`,
          spawnedAt: now,
          lastActivityAt: now,
        });
        knownSlots.set(id, spawned.character.slot);
      } else if (roll < 0.42) {
        const id = pick(rng, agentIds);
        const before = store.getAgent(id).state;
        const payload = `step-${step}-${"x".repeat(Math.floor(rng() * 180))}`;
        store.pushAgentText(id, payload, { now, at: now, source: rng() < 0.5 ? "a" : "b" });
        const after = store.getAgent(id).state;
        assert.ok(
          isValidServerTransition(before, after),
          `seed=${seed} step=${step}: illegal pushAgentText transition ${before} -> ${after}`
        );
      } else if (roll < 0.54) {
        const id = pick(rng, agentIds);
        const before = store.getAgent(id).state;
        const ok = store.completeAgent(id, `done-${step}`, now);
        const after = store.getAgent(id).state;
        if (FAILURE_STATES.has(before)) {
          assert.equal(ok, false, `seed=${seed}: failed agent ${id} must never be completed`);
          assert.equal(after, before);
        } else {
          assert.ok(
            isValidServerTransition(before, after),
            `seed=${seed} step=${step}: illegal completeAgent transition ${before} -> ${after}`
          );
        }
      } else if (roll < 0.66) {
        const id = pick(rng, agentIds);
        const before = store.getAgent(id).state;
        store.failAgent(id, `boom-${step}`);
        const after = store.getAgent(id).state;
        assert.ok(
          isValidServerTransition(before, after),
          `seed=${seed} step=${step}: illegal failAgent transition ${before} -> ${after}`
        );
      } else if (roll < 0.76) {
        const id = pick(rng, agentIds);
        const before = store.getAgent(id).state;
        store.recallAgent(id);
        const after = store.getAgent(id).state;
        assert.ok(
          isValidServerTransition(before, after, { viaRecall: true }),
          `seed=${seed} step=${step}: illegal recall transition ${before} -> ${after}`
        );
      } else if (roll < 0.86) {
        const id = pick(rng, agentIds);
        const before = store.getAgent(id).state;
        const target = pick(rng, ["working", "stalled", "completed", "resting", "failed", "failed_idle", "bogus_state"]);
        const ok = store.setAgentState(id, target, { lastActivityAt: now });
        const after = store.getAgent(id).state;
        if (target === "bogus_state") {
          assert.equal(ok, false, `seed=${seed}: bogus state must be rejected`);
        }
        if (FAILURE_STATES.has(before) && ["working", "completed", "resting"].includes(target)) {
          assert.equal(ok, false, `seed=${seed}: failed agent must reject direct ${target}`);
        }
        assert.ok(
          isValidServerTransition(before, after),
          `seed=${seed} step=${step}: illegal setAgentState transition ${before} -> ${after}`
        );
      } else if (roll < 0.95) {
        store.checkStalls(now);
      } else if (roll < 0.98) {
        store.failAllActive("abort");
      } else {
        store.resetSession({ sessionId: `sess-${seed}-${step}` });
        knownSlots.clear();
      }

      const snap = store.getSnapshot();
      const violations = checkStoreSnapshotInvariants(snap, {
        maxHistory: MAX_HISTORY,
        maxText: MAX_TEXT,
      });
      assert.deepEqual(violations, [], `seed=${seed} step=${step}: ${violations.join("; ")}`);

      // Sticky cast identity must hold across every non-reset step
      for (const a of snap.agents) {
        assert.equal(
          a.character.slot,
          knownSlots.get(a.id),
          `seed=${seed} step=${step}: character slot drifted for ${a.id}`
        );
      }
    }
  }
});

/**
 * Pure mirror of Office spatial allocation & Worker client lifecycle transitions
 * from public/js/actors.js so Node property tests can exhaustively fuzz
 * Craft Stall (8), Star Meadow Pad (22), Waddle Dee Café (16), and standby promotion.
 */
function createClientWorldModel({ deskCount = 8, padCount = 22, restSpotCount = 16 } = {}) {
  const workers = new Map();
  let freeDesks = [...Array(deskCount).keys()];
  const usedDesks = new Map();
  let freePads = [...Array(padCount).keys()];
  const usedPads = new Map();
  const restSpotOwners = new Map();
  let nextSlot = 1;

  function claimDesk(id) {
    if (usedDesks.has(id)) return usedDesks.get(id);
    if (!freeDesks.length) return -1;
    freeDesks.sort((a, b) => a - b);
    const idx = freeDesks.shift();
    usedDesks.set(id, idx);
    return idx;
  }

  function claimPad(id) {
    if (usedPads.has(id)) return usedPads.get(id);
    if (!freePads.length) return -1;
    freePads.sort((a, b) => a - b);
    const idx = freePads.shift();
    usedPads.set(id, idx);
    return idx;
  }

  function ensureWorkstation(w) {
    if (w.deskIdx >= 0 || w.padIdx >= 0) return;
    const d = claimDesk(w.id);
    if (d >= 0) {
      w.deskIdx = d;
      return;
    }
    const p = claimPad(w.id);
    if (p >= 0) w.padIdx = p;
  }

  function promoteStandbyToDesk() {
    if (!freeDesks.length) return false;
    for (const candidate of workers.values()) {
      if (candidate.state === "working" && candidate.deskIdx < 0 && candidate.padIdx >= 0) {
        usedPads.delete(candidate.id);
        if (!freePads.includes(candidate.padIdx)) freePads.push(candidate.padIdx);
        candidate.padIdx = -1;
        const d = claimDesk(candidate.id);
        if (d >= 0) candidate.deskIdx = d;
        return true;
      }
    }
    return false;
  }

  function releaseWorkstation(w, promoteStandby = false) {
    let vacatedDesk = -1;
    if (w.deskIdx >= 0) {
      vacatedDesk = w.deskIdx;
      usedDesks.delete(w.id);
      if (!freeDesks.includes(w.deskIdx)) freeDesks.push(w.deskIdx);
      w.deskIdx = -1;
    }
    if (w.padIdx >= 0) {
      usedPads.delete(w.id);
      if (!freePads.includes(w.padIdx)) freePads.push(w.padIdx);
      w.padIdx = -1;
    }
    if (promoteStandby && vacatedDesk >= 0) {
      promoteStandbyToDesk();
    }
  }

  function claimRestSpot(id) {
    for (const [idx, owner] of restSpotOwners) {
      if (owner === id) return idx;
    }
    for (let i = 0; i < restSpotCount; i++) {
      if (!restSpotOwners.has(i)) {
        restSpotOwners.set(i, id);
        return i;
      }
    }
    return -1;
  }

  function releaseRestSpot(id) {
    for (const [idx, owner] of restSpotOwners) {
      if (owner === id) restSpotOwners.delete(idx);
    }
  }

  function transition(w, nextState, label) {
    assert.ok(
      isValidClientTransition(w.state, nextState),
      `${label}: illegal client transition ${w.state} -> ${nextState}`
    );
    w.state = nextState;
  }

  return {
    workers,
    freeDesks: () => freeDesks,
    usedDesks,
    freePads: () => freePads,
    usedPads,
    restSpotOwners,
    spawn(id) {
      if (workers.has(id)) return workers.get(id);
      const deskIdx = claimDesk(id);
      const padIdx = deskIdx < 0 ? claimPad(id) : -1;
      const w = { id, slot: nextSlot++, state: "spawning", deskIdx, padIdx, restSpotIdx: -1, hasRestSpot: false };
      workers.set(id, w);
      return w;
    },
    arriveAtWorkstation(w, label) {
      if (w.state === "spawning" || w.state === "recalled") transition(w, "working", label);
    },
    onStalled(w, label) {
      if (["stalled", "delivering", "celebrating", "rest_walk", "resting", "failed", "failed_back", "failed_idle"].includes(w.state)) {
        return;
      }
      transition(w, "stalled", label);
    },
    recover(w, label) {
      if (w.state === "stalled") transition(w, "working", label);
    },
    onCompleted(w, label) {
      if (["delivering", "celebrating", "rest_walk", "resting", "failed", "failed_back", "failed_idle"].includes(w.state)) {
        return;
      }
      transition(w, "delivering", label);
    },
    finishDeliveryStep(w, label) {
      if (w.state === "delivering") {
        transition(w, "celebrating", label);
      } else if (w.state === "celebrating") {
        releaseWorkstation(w, true);
        w.restSpotIdx = claimRestSpot(w.id);
        w.hasRestSpot = true;
        transition(w, "rest_walk", label);
      } else if (w.state === "rest_walk") {
        transition(w, "resting", label);
      }
    },
    onFailed(w, label) {
      if (FAILURE_STATES.has(w.state)) return;
      releaseRestSpot(w.id);
      w.restSpotIdx = -1;
      w.hasRestSpot = false;
      ensureWorkstation(w);
      transition(w, "failed", label);
    },
    finishFailStep(w, label) {
      if (w.state === "failed") transition(w, "failed_back", label);
      else if (w.state === "failed_back") transition(w, "failed_idle", label);
    },
    onRecalled(w, label) {
      if (w.state === "recalled" || w.state === "working") return;
      releaseRestSpot(w.id);
      w.restSpotIdx = -1;
      w.hasRestSpot = false;
      ensureWorkstation(w);
      transition(w, "recalled", label);
    },
    reset() {
      workers.clear();
      freeDesks = [...Array(deskCount).keys()];
      usedDesks.clear();
      freePads = [...Array(padCount).keys()];
      usedPads.clear();
      restSpotOwners.clear();
      nextSlot = 1;
    },
    toDebugSnapshot() {
      const agents = [...workers.values()].map((w) => ({
        id: w.id,
        slot: w.slot,
        state: w.state,
        deskIdx: w.deskIdx,
        padIdx: w.padIdx,
        restSpotIdx: w.restSpotIdx,
        hasRestSpot: w.hasRestSpot,
      }));
      return {
        agentCount: agents.length,
        rosterCount: agents.length,
        activeFilter: "all",
        searchQuery: "",
        drawerOpen: false,
        selectedAgentId: null,
        agents,
      };
    },
  };
}

test("property: Waddle Dee Town spatial allocator has zero Craft Stall, Meadow Pad, or Café collisions across 250 seeds", () => {
  const DESKS = 8;
  const PADS = 22;
  const RESTS = 16;

  for (let seed = 1; seed <= 250; seed++) {
    const rng = mulberry32(seed + 10000);
    const world = createClientWorldModel({ deskCount: DESKS, padCount: PADS, restSpotCount: RESTS });
    let idSeq = 0;

    for (let step = 0; step < 150; step++) {
      const label = `seed=${seed} step=${step}`;
      const ids = [...world.workers.keys()];
      const roll = rng();

      if (ids.length === 0 || (roll < 0.24 && ids.length < 42)) {
        world.spawn(`w-${++idSeq}`);
      } else {
        const w = world.workers.get(pick(rng, ids));
        if (roll < 0.42) world.arriveAtWorkstation(w, label);
        else if (roll < 0.52) world.onStalled(w, label);
        else if (roll < 0.60) world.recover(w, label);
        else if (roll < 0.72) world.onCompleted(w, label);
        else if (roll < 0.84) world.finishDeliveryStep(w, label);
        else if (roll < 0.90) world.onFailed(w, label);
        else if (roll < 0.94) world.finishFailStep(w, label);
        else if (roll < 0.985) world.onRecalled(w, label);
        else world.reset();
      }

      // Verify capacity conservation
      assert.equal(
        world.freeDesks().length + world.usedDesks.size,
        DESKS,
        `${label}: desk pool leaked`
      );
      assert.equal(
        world.freePads().length + world.usedPads.size,
        PADS,
        `${label}: pad pool leaked`
      );

      // Verify zero collisions via canonical invariant checker
      const violations = checkUiDebugInvariants(world.toDebugSnapshot(), {
        deskCount: DESKS,
        padCount: PADS,
        restSpotCount: RESTS,
      });
      assert.deepEqual(violations, [], `${label}: ${violations.join("; ")}`);
    }
  }
});

test("liveness: vacating a Craft Stall promotes the earliest working Star Meadow Pad agent", () => {
  const world = createClientWorldModel({ deskCount: 8, padCount: 22, restSpotCount: 16 });
  const spawned = [];
  for (let i = 1; i <= 10; i++) {
    const w = world.spawn(`a-${i}`);
    world.arriveAtWorkstation(w, `init-${i}`);
    spawned.push(w);
  }

  assert.equal(spawned[0].deskIdx, 0);
  assert.equal(spawned[8].deskIdx, -1);
  assert.equal(spawned[8].padIdx, 0);

  world.onCompleted(spawned[0], "complete-a1");
  world.finishDeliveryStep(spawned[0], "deliver-a1");
  world.finishDeliveryStep(spawned[0], "celebrate-a1");

  // a-1 moved to café, and a-9 (earliest pad worker) got promoted to desk 0
  assert.equal(spawned[0].deskIdx, -1);
  assert.equal(spawned[0].restSpotIdx, 0);
  assert.equal(spawned[8].deskIdx, 0);
  assert.equal(spawned[8].padIdx, -1);
  assert.deepEqual(checkUiDebugInvariants(world.toDebugSnapshot()), []);
});
