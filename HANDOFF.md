# HANDOFF
Updated: 2026-12-30 · Machine: darao · Agent: Claude Code (Opus 5.6), v5 lane 4 (cinema)

## Current Status
Branch `v5/cinema` holds lane 4 of the four-lane v5 upgrade: the dive, the flights between stops, the depth scale and the ROV readout. It starts from the finished v4 (`054f360`). It is committed but not merged, pushed or deployed. The other three lanes work on their own branches.

## Last Completed
- **Surface dive:** the foam overlay that whited out the screen is gone. A waterline now sweeps across the lens, the camera looks up at Snell's window, then turns to the wall. Shallow water is clearer and deeper blue, with firmer sunbeams. The trip back up works the same way, and the sea now waits for the camera to leave the water before it drains.
- **Flights (`src/camera-paths.ts`):** every flight between underwater stops follows the canyon axis below the rim, looks ahead down the canyon and banks into turns. Longer legs take longer. `cruise` in `src/stops.ts` sets the flying height for stops 8 and 9.
- **Depth scale:** dark backing and brighter text on the opening view. The depth gauge gets a denser panel while drained.
- **ROV readout (in `src/scalebar.ts`, with its own styles):** heading, pitch, height off the bottom, corner ticks, and an attitude mark in flight. On phones it shows only in flight and in Free Explore, so it never covers an animal.
- **Lens:** softer, cooler vignette in `src/post.ts`.

Checks: `npm run build` passes. All five verify groups pass: stops 291/291, drained 55/55, functions 60/60, photos 95/95, timing 5/5, with no console or page errors. They were run two pages at a time, because other lanes were using the same machine and the default load caused wait timeouts. After the last small change (readout layout), stops, functions and frame rate were run again; drained and photos were not. 38 flights and reversals were stepped at 60 fps, at 1x and 2.5x: the camera never went below ground and landed within 0.1 m of its mark. Desktop speed at stops 2 and 9 is 165 fps, the same as v4.

Known limits:
- Pressing Next in mid-flight restarts the camera from a standstill, as in v4.
- `verify-report.json` is still the v4 report. Run the full suite again after the lanes are merged.

## Waiting on Dara
- Watch the dive and a few flights, and say if the pace feels right.
- From v4: try it on a real phone, and decide whether to publish.

## Next Exact Step
Merge `v5/cinema` into the integration branch with the other three lanes, keep one combined `HANDOFF.md`, then run `npm run build` and `node scripts/verify.mjs` with nothing else using the GPU.
