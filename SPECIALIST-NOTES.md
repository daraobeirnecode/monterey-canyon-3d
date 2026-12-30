# Lane 5: Mobile UX, touch and performance

Date: 2026-12-29 · Machine: darao · Agent: Claude Code (Opus 5.6) · Branch: `specialist/mobile`

Files changed: `src/style.css`, `src/ui.ts`. `index.html` needed no change. `HANDOFF.md` is outside this lane's scope, so I left it for the integrator.

## What changed and why

**Bottom sheet (phones, and now portrait tablets)**
- Three heights: peek (title and note), mid (adds the summary) and open (everything). Swipe the sheet, or tap the grab handle to switch between peek and mid. The peek choice carries from stop to stop.
- The "Stylized 3D illustration" and "Water visually removed" note stays visible at every height.
- Share of a 390x844 screen at mid height: stop 0 fell from 35.8% to 34.4%, stop 1 drained from 38.5% to 37.1%, stop 4 from 31.5% to 30.1%. Peek at stop 4 is 21.1%.
- Phones 700 px tall or shorter start in peek with the inset folded away. At 320x568 the sheet fell from 53% to 34% at stop 0.
- The title stays pinned while the open sheet scrolls. The open sheet is solid, so scene labels do not show through.
- The scene now re-frames whenever the sheet changes height. Before, it only did so on a card tap, so the framing went stale after Next.

**Top bar and inset**
- The toggle reads "Water on" / "Water drained" at 380 px and wider. It used to say only "on". Narrower phones still show the drop icon and the state alone.
- About is an info icon on phones, with the accessible name "About / Data". The title is 17 px there (was 19).
- The inset can be hidden and shown on phones. Its first tab reads "Profile" there.
- The View options popup no longer covers the depth readout, and Escape closes it.

**Other layouts**
- Phone on its side: the card no longer covers the title, and the depth gauge shrinks to its readout so it stops hiding Monterey.
- Portrait tablet: uses the sheet. Before, the card covered the vampire squid and the gauge covered Moss Landing and Monterey.
- Desktop looks the same, apart from a slightly unified panel blur.

**Touch and GPU**
- `backdrop-filter` is off for touch devices and narrow screens, replaced by denser flat panels. Each blurred panel otherwise re-samples the canvas on every frame.
- Hover styles apply only where hover exists, so buttons no longer stay lit after a tap. No double-tap zoom on buttons, no text selection or long-press callout on the canvas.
- Safe-area insets now apply on all four sides. Source links in the sheet are 44 px tall.

## Changes needed in src/main.ts

I built and tested 1 and 2 in a throwaway copy. 3 to 5 are untested suggestions.

1. **Stop labels colliding** (label loop in `step`). Still open without this: coral and siphonophore names at stop 6 drained on phones, worms and anglerfish at stop 9 on 320 px and landscape phones, and Santa Cruz and Soquel Canyon at 360x640.
2. **Portrait tablet framing** (`resizeShift`). The scene still shifts sideways for the desktop card, which leaves the comb jelly half off screen at stop 4.

Lines cut at 420 characters are unchanged context.

```diff


@@ -242,7 +242,7 @@
   let sx = 0, sy = 0, cardY = innerHeight, panels: DOMRect[] = [];
   function resizeShift() {
     const w = innerWidth, h = innerHeight; sx = sy = 0;
-    if (!exploring) { if (w <= 640) { const c = document.querySelector('#card')!.getBoundingClientRect(); cardY = c.top; sy = Math.min(0.24, (document.querySelector('#card.open') ? 0.37 : clamp01((h - c.top) / h)) / 2) - 0.075; } else sx = Math.min(0.2, (22 + (h <= 560 ? 320 : 376) - 96) / w / 2); }
+    if (!exploring) { if (w <= 640 || (w <= 940 && h > w)) { const c = document.querySelector('#card')!.getBoundingClientRect(); cardY = c.top; sy = Math.min(0.24, (document.querySelector('#card.open') ? 0.37 : clamp01((h - c.top) / h)) / 2) - 0.075; } else sx = Math.min(0.2, (22 + (h <= 560 ? 320 : 376) - 96) / w / 2); }
   }
   const measure = () => { panels = ['#card', '#gauge', '.read', '#map .frame', '#bar', '.tools'].map((q) => document.querySelector(q)!.getBoundingClientRect()).filter((b) => b.width); };
   let ratio = Math.min(devicePixelRatio, light ? 1.5 : 1.75);
@@ -307,9 +307,14 @@
     let glow = false; placed.forEach((list) => list.forEach((p) => { if (!p.group.visible) return; if (p.id === 'sediment') p.model.root.visible = drain < 0.5; /* no current without water */ if (!reduced || frame < 3) p.model.update(time); glow ||= p.model.glows; }));
     const hideAt = (x: number, w: number, y: number) => panels.some((b) => x + w > b.left && x - w < b.right && y > b.top && y - 26 < b.bottom);
     const cardTop = innerWidth <= 640 && !exploring ? cardY : innerHeight;
+    const taken: { x: number; y: number; w: number }[] = [];
     for (const l of labels) {
       const p = project(l.at()), on = l.stop === stop && !loading && !flight && p.z < 1 && p.x > 30 && p.x < innerWidth - 30 && p.y > 40 && p.y < innerHeight && !(stop === 0 && innerWidth <= 640 && (p.y < 205 || p.y > cardTop - 6)) && !(l.el.classList.contains('sea') && hideAt(p.x, l.el.firstElementChild!.clientWidth / 2, p.y)); l.el.style.opacity = on ? '1' : '0';
-      if (on) { const hw = l.el.firstElementChild!.clientWidth / 2 + 8, x = Math.min(innerWidth - hw, Math.max(hw, p.x)); l.el.style.transform = `translate(${x.toFixed(1)}px,${Math.max(p.y, innerWidth > 640 ? 96 : !stop ? 236 : x + hw > innerWidth * 0.48 ? 222 : 168).toFixed(1)}px)`; }
+      if (on) { const hw = l.el.firstElementChild!.clientWidth / 2 + 8, x = Math.min(innerWidth - hw, Math.max(hw, p.x)); let ly = Math.max(p.y, innerWidth > 640 ? 96 : !stop ? 236 : x + hw > innerWidth * 0.48 ? 222 : 168);
+        // Two labels never share a spot: a feature name gives way, an animal name moves up above the other.
+        const hit = () => taken.find((t) => Math.abs(t.x - x) < t.w + hw - 8 && Math.abs(t.y - ly) < 42);
+        if (l.el.classList.contains('sea')) { if (hit()) l.el.style.opacity = '0'; } else for (let t = hit(), n = 0; t && n < 4; t = hit(), n++) ly = t.y - 42;
+        if (l.el.style.opacity === '1') taken.push({ x, y: ly, w: hw }); l.el.style.transform = `translate(${x.toFixed(1)}px,${ly.toFixed(1)}px)`; }
     }
     { const o = tall ? OPEN.tall : OPEN.wide, [bx, bz] = dem.toXZ(o.bar[0], o.bar[1]); bar.draw(stop === 0 && !flight && y > 1500, innerWidth, innerHeight, Math.round(-sample(dem.near, bx, bz)), (d) => project(at.set(bx, -d * dem.ve, bz))); }
     ui.depth(depth); miniT += dt; if (miniT > 0.08 || frame < 3) { miniT = 0; if (!stop) measure(); mini.draw(camera.position.x, camera.position.z, fw.x, fw.z, stop); profile.draw(camera.position.x, camera.position.z, depth, stop); }
```

   Known side effect: on a landscape phone at stop 9 the raised anglerfish name touches the depth readout. Moving the name down instead of up when it would land in a panel should fix it.

