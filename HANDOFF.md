# HANDOFF
Updated: 2026-12-30 · Machine: darao · Agent: Claude Code (Opus 5.6), v5 lane 2 (fauna)

## Current Status
Branch `v5/fauna` holds lane 2 of the four-lane v5 upgrade: moving sea life. It is ready to merge into `main` with the terrain, nav and cinema lanes. Nothing has been pushed or deployed. Version 4 is the base (`054f360`).

## Last Completed
- All 12 animal scenes now move continuously. The motion stops completely under reduced motion.
- The giant phantom jelly is rebuilt: rounded translucent bell, visible stomach, four long ribbon arms.
- New `src/ambient-life.ts`: krill, lanternfish and tiny jellies drift through the lamp beams. They part around the line of sight to the featured animal. 116 animals on desktop, 50 on phones and tablets.
- `window.__montereyFauna.signatures()` returns hashes of the current stop's transforms and vertices. Compare two calls to test for motion or stillness.
- Small hook in `src/main.ts`: create and update the ambient life, and expose the helper.

Checks: `npm run build` passes. All five `verify.mjs` groups pass. The `functions` and `photos` groups first hit timeouts while other lanes were using the same GPU, then passed when run one page at a time per mode. Lowest measured speed was 101 fps on desktop and 128 fps in phone emulation, on a busy machine. `verify-report.json` was not regenerated and still describes v4.

Known limits:
- No real phone was tested.
- The comb jelly's rainbow is brighter but stays out of the bloom layer, because comb rows split light and do not make it.
- The dragonfish and anglerfish swim full laps, so they face away from the camera for part of each lap.

## Waiting on Dara
- Review the motion, mainly stops 4, 8 and 9.
- Carried over from v4: try it on a real phone, find a working Barry et al. (1996) link if you have one, and decide whether to publish.

## Next Exact Step
Merge `v5/fauna` into the v5 integration branch. Expect small conflicts in `src/main.ts` and `HANDOFF.md`. Then run `npm run build` and `node scripts/verify.mjs` with nothing else using the GPU, and add a motion check to `scripts/verify.mjs` that uses `window.__montereyFauna`.
