# Kirby Agents — Canonical 39-Sprite Cast Roster & Research

> **Target Capacity:** **30 distinct worker permutations** (+ **Kirby** at Kirby's Warp Star Pavilion = **31 core sprites**), prioritizing **24 canonical Kirby characters first**, then **6 primary Kirby color variants** (slots 25–30), plus **8 extended Spray Paint Kirby overflow palettes** (slots 31–38+) for mega-swarms (**39 total sprites**).
> **Repository Visibility:** `keithlyx/kirby_agents` is maintained as a **private repository**, so all bundled procedural sprites use canonical Kirby character names and slugs directly.

---

## 1. Roster Research & Procedural Art Pipeline Summary

### A. Canonical Roster Sources
Combining modern and classic Kirby rosters provides well over 24 instantly recognizable, silhouette-distinct characters before introducing a single color variant:
- ***Kirby Air Riders* (Switch 2, Nov 2025):** Kirby, Bandana Waddle Dee, Waddle Dee, King Dedede, Meta Knight, Magolor, Gooey, Susie, Daroach, Marx, Taranza, Chef Kawasaki, Waddle Doo, Cappy, Rocky, Rick, Knuckle Joe, Starman, Scarfy, Lololo & Lalala, and Noir Dedede.
- ***Kirby Star Allies* Dream Friends + *Forgotten Land* + Classics:** Elfilin (*Forgotten Land*), Animal Friends (**Rick, Kine, Coo**), **Adeleine & Ribbon**, and **Chilly**.
- **Canonical Kirby Color Variants (*Return to Dream Land Deluxe*, *Dream Course*, *Amazing Mirror*, *Squeak Squad*):**
  - Modern 4-player standard: **Pink Kirby** (Coordinator), **Keeby / Yellow Kirby**, **Ocean Blue Kirby**, **Emerald Mint Kirby**, plus **Grape Lavender Kirby**, **Cherry Red Kirby**, and **Shadow Kirby**.
  - *Amazing Mirror* & *Squeak Squad* Spray Paint Kirbys (Extended Overflow): **Snow Kirby**, **Orange Kirby**, **Chocolate Kirby**, **Chalk Kirby**, **Citrus Kirby**, **Sapphire Kirby**, **Ivory Kirby**, and **Cherry-Mint Kirby**.

### B. Why Procedural Pixel Art (`tools/`)
- Generates all **39 sprites** (Kirby Coordinator + 24 distinct Kirby characters + 6 primary Kirby color variants + 8 extended Spray Paint Kirby overflows) at one crisp uniform scale (`26×32` logical grid × `4×` NEAREST + `1px` `autoline()`), with identical 9-pose Waddle Dee Town action sheets and `32×32` (`128×128` @ 4×) portraits.
- Covers modern characters like **Elfilin**, **Susie**, **Magolor**, and **Taranza** in the exact same pixel-art style as classic Dream Land icons.
- Optional local overrides remain supported via `~/.kirby-agents/packs/<pack-name>/` (see [SPRITE_PACK_SPEC.md](SPRITE_PACK_SPEC.md)).

---

## 2. Full 39-Sprite Canonical Roster (Characters First → Kirby Color Variants)

> **Coordinator (Slot 00 — Kirby's Warp Star Pavilion):**
> - **Slug:** `kirby` | **Display Name:** `Kirby` — Classic rose-pink Kirby (`#FF9EC4`), crimson shoes (`#D93B6E`), warm oval blush, welcoming completed star scrolls at **Kirby's Warp Star Pavilion**.

### Tier 1 — Core Kirby Icons (Slots 01–08)
*Seen in almost every 1–8 agent session around Craft Stalls 1–8; maximum shape and color separation.*

| Slot | Slug | Display Name | Silhouette & Color Signature |
|---|---|---|---|
| **01** | `bandana-waddle-dee` | **Bandana Waddle Dee** | Warm peach sphere (`#F5A462`), cobalt bandana (`#2D6CDF`) with trailing tails, wooden spear |
| **02** | `meta-knight` | **Meta Knight** | Deep navy body (`#28306E`), silver T-slit visor mask (`#E5ECF6`), glowing yellow eyes, violet cape |
| **03** | `king-dedede` | **King Dedede** | Tall regal blue penguin (`#3D7BE0`), crimson robe with white fur trim & gold pattern, red pom-pom crown |
| **04** | `waddle-dee` | **Waddle Dee** | Classic apricot helper (`#F2995E`), cream face mask, bright wide eyes, sunny yellow-orange shoes |
| **05** | `magolor` | **Magolor** | Floating royal-blue wizard hood (`#2E57B8`) with twin ear tips, gold trim, yellow-red striped scarf |
| **06** | `gooey` | **Gooey** | Cobalt-blue bouncy droplet (`#2D67D6`), goofy uneven eyes, playful pink tongue |
| **07** | `elfilin` | **Elfilin** | Floating pastel-teal creature (`#5FD3C8`), oversized notched right ear, pink inner ears, fluffy tail |
| **08** | `rick` | **Rick** | Plump golden-tan hamster (`#E09C48`), cream belly, round tiny ears, rosy cheeks |

### Tier 2 — Fan Favorites & *Air Riders* / *Dream Friends* All-Stars (Slots 09–16)
*Fills out 9–16 agent swarms across Star Meadow Pads with unmistakable hats, headgear, and silhouettes.*

| Slot | Slug | Display Name | Silhouette & Color Signature |
|---|---|---|---|
| **09** | `susie` | **Susie** | Pastel lavender bob hair (`#D59AF2`), cyan side-visor, sleek white futuristic coat with pink accents |
| **10** | `marx` | **Marx** | Split purple/crimson twin-tailed jester hat (`#8E44AD` / `#E74C3C`) with gold bells, red bow tie |
| **11** | `daroach` | **Daroach** | Tall crimson wide-brimmed fedora (`#C9303E`) with yellow star band, silver monocle, flowing red cape |
| **12** | `taranza` | **Taranza** | Floating teal-and-gold horned sprite (`#3AA69B`), shaggy white hair tuft, leafy crown, floating mittens |
| **13** | `chef-kawasaki` | **Chef Kawasaki** | Tall pleated white chef toque (`#FFFDF7`), warm orange-apricot body, crisp white apron & spatula |
| **14** | `waddle-doo` | **Waddle Doo** | Coral-orange round helper (`#F26D3D`), single oversized expressive eye, dual top hair sprouts |
| **15** | `cappy` | **Cappy** | Wide dome mushroom cap (cream `#FFF4DC` + coral spots `#E8635A`) overhanging peeking eyes |
| **16** | `rocky` | **Rocky** | Chunky faceted slate-gray stone body (`#7D8894`), mossy green headband, determined eyes |

### Tier 3 — Extended Dream Land Cast (Slots 17–24)
*Covers heavy 17–24 agent swarms with zero recolors yet—pulling from Air Riders, Animal Friends, and classic helpers.*

| Slot | Slug | Display Name | Silhouette & Color Signature |
|---|---|---|---|
| **17** | `knuckle-joe` | **Knuckle Joe** | Spiky pale-gold hair (`#F7DC6F`), crimson martial-arts headband, pale peach face, royal-blue vest |
| **18** | `starman` | **Starman** | Large golden five-pointed star mask (`#FFD54F`) with visor slit, bright scarlet superhero cape |
| **19** | `scarfy` | **Scarfy** | Floating burnt-orange cat-fox (`#EB8242`), pointed triangle ears, cream muzzle, tiny tucked paws |
| **20** | `coo` | **Coo** | Feathered plum-lavender owl (`#7F62B5`), cream chest feathers, expressive brows, golden beak |
| **21** | `kine` | **Kine** | Round sky-blue fish (`#58B8F0`), tall dorsal fin, big wide eyes, coral-pink lips, floating water bubble |
| **22** | `adeleine` | **Adeleine** | Forest-green angled beret (`#388E56`), brunette bob, emerald artist smock & tiny paintbrush |
| **23** | `ribbon` | **Ribbon** | Oversized crimson bow (`#E53955`), berry-pink hair, translucent white fairy wings |
| **24** | `chilly` | **Chilly** | Two-tier snow-white body (`#F2F8FF`), red ribbed winter bucket hat, bright orange carrot nose |

### Tier 4 — Primary Kirby Color Variants (Slots 25–30)
*Completes the **30-permutation guarantee** using iconic multiplayer & Spray Paint Kirby palettes over the Kirby base rig, each with a distinct star-pin accent and mandatory agent name label.*

| Slot | Slug | Display Name | `paletteId` | Body Hex | Shoe Hex | Accent / Badge |
|---|---|---|---|---|---|---|
| **25** | `kirby-keeby` | **Keeby (Yellow Kirby)** | `keeby` | `#FFE055` | `#E67E22` | Warm gold star pin |
| **26** | `kirby-ocean` | **Ocean Blue Kirby** | `ocean` | `#5AC8FA` | `#1F6FD6` | Aqua wave pin |
| **27** | `kirby-emerald` | **Emerald Mint Kirby** | `emerald` | `#6CE0A8` | `#F39C12` | Mint leaf pin |
| **28** | `kirby-grape` | **Grape Lavender Kirby** | `grape` | `#C78BFF` | `#7D3C98` | Plum moon pin |
| **29** | `kirby-cherry` | **Cherry Red Kirby** | `cherry` | `#FF5E6C` | `#B8293D` | Ruby heart pin |
| **30** | `kirby-shadow` | **Shadow Kirby** | `shadow` | `#4A5266` | `#232733` | Glowing cyan eyes + silver star |

### Extended Overflow — Amazing Mirror / Squeak Squad Spray Paint Kirbys (Slots 31–38+)
If a session spawns **31+ agents**, the allocator cycles through 8 additional Spray Paint Kirby palettes with explicit numeric slot badges (`#31`, `#32`, …):

| Slot | Slug | Display Name | `paletteId` |
|---|---|---|---|
| **31** | `kirby-snow` | **Snow Kirby** | `snow` |
| **32** | `kirby-orange` | **Orange Kirby** | `orange` |
| **33** | `kirby-chocolate` | **Chocolate Kirby** | `chocolate` |
| **34** | `kirby-chalk` | **Chalk Kirby** | `chalk` |
| **35** | `kirby-citrus` | **Citrus Kirby** | `citrus` |
| **36** | `kirby-sapphire` | **Sapphire Kirby** | `sapphire` |
| **37** | `kirby-ivory` | **Ivory Kirby** | `ivory` |
| **38** | `kirby-berry` | **Cherry-Mint Kirby** | `berry` |

---

## 3. Sprite Sheet & Animation Contract

Every one of the **39 sprites** (Kirby Coordinator + Slots 01–30 + Slots 31–38 overflow) exports:
1. **Portrait:** `public/assets/cast/<id>/portrait.png` — `32×32` logical (`128×128` at 4× NEAREST) crisp head-and-shoulders crop for `#agent-roster` and `#drawer`.
2. **Pose Strip:** `public/assets/cast/<id>/sheet.png` — horizontal strip of **9 uniform frames** (`26×32` logical → `104×128` per frame, total `936×128` PNG with native alpha):
   - Frame `0`: `idle_front`
   - Frame `1`: `sit_work_a` (crafting / working frame A at a Craft Stall or Star Meadow Pad)
   - Frame `2`: `sit_work_b` (crafting / working frame B)
   - Frame `3`: `walk_side_a` (step forward; mirrored horizontally for left/right)
   - Frame `4`: `walk_side_b` (step back)
   - Frame `5`: `deliver_carry` (carrying star-stamped scroll to Kirby's Warp Star Pavilion)
   - Frame `6`: `celebrate_hop` (arms raised, joyful hop on delivery completion)
   - Frame `7`: `rest_sleep` (closed happy eyes for Waddle Dee Café ZZZ rest state)
   - Frame `8`: `fail_slump` (dizzy/sweatdrop pose for failed or stalled alert)

### Automated Visual QA (`tools/verify_sprites.py`)
- Verifies all 39 portraits and 9-frame strips exist, have exact pixel dimensions, clean RGBA transparency, and bottom-aligned foot anchors (`y = 30`).
- Computes perceptual hash distance across Slots `01–24` portraits to guarantee **24 unique, non-colliding silhouettes** and across Slots `25–30` to guarantee distinct color separation.
