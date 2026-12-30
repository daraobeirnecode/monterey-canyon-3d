# HANDOFF
Updated: 2026-12-30 · Machine: darao · Agent: Claude Code (Opus 5.6), v5 integrator

## Current Status
Version 5 is complete on local `main`. The four v5 lanes (`v5/terrain`, `v5/fauna`, `v5/nav`, `v5/cinema`) are merged and work together. Nothing has been pushed or deployed.

## Last Completed
What each lane added:
- **Terrain:** fine gullies, cracked rock, scree and sand ripples, darker steep walls, a crisper coast, and a lighter version for phones.
- **Fauna:** all 12 animal scenes move, the giant phantom jelly is rebuilt, and krill, lanternfish and small jellies drift past. All of it stops under reduced motion.
- **Navigation:** clickable profile and map, Free Explore bar, WASD movement, a camera that stays above the seafloor, and a shorter phone card.
- **Cinema:** clear dive through the surface, curved flights along the canyon, a readable depth scale, and an ROV readout.

Joined up at integration:
- Tour flights use the cinema paths and keep the nav lane's seafloor limit. Free Explore uses the nav camera.
- Going from the Canyon Overview to any stop now uses the same dive as the opening.
- In Free Explore the ROV readout sits above the button bar, where it no longer runs out of room.
- The depth scale hides when it is off screen or behind a panel. It used to log errors there.
- Hidden place names no longer stay on screen in the phone overview.
- The terrain lane's note about generated detail is in the About panel.
- `scripts/record.mjs` allows for the longer flights to stops 8 and 9.

Checks: `npm run build` passes. `npm run verify` passes 618 of 618 with no console or page errors. A new `v5` group covers moving and still sea life, profile and map clicks, camera height above the seafloor, and overlapping interface parts. The phone orbit check now measures the camera's turn. Before that it watched the animal at the centre of the orbit, which hardly moves. Measured speed is about 165 fps, this laptop's display limit.

`verify-report.json` in Git is still the version 4 report, because the v5 brief said not to commit it.

Known limits:
- No real phone was tested. Touch and speed are emulated only.
- Pressing Next in mid-flight restarts the camera from a standstill.
- On phones the profile dots near the canyon head are close together, so their tap areas are narrow.
- At stop 9 on a phone, the anglerfish is behind the inset while the card is fully open.
- The new videos have not been recorded, and the new `record.mjs` timing has not been run.

## Waiting on Dara
- Review the v5 stills and videos once they are recorded, mainly the dive, the flights and the animals at stops 4, 8 and 9.
- Try it on a real phone.
- From version 4: send a working link for Barry et al. (1996) if you have one.
- Approve the push and deploy.

## Next Exact Step
Run `npm run build`, then `npm run record`. Look through the stills and both videos in the home folder, then push `main` if they look right.
