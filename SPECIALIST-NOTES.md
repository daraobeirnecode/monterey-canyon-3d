# Lane 4 notes: depth storytelling and cartography

2026-12-29 · Agent: Claude Code (Opus 5.6) · Branch: `specialist/story`

## What changed and why
**`src/scalebar.ts`**
- The scale is solid down to the seafloor and a faint dashed ghost below it. v3 drew a full 3,200 m pole where the floor is only 1,380 to 1,750 m deep, so it seemed to stand in front of the ground.
- Phone: the Grand Canyon caption moved above the scale and the seafloor caption is two short lines. This fixes the known v3 overlap with the channel at 2.5x (390 x 844).
- Depth captions keep a readable gap, with leader lines to their true heights. The Grand Canyon bracket has a light amber fill.
- The SVG is rebuilt only when something moved. v3 rebuilt and measured it every frame. `pole` is now null while hidden, as its comment says.

**`src/profile.ts`**
- Drawn in CSS pixels. Type was about 6 px on a phone and 8 px at 1280 x 720. It is now 10 to 11.5 px.
- Added a dashed Grand Canyon average line at 1,600 m, and a computed "Heights x12"-style note (x12 to x14 by inset size) because the profile is strongly stretched.
- More than 3,000 m above the sea, the whole axis is highlighted and no position marker is drawn. v3 pinned the marker at 110 km, which was not where the camera was. Lower down, the live marker works as before.

**`src/minimap.ts`**
- Type and dots are sized in CSS pixels. Added a distance bar (10 or 20 km) and names for Monterey, Soquel and Carmel Canyons. Only Monterey Canyon is named on phones. Town names no longer cover the route.

**`src/stops.ts`**: tighter copy on every stop. Titles, depths, zones, placements and existing links are unchanged.

## Fact check
Confirmed on the cited MBARI animal and news pages: all animal depth ranges and sizes, the octopus dates and 18 visits, the nine phantom jelly sightings, and the Osedax and whale-fall facts. NPS page: Grand Canyon average depth 1 mile (1.6 km).

Corrected or re-sourced:
- "Starts at the beach" and "within a few hundred meters of shore" are now "about 150 m off Moss Landing Harbor" (USGS OFR 2016-1072 overview). USGS was added to the stop 0 sources.
- Phantom jelly arms: "to 10 m" is now "over 10 m" (MBARI: more than 10 m).
- Swimming bells were removed from the red siphonophore note. MBARI describes them for siphonophores in general.
- The mucus house was not on the cited larvacean page. Added MBARI's "sinkers" page, which covers the tadpole shape and the filter up to 1 m across.
- Turbidity current speed, up to 7 m per second, is new (MBARI canyon page: 700 cm/s).
- Grand Canyon comparison: the card compares wall height (1,700 m) with the Grand Canyon's average depth (1,600 m). These are different measures, and the wording says which is which.

## Integration changes needed outside my scope
1. `src/main.ts` line 141, "Deep fan" label: it sits at 2,890 m. MBARI puts the fan below 3,000 m. Suggest the text `To the deep fan`. The true fan is out of frame in the desktop opening.
2. `src/main.ts` line 141, "Carmel Canyon": hidden at 1280 x 720 because it runs into the depth gauge. It shows at 1600 x 900 and on the phone. Moving it west, for example to lon -122.06, should help. Not tested.
3. `src/style.css`, `.lb.sea span`: pale italic on tan ground is the weakest text in the opening. Suggest `text-shadow:0 0 3px #04121d,0 0 6px rgba(4,18,29,.9),0 1px 10px #04121d`. Not tested.
4. `src/main.ts`, short phones (360 x 640): the inset hides the town labels, and at 1x the 3,200 m caption touches the card. This needs a different `OPEN.tall` framing for short screens, or a collapsed inset at stop 0.
5. `src/ui.ts`: no change required. The About text still agrees with the cards.
6. `HANDOFF.md` was left alone because it is outside my scope. The integrator should update it.
7. If `OPEN.*.bar` or the camera changes, recheck the phone caption against the channel.

## Not verified
- Barry et al. (1996): the DOI page and MBARI PDF could not be read. "Three sites, 600 to 1,000 m", the clams and *Beggiatoa* match the abstract as shown in a search result from a library catalog, not the paper itself.
- The USGS overview was read through a fetch tool on usgs.gov. The linked pubs.usgs.gov page refused automated access (403).
- No real phone was tested.

## Visual notes
- At 1x the scale is small: about 63 px tall at 1280 x 720 and 28 px on a phone. That is its true projected size. A closer camera is the only honest way to enlarge it.
- On phones the profile line is labeled just "Grand Canyon". The word "average" does not fit there. It is on the scale and in the card.
- At 1280 x 720 the seafloor caption ends close to the channel edge, but clears the axis.

## Checks
- `npm run build` passes.
- `scripts/verify.mjs` on the final code: stops 291/291, drained 55/55, functions 60/60, run side by side. The perf group ran alone: 5/5. Its frame rates were taken while other agents may have been using the GPU, so do not compare them with v3.
- `verify-report.json` was not regenerated and still describes v3.
