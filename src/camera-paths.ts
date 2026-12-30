import * as THREE from 'three';
import type { Dem } from './data';

/**
 * Tour flights. Each flight is planned once, before it starts, as a track sampled at even time steps:
 * position plus heading, pitch and bank. Angles are planned instead of quaternions, so a turn never rolls by accident.
 *
 *   gorge   between underwater stops: off the wall, along the canyon axis below the rim, then in to the next wall
 *   dive    from the opening view: a curved glide to the water, through the surface, a look up at it, then the wall
 *   surface the way back to the opening view
 *   direct  anything else, such as returning from Free Explore
 */
export interface FlightPlan {
  kind: Kind; /** seconds */ dur: number;
  /** Camera at time fraction u, 0 to 1. */
  at(u: number, pos: THREE.Vector3, q: THREE.Quaternion): void;
  /** Share of the way covered at time fraction u. Drives the terrain detail swaps. */
  progress(u: number): number;
}
type Kind = 'gorge' | 'dive' | 'surface' | 'direct';
export interface FlightAsk {
  dem: Dem; /** highest ground known at a point, in world units */ ground: (x: number, z: number) => number;
  from: number; to: number; pos: THREE.Vector3; quat: THREE.Quaternion; end: THREE.Vector3; endQuat: THREE.Quaternion;
  /** The sea will be in place, so the dive passes through a surface. */ wet: boolean;
  /** Cruise height above the canyon floor in true metres, if the stop asks for one. */ height?: number;
  pace: { dive: number; hop: number };
}

const N = 300, RAD = Math.PI / 180, TAU = Math.PI * 2;
/** Share of a dive spent above the water. The sea has finished rising by then. */
const AIR = 0.66, WAIT = 0.1;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const near = (a: number, b: number) => a + ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI; // b, turned to the short way round from a
/** Eases from 0 to 1 with a given starting slope and a full stop at the end. */
const settle = (w: number, m: number) => m * (w * w * w - 2 * w * w + w) + 3 * w * w - 2 * w * w * w;
/** Constant cruise with soft ramps: r is the share of time spent in each ramp. */
const cruise = (u: number, r: number) => { const ramp = (t: number) => { const x = clamp(t / r, 0, 1); return r * (x ** 3 - x ** 4 / 2); }; return (u < 0.5 ? (u <= r ? ramp(u) : r / 2 + u - r) : 1 - r - (1 - u <= r ? ramp(1 - u) : r / 2 + 1 - u - r)) / (1 - r); };
/** Gaussian smoothing that leaves both ends where they are. */
function blur(a: Float64Array, s: number) {
  const n = a.length, o = a.slice(), R = Math.ceil(s * 3);
  for (let i = 1; i < n - 1; i++) { const r = Math.min(R, i, n - 1 - i); let v = 0, w = 0; for (let k = -r; k <= r; k++) { const g = Math.exp((-k * k) / (2 * s * s)); v += o[i + k] * g; w += g; } a[i] = v / w; }
}

