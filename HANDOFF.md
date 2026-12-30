# HANDOFF
Updated: 2026-12-29 · Machine: darao · Agent: Claude Code (Opus 5.6)

## Current Status
The Monterey Canyon 3D tour is complete and runs locally: ten stops, Free Explore, a "Drain the bay" view, minimap, depth gauge, About / Data panel, and phone and desktop layouts. It is committed on `main`. It has not been pushed or deployed.

## Last Completed
- Baked GMRT v4.5.1 (1695 x 1329 cells, about 49 x 61 m) into 256 x 256 and 160 x 160 meshes, a relief grid, and nine 7 km detail tiles. The canyon axis is traced from the grid.
- `npm run build` passes. `node scripts/verify.mjs` passes 209 of 209 checks (see `verify-report.json`), including no console errors and no card overlap.
- Recorded three stills and two 50.1 s videos into `C:\Users\darao\` and checked frames from each.

## Waiting on Dara
- Look over the art direction and the stop text.
- Barry et al. (1996): the MBARI PDF link in the brief returned 404, so the card links to the paper's DOI. Say if you have a working MBARI link.
- GMRT data DOI 10.1594/IEDA.100001 does not reach a landing page. The About panel shows it and links to GMRT's citation page.
- Decide whether to publish.

## Next Exact Step
Run `npm run dev`, open `http://localhost:5173/?tour=1&stop=0` on a desktop and a real phone, and note any stop whose framing or text should change.
