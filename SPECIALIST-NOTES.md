# Lane 3: Optics, shaders and cinematography

Date: 2026-12-29 · Branch: `specialist/optics` · Agent: Claude Code (Opus 5.6) · Base: v3 (2309008)

`HANDOFF.md` is outside this lane's file scope, so it was not touched. The integrator should fold this file into it.

## Files changed

| File | Change |
| --- | --- |
| `src/atmosphere.ts` (new) | Shared GLSL: noise, horizon haze, aerial perspective, sky |
| `src/optics.ts` | Sun angle, daylight balance, sea clarity near the surface, refill foam line, deep-water turbidity |
| `src/water.ts` | Hole in the sea fixed, waves, Snell's window, beam-lit snow |
| `src/post.ts` | Lamp cones, god rays, depth-aware beam upsampling, daylight grade, surface-crossing veil |

No new uniforms need wiring. The lane works with the current `main.ts`.

## What changed and why

**Drained bay**
- The sun is at 12 degrees, azimuth 290 (was 17 degrees, 292). The sun really reaches this position here near the June solstice. `terrain.ts` sweeps its shadows from `SUN_AIR`, so they lengthened without edits there.
- Haze now scatters more blue than red, thins with height, and has a thin extra layer low in the canyon. This separates near walls from far ones.
- A small contrast and colour grade applies in air only. Tone mapping and exposure are unchanged.

**Surface and refill**
- Bug fixed: the sea mesh had a 140 m radius hole centred on the camera (inner ring radius 0.1, cubed, times 140 km). Snell's window had never been drawn. The clean arc at stop 1 in v3 was the edge of that hole.
- Snell's window now has a wave-broken rim that softens with distance, a refracted sun, and brighter crests. God rays are sharper toward the sun.
- Wave directions were about 85 degrees apart, which made a plaid pattern. They now spread around one wind direction.
- Close to the surface the sea returns to coastal clarity. In v3 it looked like beige sand from a few metres up.
- A pixel-wide foam line and wet band follow the moving waterline. They are absent when the bay is fully drained or full.
- A veil of aerated water covers the air-to-water cut and is gone within 0.9 s. It is off in reduced motion.

**Depth**
- Lamp cones have a tighter core, a soft skirt and drifting silt (silt on desktop only). Snow flares in the beam core.
- Scattering is 20 to 31 percent higher from 300 m down, so distant walls fade sooner.
- Beams are joined to full-resolution edges by depth on desktop, so they do not bleed over animals. The phone tier keeps the old filter and step count.
- Bloom is unchanged: `GLOW` layer only.

## Integration needed outside this scope

### 1. `src/terrain.ts`: a comment disables seafloor roughness (please apply)
In `groundMaterial`, the seafloor branch has `// pale shelf sand to darker deep mud R=mix(.93,.80,rock)...` on one line. The `//` comments out the `R=` assignment, so roughness is undefined and rock looks like wet plastic. Replace

    // pale shelf sand to darker deep mud R=

with

    /* pale shelf sand to darker deep mud */ R=

Tested in a scratch copy: the glossy sheen at stop 1 disappears. Stop 6 changes little.

### 2. `src/main.ts`: closer opening (recommended)
Tested as stills at 1280x720 and 1x only.

    wide: { target: [36.69, -122.07], az: 238, dist: 47000, height: 12800, lift: -4600, bar: [36.572, -122.135] },

For the drift, use a slow one-sided arc in `openPose` in place of the `Math.sin(...) * 1.5` term:

    (reduced ? 0 : (Math.cos((panT / pace.pan) * Math.PI * 2) - 1) * 2.5)

This runs from 0 to -5 degrees. I viewed only the +5 degree still; at 0 and -5 degrees I checked projected positions, not images. Do not swing the positive way: at +5 degrees the depth scale slides under the gauge. The Monterey point sits at the gauge's edge at 0 and under it at -5 degrees, so its label may be covered or need moving. The cosine form itself was not run. Leave `tall` as it is.

