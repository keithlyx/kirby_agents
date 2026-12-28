# Custom User Sprite Pack Specification

Dreamland Office bundles 100% clean-room original Dream Land-inspired pixel art (`public/assets/cast/`) under the MIT license. Individual users who want to customize characters locally can drop a sprite pack into:

- **Windows:** `%USERPROFILE%\.dreamland-office\packs\<pack-name>\`
- **macOS / Linux:** `~/.dreamland-office/packs/<pack-name>/`

Then start the server with:

```bash
node server/server.mjs --port 8793 --pack <pack-name>
```

## Pack Directory Layout

```text
<pack-name>/
├── pack.json
└── cast/
    ├── star-puff/
    │   ├── portrait.png    # 128x128 RGBA PNG (32x32 pixel art @ 4x)
    │   └── sheet.png       # 936x128 RGBA PNG (9 frames of 104x128)
    ├── spear-scout/
    │   ├── portrait.png
    │   └── sheet.png
    └── ... (any subset of cast IDs; missing IDs fall back to built-in art)
```

## `pack.json` Schema

```json
{
  "name": "My Local Pack",
  "version": "1.0.0",
  "frameWidth": 104,
  "frameHeight": 128,
  "frames": 9,
  "overrides": {
    "spear-scout": {
      "displayName": "Custom Scout",
      "portrait": "cast/spear-scout/portrait.png",
      "sheet": "cast/spear-scout/sheet.png"
    }
  }
}
```

## Frame Order Contract (`sheet.png`)

| Index | Pose Key | Used When |
|---|---|---|
| `0` | `idle_front` | Standing / default pose |
| `1` | `sit_work_a` | Typing / working animation frame A |
| `2` | `sit_work_b` | Typing / working animation frame B |
| `3` | `walk_side_a` | Walking step A (mirrored horizontally for left) |
| `4` | `walk_side_b` | Walking step B |
| `5` | `deliver_carry` | Carrying star-stamped deliverable to Coordinator |
| `6` | `celebrate_hop` | Joyful delivery hop at Coordinator desk |
| `7` | `rest_sleep` | Resting / ZZZ in meadow lounge |
| `8` | `fail_slump` | Failed or stalled alert state |

## Security & Validation Rules
- Pack paths are strictly resolved inside `<pack-name>/`; path traversal (`..`) is rejected.
- Only `.png` files are served from `/api/pack-asset/...`.
- Invalid or missing pack files gracefully fall back to built-in Dreamland Office sprites.
