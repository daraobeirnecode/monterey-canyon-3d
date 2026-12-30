# CLAUDE.md — Monterey Canyon 3D Tour

## Project
Standalone 3D underwater visualization and guided tour of Monterey Canyon (Monterey Bay, California), built with Three.js, Vite, and TypeScript for Dara O'Beirne.

## Architecture & Conventions
- **Stack:** Vite + TypeScript + Three.js (no heavy UI framework needed; clean modular TypeScript + CSS).
- **Real Bathymetry:** `scripts/fetch-bathymetry.mjs` merges NOAA NCEI CUDEM (public domain, 1/9 arc-second) with GMRT GridServer (CC BY 4.0, Ryan et al. 2009, doi:10.1029/2008GC002332) for ~36.32–37.05°N, -122.65 to -121.72°W. Output: `public/data/*.bin` (gzipped delta grids: regional, relief, nine 5 km stop tiles) + `monterey-dem.json` (sources, licenses, bounds, resolution, stops, thalweg). `far*.bin` holds coarser GMRT surroundings (35.4–38.05°N, -124.3 to -120.5°W).
- **Vertical Scale:** 1x true scale by default, with a 2.5x toggle. Both are labeled in the HUD and About panel. World units are metres.
- **Lighting & Water Column:** Drained golden-hour coastal opening -> sea refills -> smooth plunge through animated water surface -> depth-driven fog, color absorption (sunlit 0–200 m -> twilight 200–1,000 m -> midnight 1,000–4,000 m), surface caustics, marine snow particles, and an ROV-style spotlight in deep zones.
- **Drained bay:** Stop 0 opens with the water removed. `uSea` in `optics.ts` is the sea level; draining lowers it below the deepest seafloor, and refilling raises it. In air, light is a low west-northwest sun with shadows swept from the DEM (`shadowGrid` in `terrain.ts`). The water default and override rule is documented at `waterPref` in `main.ts`.
- **Light:** Only real bioluminescence may glow (`GLOW` layer). Everything else is lit by the sun or the two ROV lamps.
- **Creature Visuals:** Stylized, animated procedural 3D / bioluminescent forms in Three.js, clearly labeled as stylized illustrations (never fake photos). Real photos appear only inside the expanded cards, each with its own credit and license (`src/media.ts`). Placed at representative depths/habitats along the canyon, not claimed sighting coordinates.
- **Phone-First UX:** Bottom sheet cards on mobile (<= 640px) that never obscure the focal subject; clean floating glass card on desktop. Touch-friendly orbit/pan/zoom in Free Explore mode.
- **Deep Links & Accessibility:** Support `?tour=1&stop=N` (0-indexed or 1-indexed cleanly handled, with Stop 0 = Surface Opening, Stops 1–9 = Descent & Canyon Stops) and `prefers-reduced-motion`.

## Verification Commands
- `npm run build` — TypeScript check + production Vite bundle.
- `node scripts/verify.mjs` — Playwright verification (desktop 1280x720 + phone 390x844, descent, all stops via deep link, card overlap check, card photos, moving sea life, profile and map clicks, terrain clearance, interface overlap, reduced motion, console errors, FPS/frame times).
- Git commits use: `git -c user.name="Dara O'Beirne" -c user.email=daraobeirne@gmail.com commit ...`
