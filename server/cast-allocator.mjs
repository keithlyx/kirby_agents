/**
 * Deterministic 30-permutation cast allocator (+ 8-palette extended overflow)
 * for Dreamland Office.
 *
 * Guarantees:
 * - Slot 00: Coordinator ("star-puff")
 * - Slots 01-24: 24 distinct character silhouettes (Tiers 1-3)
 * - Slots 25-30: 6 canonical Star Puff Spray Paint variants (Tier 4)
 * - Slots 31+: 8 extended Spray Paint palettes cycling with explicit #NN badges
 * - Sticky per-session assignment: an agent ID always resolves to the same character.
 */

export const COORDINATOR_SPEC = Object.freeze({
  slot: 0,
  tier: 0,
  id: "star-puff",
  displayName: "Star Puff",
  paletteId: null,
  badge: "#00",
  portraitUrl: "/assets/cast/star-puff/portrait.png",
  sheetUrl: "/assets/cast/star-puff/sheet.png",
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
  // Tier 1 (Slots 01-08) — Core Silhouette Icons
  makeSpec("spear-scout", "Spear Scout", 1),
  makeSpec("masked-blade", "Masked Blade", 1),
  makeSpec("hammer-king", "Hammer King", 1),
  makeSpec("meadow-helper", "Meadow Helper", 1),
  makeSpec("cape-mystic", "Cape Mystic", 1),
  makeSpec("blob-buddy", "Blob Buddy", 1),
  makeSpec("sky-sprite", "Sky Sprite", 1),
  makeSpec("meadow-hamster", "Meadow Hamster", 1),

  // Tier 2 (Slots 09-16) — Fan Favorites & All-Stars
  makeSpec("tech-exec", "Tech Exec", 2),
  makeSpec("jester-trickster", "Jester Trickster", 2),
  makeSpec("bandit-mouse", "Bandit Mouse", 2),
  makeSpec("silk-weaver", "Silk Weaver", 2),
  makeSpec("chef-fry", "Chef Fry", 2),
  makeSpec("cyclops-scout", "Cyclops Scout", 2),
  makeSpec("cap-shroom", "Cap Shroom", 2),
  makeSpec("boulder-buddy", "Boulder Buddy", 2),

  // Tier 3 (Slots 17-24) — Extended Dream Land Cast
  makeSpec("fighter-joe", "Fighter Joe", 3),
  makeSpec("star-hero", "Star Hero", 3),
  makeSpec("fox-sprite", "Fox Sprite", 3),
  makeSpec("night-owl", "Night Owl", 3),
  makeSpec("ocean-sunfish", "Ocean Sunfish", 3),
  makeSpec("canvas-painter", "Canvas Painter", 3),
  makeSpec("ruby-fairy", "Ruby Fairy", 3),
  makeSpec("frost-buddy", "Frost Buddy", 3),

  // Tier 4 (Slots 25-30) — Canonical Star Puff Color Variants
  makeSpec("puff-sun", "Sun Puff", 4, "sun"),
  makeSpec("puff-ocean", "Ocean Puff", 4, "ocean"),
  makeSpec("puff-mint", "Mint Puff", 4, "mint"),
  makeSpec("puff-grape", "Grape Puff", 4, "grape"),
  makeSpec("puff-ruby", "Ruby Puff", 4, "ruby"),
  makeSpec("puff-shadow", "Shadow Puff", 4, "shadow"),
]);

export const EXTENDED_OVERFLOW_CAST = Object.freeze([
  makeSpec("puff-snow", "Snow Puff", 5, "snow"),
  makeSpec("puff-orange", "Orange Puff", 5, "orange"),
  makeSpec("puff-chocolate", "Choco Puff", 5, "chocolate"),
  makeSpec("puff-chalk", "Chalk Puff", 5, "chalk"),
  makeSpec("puff-citrus", "Citrus Puff", 5, "citrus"),
  makeSpec("puff-sapphire", "Sapphire Puff", 5, "sapphire"),
  makeSpec("puff-ivory", "Ivory Puff", 5, "ivory"),
  makeSpec("puff-cherry", "Cherry Puff", 5, "cherry"),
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
  let nextSlot = 1;

  function assign(agentId) {
    const key = String(agentId);
    const existing = assignments.get(key);
    if (existing) return { ...existing };

    const slot = nextSlot++;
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
    nextSlot = 1;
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
    get,
    getCoordinator,
    reset,
    listCatalog,
  };
}
