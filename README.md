# Monterey Canyon 3D

A guided 3D dive into Monterey Canyon, built with Three.js, Vite and TypeScript on real NOAA and GMRT bathymetry. Ten stops run from the surface of the bay to a whale fall near 3,000 m.

```sh
npm install
npm run dev        # local development
npm run build      # type check + production bundle in dist/
npm run verify     # Playwright checks, writes verify-report.json (build first)
npm run record     # stills and videos into your home folder (build first, needs ffmpeg)
npm run data       # rebuild public/data from NOAA and GMRT (add -- --refresh to download again)
```

Playwright needs its browser once: `npx playwright install chromium`. On a machine without a GPU, set `SOFTWARE_GL=1` for `verify` and `record`.

- **Deep links:** `?tour=1&stop=N`, where N is 0 (surface) to 9 (whale fall).
- **Keys:** arrow keys change stops, Space plays or pauses, Escape leaves Free Explore.
- **Drain the bay:** in Free Explore, removes the water to show the whole canyon.

- **View options:** `1x True` (default) or `2.5x Exaggerated` vertical scale, depth contours (off by default), and a canyon profile that switches to a map.

## Data

| Source | Used for | License |
|---|---|---|
| NOAA NCEI `DEM_all`, 1/9 arc-second CUDEM rasters | 63% of the area, and nearly all of the nine 5 km stop tiles (9.8 m cells) | Public domain |
| GMRT v4.5.1, `resolution=max` (1695 x 1329 cells, about 49 x 61 m) | West of 122.5 W and south of 36.5 N | CC BY 4.0 |

GMRT citation: Ryan et al. (2009), doi:10.1029/2008GC002332; data doi:10.1594/IEDA.100001. `DEM_all` fills areas outside CUDEM with coarse ETOPO (about 450 m) without saying so, so `scripts/sources.mjs` asks for the CUDEM rasters only.

`scripts/fetch-bathymetry.mjs` merges the grids, checks them, traces the canyon axis (110 km from Moss Landing to the deep fan), and places every stop. Detail smaller than the survey cells (ledges, gullies, rock texture) is procedural, as are the shelves under the seafloor animals. Not for navigation.

Creatures are stylized procedural illustrations, close to life size, at representative depths. They are not sighting locations. Sources are linked on each card and in the About panel.

## Code map

`data` elevation grids, `terrain` meshes and ground material, `textures` rock and mud maps, `optics` water absorption and headlights, `water` sea surface, cutaway and marine snow, `post` light beams, bloom and tone mapping, `creatures` and `shapes` animals, `stops` text and camera framing, `main` tour logic.
