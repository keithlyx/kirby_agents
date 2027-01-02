import assert from "node:assert/strict";
import test from "node:test";

import { createEventStream } from "../../public/js/event-stream.js";

/**
 * @param {any} t
 * @param {{ fetchState?: (url?: any, options?: any) => Promise<any>, harnessFilterEl?: any, sessionSelectEl?: any, replaySpeedSelect?: any }} [opts]
 */
function fixture(t, {
  fetchState = async () => { throw new Error("Unexpected HTTP state request"); },
  harnessFilterEl = undefined,
  sessionSelectEl = undefined,
  replaySpeedSelect = undefined,
} = {}) {
  const connections = [];
  const previousEventSource = globalThis.EventSource;
  /** @type {any} */ (globalThis).EventSource = class extends EventTarget {
    constructor() {
      super();
      connections.push(this);
      /** @type {((ev: any) => void) | null} */
      this.onmessage = null;
    }
    close() {}
    send(message) {
      this.onmessage?.({ data: JSON.stringify(message) });
    }
  };
  t.after(() => {
    if (previousEventSource === undefined) delete globalThis.EventSource;
    else globalThis.EventSource = previousEventSource;
  });
  t.mock.method(globalThis, "fetch", fetchState);

  const appState = { gotSnapshot: false, sessionId: null, demo: false, replay: {} };
  const workers = new Map();
  const alerts = [];
  let pacing = "calm";
  const office = {
    coordinator: { setMeta() {} },
    workers,
    get: (id) => workers.get(id),
    reset: () => workers.clear(),
    spawn(id, name) {
      const worker = {
        id, name, displayName: name, state: "spawning", needsApproval: false,
        setTask() {},
        setText() {},
        setHistory() {},
        isWaitingForInput() { return this.needsApproval; },
        applyTelemetry(patch) { if ("needsApproval" in patch) this.needsApproval = patch.needsApproval; },
        onCompleted() { this.state = "delivering"; },
        onFailed() { this.state = "failed"; },
      };
      workers.set(id, worker);
      return worker;
    },
    placeWorkingImmediately: (worker) => { worker.state = "working"; },
  };
  const roster = {
    collisions: [],
    setDeliverables() {},
    setCollisions() {},
    closeDrawer() {},
    closeInbox() {},
    sync() {},
  };
  const callbacks = {
    refreshChrome: (meta) => {
      if (meta?.sessionId !== undefined) appState.sessionId = meta.sessionId;
      if (meta?.sessionLabel !== undefined) appState.sessionLabel = meta.sessionLabel;
      if (meta?.replay !== undefined) appState.replay = meta.replay;
    },
    updateReplayControls: (replay) => { appState.replay = replay; },
    showToast() {},
    isPrivacyActive: () => false,
    getFocusPacing: () => pacing,
    sendDesktopNotification: (title, text, tag) => alerts.push({ title, text, tag }),
  };
  const stream = createEventStream({
    office, roster, appState, callbacks, chimes: { play() {} }, elements: { harnessFilterEl, sessionSelectEl, replaySpeedSelect },
  });
  function setPacing(next) {
    stream.clearCalmDigest();
    pacing = next;
  }
  return { stream, connections, appState, workers, alerts, setPacing };
}

function snapshot(sessionId, ...ids) {
  const agents = ids.map((id) => ({ id, name: id, state: "working" }));
  return { type: "snapshot", sessionId, agents };
}

test("SSE state supersedes an HTTP snapshot requested before connection and ignores events on a retired connection", async (t) => {
  let sendHttp;
  const delayed = new Promise((resolve) => { sendHttp = resolve; });
  const { stream, connections, appState, workers } = fixture(t, { fetchState: () => delayed });
  const oldRequest = stream.fetchInitialState();

  stream.connectSSE();
  connections[0].send(snapshot("current", "new-worker"));
  sendHttp({ ok: true, json: async () => snapshot("old", "old-worker") });
  await oldRequest;
  assert.equal(appState.sessionId, "current");
  assert.deepEqual([...workers.keys()], ["new-worker"]);

  stream.connectSSE();
  connections[1].send(snapshot("reconnected", "current-worker"));
  connections[0].send(snapshot("current", "new-worker"));
  assert.equal(appState.sessionId, "reconnected");
  assert.deepEqual([...workers.keys()], ["current-worker"]);
});

test("hanging state and list reads do not block later selection writes", async (t) => {
  const picker = /** @type {any} */ (new EventTarget());
  const posts = [];
  let reads;
  const refreshStarted = new Promise((resolve) => { reads = resolve; });
  let posted;
  const secondPosted = new Promise((resolve) => { posted = resolve; });
  fixture(t, {
    sessionSelectEl: picker,
    fetchState: async (url, options) => {
      if (url === "/api/sessions/select") {
        posts.push(JSON.parse(options.body).sessionId);
        if (posts.length === 2) posted();
        return { ok: true };
      }
      reads();
      return new Promise(() => {});
    },
  });
  picker.value = "first";
  picker.dispatchEvent(new Event("change"));
  await refreshStarted;
  picker.value = "second";
  picker.dispatchEvent(new Event("change"));
  await secondPosted;
  assert.deepEqual(posts, ["first", "second"]);
});

