# Custom User Sprite Pack Specification

Kirby Agents bundles 39 procedurally generated canonical Kirby sprites (`public/assets/cast/`) for **Waddle Dee Town Plaza**. You can also override any character portrait, pose sheet, or display name locally by dropping a sprite pack into:

- **Windows:** `%USERPROFILE%\.kirby-agents\packs\<pack-name>\`
- **macOS / Linux:** `~/.kirby-agents/packs/<pack-name>/`

Then start the server with:

```bash
node server/server.mjs --port 8793 --pack <pack-name>
```

## Pack Directory Layout

```text
<pack-name>/
├── pack.json
└── cast/
    ├── kirby/
    │   ├── portrait.png    # 128x128 RGBA PNG (32x32 pixel art @ 4x)
    │   └── sheet.png       # 936x128 RGBA PNG (9 frames of 104x128)
    ├── bandana-waddle-dee/
    │   ├── portrait.png
    │   └── sheet.png
    └── ... (any subset of canonical cast IDs; missing IDs fall back to built-in art)
```

## `pack.json` Schema

```json
{
  "name": "My Local Kirby Pack",
  "version": "1.0.0",
  "frameWidth": 104,
  "frameHeight": 128,
  "frames": 9,
  "overrides": {
    "kirby": {
      "displayName": "Star Rod Kirby",
      "portrait": "cast/kirby/portrait.png"
    },
    "bandana-waddle-dee": {
      "displayName": "Captain Bandana Dee",
      "portrait": "cast/bandana-waddle-dee/portrait.png",
      "sheet": "cast/bandana-waddle-dee/sheet.png"
    }
  }
}
```

## Frame Order Contract (`sheet.png`)

| Index | Pose Key | Used When |
|---|---|---|
| `0` | `idle_front` | Standing / default pose in Waddle Dee Town Plaza |
| `1` | `sit_work_a` | Crafting / working animation frame A at a Craft Stall or Star Meadow Pad |
| `2` | `sit_work_b` | Crafting / working animation frame B |
| `3` | `walk_side_a` | Walking step A along cobblestone trails (mirrored horizontally for left) |
| `4` | `walk_side_b` | Walking step B |
| `5` | `deliver_carry` | Carrying star-stamped deliverable to Kirby's Warp Star Pavilion |
| `6` | `celebrate_hop` | Joyful delivery hop at Kirby's Warp Star Pavilion |
| `7` | `rest_sleep` | Resting / ZZZ by Waddle Dee Café |
| `8` | `fail_slump` | Failed or stalled alert state |

## Security & Validation Rules
- Pack paths are strictly resolved inside `<pack-name>/`; path traversal (`..`) is rejected.
- Only `.png` files are served from `/api/pack-asset/...`.
- Invalid or missing pack files gracefully fall back to built-in Kirby Agents sprites.