/** One row per time step. */
class Track {
  readonly x = new Float64Array(N + 1); readonly y = new Float64Array(N + 1); readonly z = new Float64Array(N + 1);
  readonly yaw = new Float64Array(N + 1); readonly pitch = new Float64Array(N + 1); readonly roll = new Float64Array(N + 1);
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  aim(i: number, dx: number, dy: number, dz: number) { const h = Math.hypot(dx, dz); this.yaw[i] = h > 1e-6 ? Math.atan2(-dx, -dz) : i ? this.yaw[i - 1] : 0; this.pitch[i] = Math.atan2(dy, h); }
  unwrap() { for (let i = 1; i <= N; i++) this.yaw[i] = near(this.yaw[i - 1], this.yaw[i]); }
  /** Raise the track wherever it comes closer to the ground than `clear`, with a long run-in, so the camera climbs over ridges instead of hopping. */
  lift(ground: FlightAsk['ground'], clear: number) {
    const { x, y, z } = this, low = new Float64Array(N + 1), up = new Float64Array(N + 1), W = 34, flat = 5, d0 = (i: number, e: number) => Math.hypot(x[i] - x[e], y[i] - y[e], z[i] - z[e]);
    for (let i = 0; i <= N; i++) low[i] = ground(x[i], z[i]) + Math.min(clear, 0.2 + 0.16 * Math.min(d0(i, 0), d0(i, N)));
    for (let i = 0; i <= N; i++) { const need = low[i] - y[i]; if (need > 0) for (let k = Math.max(0, i - W); k <= Math.min(N, i + W); k++) up[k] = Math.max(up[k], need * (1 - smooth((Math.abs(k - i) - flat) / (W - flat)))); }
    blur(up, 3); for (let i = 0; i <= N; i++) up[i] *= smooth(Math.min(i, N - i) / (N * 0.14)); // no lift left at either end, so the camera lands exactly where the stop holds it
    for (let i = 1; i < N; i++) y[i] = Math.max(y[i] + up[i], low[i]);
  }
  /** Lean into turns, like a vehicle. dur in seconds. */
  bank(dur: number, most: number) {
    for (let i = 1; i < N; i++) { const rate = ((this.yaw[i + 1] - this.yaw[i - 1]) * N) / (2 * dur); this.roll[i] = most * Math.tanh(rate * 1.1) * smooth(i / N / 0.2) * smooth((1 - i / N) / 0.2); } blur(this.roll, 9);
  }
  /** Peak turn rate in degrees per second. */
  spin(dur: number) { let m = 0; for (let i = 3; i <= N; i++) m = Math.max(m, Math.abs(this.yaw[i] - this.yaw[i - 3])); return (m * N) / (3 * dur * RAD); }
  /** Leave the start attitude by time a and reach the end attitude from time b to c. */
  join(q0: THREE.Quaternion, q1: THREE.Quaternion, a: number, b: number, c = 1) {
    this.unwrap(); const s = this.e.setFromQuaternion(q0).clone(), t = this.e.setFromQuaternion(q1).clone(), sy = near(this.yaw[0], s.y), ty = near(this.yaw[Math.round(((b + c) / 2) * N)], t.y);
    for (let i = 0; i <= N; i++) {
      const u = i / N, k = 1 - smooth(u / a), m = smooth((u - b) / (c - b));
      this.yaw[i] += (sy - this.yaw[i]) * k; this.pitch[i] += (s.x - this.pitch[i]) * k; this.yaw[i] += (ty - this.yaw[i]) * m; this.pitch[i] += (t.x - this.pitch[i]) * m;
    }
    blur(this.yaw, 13); blur(this.pitch, 8); return s.z;
  }
  plan(kind: Kind, dur: number, roll0: number, progress: (u: number) => number): FlightPlan {
    for (let i = 0; i <= N; i++) this.roll[i] += roll0 * (1 - smooth(i / N / 0.25)); // a flight can start from the middle of another one
    const cut = (a: Float64Array, u: number) => { const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i, b = a[i], c = a[i + 1], p = i ? a[i - 1] : b, n = i + 2 <= N ? a[i + 2] : c; return b + 0.5 * t * (c - p + t * (2 * p - 5 * b + 4 * c - n + t * (3 * (b - c) + n - p))); };
    return { kind, dur, progress, at: (u, pos, q) => { pos.set(cut(this.x, u), cut(this.y, u), cut(this.z, u)); q.setFromEuler(this.e.set(cut(this.pitch, u), cut(this.yaw, u), cut(this.roll, u))); } };
  }
}

/** Canyon axis with its small kinks smoothed out. Index is fractional, one step per 250 m, down-canyon. */
function axisLine(dem: Dem, sigma: number) {
  const tw = dem.thalweg, n = tw.length, x = Float64Array.from(tw, (p) => p.x), z = Float64Array.from(tw, (p) => p.z), y = Float64Array.from(tw, (p) => dem.groundY(p.x, p.z)); blur(x, sigma); blur(z, sigma);
  for (let i = 0; i < n; i++) y[i] = dem.groundY(x[i], z[i]); blur(y, 3);
  return (f: number) => { const k = clamp(f, 0, n - 1.001), j = k | 0, t = k - j, m = (a: Float64Array) => a[j] + (a[j + 1] - a[j]) * t; return { x: m(x), y: m(y), z: m(z) }; };
}
const closest = (dem: Dem, p: THREE.Vector3) => { let best = 0, d = Infinity; dem.thalweg.forEach((t, i) => { const q = Math.hypot(t.x - p.x, t.z - p.z); if (q < d) { d = q; best = i; } }); return { i: best, d }; };

