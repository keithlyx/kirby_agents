import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  COORDINATOR_SPEC,
  PRIMARY_CAST,
  EXTENDED_OVERFLOW_CAST,
  createCastAllocator,
} from "../../server/cast-allocator.mjs";
import { getDefaultPacksDir, loadSpritePack } from "../../server/pack-loader.mjs";

const EXPECTED_PRIMARY = [
  // Tier 1 (1-8)
  ["bandana-waddle-dee", "Bandana Waddle Dee"],
  ["meta-knight", "Meta Knight"],
  ["king-dedede", "King Dedede"],
  ["waddle-dee", "Waddle Dee"],
  ["magolor", "Magolor"],
  ["gooey", "Gooey"],
  ["elfilin", "Elfilin"],
  ["rick", "Rick"],
  // Tier 2 (9-16)
  ["susie", "Susie"],
  ["marx", "Marx"],
  ["daroach", "Daroach"],
  ["taranza", "Taranza"],
  ["chef-kawasaki", "Chef Kawasaki"],
  ["waddle-doo", "Waddle Doo"],
  ["cappy", "Cappy"],
  ["rocky", "Rocky"],
  // Tier 3 (17-24)
  ["knuckle-joe", "Knuckle Joe"],
  ["starman", "Starman"],
  ["scarfy", "Scarfy"],
  ["coo", "Coo"],
  ["kine", "Kine"],
  ["adeleine", "Adeleine"],
  ["ribbon", "Ribbon"],
  ["chilly", "Chilly"],
  // Tier 4 (25-30)
  ["kirby-keeby", "Keeby (Yellow Kirby)"],
  ["kirby-ocean", "Ocean Blue Kirby"],
  ["kirby-emerald", "Emerald Mint Kirby"],
  ["kirby-grape", "Grape Lavender Kirby"],
  ["kirby-cherry", "Cherry Red Kirby"],
  ["kirby-shadow", "Shadow Kirby"],
];

const EXPECTED_OVERFLOW = [
  ["kirby-snow", "Snow Kirby", "snow"],
  ["kirby-orange", "Orange Kirby", "orange"],
  ["kirby-chocolate", "Chocolate Kirby", "chocolate"],
  ["kirby-chalk", "Chalk Kirby", "chalk"],
  ["kirby-citrus", "Citrus Kirby", "citrus"],
  ["kirby-sapphire", "Sapphire Kirby", "sapphire"],
  ["kirby-ivory", "Ivory Kirby", "ivory"],
  ["kirby-berry", "Cherry-Mint Kirby", "berry"],
];

const EXPECTED_PRIMARY_IDS = EXPECTED_PRIMARY.map(([id]) => id);
const EXPECTED_PRIMARY_NAMES = EXPECTED_PRIMARY.map(([, name]) => name);
const EXPECTED_OVERFLOW_IDS = EXPECTED_OVERFLOW.map(([id]) => id);
const EXPECTED_OVERFLOW_NAMES = EXPECTED_OVERFLOW.map(([, name]) => name);

test("COORDINATOR_SPEC exposes canonical Kirby contract", () => {
  assert.equal(COORDINATOR_SPEC.id, "kirby");
  assert.equal(COORDINATOR_SPEC.displayName, "Kirby");
  assert.equal(COORDINATOR_SPEC.portraitUrl, "/assets/cast/kirby/portrait.png");
  assert.equal(COORDINATOR_SPEC.sheetUrl, "/assets/cast/kirby/sheet.png");
});

test("PRIMARY_CAST has exact 30 permutations: 24 distinct Kirby characters then 6 Kirby color variants", () => {
  assert.equal(PRIMARY_CAST.length, 30);
  assert.deepEqual(PRIMARY_CAST.map(c => c.id), EXPECTED_PRIMARY_IDS);
  assert.deepEqual(PRIMARY_CAST.map(c => c.displayName), EXPECTED_PRIMARY_NAMES);

  const uniqueIds = new Set(PRIMARY_CAST.map(c => c.id));
  assert.equal(uniqueIds.size, 30);

  // Slots 1-24 are distinct characters (Tiers 1-3, no paletteId recolor)
  for (let i = 0; i < 24; i++) {
    assert.equal(PRIMARY_CAST[i].paletteId, null);
    assert.ok(PRIMARY_CAST[i].tier >= 1 && PRIMARY_CAST[i].tier <= 3);
  }

  // Slots 25-30 are Tier 4 canonical Kirby color variants
  const expectedPalettes = ["keeby", "ocean", "emerald", "grape", "cherry", "shadow"];
  for (let i = 24; i < 30; i++) {
    assert.equal(PRIMARY_CAST[i].tier, 4);
    assert.equal(PRIMARY_CAST[i].paletteId, expectedPalettes[i - 24]);
  }
});