3. **Tablets run the desktop tier.** `light` needs a short side under 600 px, so an iPad gets 1536 px shadows from two lamps, 4x MSAA, 512 tiles and a pixel ratio up to 1.75. Suggest `const light = isPhone() || matchMedia('(pointer: coarse)').matches;`.
4. **Adaptive resolution only goes down.** The 1.5 phone cap and 0.75 floor look sensible. Consider reacting after about 30 slow frames instead of 60, and ignoring the first 2 seconds while shaders compile.
5. **Skip rendering while About is open.** It covers most of a phone screen: `if (document.querySelector('dialog[open]')) return;` after `last = now` in `loop`.

Optional tidy-up: `ui.ts` signals a height change by sending a `click` event to `#card`, because `main.ts` listens for that. A `ResizeObserver` on `#card` in `main.ts` calling `resizeShift` would be cleaner. Remove both click hooks together.

## If other lanes touch these

- `style.css` nudges or hides three opening labels by position in `#labels` (4 Soquel Canyon, 6 Monterey Canyon, 7 Deep fan) on landscape and 320 px phones. If labels are added or reordered, update those `nth-child` rules.
- The sheet media query appears in both `style.css` and `SHEET` in `ui.ts`. Keep them the same.

## Photo thumbnail slot

Put it inside `.full`, at the top of each `article`, so the collapsed sheet does not grow:

```html
<figure class="ph"><img src="..." alt="..." width="96" height="72" loading="lazy" decoding="async"><figcaption>Photo: credit, license</figcaption></figure>
```
```css
.ph{float:right;width:96px;margin:2px 0 8px 12px}.ph img{display:block;width:100%;height:72px;object-fit:cover;border-radius:6px}.ph figcaption{font-size:12px;line-height:1.2;color:var(--dim)}
```

Label it as a photo, so it is never confused with the 3D illustration. Untested.

## Checks

- `npm run build` passes.
- `scripts/verify.mjs`: 411 of 411 across its four groups, no console or page errors. After that run I changed only the open sheet's background to a solid color, then rebuilt and repeated the gesture and overlap checks. `verify-report.json` was not regenerated.
- Overlap audit of panels, labels and depth scale. At 390x844, all 10 stops with water on and drained: one collision left, stop 6 drained (item 1). Other sizes were sampled at stops 0, 4, 6 and 9 with default water: 320x568, 360x640, 844x390, 820x1180, 1280x720, 1600x900.
- Swipes, handle taps, scrolling in the open sheet, inset hide and show, and Free Explore were driven with emulated touch.

## Not verified

- No real phone or tablet. Emulation ran at the laptop's 165 fps refresh limit before and after, so the gain from removing blur is not measured.
- Safe-area insets are zero in emulation, so notch and home-bar spacing needs a look on an iPhone.
- iOS Safari and screen readers were not tested. Pinch zoom was not tested.

## Honest visual notes

- The ten progress segments are 38 px wide by 44 px tall at 390 px. Ten 44 px targets do not fit; Back and Next are full size.
- Text inside the profile inset is tiny on phones (about 6 px). It is drawn in `profile.ts`, which would need a phone layout with bigger type.
- A 568x320 landscape phone still uses the sheet, which is cramped there. I did not check it.
- In Free Explore on a phone, the depth scale can run off the right edge while the view recenters. It is drawn by `scalebar.ts`.