function gorge(o: FlightAsk, ia: number, ib: number): FlightPlan {
  const { dem, pos: a, end: b } = o, ve = dem.ve, t = new Track(), L = Math.max(250, Math.abs(ib - ia) * 250), way = Math.sign(ib - ia) || 1, T = axisLine(dem, clamp(L / 9000, 1.6, 6));
  let dur = o.pace.hop * clamp(1 + (L - 5000) / 32000, 1, 1.65), F = (d: number) => ia + (ib - ia) * d, reach = Math.min(L * 0.55, 2600), base = o.height ?? clamp(L * 0.016, 150, 320);
  // Height above the floor: as asked, but always well below the lower of the two walls.
  const M = 60, high = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) {
    const p = T(F(i / M)), q = T(F(i / M) + 2), r = T(F(i / M) - 2), h = Math.hypot(q.x - r.x, q.z - r.z) || 1, nx = -(q.z - r.z) / h, nz = (q.x - r.x) / h; let l = 0, m = 0;
    for (let s = 300; s <= 3000; s += 300) { l = Math.max(l, dem.groundY(p.x + nx * s, p.z + nz * s) - p.y); m = Math.max(m, dem.groundY(p.x - nx * s, p.z - nz * s) - p.y); }
    high[i] = clamp(Math.min(l, m) * 0.5, 90 * ve, base * ve);
  }
  blur(high, 4); const H = (d: number) => { const f = clamp(d, 0, 1) * M, j = Math.min(M - 1, f | 0); return high[j] + (high[j + 1] - high[j]) * (f - j); };
  const A = T(ia), B = T(ib), ya = A.y + H(0), yb = B.y + H(1);
  for (let i = 0; i <= N; i++) {
    const d = cruise(i / N, 0.36), p = T(F(d)), ka = (1 - clamp((d * L) / reach, 0, 1)) ** 2.6, kb = (1 - clamp(((1 - d) * L) / reach, 0, 1)) ** 2.6;
    t.x[i] = p.x + (a.x - A.x) * ka + (b.x - B.x) * kb; t.z[i] = p.z + (a.z - A.z) * ka + (b.z - B.z) * kb; t.y[i] = p.y + H(d) + (a.y - ya) * ka + (b.y - yb) * kb;
  }
  t.lift(o.ground, 70 * Math.min(ve, 1.6));
  // Look down the canyon to where the axis goes next, so bends open up ahead and the walls slide by on both sides.
  const lead = clamp(L * 0.12, 900, 2600);
  for (let i = 0; i <= N; i++) { const d = cruise(i / N, 0.36), q = T(F(d) + (way * lead) / 250); t.aim(i, q.x - t.x[i], 0, q.z - t.z[i]); t.pitch[i] = clamp(Math.atan2(q.y + H(d) * 0.75 - t.y[i], lead), -11 * RAD, 4 * RAD); }
  t.unwrap(); blur(t.yaw, 9); blur(t.pitch, 9); const roll0 = t.join(o.quat, o.endQuat, 0.42, 0.55);
  dur *= clamp(t.spin(dur) / 55, 1, 1.4); t.bank(dur, 9 * RAD); // a flight that ends in a long turn takes a little longer
  return t.plan('gorge', dur, roll0, (u) => cruise(u, 0.36));
}

