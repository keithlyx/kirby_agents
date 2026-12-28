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
import { loadSpritePack } from "../../server/pack-loader.mjs";

const EXPECTED_PRIMARY_IDS = [
  // Tier 1 (1-8)
  "spear-scout", "masked-blade", "hammer-king", "meadow-helper",
  "cape-mystic", "blob-buddy", "sky-sprite", "meadow-hamster",
  // Tier 2 (9-16)
  "tech-exec", "jester-trickster", "bandit-mouse", "silk-weaver",
  "chef-fry", "cyclops-scout", "cap-shroom", "boulder-buddy",
  // Tier 3 (17-24)
  "fighter-joe", "star-hero", "fox-sprite", "night-owl",
  "ocean-sunfish", "canvas-painter", "ruby-fairy", "frost-buddy",
  // Tier 4 (25-30)
  "puff-sun", "puff-ocean", "puff-mint", "puff-grape", "puff-ruby", "puff-shadow",
];

const EXPECTED_OVERFLOW_IDS = [
  "puff-snow", "puff-orange", "puff-chocolate", "puff-chalk",
  "puff-citrus", "puff-sapphire", "puff-ivory", "puff-cherry",
];

test("COORDINATOR_SPEC exposes Star Puff contract", () => {
  assert.equal(COORDINATOR_SPEC.id, "star-puff");
  assert.equal(COORDINATOR_SPEC.displayName, "Star Puff");
  assert.equal(COORDINATOR_SPEC.portraitUrl, "/assets/cast/star-puff/portrait.png");
  assert.equal(COORDINATOR_SPEC.sheetUrl, "/assets/cast/star-puff/sheet.png");
});

test("PRIMARY_CAST has exact 30 permutations: 24 distinct silhouettes then 6 Spray Paint variants", () => {
  assert.equal(PRIMARY_CAST.length, 30);
  assert.deepEqual(PRIMARY_CAST.map(c => c.id), EXPECTED_PRIMARY_IDS);

  const uniqueIds = new Set(PRIMARY_CAST.map(c => c.id));
  assert.equal(uniqueIds.size, 30);

  // Slots 1-24 are distinct characters (Tiers 1-3, no paletteId recolor)
  for (let i = 0; i < 24; i++) {
    assert.equal(PRIMARY_CAST[i].paletteId, null);
    assert.ok(PRIMARY_CAST[i].tier >= 1 && PRIMARY_CAST[i].tier <= 3);
  }

  // Slots 25-30 are Tier 4 Spray Paint variants
  const expectedPalettes = ["sun", "ocean", "mint", "grape", "ruby", "shadow"];
  for (let i = 24; i < 30; i++) {
    assert.equal(PRIMARY_CAST[i].tier, 4);
    assert.equal(PRIMARY_CAST[i].paletteId, expectedPalettes[i - 24]);
  }
});

test("assigns slots 1-30 and cycles extended overflow for slots 31-40", () => {
  const allocator = createCastAllocator();
  assert.equal(EXTENDED_OVERFLOW_CAST.length, 8);
  assert.deepEqual(EXTENDED_OVERFLOW_CAST.map(c => c.id), EXPECTED_OVERFLOW_IDS);

  const assigned = [];
  for (let i = 1; i <= 40; i++) {
    assigned.push(allocator.assign(`agent-${i}`));
  }

  // Verify slots 1-30 match exact primary order and badges
  for (let i = 0; i < 30; i++) {
    assert.equal(assigned[i].slot, i + 1);
    assert.equal(assigned[i].id, EXPECTED_PRIMARY_IDS[i]);
    assert.equal(assigned[i].badge, `#${String(i + 1).padStart(2, "0")}`);
    assert.equal(assigned[i].portraitUrl, `/assets/cast/${EXPECTED_PRIMARY_IDS[i]}/portrait.png`);
    assert.equal(assigned[i].sheetUrl, `/assets/cast/${EXPECTED_PRIMARY_IDS[i]}/sheet.png`);
  }

  // Verify slots 31-38 cover all 8 overflow palettes, and 39-40 wrap around
  for (let i = 30; i < 40; i++) {
    const expected = EXPECTED_OVERFLOW_IDS[(i - 30) % 8];
    assert.equal(assigned[i].slot, i + 1);
    assert.equal(assigned[i].tier, 5);
    assert.equal(assigned[i].id, expected);
    assert.equal(assigned[i].badge, `#${i + 1}`);
  }
  assert.equal(assigned[38].id, "puff-snow");
  assert.equal(assigned[39].id, "puff-orange");
});

