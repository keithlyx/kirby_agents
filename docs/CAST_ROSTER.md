# Dreamland Office — Sprite Research & 30-Permutation Cast Specification

> **Target Capacity:** **30 distinct worker permutations** (+ 1 Star Coordinator = **31 unique sprites**), prioritizing **24 distinct character silhouettes first**, then **6 iconic color variants** (slots 25–30), with an **8-color extended Spray Paint overflow** (slots 31–38+) for mega-swarms.

---

## 1. Online Sprite Sourcing & Lore Research Summary

### A. Why We Researched Official Rosters First
Combining the major modern and classic Kirby rosters provides well over 24 instantly recognizable, silhouette-distinct characters before needing a single recolor:
- ***Kirby Air Riders* (Switch 2, Nov 2025):** 21 playable characters — Kirby, Bandana Waddle Dee, Waddle Dee, King Dedede, Meta Knight, Magolor, Gooey, Susie, Daroach, Marx, Taranza, Chef Kawasaki, Waddle Doo, Cappy, Rocky, Rick, Knuckle Joe, Starman, Scarfy, Lololo & Lalala, and Noir Dedede.
- ***Kirby Star Allies* Dream Friends + *Forgotten Land* + Classics:** Elfilin (*Forgotten Land*), Animal Friends (**Rick, Kine, Coo**), **Adeleine & Ribbon**, **Three Mage-Sisters** (Francisca, Flamberge, Zan Partizanne), **Chilly**, **Sir Kibble**, **Poppy Bros. Jr.**, **Dark Meta Knight / Galacta Knight**.
- **Canonical Kirby Color Variants (*Return to Dream Land Deluxe*, *Dream Course*, *Amazing Mirror*, *Squeak Squad*):**
  - Modern 4-player standard: **Pink** (P1), **Yellow / Keeby** (P2), **Ocean Blue** (P3), **Emerald Green** (P4).
  - Classic *Amazing Mirror* (14 Spray Paints) & *Squeak Squad* (19 Spray Paints): **Pink, Yellow, Red, Green, Snow, Carbon/Shadow, Ocean, Sapphire, Grape/Lavender, Emerald, Orange, Chocolate, Cherry, Chalk, Ivory, Citrus, White**.

### B. Sprite Sourcing Trade-Offs (Ripped Sheets vs. Procedural Pipeline)

