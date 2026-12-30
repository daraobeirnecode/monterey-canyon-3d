# Monterey Canyon 3D

A guided 3D dive into Monterey Canyon, built with Three.js, Vite and TypeScript on real GMRT bathymetry. Ten stops run from the surface of the bay to a whale fall near 3,000 m.

```sh
npm install
npm run dev        # local development
npm run build      # type check + production bundle in dist/
npm run verify     # Playwright checks, writes verify-report.json (build first)
npm run record     # stills and videos into your home folder (build first, needs ffmpeg)
npm run data       # rebuild public/data from GMRT (add -- --refresh to download again)
```

Playwright needs its browser once: `npx playwright install chromium`. On a machine without a GPU, set `SOFTWARE_GL=1` for `verify` and `record`.

- **Deep links:** `?tour=1&stop=N`, where N is 0 (surface) to 9 (whale fall).
- **Keys:** arrow keys change stops, Space plays or pauses, Escape leaves Free Explore.
- **Drain the bay:** in Free Explore, removes the water to show the whole canyon.

## Data

Bathymetry: GMRT v4.5.1, CC BY 4.0. Ryan et al. (2009), doi:10.1029/2008GC002332; data doi:10.1594/IEDA.100001. Vertical exaggeration is 2.5x. `scripts/fetch-bathymetry.mjs` checks the grid, traces the canyon axis, and places every stop on it or on a nearby bench. Not for navigation.

Creatures are stylized procedural illustrations at representative depths. They are enlarged and are not sighting locations. Sources are linked on each card and in the About panel.
