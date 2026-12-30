# Lane 2: Deep-Sea Fauna & Real Media

Updated: 2026-12-30 · Branch: `specialist/fauna` · Baseline: v3 (2309008)

## What changed and why

- **All 12 creature scenes reworked** so they read as living animals under ROV lamps, not plastic toys. Larvacean, barreleye, vampire squid, comb jelly, clams, coral, siphonophore, phantom jelly, dragonfish, whale fall and anglerfish were rebuilt. The warty octopus was retuned (skin, eyes, warts, single-row suckers, curled arms).
- **New shape tools:** scales, bands and streaks in the skin shader, rayed fins (`fan`), even surface sampling (`scatter`), and closed `Sheet` surfaces that light and shadow correctly.
- **Fixed a baseline bug:** the sea surface painted over translucent animal parts against open water. `build()` in `creatures.ts` now draws transparent creature parts after it.
- **Comb jelly rows no longer use the GLOW layer.** Their shimmer is reflected light, not bioluminescence.
- **11 real photos** (480 x 300, about 410 KB total) with source, credit, license and edits recorded in `src/media.ts`.

## Files changed

- `src/creatures.ts`, `src/shapes.ts`
- New: `src/media.ts`, `src/card-photos.ts`, `public/media/*.jpg`

The photos do not appear in the app until the integrator makes the changes below.

## Integration needed outside my scope

1. **`src/ui.ts`, import:** `import { photoHtml } from './card-photos';`
2. **`src/ui.ts`, `showStop`, the `<article>` template (line 88):** change `<p>${c.note}</p></article>` to `<p>${c.note}</p>${photoHtml(c.id)}</article>`. It returns an empty string for animals without a photo.
3. **`src/style.css`:** append the rules inside `PHOTO_CSS` from `src/card-photos.ts`.
4. **Keep the labels separate.** Each photo prints its own "Photo: <credit>, <license>." line inside its `<figure>`. Leave the footer `#note` ("Stylized 3D illustration ...") as it is, and do not move photos into it.
5. **About dialog:** the "Illustrations" text says the animals are not photographs. Add: "Photos in the cards are real and credited individually. Some show a related species, as captioned."
6. **`scripts/lib.mjs`:** add `'.jpg': 'image/jpeg'` to `TYPES`. The test server sends JPEGs as octet-stream. They still displayed in Chromium.
7. **`src/post.ts`:** the GLOW comment still mentions comb rows. Please update it.

Optional, for whoever owns placement and bloom:
- Stop 8: the dragonfish tail runs behind the depth gauge at 1280 px, and the animal is very dark. Moving it left would help most.
- Stop 9 (water on): the whale skull sits partly behind the profile panel at 1280 px.
- Stop 6 on phone: the coral label sits right under the siphonophore.
- Lure glow looks blocky up close. This was already in the baseline bloom.

## Photos

Source pages were checked on 2026-12-29. Captions say so when the photo is not the tour's exact species.

| File | Shows | Match | License |
|---|---|---|---|
| larvacean | Larvacean in its house, species not stated | group | Public domain (NOAA) |
| barreleye | Family Opisthoproctidae, not *Macropinna* | family | Public domain (NOAA) |
| comb | *Lampocteis*, Monterey Bay Aquarium | genus | CC0 |
| clams | Chemosynthetic clams, species not stated | group | Public domain (NOAA) |
| coral | *Paragorgia arborea* | species | Public domain (NOAA) |
| siphonophore | *Marrus orthocanna* | genus | Public domain (NOAA) |
| octopus | Warty octopus with eggs, species not stated | group | Public domain (NOAA) |
| dragonfish | *Idiacanthus antrostomus*, museum specimen | species | CC0 (Smithsonian) |
| whalefall | Whale fall in Monterey Bay sanctuary, 2019 | habitat | CC BY 2.0 |
| osedax | *Osedax braziliensis* | genus | CC BY 4.0 |
| angler | *Chaunacops*, a different kind of anglerfish | group | Public domain (NOAA) |

- **No photo: vampire squid.** The NOAA image found carries an Ocean Exploration Trust mark, and the CC0 files found were microscope slides.
- **No photo: giant phantom jelly.** I found no free image. MBARI's are copyrighted and were not used.
- NOAA public domain status rests on its site policy (public domain unless noted). I saw no copyright notice on the item pages used.
- The osedax source had a crab digitally removed by its Commons uploader. The credit line says so.
- Source metadata was kept where practical, not in every file: the coral XMP was dropped for size, and IPTC blocks were not kept.

## Checks

- `npm run build` passes.
- `scripts/verify.mjs`, each group run once on the final code: stops 291/291, drained 55/55, functions 60/60, perf 5/5. No console or page errors.
- Frame rate held about 165 fps on the RTX 5060 laptop in desktop and phone emulation. That equals the baseline, but it looks capped by the display, so it cannot show how much headroom was used.
- I did not run `verify.mjs merge`, so the tracked `verify-report.json` is still the baseline's.
- Photo cards were tested by injecting `photoHtml` and `PHOTO_CSS` into the built page: desktop stops 3, 4, 6, 8, 9 and phone stop 9. All images loaded and fit the card.

## Not verified

- Real phones, and slower GPUs.
- The suite with photos integrated. Cards get longer and scroll more, so rerun it after step 3.
- Close-up looks at 2.5x scale. The suite passes there, but I did not review stills.
- Anatomy by a biologist. Forms were modeled from reference photos and descriptions.

## Honest visual notes

- **Strongest:** coral, octopus, whale fall, barreleye.
- **Weakest:** the phantom jelly. Its bell is somewhat boxy and the arms partly merge into one column.
- The vampire squid's fins are still a little stiff.
- **With the water drained,** barreleye, vampire squid, comb jelly and anglerfish are nearly black silhouettes, and the dragonfish and siphonophore are hard to spot. Their colors are tuned for lamps in dark water.
