# Monterey Canyon 3D

A guided 3D dive into Monterey Canyon, built with Three.js, Vite and TypeScript on real NOAA and GMRT bathymetry. It opens on the whole canyon with the bay drained, from the coast to the deep fan. The sea then refills as you dive, and nine more stops run down to a whale fall near 3,000 m.

```sh
npm install
npm run dev        # local development
npm run build      # type check + production bundle in dist/
npm run verify     # Playwright checks, writes verify-report.json (build first). Groups can run separately, see scripts/verify.mjs
npm run record     # stills and videos into your home folder (build first, needs ffmpeg)
npm run data       # rebuild public/data from NOAA and GMRT (add -- --refresh to download again)
```

Playwright needs its browser once: `npx playwright install chromium`. On a machine without a GPU, set `SOFTWARE_GL=1` for `verify` and `record`.

- **Deep links:** `?tour=1&stop=N`, where N is 0 (drained overview) to 9 (whale fall). Add `&water=0` or `&water=1` to drain or fill the bay.
- **Keys:** in the tour, arrow keys change stops and Space plays or pauses. In Free Explore, WASD or arrows move, Q and E sink and rise, Shift goes faster, and Escape returns to the tour.
- **Water:** drained at stop 0, on at stops 1 to 9. Pressing the Water toggle overrides that everywhere until it is pressed again. A press that returns the current stop to its own default restores the automatic behavior.
- **Free Explore bar:** Canyon Overview (Drained), Fly Along Canyon, Rim / Floor, and Reset View. The overview drains the bay only while it is on screen.
- **Profile and map:** select a dot to open that stop, or any other point to fly there.
- **View options:** `1x True scale` (default) or `2.5x Exaggerated` vertical scale, depth contours (off by default), and a canyon profile that switches to a map.

## Data

| Source | Used for | License |
|---|---|---|
| NOAA NCEI `DEM_all`, 1/9 arc-second CUDEM rasters | 63% of the area, and nearly all of the nine 5 km stop tiles (9.8 m cells) | Public domain |
| GMRT v4.5.1, `resolution=max` (1695 x 1329 cells, about 49 x 61 m) | West of 122.5 W and south of 36.5 N | CC BY 4.0 |
| GMRT v4.5.1, `resolution=med` (1732 x 1207 cells, about 196 x 244 m) | Land and seafloor around the main area, so the drained view has no edges | CC BY 4.0 |

GMRT citation: Ryan et al. (2009), doi:10.1029/2008GC002332; data doi:10.1594/IEDA.100001. `DEM_all` fills areas outside CUDEM with coarse ETOPO (about 450 m) without saying so, so `scripts/sources.mjs` asks for the CUDEM rasters only.

`scripts/fetch-bathymetry.mjs` merges the grids, checks them, traces the canyon axis (110 km from Moss Landing to the deep fan), and places every stop. Detail smaller than the survey cells (ledges, gullies, rock texture) is procedural, as are the shelves under the seafloor animals. Not for navigation.

Creatures are stylized procedural illustrations, close to life size, at representative depths. They are not sighting locations. Photos in the cards are real. Each one shows its credit and license, recorded in `src/media.ts`. Sources are linked on each card and in the About panel.

## Code map

`data` elevation grids, `terrain` meshes, ground material, sun shadows and the 0 m shoreline, `textures` rock and mud maps, `optics` water absorption and headlights, `water` sky, sea surface and marine snow, `post` light beams, bloom and tone mapping, `creatures` and `shapes` animals, `ambient-life` krill, lanternfish and small jellies around the camera, `camera-paths` tour flights, `nav` Free Explore camera and the clickable profile and map, `scalebar` depth scale and ROV readout, `stops` text and camera framing, `main` tour logic.