test("a delayed replay control response cannot overwrite the live replay status", async (t) => {
  const speedSelect = /** @type {any} */ (new EventTarget());
  let respond;
  const delayed = new Promise((resolve) => { respond = resolve; });
  const { stream, connections, appState } = fixture(t, {
    replaySpeedSelect: speedSelect,
    fetchState: () => delayed,
  });
  stream.connectSSE();
  connections[0].send({ ...snapshot("replay"), replay: { active: true, speed: 1 } });
  speedSelect.value = "2";
  speedSelect.dispatchEvent(new Event("change"));
  connections[0].send({ type: "session", sessionId: "replay", replay: { active: true, speed: 4 } });
  respond({ ok: true, json: async () => ({ status: { active: true, speed: 2 } }) });
  await new Promise(setImmediate);
  assert.equal(appState.replay.speed, 4);
});

test("Calm Digest flushes after the last worker fails or reaches an approval wait", (t) => {
  const { stream, connections, alerts } = fixture(t);
  stream.connectSSE();
  const [sse] = connections;
  const digests = () => alerts.filter((alert) => alert.tag === "kirby-calm-digest").map((alert) => alert.text);
  sse.send(snapshot("first", "writer", "reviewer"));
  sse.send({ type: "state", id: "writer", state: "completed" });
  assert.deepEqual(digests(), []);
  sse.send({ type: "state", id: "reviewer", state: "failed" });
  assert.deepEqual(digests(), ["1 output ready at Kirby's Desk"]);

  sse.send(snapshot("second", "writer", "reviewer"));
  sse.send({ type: "state", id: "writer", state: "completed" });
  sse.send({ type: "telemetry", id: "reviewer", needsApproval: true });
  assert.deepEqual(digests(), ["1 output ready at Kirby's Desk", "1 output ready at Kirby's Desk"]);

  sse.send(snapshot("third", "writer", "removed-worker"));
  sse.send({ type: "state", id: "writer", state: "completed" });
  sse.send(snapshot("third"));
  assert.deepEqual(digests(), Array(3).fill("1 output ready at Kirby's Desk"));
});

test("Calm Digest drops queued work on session reset, session change, or pacing change", (t) => {
  const { stream, connections, alerts, appState, setPacing } = fixture(t);
  stream.connectSSE();
  const [sse] = connections;
  const digests = () => alerts.filter((alert) => alert.tag === "kirby-calm-digest").map((alert) => alert.text);
  const finish = (id) => sse.send({ type: "state", id, state: "completed" });

  sse.send(snapshot("first", "one", "still-working"));
  finish("one");
  sse.send({ type: "reset", sessionId: "second", sessionLabel: "Second session" });
  assert.equal(appState.sessionId, "second");
  assert.equal(appState.sessionLabel, "Second session");
  sse.send(snapshot("second", "two"));
  finish("two");
  assert.deepEqual(digests(), ["1 output ready at Kirby's Desk"]);

  sse.send(snapshot("third", "three", "still-working"));
  finish("three");
  sse.send({ type: "session", sessionId: "fourth" });
  sse.send(snapshot("fourth", "four"));
  finish("four");
  assert.deepEqual(digests(), Array(2).fill("1 output ready at Kirby's Desk"));

  sse.send(snapshot("fourth", "another-worker", "five"));
  finish("another-worker");
  setPacing("quiet");
  finish("five");
  assert.deepEqual(digests(), ["1 output ready at Kirby's Desk", "1 output ready at Kirby's Desk"]);
  setPacing("calm");
  sse.send(snapshot("fourth", "six"));
  finish("six");
  assert.deepEqual(digests(), Array(3).fill("1 output ready at Kirby's Desk"));
});

function createFakeElement(tagName) {
  const target = new EventTarget();
  const classes = new Set();
  const children = [];
  return Object.assign(target, {
    tagName: String(tagName || "div").toUpperCase(),
    value: "",
    textContent: "",
    label: "",
    selected: false,
    disabled: false,
    children,
    classList: {
      toggle(cls, force) {
        const next = force === undefined ? !classes.has(cls) : Boolean(force);
        if (next) classes.add(cls);
        else classes.delete(cls);
        return next;
      },
      contains: (cls) => classes.has(cls),
    },
    replaceChildren(...nodes) {
      children.length = 0;
      children.push(...nodes);
    },
    appendChild(node) {
      children.push(node);
      return node;
    },
  });
}

