# HANDOFF
Updated: 2026-12-30 · Machine: darao · Agent: Claude Code (Opus 5.6)

## Current Status
Version 4 is complete and runs locally. It merges five specialist lanes into `main`. The app still opens at Stop 0 with the bay drained, showing the whole canyon from Santa Cruz, Moss Landing and Monterey down to the deep floor. It has not been pushed or deployed.

## Last Completed
What each lane added:
- **Terrain:** inferred land cover, a clear 0 m shoreline, layered canyon walls, no seams between detail tiles.
- **Fauna:** all 12 creature scenes reworked, plus 11 real photos with credit and license (`src/media.ts`).
- **Optics:** lower sun and stronger relief in the drained bay, a real Snell's window, a moving waterline during the refill, ROV lamp cones.
- **Story:** clearer depth scale, readable profile and map, card copy checked against its sources.
- **Mobile:** three-height bottom sheet, landscape and tablet layouts, no blur on touch devices.

Joined up at integration:
- Photos show inside the expanded cards. The About panel explains them, and says rock layers and land cover are illustrative.
- Names no longer overlap each other or slide under the phone sheet. Carmel Canyon now shows at 1280 px. "Deep fan" reads "To the deep fan".
- Dark animals get a soft daylight fill when the water is drained, so they are no longer black silhouettes.
- The dragonfish (stop 8) and most of the whale skull (stop 9) are clear of the panels at 1280 px.
- Tablets use the lighter graphics tier. Rendering pauses while About is open.

Checks: `npm run build` passes. `node scripts/verify.mjs` passes 506 of 506 on desktop and phone sizes, with no console or page errors (`verify-report.json`). A new `photos` group covers photo loading, credits, and the Water, scale and contour toggles at every stop. Speed is about 165 fps, which is this laptop's display limit.

Videos and stills are in `C:\Users\darao\monterey-integrate\`.

Known limits:
- No real phone or tablet was tested. Touch, speed and notch spacing are emulated only.
- Land cover and rock layers are plausible, not mapped.
- No free photo was found for the vampire squid or the giant phantom jelly.
- The phantom jelly is the weakest model. The dragonfish is hard to spot when drained.
- On short phones (360 x 640) the opening is cramped.

## Waiting on Dara
- Review the videos and stills.
- Try it on a real phone.
- Barry et al. (1996): the card links to the DOI because the MBARI PDF could not be opened. Say if you have a working link.
- Decide whether to publish.

## Next Exact Step
Run `npm run dev -- --host`, open `http://<this laptop's address>:5173/?tour=1&stop=0` on a phone, press Next to watch the refill, open the card at stop 9 to see the photos, toggle Water at stop 7, and note any stutter or framing problems.