| Approach | Findings from Online Research | Verdict |
|---|---|---|
| **Ripped Game Sprites** (*The Spriters Resource*: GBA *Amazing Mirror*, DS *Super Star Ultra*, *Mass Attack*) | Native frames are `16×16` to `32×32`, **but** (1) copyrighted by Nintendo/HAL Laboratory (DMCA risk on public GitHub/marketplace), (2) modern characters (Elfilin, Susie, Magolor, Taranza, *Air Riders* cast) have no matching GBA/DS pixel sheets, and (3) no office poses exist (typing at desk, carrying documents, slumped on error, sleeping on lounge cushion). | **Do NOT bundle** in public repo. Support via optional local **User Sprite Pack Loader** (`~/.dreamland-office/packs/`) for personal use only. |
| **Clean-Room Procedural Pixel Art Pipeline** (`tools/` in Python PIL, matching Pixel Office's proven workflow) | Generates all **31 sprites** (Coordinator + 24 distinct characters + 6 color variants + 8 extended overflow palettes) at one crisp uniform scale (`26×32` logical grid × `4×` NEAREST + `1px` `autoline()`), with identical 9-pose office sheets and `32×32` portraits. Palette-LUT swapping makes slots 25–38 nearly zero-effort and pixel-consistent. | **Recommended Core Pipeline** — 100% MIT-safe, visually cohesive, reproducible via `npm run art:build`, and CI-verified. |

---

## 2. Full 30-Permutation Roster (Characters First → Color Variants)

> **Coordinator (Slot 00 — Delivery Boss):**
> - **Reference:** Kirby → **Original Cast ID:** `star-puff` (*Star Puff*) — Classic rose-pink round mascot (`#FF9EC4`), crimson-pink shoes (`#D93B6E`), warm oval blush, golden star badge at coordinator desk.

### Tier 1 — Core Silhouette Icons (Slots 01–08)
*Seen in almost every 1–8 agent session; maximum shape and color separation.*

| Slot | Lore Inspiration | Original Cast ID | Silhouette & Color Signature |
|---|---|---|---|
| **01** | Bandana Waddle Dee | `spear-scout` | Warm peach sphere (`#F5A462`), cobalt bandana (`#2D6CDF`) with trailing tails, mini wooden spear |
| **02** | Meta Knight | `masked-blade` | Deep navy body (`#28306E`), silver T-slit visor mask (`#E5ECF6`), glowing yellow eyes, violet cape |
| **03** | King Dedede | `hammer-king` | Tall regal blue penguin (`#3D7BE0`), crimson coat with white fur trim & gold pattern, red pom-pom crown |
| **04** | Waddle Dee | `meadow-helper` | Classic apricot helper (`#F2995E`), cream face mask, bright wide eyes, sunny yellow-orange shoes |
| **05** | Magolor | `cape-mystic` | Floating royal-blue wizard hood (`#2E57B8`) with twin ear tips, gold trim, yellow-red striped scarf |
| **06** | Gooey | `blob-buddy` | Cobalt-blue bouncy droplet (`#2D67D6`), goofy uneven eyes, playful pink tongue |
| **07** | Elfilin | `sky-sprite` | Floating pastel-teal creature (`#5FD3C8`), oversized notched right ear, pink inner ears, fluffy tail |
| **08** | Rick | `meadow-hamster` | Plump golden-tan hamster (`#E09C48`), cream belly, round tiny ears, rosy cheeks |

### Tier 2 — Fan Favorites & *Air Riders* / *Dream Friends* All-Stars (Slots 09–16)
*Fills out standard 9–16 agent swarms with unmistakable hats, headgear, and body profiles.*

| Slot | Lore Inspiration | Original Cast ID | Silhouette & Color Signature |
|---|---|---|---|
| **09** | Susie | `tech-exec` | Pastel lavender bob hair (`#D59AF2`), cyan side-visor, sleek white futuristic coat with pink accents |
| **10** | Marx | `jester-trickster` | Split purple/crimson twin-tailed jester hat (`#8E44AD` / `#E74C3C`) with gold bells, red bow tie |
| **11** | Daroach | `bandit-mouse` | Tall crimson wide-brimmed fedora (`#C9303E`) with yellow star band, silver monocle, flowing red cape |
| **12** | Taranza | `silk-weaver` | Floating teal-and-gold horned sprite (`#3AA69B`), shaggy white hair tuft, leafy crown, floating mittens |
| **13** | Chef Kawasaki | `chef-fry` | Tall pleated white chef toque (`#FFFDF7`), warm orange-apricot body, crisp white apron & spatula |
| **14** | Waddle Doo | `cyclops-scout` | Coral-orange round helper (`#F26D3D`), single oversized expressive eye, dual top hair sprouts |
| **15** | Cappy | `cap-shroom` | Wide dome mushroom cap (cream `#FFF4DC` + coral spots `#E8635A`) overhanging peeking eyes |
| **16** | Rocky | `boulder-buddy` | Chunky faceted slate-gray stone body (`#7D8894`), mossy green headband, determined eyes |

### Tier 3 — Extended Dream Land Cast (Slots 17–24)
*Covers heavy 17–24 agent swarms with zero recolors yet—pulling from Air Riders, Animal Friends, and classic helpers.*

| Slot | Lore Inspiration | Original Cast ID | Silhouette & Color Signature |
|---|---|---|---|
| **17** | Knuckle Joe | `fighter-joe` | Spiky pale-gold hair (`#F7DC6F`), crimson martial-arts headband, pale peach face, royal-blue vest |
| **18** | Starman | `star-hero` | Large golden five-pointed star mask (`#FFD54F`) with visor slit, bright scarlet superhero cape |
| **19** | Scarfy | `fox-sprite` | Floating burnt-orange cat-fox (`#EB8242`), pointed triangle ears, cream muzzle, tiny tucked paws |
| **20** | Coo | `night-owl` | Feathered plum-lavender owl (`#7F62B5`), cream chest feathers, expressive brows, golden beak |
| **21** | Kine | `ocean-sunfish` | Round sky-blue fish (`#58B8F0`), tall dorsal fin, big wide eyes, coral-pink lips, floating water bubble |
| **22** | Adeleine | `canvas-painter` | Forest-green angled beret (`#388E56`), brunette bob, emerald artist smock & tiny paintbrush |
| **23** | Ribbon | `ruby-fairy` | Oversized crimson bow (`#E53955`), berry-pink hair, translucent white fairy wings |
| **24** | Chilly | `frost-buddy` | Two-tier snow-white body (`#F2F8FF`), red ribbed winter bucket hat, bright orange carrot nose |

### Tier 4 — Canonical Kirby Color Variants (Slots 25–30)
*Completes the **30-permutation guarantee** using iconic multiplayer & Spray Paint palettes over the Star Puff base rig, each with a distinct star-pin accent and mandatory agent name label.*

| Slot | Lore Color Reference | Original Cast ID | Body Hex | Shoe Hex | Accent / Badge |
|---|---|---|---|---|---|
| **25** | Yellow / Keeby (P2) | `puff-sun` | `#FFE055` | `#E67E22` | Warm gold star pin |
| **26** | Ocean / Sky Blue (P3) | `puff-ocean` | `#5AC8FA` | `#1F6FD6` | Aqua wave pin |
| **27** | Emerald / Mint (P4) | `puff-mint` | `#6CE0A8` | `#F39C12` | Mint leaf pin |
| **28** | Grape / Lavender | `puff-grape` | `#C78BFF` | `#7D3C98` | Plum moon pin |
| **29** | Red / Cherry | `puff-ruby` | `#FF5E6C` | `#B8293D` | Ruby heart pin |
| **30** | Shadow / Carbon | `puff-shadow` | `#4A5266` | `#232733` | Glowing cyan eyes + silver star |

### Bonus Overflow — Extended Spray Paint Cycle (Slots 31–38+)
If a session ever spawns **31+ agents**, the palette engine automatically cycles through 8 additional *Amazing Mirror / Squeak Squad* Spray Paint schemes (**Snow**, **Orange**, **Chocolate**, **Chalk**, **Citrus**, **Sapphire**, **Ivory**, **Cherry-Mint**) with explicit numeric slot pills (`#31`, `#32`, …) so identity stays clear at arbitrary scale.

---

## 3. Sprite Sheet & Animation Contract

Every one of the **31 core sprites** (Coordinator + Slots 01–30) + extended overflow palettes exports:
1. **Portrait:** `public/assets/cast/<id>/portrait.png` — `32×32` logical (`128×128` at 4× NEAREST) crisp head-and-shoulders crop for `#agent-roster` and `#drawer`.
2. **Pose Strip:** `public/assets/cast/<id>/sheet.png` — horizontal strip of **9 uniform frames** (`26×32` logical → `104×128` per frame, total `936×128` PNG with native alpha):
   - Frame `0`: `idle_front`
   - Frame `1`: `sit_work_a` (hands up / typing frame A)
   - Frame `2`: `sit_work_b` (hands down / typing frame B)
   - Frame `3`: `walk_side_a` (step forward; mirrored horizontally for left/right)
   - Frame `4`: `walk_side_b` (step back)
   - Frame `5`: `deliver_carry` (holding star-stamped document scroll)
   - Frame `6`: `celebrate_hop` (arms raised, joyful hop on delivery completion)
   - Frame `7`: `rest_sleep` (closed happy eyes for lounge ZZZ state)
   - Frame `8`: `fail_slump` (dizzy/sweatdrop pose for failed or stalled alert)

### Automated Visual QA (`tools/verify_sprites.py`)
- Verifies all 31+ portraits and 9-frame strips exist, have exact pixel dimensions, clean RGBA transparency, and bottom-aligned foot anchors (`y = 30`).
- Computes perceptual hash distance across Slots `01–24` portraits to guarantee **24 unique, non-colliding silhouettes** and across Slots `25–30` to guarantee distinct color separation.