test("assigns slots 1-30 and cycles extended Spray Paint Kirby overflow for slots 31-40", () => {
  const allocator = createCastAllocator();
  assert.equal(EXTENDED_OVERFLOW_CAST.length, 8);
  assert.deepEqual(EXTENDED_OVERFLOW_CAST.map(c => c.id), EXPECTED_OVERFLOW_IDS);
  assert.deepEqual(EXTENDED_OVERFLOW_CAST.map(c => c.displayName), EXPECTED_OVERFLOW_NAMES);
  assert.deepEqual(EXTENDED_OVERFLOW_CAST.map(c => c.paletteId), EXPECTED_OVERFLOW.map(([, , p]) => p));

  const assigned = [];
  for (let i = 1; i <= 40; i++) {
    assigned.push(allocator.assign(`agent-${i}`));
  }

  // Verify slots 1-30 match exact primary order, display names, and badges
  for (let i = 0; i < 30; i++) {
    assert.equal(assigned[i].slot, i + 1);
    assert.equal(assigned[i].id, EXPECTED_PRIMARY_IDS[i]);
    assert.equal(assigned[i].displayName, EXPECTED_PRIMARY_NAMES[i]);
    assert.equal(assigned[i].badge, `#${String(i + 1).padStart(2, "0")}`);
    assert.equal(assigned[i].portraitUrl, `/assets/cast/${EXPECTED_PRIMARY_IDS[i]}/portrait.png`);
    assert.equal(assigned[i].sheetUrl, `/assets/cast/${EXPECTED_PRIMARY_IDS[i]}/sheet.png`);
  }

  // Verify slots 31-38 cover all 8 Spray Paint overflow Kirbys, and 39-40 wrap around
  for (let i = 30; i < 40; i++) {
    const [expectedId, expectedName] = EXPECTED_OVERFLOW[(i - 30) % 8];
    assert.equal(assigned[i].slot, i + 1);
    assert.equal(assigned[i].tier, 5);
    assert.equal(assigned[i].id, expectedId);
    assert.equal(assigned[i].displayName, expectedName);
    assert.equal(assigned[i].badge, `#${i + 1}`);
  }
  assert.equal(assigned[30].id, "kirby-snow");
  assert.equal(assigned[30].displayName, "Snow Kirby");
  assert.equal(assigned[37].id, "kirby-berry");
  assert.equal(assigned[37].displayName, "Cherry-Mint Kirby");
  assert.equal(assigned[38].id, "kirby-snow");
  assert.equal(assigned[39].id, "kirby-orange");
});

test("sticky identity persists across repeated assign/get and clears on reset", () => {
  const allocator = createCastAllocator();
  const first = allocator.assign("ag-alpha");
  const second = allocator.assign("ag-beta");

  assert.equal(first.id, "bandana-waddle-dee");
  assert.equal(first.displayName, "Bandana Waddle Dee");
  assert.equal(second.id, "meta-knight");
  assert.equal(second.displayName, "Meta Knight");

  // Repeated lookups return the same sticky slot & character
  assert.deepEqual(allocator.assign("ag-alpha"), first);
  assert.deepEqual(allocator.get("ag-alpha"), first);
  assert.deepEqual(allocator.get("ag-beta"), second);
  assert.equal(allocator.get("ag-missing"), null);

  allocator.reset();
  assert.equal(allocator.get("ag-alpha"), null);
  const afterReset = allocator.assign("ag-gamma");
  assert.equal(afterReset.slot, 1);
  assert.equal(afterReset.id, "bandana-waddle-dee");
});