test("sticky identity persists across repeated assign/get and clears on reset", () => {
  const allocator = createCastAllocator();
  const first = allocator.assign("ag-alpha");
  const second = allocator.assign("ag-beta");

  assert.equal(first.id, "spear-scout");
  assert.equal(second.id, "masked-blade");

  // Repeated lookups return the same sticky slot & character
  assert.deepEqual(allocator.assign("ag-alpha"), first);
  assert.deepEqual(allocator.get("ag-alpha"), first);
  assert.deepEqual(allocator.get("ag-beta"), second);
  assert.equal(allocator.get("ag-missing"), null);

  allocator.reset();
  assert.equal(allocator.get("ag-alpha"), null);
  const afterReset = allocator.assign("ag-gamma");
  assert.equal(afterReset.slot, 1);
  assert.equal(afterReset.id, "spear-scout");
});

test("applies custom pack overrides to both worker cast and coordinator", () => {
  const allocator = createCastAllocator({
    packOverrides: {
      "star-puff": {
        displayName: "Cosmic Puff",
        portraitUrl: "/api/pack-asset/cast/star-puff/portrait.png",
      },
      "spear-scout": {
        displayName: "Custom Scout",
        portraitUrl: "/api/pack-asset/cast/spear-scout/portrait.png",
        sheetUrl: "/api/pack-asset/cast/spear-scout/sheet.png",
      },
    },
  });

  const coord = allocator.getCoordinator();
  assert.equal(coord.displayName, "Cosmic Puff");
  assert.equal(coord.portraitUrl, "/api/pack-asset/cast/star-puff/portrait.png");
  assert.equal(coord.sheetUrl, "/assets/cast/star-puff/sheet.png");

  const worker = allocator.assign("ag-1");
  assert.equal(worker.id, "spear-scout");
  assert.equal(worker.displayName, "Custom Scout");
  assert.equal(worker.portraitUrl, "/api/pack-asset/cast/spear-scout/portrait.png");
  assert.equal(worker.sheetUrl, "/api/pack-asset/cast/spear-scout/sheet.png");

  const catalog = allocator.listCatalog();
  assert.equal(catalog.totalPrimary, 30);
  assert.equal(catalog.totalOverflow, 8);
  assert.equal(catalog.primary[0].displayName, "Custom Scout");
});

test("loadSpritePack validates PNG overrides and rejects path traversal and non-PNGs", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dreamland-pack-test-"));
  try {
    const packDir = path.join(tmpRoot, "custom-pack");
    const spriteDir = path.join(packDir, "cast", "spear-scout");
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
        "spear-scout": {
          displayName: "Local Scout",
          portrait: "cast/spear-scout/portrait.png",
          sheet: "../outside.png",
        },
        "masked-blade": {
          portrait: "notes.txt",
        },
      },
    }));

    const loaded = loadSpritePack({ packName: "custom-pack", packsRoot: tmpRoot });
    assert.equal(loaded.enabled, true);
    assert.equal(loaded.name, "Test Pack");
    assert.equal(loaded.overrides["spear-scout"].displayName, "Local Scout");
    assert.equal(loaded.overrides["spear-scout"].portraitUrl, "/api/pack-asset/cast/spear-scout/portrait.png");
    assert.equal(loaded.overrides["spear-scout"].sheetUrl, undefined);
    assert.equal(loaded.overrides["masked-blade"], undefined);

    // Valid PNG resolves cleanly
    const resolved = loaded.resolvePackAsset("cast/spear-scout/portrait.png");
    assert.ok(resolved && resolved.endsWith(path.join("cast", "spear-scout", "portrait.png")));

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
