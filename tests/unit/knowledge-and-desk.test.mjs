import test from "node:test";
import assert from "node:assert/strict";

import {
  classifyWorkProfile,
  extractArtifactLinks,
  sanitizeHttpUrl,
  checkStoreSnapshotInvariants,
} from "../../server/lifecycle-spec.mjs";
import { createSessionStore } from "../../server/session-store.mjs";
import { ingestHookEvent } from "../../server/hook-ingest.mjs";
import { createDemoSwarmAdapter } from "../../server/adapters/demo-swarm.mjs";

test("classifyWorkProfile distinguishes Knowledge Work apps/parcels from Software Engineering", () => {
  assert.deepEqual(
    classifyWorkProfile({ toolName: "gdocs", task: "Update Q3 launch memo" }),
    { workMode: "knowledge", parcelKind: "doc", sourceApp: "docs" }
  );
  assert.deepEqual(
    classifyWorkProfile({ links: [{ url: "https://docs.google.com/spreadsheets/d/abc/edit" }] }),
    { workMode: "knowledge", parcelKind: "sheet", sourceApp: "sheets" }
  );
  assert.deepEqual(
    classifyWorkProfile({ toolName: "gslides", task: "Polish board deck" }),
    { workMode: "knowledge", parcelKind: "deck", sourceApp: "slides" }
  );
  assert.deepEqual(
    classifyWorkProfile({ toolName: "gmail", task: "Draft stakeholder email" }),
    { workMode: "knowledge", parcelKind: "mail", sourceApp: "gmail" }
  );
  assert.deepEqual(
    classifyWorkProfile({ toolName: "google_search", task: "Competitor pricing" }),
    { workMode: "knowledge", parcelKind: "research", sourceApp: "web" }
  );
  assert.deepEqual(
    classifyWorkProfile({ toolName: "apply_patch", files: ["server/session-store.mjs"] }),
    { workMode: "swe", parcelKind: "code", sourceApp: "" }
  );
  assert.deepEqual(
    classifyWorkProfile({ links: [{ url: "https://github.com/keithlyx/kirby_agents/pull/42" }] }),
    { workMode: "swe", parcelKind: "code", sourceApp: "github" }
  );
});

test("sanitizeHttpUrl and extractArtifactLinks only accept safe http(s) URLs", () => {
  assert.equal(sanitizeHttpUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeHttpUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(sanitizeHttpUrl("file:///etc/passwd"), "");
  assert.equal(
    sanitizeHttpUrl("https://docs.google.com/presentation/d/exec-deck/edit"),
    "https://docs.google.com/presentation/d/exec-deck/edit"
  );

  const links = extractArtifactLinks([
    "Updated deck at https://docs.google.com/presentation/d/exec-deck/edit and PR https://github.com/keithlyx/kirby_agents/pull/42.",
    { url: "javascript:alert(1)", label: "Evil" },
    { url: "https://docs.google.com/spreadsheets/d/kpi/edit", label: "Q3 KPIs" },
  ]);
  assert.equal(links.length, 3);
  assert.equal(links[0].kind, "deck");
  assert.equal(links[1].kind, "code");
  assert.equal(links[2].label, "Q3 KPIs");
  assert.equal(links[2].kind, "sheet");
});

test("session-store persists work profiles & links, extracts links from text, and strips links in --redact mode", () => {
  const store = createSessionStore({ outputThrottleMs: 0 });
  store.spawnAgent({
    id: "kw-1",
    name: "Writer",
    harness: "antigravity",
    task: "Draft Q3 launch memo",
  });
  store.pushAgentText("kw-1", "Draft ready at https://docs.google.com/document/d/memo-1/edit");
  store.completeAgent("kw-1", "Memo finalized: https://docs.google.com/document/d/memo-1/edit");

  const snap = store.getSnapshot();
  assert.deepEqual(checkStoreSnapshotInvariants(snap), []);
  assert.equal(snap.agents[0].workMode, "knowledge");
  assert.equal(snap.agents[0].parcelKind, "doc");
  assert.equal(snap.agents[0].links.length, 1);
  assert.equal(snap.deliverables.length, 1);
  assert.equal(snap.deliverables[0].workMode, "knowledge");
  assert.equal(snap.deliverables[0].parcelKind, "doc");
  assert.equal(snap.deliverables[0].links[0].url, "https://docs.google.com/document/d/memo-1/edit");

  const redactedStore = createSessionStore({ outputThrottleMs: 0, redact: true });
  redactedStore.spawnAgent({
    id: "kw-2",
    name: "Writer",
    links: [{ url: "https://docs.google.com/document/d/secret/edit", label: "Secret Doc" }],
  });
  redactedStore.completeAgent("kw-2", "Done at https://docs.google.com/document/d/secret/edit");
  const redSnap = redactedStore.getSnapshot();
  assert.deepEqual(redSnap.agents[0].links, []);
  assert.deepEqual(redSnap.deliverables[0].links, []);
});

test("hook-ingest forwards artifact links and optional work_mode/parcel_kind hints", () => {
  const store = createSessionStore({ outputThrottleMs: 0 });
  ingestHookEvent(store, {
    hook_event_name: "PostToolUse",
    harness: "antigravity",
    agent_id: "agy-deck",
    agent_name: "Designer",
    tool_name: "gslides",
    work_mode: "knowledge",
    parcel_kind: "deck",
    tool_response: { documentUrl: "https://docs.google.com/presentation/d/demo-deck/edit" },
  });
  const a = store.getSnapshot().agents[0];
  assert.equal(a.workMode, "knowledge");
  assert.equal(a.parcelKind, "deck");
  assert.equal(a.links.length, 1);
  assert.equal(a.links[0].url, "https://docs.google.com/presentation/d/demo-deck/edit");
});

test("demo-swarm hybrid and knowledge scenarios seed typed agents, Star Gate decisions, and clickable desk deliverables", () => {
  const hybridStore = createSessionStore({ outputThrottleMs: 0 });
  const hybrid = createDemoSwarmAdapter({ store: hybridStore, agents: 6, scenario: "hybrid", tickMs: 60000 });
  hybrid.start();
  const hSnap = hybridStore.getSnapshot();
  assert.equal(hSnap.agents.length, 6);
  assert.deepEqual(checkStoreSnapshotInvariants(hSnap), []);
  assert.ok(hSnap.agents.some((a) => a.workMode === "knowledge"));
  assert.ok(hSnap.agents.some((a) => a.workMode === "swe"));
  assert.ok(hSnap.agents.some((a) => a.needsApproval && a.approvalPrompt.includes("3 slide directions")));
  assert.ok(hSnap.deliverables.length >= 3, `Expected >= 3 seeded deliverables in hybrid, got ${hSnap.deliverables.length}`);
  assert.ok(hSnap.deliverables.every((d) => Array.isArray(d.links) && d.links.length >= 1));
  hybrid.stop();

  const kwStore = createSessionStore({ outputThrottleMs: 0 });
  const kw = createDemoSwarmAdapter({ store: kwStore, agents: 6, scenario: "knowledge", tickMs: 60000 });
  kw.start();
  const kSnap = kwStore.getSnapshot();
  assert.equal(kSnap.agents.length, 6);
  assert.ok(kSnap.agents.every((a) => a.workMode === "knowledge"));
  assert.ok(kSnap.deliverables.length >= 3);
  kw.stop();
});
