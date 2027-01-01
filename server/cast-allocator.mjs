/**
 * Deterministic 30-permutation cast allocator (+ 8-palette extended overflow)
 * for Kirby Agents.
 *
 * Guarantees:
 * - Slot 00: Coordinator ("kirby" — Kirby at Kirby's Warp Star Pavilion)
 * - Slots 01-24: 24 distinct Kirby characters (Tiers 1-3)
 * - Slots 25-30: 6 canonical Kirby color variants (Tier 4)
 * - Slots 31+: 8 extended Amazing Mirror / Squeak Squad Spray Paint Kirbys cycling with explicit #NN badges
 * - Sticky per-session assignment: an agent ID always resolves to the same character.
 */

export const COORDINATOR_SPEC = Object.freeze({
  slot: 0,
  tier: 0,
  id: "kirby",
  displayName: "Kirby",
  paletteId: null,
  badge: "#00",
  portraitUrl: "/assets/cast/kirby/portrait.png",
  sheetUrl: "/assets/cast/kirby/sheet.png",
});

function makeSpec(id, displayName, tier, paletteId = null) {
  return Object.freeze({
    id,
    displayName,
    tier,
    paletteId,
    portraitUrl: `/assets/cast/${id}/portrait.png`,
    sheetUrl: `/assets/cast/${id}/sheet.png`,
  });
}

export const PRIMARY_CAST = Object.freeze([
  // Tier 1 (Slots 01-08) — Core Kirby Icons
  makeSpec("bandana-waddle-dee", "Bandana Waddle Dee", 1),
  makeSpec("meta-knight", "Meta Knight", 1),
  makeSpec("king-dedede", "King Dedede", 1),
  makeSpec("waddle-dee", "Waddle Dee", 1),
  makeSpec("magolor", "Magolor", 1),
  makeSpec("gooey", "Gooey", 1),
  makeSpec("elfilin", "Elfilin", 1),
  makeSpec("rick", "Rick", 1),

  // Tier 2 (Slots 09-16) — Fan Favorites & All-Stars
  makeSpec("susie", "Susie", 2),
  makeSpec("marx", "Marx", 2),
  makeSpec("daroach", "Daroach", 2),
  makeSpec("taranza", "Taranza", 2),
  makeSpec("chef-kawasaki", "Chef Kawasaki", 2),
  makeSpec("waddle-doo", "Waddle Doo", 2),
  makeSpec("cappy", "Cappy", 2),
  makeSpec("rocky", "Rocky", 2),

  // Tier 3 (Slots 17-24) — Extended Dream Land Cast
  makeSpec("knuckle-joe", "Knuckle Joe", 3),
  makeSpec("starman", "Starman", 3),
  makeSpec("scarfy", "Scarfy", 3),
  makeSpec("coo", "Coo", 3),
  makeSpec("kine", "Kine", 3),
  makeSpec("adeleine", "Adeleine", 3),
  makeSpec("ribbon", "Ribbon", 3),
  makeSpec("chilly", "Chilly", 3),

  // Tier 4 (Slots 25-30) — Primary Kirby Color Variants
  makeSpec("kirby-keeby", "Keeby (Yellow Kirby)", 4, "keeby"),
  makeSpec("kirby-ocean", "Ocean Blue Kirby", 4, "ocean"),
  makeSpec("kirby-emerald", "Emerald Mint Kirby", 4, "emerald"),
  makeSpec("kirby-grape", "Grape Lavender Kirby", 4, "grape"),
  makeSpec("kirby-cherry", "Cherry Red Kirby", 4, "cherry"),
  makeSpec("kirby-shadow", "Shadow Kirby", 4, "shadow"),
]);

