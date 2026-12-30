# HANDOFF
Updated: 2026-12-29 · Machine: darao · Agent: Claude Code (Opus 5.6)

## Current Status
Version 2, the realism and depth overhaul, is complete and runs locally. It opens on a true-scale slice through the bay with a depth scale and a Grand Canyon marker. Ten stops follow, lit like ROV footage, with animals close to life size. It is committed on `main`. It has not been pushed or deployed.

## Last Completed
- Terrain: merged NOAA 1/9 arc-second data (63% of the area, and nearly all of the stop tiles at 9.8 m) with GMRT v4.5.1. Bay mesh and stop tiles are 512 x 512 on desktop and 256 x 256 on phones, with procedural rock detail near each stop.
- Depth: opening cutaway, upward views along the walls, canyon profile inset, 1x / 2.5x scale switch, optional contours, and clearer water while flying between stops.
- Light and animals: rebuilt water optics, twin headlights with visible beams, marine snow, and all animal models.
- Fixed: on phones the canyon inset covered the scale and contour menu.
- Checks: `npm run build` passes. `node scripts/verify.mjs` passes 298 of 298 (see `verify-report.json`) with no console or page errors. The data script passes its 7 checks and gives identical files on a rerun.
- Speed: about 160 fps in both desktop and phone emulation on this laptop's RTX 5060. No real phone was tested.
- Recorded three stills and two 50.1 s videos into `C:\Users\darao\` and looked at frames from each.

## Waiting on Dara
- Watch the new videos and judge the realism, especially the barreleye, vampire squid and whale skeleton, which are the most stylized models.
- Try it on a real phone.
- Two facts differ from the brief: GMRT "max" returned 1695 x 1329 cells (not 1694 x 1658), and the traced canyon axis is 110 km long.
- Barry et al. (1996): the MBARI PDF link returned 404, so the card links to the DOI. Say if you have a working link.
- Decide whether to publish.

## Next Exact Step
Run `npm run dev -- --host`, open `http://<this laptop's address>:5173/?tour=1&stop=0` on a phone, step through all ten stops, and note any that stutter or need new framing.