test("harnessFilterEl hides for one harness, shows counts for multiple, and keeps the active session", async (t) => {
  const previousDocument = globalThis.document;
  const previousStorage = globalThis.localStorage;
  /** @type {any} */ (globalThis).document = { createElement: createFakeElement };
  /** @type {any} */ (globalThis).localStorage = { getItem: () => null, setItem() {} };
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.localStorage = previousStorage;
  });

  const harnessFilterEl = createFakeElement("select");
  const sessionSelectEl = createFakeElement("select");
  let rebuildCount = 0;
  const origReplace = sessionSelectEl.replaceChildren;
  sessionSelectEl.replaceChildren = (...nodes) => {
    rebuildCount += 1;
    origReplace(...nodes);
  };
  const selectCalls = [];
  let sessionsPayload = {
    currentSessionId: "c1",
    sessions: [
      { id: "__all__", label: "All Live Sessions", harness: "all", active: false },
      { id: "c1", label: "Codex 1", harness: "codex", active: true },
      { id: "c2", label: "Codex 2", harness: "codex", active: false },
    ],
  };

  const { stream } = fixture(t, {
    harnessFilterEl,
    sessionSelectEl,
    fetchState: async (url, options) => {
      if (url === "/api/sessions") return { ok: true, json: async () => sessionsPayload };
      if (url === "/api/sessions/select") {
        selectCalls.push(JSON.parse(options.body).sessionId);
        return { ok: true };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });

  await stream.fetchSessions();
  assert.equal(harnessFilterEl.classList.contains("hidden"), true);
  assert.equal(sessionSelectEl.children.some((c) => c.tagName === "OPTGROUP"), false);

  sessionsPayload = {
    currentSessionId: "c1",
    sessions: [
      { id: "__all__", label: "All Live Sessions", harness: "all", active: false },
      { id: "c1", label: "Codex 1", harness: "codex", active: true },
      { id: "g1", label: "Gemini 1", harness: "gemini-cli", active: false },
      { id: "g2", label: "Gemini 2", harness: "gemini-cli", active: false },
    ],
  };
  await stream.fetchSessions();

  assert.equal(harnessFilterEl.classList.contains("hidden"), false);
  assert.deepEqual(
    harnessFilterEl.children.map((o) => [o.value, o.textContent]),
    [
      ["all", "All tools (3)"],
      ["codex", "Codex (1)"],
      ["gemini-cli", "Gemini CLI (2)"],
    ]
  );
  assert.equal(sessionSelectEl.children[0].value, "__all__");
  assert.deepEqual(
    sessionSelectEl.children.slice(1).map((g) => g.label),
    ["Codex", "Gemini CLI"]
  );

  // Identical poll must not rebuild/clobber the open dropdown.
  const rebuildsBeforeIdentical = rebuildCount;
  await stream.fetchSessions();
  assert.equal(rebuildCount, rebuildsBeforeIdentical);

  // Filtering to another harness replaces options strictly with a placeholder + that harness's sessions.
  harnessFilterEl.value = "gemini-cli";
  harnessFilterEl.dispatchEvent(new Event("change"));
  assert.equal(sessionSelectEl.value, "");
  assert.deepEqual(
    sessionSelectEl.children.map((o) => [o.value, o.textContent]),
    [
      ["", "Switch to Gemini CLI…"],
      ["g1", "Gemini 1"],
      ["g2", "Gemini 2"],
    ]
  );

  sessionSelectEl.value = "g1";
  sessionSelectEl.dispatchEvent(new Event("change"));
  await new Promise(setImmediate);
  assert.deepEqual(selectCalls, ["g1"]);
});

test("session dropdown caps lists over 20 and expands older entries without calling select", async (t) => {
  const previousDocument = globalThis.document;
  const previousStorage = globalThis.localStorage;
  /** @type {any} */ (globalThis).document = { createElement: createFakeElement };
  /** @type {any} */ (globalThis).localStorage = { getItem: () => null, setItem() {} };
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.localStorage = previousStorage;
  });

  const harnessFilterEl = createFakeElement("select");
  const sessionSelectEl = createFakeElement("select");
  const selectCalls = [];
  const sessions = Array.from({ length: 25 }, (_, i) => ({
    id: `s${i + 1}`,
    label: `Session ${i + 1}`,
    harness: "codex",
    active: i === 0,
  }));

  const { stream } = fixture(t, {
    harnessFilterEl,
    sessionSelectEl,
    fetchState: async (url) => {
      if (url === "/api/sessions/select") {
        selectCalls.push(url);
        return { ok: true };
      }
      if (url === "/api/sessions") {
        return { ok: true, json: async () => ({ currentSessionId: "s1", sessions }) };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });

  await stream.fetchSessions();
  assert.equal(sessionSelectEl.children.length, 21);
  assert.equal(sessionSelectEl.children[20].value, "__show_more__");
  assert.equal(sessionSelectEl.children[20].textContent, "Show 5 older…");

  sessionSelectEl.value = "__show_more__";
  sessionSelectEl.dispatchEvent(new Event("change"));
  assert.equal(sessionSelectEl.children.length, 25);
  assert.equal(selectCalls.length, 0);
});