export const EXTENDED_OVERFLOW_CAST = Object.freeze([
  // Extended Overflow (Slots 31-38) — Amazing Mirror / Squeak Squad Spray Paint Kirbys
  makeSpec("kirby-snow", "Snow Kirby", 5, "snow"),
  makeSpec("kirby-orange", "Orange Kirby", 5, "orange"),
  makeSpec("kirby-chocolate", "Chocolate Kirby", 5, "chocolate"),
  makeSpec("kirby-chalk", "Chalk Kirby", 5, "chalk"),
  makeSpec("kirby-citrus", "Citrus Kirby", 5, "citrus"),
  makeSpec("kirby-sapphire", "Sapphire Kirby", 5, "sapphire"),
  makeSpec("kirby-ivory", "Ivory Kirby", 5, "ivory"),
  makeSpec("kirby-berry", "Cherry-Mint Kirby", 5, "berry"),
]);

function normalizeOverrides(packOverrides) {
  if (!packOverrides || typeof packOverrides !== "object") return {};
  if (packOverrides.overrides && typeof packOverrides.overrides === "object") {
    return packOverrides.overrides;
  }
  return packOverrides;
}

function formatBadge(slot) {
  return "#" + String(slot).padStart(2, "0");
}

function applyPackOverride(spec, overrides) {
  const ov = overrides && overrides[spec.id];
  if (!ov || typeof ov !== "object") return { ...spec };
  return {
    ...spec,
    displayName: typeof ov.displayName === "string" && ov.displayName.trim()
      ? ov.displayName.trim()
      : spec.displayName,
    portraitUrl: typeof ov.portraitUrl === "string" && ov.portraitUrl.trim()
      ? ov.portraitUrl.trim()
      : spec.portraitUrl,
    sheetUrl: typeof ov.sheetUrl === "string" && ov.sheetUrl.trim()
      ? ov.sheetUrl.trim()
      : spec.sheetUrl,
  };
}

export function createCastAllocator({ packOverrides = null } = {}) {
  const overrides = normalizeOverrides(packOverrides);
  const assignments = new Map();
  const availableSlots = new Set();
  let nextSlot = 1;

  function assign(agentId) {
    const key = String(agentId);
    const existing = assignments.get(key);
    if (existing) return { ...existing };

    const slot = availableSlots.size ? Math.min(...availableSlots) : nextSlot++;
    availableSlots.delete(slot);
    const baseSpec = slot <= PRIMARY_CAST.length
      ? PRIMARY_CAST[slot - 1]
      : EXTENDED_OVERFLOW_CAST[(slot - PRIMARY_CAST.length - 1) % EXTENDED_OVERFLOW_CAST.length];

    const resolved = applyPackOverride(baseSpec, overrides);
    const assigned = Object.freeze({
      slot,
      tier: resolved.tier,
      id: resolved.id,
      displayName: resolved.displayName,
      paletteId: resolved.paletteId,
      badge: formatBadge(slot),
      portraitUrl: resolved.portraitUrl,
      sheetUrl: resolved.sheetUrl,
    });

    assignments.set(key, assigned);
    return { ...assigned };
  }

  function get(agentId) {
    const existing = assignments.get(String(agentId));
    return existing ? { ...existing } : null;
  }

  function getCoordinator() {
    return applyPackOverride(COORDINATOR_SPEC, overrides);
  }

  function reset() {
    assignments.clear();
    availableSlots.clear();
    nextSlot = 1;
  }

  function release(agentId) {
    const key = String(agentId);
    const assigned = assignments.get(key);
    if (!assigned) return;
    availableSlots.add(assigned.slot);
    assignments.delete(key);
  }

  function listCatalog() {
    return {
      coordinator: getCoordinator(),
      primary: PRIMARY_CAST.map((spec, index) => ({
        slot: index + 1,
        badge: formatBadge(index + 1),
        ...applyPackOverride(spec, overrides),
      })),
      overflow: EXTENDED_OVERFLOW_CAST.map((spec, index) => ({
        slot: PRIMARY_CAST.length + index + 1,
        badge: formatBadge(PRIMARY_CAST.length + index + 1),
        ...applyPackOverride(spec, overrides),
      })),
      totalPrimary: PRIMARY_CAST.length,
      totalOverflow: EXTENDED_OVERFLOW_CAST.length,
    };
  }

  return {
    assign,
    release,
    get,
    getCoordinator,
    reset,
    listCatalog,
  };
}