test("applies custom pack overrides to both worker cast and coordinator", () => {
  const allocator = createCastAllocator({
    packOverrides: {
      kirby: {
        displayName: "Star Rod Kirby",
        portraitUrl: "/api/pack-asset/cast/kirby/portrait.png",
      },
      "bandana-waddle-dee": {
        displayName: "Captain Bandana Dee",
        portraitUrl: "/api/pack-asset/cast/bandana-waddle-dee/portrait.png",
        sheetUrl: "/api/pack-asset/cast/bandana-waddle-dee/sheet.png",
      },
    },
  });

  const coord = allocator.getCoordinator();
  assert.equal(coord.displayName, "Star Rod Kirby");
  assert.equal(coord.portraitUrl, "/api/pack-asset/cast/kirby/portrait.png");
  assert.equal(coord.sheetUrl, "/assets/cast/kirby/sheet.png");

  const worker = allocator.assign("ag-1");
  assert.equal(worker.id, "bandana-waddle-dee");
  assert.equal(worker.displayName, "Captain Bandana Dee");
  assert.equal(worker.portraitUrl, "/api/pack-asset/cast/bandana-waddle-dee/portrait.png");
  assert.equal(worker.sheetUrl, "/api/pack-asset/cast/bandana-waddle-dee/sheet.png");

  const catalog = allocator.listCatalog();
  assert.equal(catalog.totalPrimary, 30);
  assert.equal(catalog.totalOverflow, 8);
  assert.equal(catalog.primary[0].displayName, "Captain Bandana Dee");
});

test("getDefaultPacksDir uses ~/.kirby-agents/packs and loadSpritePack rejects traversal & non-PNGs", () => {
  assert.equal(getDefaultPacksDir(), path.join(os.homedir(), ".kirby-agents", "packs"));

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-agents-pack-test-"));
  try {
    const packDir = path.join(tmpRoot, "custom-pack");
    const spriteDir = path.join(packDir, "cast", "bandana-waddle-dee");
    fs.mkdirSync(spriteDir, { recursive: true });
    // Minimal PNG header bytes
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    fs.writeFileSync(path.join(spriteDir, "portrait.png"), pngBytes);
    fs.writeFileSync(path.join(packDir, "notes.txt"), "not a png");
    fs.writeFileSync(path.join(tmpRoot, "outside.png"), pngBytes);

    fs.writeFileSync(path.join(packDir, "pack.json"), JSON.stringify({
      name: "Test Pack",
      version: "1.2.3",
      overrides: {
        "bandana-waddle-dee": {
          displayName: "Local Bandana Dee",
          portrait: "cast/bandana-waddle-dee/portrait.png",
          sheet: "../outside.png",
        },
        "meta-knight": {
          portrait: "notes.txt",
        },
      },
    }));

    const loaded = loadSpritePack({ packName: "custom-pack", packsRoot: tmpRoot });
    assert.equal(loaded.enabled, true);
    assert.equal(loaded.name, "Test Pack");
    assert.equal(loaded.overrides["bandana-waddle-dee"].displayName, "Local Bandana Dee");
    assert.equal(
      loaded.overrides["bandana-waddle-dee"].portraitUrl,
      "/api/pack-asset/cast/bandana-waddle-dee/portrait.png"
    );
    assert.equal(loaded.overrides["bandana-waddle-dee"].sheetUrl, undefined);
    assert.equal(loaded.overrides["meta-knight"], undefined);

    // Valid PNG resolves cleanly
    const resolved = loaded.resolvePackAsset("cast/bandana-waddle-dee/portrait.png");
    assert.ok(resolved && resolved.endsWith(path.join("cast", "bandana-waddle-dee", "portrait.png")));

    // Traversal and non-PNG requests are rejected
    assert.equal(loaded.resolvePackAsset("../outside.png"), null);
    assert.equal(loaded.resolvePackAsset("%2e%2e/outside.png"), null);
    assert.equal(loaded.resolvePackAsset("notes.txt"), null);

    // Traversal in packName itself is rejected
    const badPack = loadSpritePack({ packName: "../custom-pack", packsRoot: tmpRoot });
    assert.equal(badPack.enabled, false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
