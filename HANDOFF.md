# HANDOFF
Updated: 2026-12-30 · Machine: darao · Agent: Claude Code (Opus 5.6), v5 lane 3 (navigation)

## Current Status
Branch `v5/nav` holds the navigation lane of the version 5 upgrade. It is finished and committed locally, but not merged with the other three lanes (`v5/cinema`, `v5/fauna`, `v5/terrain`). Nothing has been pushed or deployed.

## Last Completed
- **Profile and map:** each stop dot is a button with `data-stop-index`. Any other point flies there in Free Explore. Hovering shows the stop name, or the distance and floor depth.
- **Free Explore bar:** Canyon Overview (Drained), Fly Along Canyon, Rim / Floor, Reset View, plus a hint line that can be closed. The overview drains the bay only while it is on screen.
- **Camera (`src/nav.ts`):** smooth zoom toward the pointer, WASD and arrow movement, and a limit that keeps the camera above the seafloor. Tour flights in `main.ts` have the same limit. They used to dip up to 4.7 m below it.
- **Phone card:** starts compact. The full card is shorter (54% of the screen), slides open, and the view moves so the animal stays visible above it.
- **Names:** an animal's name moves below it when the space above is taken. This fixes the stacked names at stop 6, drained.

Checks: `npm run build` passes. All five `scripts/verify.mjs` groups pass, 506 of 506 checks in total. They were run separately because the other lanes were using the same GPU, so `verify-report.json` is still the version 4 report. A temporary Playwright script also checked the new controls. It is not in the repo.

Known limits:
- No real phone was tested.
- On phones the profile dots near the canyon head are close together, so their tap areas are narrow. The tour bar has full-size buttons for the same stops.
- At stop 9 on a phone, the anglerfish is behind the inset while the card is fully open.
- `scripts/verify.mjs` does not cover the new controls yet.

## Waiting on Dara
- Try the new controls on a real phone.
- From version 4: review the videos and stills in `C:\Users\darao\monterey-integrate\`, send a working link for Barry et al. (1996) if you have one, and decide whether to publish.

## Next Exact Step
Once all four lanes are committed, merge `v5/nav` into the integration branch. Expect conflicts in `src/main.ts` (labels, flight step, Free Explore) and `HANDOFF.md`. Then run `npm run build` and `node scripts/verify.mjs`.
