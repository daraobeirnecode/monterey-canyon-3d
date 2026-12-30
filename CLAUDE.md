# CLAUDE.md — Monterey Canyon 3D Tour

## Project
Standalone 3D underwater visualization and guided tour of Monterey Canyon (Monterey Bay, California), built with Three.js, Vite, and TypeScript for Dara O'Beirne.

## Architecture & Conventions
- **Stack:** Vite + TypeScript + Three.js (no heavy UI framework needed; clean modular TypeScript + CSS).
- **Real Bathymetry:** Fetched via `scripts/fetch-bathymetry.mjs` from the GMRT GridServer API (CC BY 4.0, Ryan et al. 2009, doi:10.1029/2008GC002332) covering ~36.32–37.05°N, -122.65 to -121.72°W. Stored as compact binary `public/data/monterey-dem.bin` (Float32Array) + `public/data/monterey-dem.json` (metadata, bounds, resolution, min/max elevation, thalweg profile).
- **Vertical Exaggeration:** Modest (2.5x) and labeled honestly in the HUD and About panel.
- **Lighting & Water Column:** Above-water daylight/golden-hour coastal opening -> smooth plunge through animated water surface -> depth-driven fog, color absorption (sunlit 0–200 m -> twilight 200–1,000 m -> midnight 1,000–4,000 m), surface caustics, marine snow particles, and an ROV-style spotlight in deep zones.
- **Creature Visuals:** Stylized, animated procedural 3D / bioluminescent forms in Three.js, clearly labeled as stylized illustrations (never fake photos). Placed at representative depths/habitats along the canyon, not claimed sighting coordinates.
- **Phone-First UX:** Bottom sheet cards on mobile (<= 640px) that never obscure the focal subject; clean floating glass card on desktop. Touch-friendly orbit/pan/zoom in Free Explore mode.
- **Deep Links & Accessibility:** Support `?tour=1&stop=N` (0-indexed or 1-indexed cleanly handled, with Stop 0 = Surface Opening, Stops 1–9 = Descent & Canyon Stops) and `prefers-reduced-motion`.

## Verification Commands
- `npm run build` — TypeScript check + production Vite bundle.
- `node scripts/verify.mjs` — Playwright verification (desktop 1280x720 + phone 390x844, descent, all stops via deep link, card overlap check, reduced motion, console errors, FPS/frame times).
- Git commits use: `git -c user.name="Dara O'Beirne" -c user.email=daraobeirne@gmail.com commit ...`