/** Down through the surface, or the same way back up. The curve is built once and read in either direction. */
function dive(o: FlightAsk, up: boolean): FlightPlan {
  const { dem } = o, t = new Track(), sky = up ? o.end : o.pos, deep = up ? o.pos : o.end, qDeep = up ? o.quat : o.endQuat, dur = o.pace.dive, Ta = dur * (AIR - WAIT), Tu = dur * (1 - AIR);
  const view = new THREE.Vector3(0, 0, -1).applyQuaternion(qDeep).setY(0).normalize(), chord = deep.clone().sub(sky).setY(0), far = chord.length(); chord.normalize();
  const dir = chord.clone().add(view).setY(0); if (dir.lengthSq() < 0.05) dir.copy(chord); dir.normalize(); // heading when the camera meets the water: part way into the final turn
  const X = deep.clone().addScaledVector(dir, -130).setY(0), P1 = sky.clone().addScaledVector(chord, far * 0.38), arm = far * 0.24, P2 = X.clone().addScaledVector(dir, -arm), H = sky.y, D = -deep.y;
  const vy = 15 * dem.ve, vh = 42, cy = (vy * Ta) / (1.5 * H), ch = (vh * Ta) / (4.5 * arm); // speeds at the surface, shared by both halves so there is no jolt
  const put = (i: number, u: number) => {
    if (u < AIR) {
      const w = clamp((u - WAIT) / (AIR - WAIT), 0, 1), s = 1.5 * w * w - 0.5 * w * w * w, k = 1 - ((1 - s) ** 2.3 * (1 - ch) + ch * (1 - s)), j = 1 - k, c = [j * j * j, 3 * j * j * k, 3 * j * k * k, k * k * k];
      t.x[i] = c[0] * sky.x + c[1] * P1.x + c[2] * P2.x + c[3] * X.x; t.z[i] = c[0] * sky.z + c[1] * P1.z + c[2] * P2.z + c[3] * X.z; t.y[i] = H * ((1 - s) ** 3 * (1 - cy) + cy * (1 - s));
    } else { const w = (u - AIR) / (1 - AIR), h = settle(w, clamp((vh * Tu) / 130, 0, 2)), v = settle(w, clamp((vy * Tu) / D, 0, 2)); t.x[i] = X.x + (deep.x - X.x) * h; t.z[i] = X.z + (deep.z - X.z) * h; t.y[i] = -D * v; }
  };
  for (let i = 0; i <= N; i++) put(i, up ? 1 - i / N : i / N);
  t.lift(o.ground, 12);
  const rise = 47 * RAD; let roll0: number;
  if (up) { // hold the view, tilt up to the bright surface, then turn back to the canyon once clear of the water
    const e = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(o.quat), top = 1 - AIR;
    for (let i = 0; i <= N; i++) { const u = i / N; t.yaw[i] = e.y; t.pitch[i] = e.x + (o.wet ? (rise - 8 * RAD - e.x) * smooth(u / (top * 0.62)) : 0); }
    roll0 = t.join(o.quat, o.endQuat, 0.01, top * 0.66, 0.62);
  } else {
    const on = Math.round(AIR * N), step = Math.round(0.07 * N);
    for (let i = 0; i <= N; i++) { const j = Math.min(i, on - 1), k = Math.min(j + step, on); t.aim(i, t.x[k] - t.x[j], t.y[k] - t.y[j], t.z[k] - t.z[j]); if (i > on - step && o.wet) t.pitch[i] = Math.max(t.pitch[i], -7 * RAD); }
    t.unwrap(); blur(t.yaw, 8); blur(t.pitch, 8);
    // Just under the surface, look up: Snell's window, with the sun and the waves in it.
    if (o.wet) for (let i = on; i <= N; i++) t.pitch[i] += (rise - t.pitch[i]) * smooth((i / N - AIR - 0.005) / 0.12);
    roll0 = t.join(o.quat, o.endQuat, 0.42, o.wet ? AIR + 0.14 : AIR - 0.06, 0.985);
  }
  t.bank(dur, 7 * RAD);
  return t.plan(up ? 'surface' : 'dive', dur, roll0, up ? (u) => smooth((u - 0.2) / 0.8) : (u) => smooth(u / 0.8));
}

function direct(o: FlightAsk): FlightPlan {
  const t = new Track(), { pos: a, end: b } = o, L = a.distanceTo(b), dur = o.pace.hop * clamp(L / 8000, 0.6, 1.5);
  for (let i = 0; i <= N; i++) { const e = cruise(i / N, 0.45), l = new THREE.Vector3().lerpVectors(a, b, e); t.x[i] = l.x; t.y[i] = b.y < a.y ? b.y + (a.y - b.y) * (1 - e) ** 2 : a.y + (b.y - a.y) * (1 - (1 - e) ** 2); t.z[i] = l.z; }
  t.lift(o.ground, 40); const s = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(o.quat); t.yaw.fill(s.y); t.pitch.fill(s.x);
  return t.plan('direct', dur, t.join(o.quat, o.endQuat, 0.01, 0.05), (u) => cruise(u, 0.45));
}

export function planFlight(o: FlightAsk): FlightPlan {
  // The dive is a long glide, so it needs room. From almost straight above, drop down directly.
  if (o.from === 0 && o.to > 0 && o.pos.y > 2000 && Math.hypot(o.end.x - o.pos.x, o.end.z - o.pos.z) > 3000) return dive(o, false);
  if (o.to === 0 && o.pos.y < 0) return dive(o, true);
  if (o.to > 0) { const a = closest(o.dem, o.pos), b = closest(o.dem, o.end); if (a.d < 2500 && a.i !== b.i && o.pos.y < 0 && o.pos.y < o.dem.groundY(o.dem.thalweg[a.i].x, o.dem.thalweg[a.i].z) + 900 * o.dem.ve) return gorge(o, a.i, b.i); }
  return direct(o);
}