### 3. `src/main.ts`: rim beat in the dive (optional, needs work)
The steepest tall wall found on the axis in the regional grid is near axis km 38 (36.7006, -122.0222): about 1,030 m of rise in 1.5 km, 34.5 degrees. This is a measurement from our grid, not a published figure, so do not put it in the cards without review.

    const RIM = { at: [36.6988, -121.9965], y: 60, look: [36.6895, -122.0318], lookY: -1500, reach: 0.55 };
    function rimDive(a: THREE.Vector3, b: THREE.Vector3, q1: THREE.Quaternion) {
      const r = ll(RIM.at[0], RIM.at[1], RIM.y), l = ll(RIM.look[0], RIM.look[1], RIM.lookY * dem.ve), path: THREE.Vector3[] = [];
      for (let i = 0; i <= 120; i++) {
        const s = i / 120, p = V();
        if (s < RIM.reach) p.lerpVectors(a, r, plunge(s / RIM.reach));
        else { const u = ease((s - RIM.reach) / (1 - RIM.reach)); p.lerpVectors(r, b, u); p.y = r.y + (b.y - r.y) * u ** 20; }
        p.y = Math.max(p.y, Math.max(dem.groundY(p.x, p.z), terrain.ground(p.x, p.z, 0)) + (i === 120 ? 0 : 1)); path.push(p);
      }
      return { path, keys: [{ q: qLook(r, l), a: 0.1, b: 0.46 }, { q: qLook(r, V(b.x, r.y - 900, b.z)), a: 0.56, b: 0.7 }, { q: q1, a: 0.88, b: 1 }] };
    }

Wiring:
- `Flight`: add `keys?: { q: THREE.Quaternion; a: number; b: number }[]`.
- `goTo`, before the `setWater` line: `const rim = from === 0 && i === 1 && drain === 1 && waterOn(); if (rim) { Object.assign(flight, rimDive(camera.position.clone(), target.pos, q1)); flight.dur = pace.dive * 1.55; }`, then `if (rim) setWater(flight.dur * 0.26, flight.dur * 0.54); else if (from === 0) ...`.
- `step`: use `ease(f.from === 0 && !f.keys ? ...)`, and `if (f.keys) for (const k of f.keys) qa.slerp(k.q, smooth((e - k.a) / (k.b - k.a))); else if (f.qm) ...`.

Type-checked and stepped through in a scratch copy at 1x. The camera stayed above ground (minimum clearance 2 m, near arrival). The view down the wall is strong. The leg from the rim to the canyon head is weak: it crosses plain shelf, and the refill was not visible in the stills. Following `dem.thalweg` for that leg should be better. Not tested at 2.5x, on phone, or as motion.

### 4. `src/terrain.ts`: softer shadows (optional, not tested)
`gSun=smoothstep(-14.,22.,e-s)` gives every shadow the same edge. Widening it with distance from the caster would need that distance stored in the shadow grid.

## Checks

- `npm run build` passes.
- `scripts/verify.mjs`, all four groups: 411 of 411 (stops 291, drained 55, functions 60, perf 5). No console or page errors. The groups were not merged, so the committed `verify-report.json` is still v3's.
- p95 frame time is 6.2 to 6.3 ms in every case (v3: 6.3 to 6.5). Average fps was 148 to 165 (v3: 164 to 165). The lowest was the desktop dive and refill at 148. With p95 flat, that means a few isolated long frames. The cause was not traced; other agents were using the laptop.
- The suite ran without the integration changes above.

## Not verified

- No real phone. The "phone" figures are emulated on an RTX 5060.
- Motion was judged from stills only: foam line, veil, god rays and drifting silt.
- The veil was viewed only on the stop 0 to 1 dive, not when the Water toggle moves the sea past the camera.
- Combination with the other lanes. New terrain colours will shift the drained balance; tune `L.sun.intensity` and `L.hemi.intensity` in the `above` branch of `updateOptics`.

## Honest visual notes

- Shadows and relief are clearly stronger, but the flat shelf is still broad tan. That colour comes from `terrain.ts`.
- Sunlit walls seen from close to the rim lean yellow.
- The top of the opening frame is still pale grey haze.
- Shadowed foreground close to the camera can go nearly black.
- From about 30 m down, some wave cross-hatching remains, and the sun patch clips to white.
- The veil is painterly, not a simulation of bubbles.
- The glow around small lures looks slightly blocky. The bloom code is unchanged from v3.
- In the two phone stills (stops 0 and 1), Snell's window falls mostly behind the top controls.
