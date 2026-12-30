# Lane 1: Terrain, Coastline & Geology

Branch `specialist/terrain`, based on v3 (2309008).

## Files changed
- `src/terrain.ts`: almost everything below
- `src/data.ts`: `tileElev` only

No elevation data was regenerated. Sources and licenses are unchanged.

## What changed and why

**Land**
- Cover is now inferred from elevation, slope, aspect and distance to the open coast: beach, dune, coastal scrub, forest, dry grass, valley farmland, tidal marsh and bare cliff. v3 was nearly one olive tone and painted every lowland valley as beach sand.
- Farm fields fade to their average colour before they can alias. v3 showed a pixel checkerboard inland.
- Noise uses two turned, unequal samples, so its repeat no longer shows from above.

**0 m shoreline**
- A pale line on a dark casing, plus a damp band just below 0 m. Land and seabed colours now change at the 0 m crossing of the ~40 m grid, not at the coarser mesh edge.
- Elkhorn Slough, harbours and other narrow inlets are separated from the open coast and drawn finer and fainter. They used to tangle the main line at Moss Landing.
- The line fades with haze, so distant coast no longer floats as bright marks on the horizon.

**Canyon walls and seafloor (drained and underwater)**
- Bedding follows elevation, with a slight dip and warp, at three scales (two on phones). It fades out on gentle ground at distance so it cannot be mistaken for depth contours.
- Spurs and hard beds show rock. Hollows and gully floors collect sediment. Broken-rock aprons sit below walls.
- The drained shelf has sand, muddier and rough-reef tones in place of flat beige.
- Bug fixed: seafloor roughness was never set, because `R=` had ended up inside a `//` comment in the shader. This probably caused v3's glossy dark patches, which are gone.

**Seams and pops**
- Tiles, near patches and the regional mesh share one texture origin. Tile normals ease out at the rim.
- The near patch grows out of the tile during approach. It used to switch on in one frame.
- Meshes overlap across their flush rims, which closed sky-coloured pinholes seen at Stop 7 drained.
- The detailed box eases into the far terrain over 5 km (was 2 km), underwater too.
- Regional sun shadows compare the DEM with itself, which removed a triangle lattice inland.

## Integration
No change outside my scope is required to run this. Two points to watch:

1. **Text to correct, `src/ui.ts`, About panel, "What is procedural".** It says generated detail is "within about 100 m of each stop". Bedding now appears on canyon walls everywhere. Please add: "Rock layers and land cover are illustrative everywhere. They are inferred from elevation, slope and distance to the coast, not taken from geologic or land-cover maps."
2. **Interfaces.** `Terrain.setShore(opacity)` and `setTile(k, morph)` keep their signatures. `setTile` now shows the near patch from morph 0.55 up, not only at 1. The shoreline shader reads `G.uCamY` from `src/optics.ts`; keep that uniform if the lighting lane edits optics. Exposure or sun changes will shift the land and seabed tones, so recheck them after merging.

3. **`HANDOFF.md`** was not updated because it is outside my scope. The integrator should do it at merge.

## Checks
- `npm run build` steps (type check and bundle) pass.
- Full `scripts/verify.mjs`, run once on the final code: 411/411 (stops 291, functions 60, drained 55, perf 5), no console or page errors. Desktop and phone-size both hold about 165 fps on an RTX 5060 laptop GPU. `verify-report.json` was not regenerated, as it is outside my scope.

- Load and frame time against v3, interleaved on this shared laptop (noisy, other agents running):
  - Desktop warm load: v3 1.0-1.3 s, new 1.4-2.5 s. Quietest pair: about 0.2-0.4 s more.
  - Phone-size warm load: v3 0.39-0.47 s, new 0.56-0.69 s.
  - Stop 0 GPU frame, desktop: v3 4.0 and 4.6 ms, new 6.2 and 3.6 ms, so no clear difference. Phone-size: v3 1.4-1.5 ms, new 1.6-1.7 ms.
- Flight 5 to 6 with water: frame-to-frame change follows the same curve as v3, with no added spikes. That was measured before the final rim-overlap and load-time edits. Other flights were not measured.

## Not verified
- No real phone. Phone results are emulation on this laptop's GPU.
- Extra memory was not measured. By format, the new coast and shadow textures add roughly 26 MB of GPU memory on desktop and 7 MB on phones.
- 2.5x was checked by eye at Stop 0 only.
- Land cover was not compared with imagery or a land-cover dataset.

## Honest visual notes
- Land cover is plausible, not mapped. Towns, roads, real field boundaries and rivers are absent. Santa Cruz and Monterey look like open land.
- Bedding is decorative. It does not show real formations, and the granite of the Monterey area is not distinguished.
- The mesh is unchanged (~160 m cells, ~320 m on phones), so skylines away from a stop tile are still smooth up close.
- Low, close drained views still show soft, streaky ground texture. Strata are clear at mid range and subtle in the Stop 0 view.
- The shoreline follows ~40 m cells and looks slightly stepped up close.
