# Plaza Canvas (Waddle Dee Town / Green Greens)

## What Exists
- `1280×720` logical Canvas 2D stage (`#office-canvas`) with Kirby at Kirby's Warp Star Pavilion, 8 Craft Stalls, 22 Star Meadow Pads, and 16 Waddle Dee Café rest spots.
- 39 canonical Kirby sprites (`00` Coordinator + `01–24` distinct characters + `25–30` Kirby color variants + `31–38` Spray Paint overflow).
- Standby promotion: when a Craft Stall holder completes and walks to Waddle Dee Café, the earliest working Star Meadow Pad agent moves into the open stall.

## How a User Reaches It
- Open `http://127.0.0.1:8793/` (live) or `http://127.0.0.1:8792/` (demo).
- Click any sprite on the canvas to open its `#drawer`.

## How to Drive It
```bash
node scripts/verify-cli.mjs doctor --agents 30 --viewport 1440x930
node scripts/verify-cli.mjs invariants --agents 30 --viewports 1440x930,460x900,380x900
node scripts/verify-cli.mjs screenshot --agents 30 --viewport 1440x930 --out tests/e2e/artifacts/proof-plaza.png
```

## What Usually Lies
- **Zero console errors != no sprite overlap:** always assert `invariants.ok === true` (checks unique `deskIdx`, `padIdx`, `restSpotIdx`, and disjoint workstation vs. restSpot ownership).
- **Canvas looks drawn before sprites load:** fallback primitives render immediately; verify `naturalWidth > 0` on portraits and wait ~300ms for animation frames before capturing proof PNGs.
- **Late `completed` after `failed`:** verify `Worker.onCompleted()` never pulls a failed worker out of slumped/failed states.
