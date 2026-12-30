# HANDOFF
Updated: 2026-12-29 · Machine: darao · Agent: Claude Code (Opus 5.6)

## Current Status
Version 3 is complete and runs locally. It opens on the whole canyon with the bay drained, looking from offshore to Santa Cruz, Moss Landing and Monterey. The sea refills as the tour dives to stop 1. A Water toggle works at every stop and in Free Explore. It is committed on `main`. It has not been pushed or deployed.

## Last Completed
- Opening: drained bay in low west-northwest sun, shadows computed from the survey grid, a thin 0 m shoreline, a 0 to 3,200 m depth scale with the Grand Canyon marker, and place labels. Works at 1x and 2.5x, on desktop and phone.
- Water: draining and refilling moves the sea level through the canyon. Stop 0 defaults to drained and stops 1 to 9 to water on. A press of the toggle overrides that until pressed again. Links accept `&water=0` or `&water=1`.
- Drained stops 1 to 9: daylight, and the camera swings around the animal to look along the canyon walls.
- Data: added coarser GMRT surroundings so the view has no edges. The existing grids are byte-identical.
- Removed: v2's cutaway slice. It does not fit the new wide view.
- Fixed: a freeze of 0.5 to 1.4 s the first time each stop was opened. About 0.2 s remains on the first dive.
- Checks: `npm run build` passes. `node scripts/verify.mjs` passes 411 of 411 (see `verify-report.json`), with no console or page errors.
- Speed: about 165 fps in desktop and phone emulation, which is the refresh limit of this laptop's display (RTX 5060). No real phone was tested.
- Recorded four stills and two videos into `C:\Users\darao\`.

## Waiting on Dara
- Review the new opening and the refill dive in the videos.
- Try it on a real phone. Emulation says nothing about phone speed.
- Barry et al. (1996): the MBARI PDF link returned 404, so the card links to the DOI. Say if you have a working link.
- Decide whether to publish.

## Next Exact Step
Run `npm run dev -- --host`, open `http://<this laptop's address>:5173/?tour=1&stop=0` on a phone, press Next to watch the refill, toggle Water at stop 7, and note any stutter or framing problems.
