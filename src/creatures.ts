import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './noise';
import { G } from './optics';
import { ball, crag, fan, glowing, glowMat, instances, loft, Motes, noise3, rng, scatter, Sheet, skin, swim, Tube, V } from './shapes';

export type CreatureId = 'sediment' | 'larvacean' | 'barreleye' | 'vampire' | 'comb' | 'clams' | 'coral' | 'siphonophore' | 'octopus' | 'phantom' | 'dragonfish' | 'whalefall' | 'angler';

/** Models face +x with y up. Seafloor models sit on y = 0. stops.ts scales each one to a plausible real size. */
export interface Model {
  root: THREE.Group; update(t: number): void;
  /** Label height, focal point and approximate radius, in model units. */
  labelY: number; focus: THREE.Vector3; radius: number;
  /** True if the animal makes its own light. */
  glows: boolean;
  /** Slow travel of the whole animal, in model units. Starts at rest at the origin, so t = 0 is the composed still frame. */
  rove?: Rove;
}
type Rove = (t: number, o: THREE.Object3D) => void;
export interface Site { ground: (x: number, z: number) => number; rock: THREE.Material; low: boolean }
const { sin, cos, PI, max, min, pow, abs, exp, sqrt, round } = Math, TAU = PI * 2, DS = THREE.DoubleSide;
const smooth = (x: number, a: number, b: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wetBlack = () => new THREE.MeshPhysicalMaterial({ color: '#030405', roughness: 0.12, specularIntensity: 0.8 });
const euler = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
type Inst = { p: THREE.Vector3; q?: THREE.Quaternion; s: number | THREE.Vector3; c?: THREE.Color };

/** Hold station with a slow, never-repeating drift: reach along x, y and z, then yaw and roll in radians. w sets the pace. */
const hover = (x: number, y: number, z: number, yaw = 0, roll = 0, w = 0.3): Rove => (t, o) => {
  o.position.set(x * (0.78 * sin(t * w) + 0.22 * sin(t * w * 2.17)), y * (0.75 * sin(t * w * 1.37) + 0.25 * sin(t * w * 2.9)), z * sin(t * w * 0.73));
  o.rotation.set(roll * sin(t * w * 0.9), yaw * sin(t * w * 0.61), roll * 0.7 * sin(t * w * 1.13));
};
/**
 * Closed oval lap, always nose first. A and B are the half axes along and across, th0 the starting point on the oval, and
 * dir the side it turns toward (+1 is +z). The oval is placed so the animal sits at the origin facing +x when t = 0.
 * `curve` receives the bend of the path, so a long body can lie along it.
 */
function lap(A: number, B: number, th0: number, dir: number, period: number, rise: number, curve?: { value: number }): Rove {
  const h = (a: number) => Math.atan2(dir * B * sin(a), A * cos(a)), h0 = h(th0), c = cos(h0), s = sin(h0);
  return (t, o) => {
    const a = th0 + (t / period) * TAU, dx = A * (sin(a) - sin(th0)), dz = dir * B * (cos(th0) - cos(a));
    o.position.set(dx * c + dz * s, rise * sin((t / period) * TAU * 1.7), dz * c - dx * s); o.rotation.set(0, h0 - h(a), 0.05 * sin((t / period) * TAU * 1.7 + 0.9) - 0.05 * sin(0.9));
    if (curve) curve.value = dir * 0.5 * Math.tanh((A * B) / pow((A * cos(a)) ** 2 + (B * sin(a)) ** 2, 1.5));
  };
}

function larvacean(low: boolean): Model {
  const root = new THREE.Group(), r = rng(5);
  // Outer house: a slack, lumpy veil. It is thin enough to see mostly by its folds and the snow it has caught.
  const lumps = (u: number, v: number) => { const a = u * TAU, b = (v - 0.5) * PI, x = cos(a) * cos(b), y = sin(b), z = sin(a) * cos(b); return 1 + 0.20 * (noise3(x * 1.5 + 3, y * 1.5, z * 1.5) + 0.45 * noise3(x * 3.4, y * 3.4 + 3, z * 3.4) + 0.16 * noise3(x * 8, y * 8, z * 8 + 3)); };
  const drape = (u: number, v: number, t: number, o: THREE.Vector3, lump = lumps(u, v)) => {
    const a = u * TAU, b = (v - 0.5) * PI, x = cos(a) * cos(b), y = sin(b), z = sin(a) * cos(b), n = 1.02 * (lump + 0.020 * sin(t * 0.7 + x * 3 + y * 4)); o.set(x * n * 1.10, y * n * 0.88 + 0.03 * y * y, z * n);
  };
  const veil = (o: number, e: number) => skin({ color: '#a9c3cc', opacity: o, edge: e, edgePower: 3.4, side: DS, rough: 0.5, spec: 0.22, through: 0.42, bump: 0.012, bumpScale: 6 });
  const nu = low ? 72 : 112, nv = low ? 40 : 60, still: number[] = [], house = new THREE.Group(); root.add(house); // the lumps never change, so each is worked out once
  const outer = new Sheet(nu, nv, (u, v, t, o) => { const k = round(u * nu) * (nv + 1) + round(v * nv); drape(u, v, t, o, (still[k] ??= lumps(u, v))); }, veil(0.008, 0.26), true); outer.mesh.renderOrder = 9; house.add(outer.mesh);
  const crumbs: Inst[] = [], o = V(), n = low ? 1500 : 5200;
  for (let i = 0; i < n; i++) {
    const b = Math.asin(r() * 2 - 1), a = r() * TAU, c = noise3(cos(a) * cos(b) * 2.6 + 7, sin(b) * 2.6, sin(a) * cos(b) * 2.6); if (c < -0.05 && r() > 0.22) continue;
    drape(a / TAU, b / PI + 0.5, 0, o); o.multiplyScalar(0.90 + 0.115 * sqrt(r())); const s = 0.0019 + 0.0072 * pow(r(), 7); crumbs.push({ p: o.clone(), q: euler(r() * 6, r() * 6, r() * 6), s: V(s * (0.8 + r()), s * (0.5 + r() * 0.6), s) });
  }
  house.add(instances(new THREE.IcosahedronGeometry(1, 0), skin({ color: '#a59d88', rough: 0.95, through: 0.30 }), crumbs));
  // Inner filter: a pair of coiled, ribbed chambers that meet on the midline.
  const inner = new THREE.Group(); root.add(inner);
  const lobe = skin({ color: '#c3dbe2', opacity: 0.014, edge: 0.36, edgePower: 2.6, side: DS, rough: 0.35, through: 0.55 }), ribM = skin({ color: '#d7e8ec', opacity: 0.085, edge: 0.05, through: 0.5, rough: 0.4 }), ribs: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const mid = (u: number, q: THREE.Vector3) => { const a = -0.95 + u * TAU * 1.18, R = 0.262 * (1 - 0.70 * u); return q.set(s * (0.315 - cos(a) * R), 0.17 + sin(a) * R, 0.05 * sin(u * 3)); }, rad = (u: number) => (0.150 * (1 - 0.62 * u) + 0.006) * pow(min(1, (1 - u) * 14 + 0.05), 0.5) * (0.35 + 0.65 * smooth(u, 0, 0.16));
    const c = V(), d = V(), side = V(), shell = (u: number, a: number, q: THREE.Vector3, k = 1) => { mid(u, c); mid(min(1, u + 0.01), d); mid(max(0, u - 0.01), side); d.sub(side).normalize(); const R = rad(u) * k; q.set(c.x - d.y * cos(a) * R, c.y + d.x * cos(a) * R, c.z + sin(a) * R * 1.25); };
    const m = new Sheet(low ? 90 : 150, 26, (u, v, _t, q) => shell(u, v * TAU, q), lobe).mesh; m.renderOrder = 7; inner.add(m);
    for (let i = 0; i < 9; i++) ribs.push(new Tube(low ? 60 : 110, 3, (t) => 0.0014 * (1 - 0.4 * t), ribM).update((t, q) => shell(t * 0.985, (i / 9) * TAU + 0.2, q)).geo);
    for (let i = 1; i < 34; i++) ribs.push(new Tube(18, 3, () => 0.0007, ribM).update((t, q) => shell(i / 35, t * TAU, q)).geo);
    ribs.push(new Tube(30, 5, (t) => 0.010 * (1 - 0.35 * t), ribM).update((t, q) => q.set(s * (0.02 + 0.13 * t * t), -0.13 + 0.17 * t, 0.03)).geo);
  }
  const rb = new THREE.Mesh(mergeGeometries(ribs), ribM); rb.renderOrder = 8; inner.add(rb);
  // The animal itself, up to about 9 cm: a small trunk and a broad, slowly beating tail.
  const a = new THREE.Group(); a.position.set(0.03, -0.15, 0.02); a.scale.setScalar(0.30); root.add(a);
  a.add(new THREE.Mesh(loft([[-0.14, 0, 0], [-0.11, 0.070, 0.066], [-0.02, 0.105, 0.092, 0.006], [0.08, 0.088, 0.078, 0.004], [0.15, 0.050, 0.052, -0.012], [0.185, 0.022, 0.030, -0.022], [0.19, 0, 0, -0.022]], 36, 26), skin({ color: '#c9ad8c', tint: '#8f5230', mottle: 0.5, mottleScale: 9, opacity: 0.62, edge: 0.30, through: 0.40, rough: 0.28, spec: 0.7 })),
    ball(0.048, skin({ color: '#b4481a', tint: '#6f2408', mottle: 0.5, mottleScale: 30, through: 0.35, rough: 0.4 }), -0.05, -0.012, 0), ball(0.030, skin({ color: '#cf8a45', through: 0.35, rough: 0.4 }), 0.035, 0.020, 0.012), ball(0.007, wetBlack(), 0.12, 0.030, 0.034, 8));
  const spine = (u: number, t: number, q: THREE.Vector3) => q.set(-0.01 - u * 0.80 + 0.10 * u * u, -0.075 - 0.34 * sin(u * 1.5) * u - 0.05 * u + sin(u * 6.2 - t * 2.6) * 0.085 * u, 0.03 * sin(u * 5 - t * 2.6 + 1) * u), tp = V();
  const tail = new Sheet(60, 10, (u, v, t, q) => { spine(u, t, tp); const e = (v - 0.5) * 2, w = 0.150 * pow(max(0, sin(min(1, u * 1.02 + 0.06) * PI)), 0.5) + 0.004; q.set(tp.x, tp.y + 0.012 * e * e * sin(u * 14 - t * 2.6), tp.z + e * w); }, skin({ color: '#bfd3d8', opacity: 0.16, edge: 0.42, side: DS, through: 0.55, rough: 0.25, spec: 0.7 }));
  const core = new Tube(44, 7, (t) => 0.020 * (1 - t * 0.75), skin({ color: '#d3bd9b', opacity: 0.8, through: 0.45 })); a.add(tail.mesh, core.mesh);
  // Marine snow drawn through the outer house, down the throat between the lobes, and into one of the two filters.
  const flow = Array.from({ length: low ? 70 : 170 }, (_, i) => { const y = r() * 1.7 - 0.7, k = sqrt(max(0, 1 - y * y)), g = r() * TAU; return { p: V(cos(g) * k * 1.05, y * 0.85, sin(g) * k * 0.95), s: i % 2 ? 1 : -1, ph: r(), v: 0.045 + 0.035 * r(), w: r() * TAU }; }), snow = new Motes(flow.length, () => 0.005 + 0.010 * pow(r(), 3), '#e6dcc4', 0.7); root.add(snow.mesh);
  const drink = (t: number) => { flow.forEach((q, i) => { const k = (q.ph + t * q.v) % 1, a1 = k * k * (1.6 - 0.6 * k), m = 1 - a1, sw = 0.05 * sin(t * 0.8 + q.w) * m; snow.set(i, q.p.x * m * m + 2 * m * a1 * q.p.x * 0.15 + a1 * a1 * q.s * 0.31 + sw, q.p.y * m * m - 2 * m * a1 * 0.16 + a1 * a1 * 0.15, q.p.z * m * m + 0.04 * a1 + sw * cos(q.w), smooth(k, 0, 0.15) * smooth(1 - k, 0, 0.10)); }); snow.flush(); };
  return { root, labelY: 0.98, focus: V(), radius: 0.95, glows: false, rove: hover(0.09, 0.06, 0.08, 0.14, 0.05, 0.25), update(t) {
    outer.update(t); tail.update(t); core.update((u, q) => { spine(u, t, q); }); drink(t); a.rotation.z = 0.05 * sin(t * 2.6 + 0.8); // the trunk rocks against the tail
    const p = sin(t * 1.3), q = sin(t * 1.3 - 0.7); house.scale.set(1 + 0.018 * q, 1 - 0.022 * q, 1 + 0.018 * q); inner.scale.set(1 + 0.026 * p, 1 + 0.034 * sin(t * 1.3 + 0.6), 1 + 0.045 * p); } };
}

/** Membrane fin material: rays and thin webbing come from the vertex colours that fan() writes. */
const finSkin = (color: string, opacity: number, o: Partial<Parameters<typeof skin>[0]> = {}) => skin({ color, opacity, edge: 0.10, side: DS, vertexColors: true, rough: 0.5, spec: 0.4, through: 0.35, ...o });

function barreleye(): Model {
  const root = new THREE.Group(), w: [number, number, number, number] = [0.035, 2.8, 1.1, -0.2];
  // Deep, blunt body in large dark scales, ending in a short tail stalk.
  const flesh = skin({ color: '#241912', tint: '#0f0b09', mottle: 0.5, mottleScale: 4, scales: [15, 5.6, 0.42, 0.12], rough: 0.50, spec: 0.55, bump: 0.0022, bumpScale: 34, coat: 0.12, wave: w });
  root.add(new THREE.Mesh(loft([[-0.98, 0.060, 0.020, 0.01], [-0.84, 0.082, 0.042, 0.01], [-0.62, 0.155, 0.090], [-0.32, 0.262, 0.158, -0.005], [-0.06, 0.300, 0.196, -0.005], [0.12, 0.262, 0.205, -0.045], [0.32, 0.200, 0.190, -0.105], [0.52, 0.158, 0.156, -0.142], [0.68, 0.112, 0.112, -0.168], [0.79, 0.068, 0.070, -0.176], [0.855, 0.034, 0.038, -0.172], [0.868, 0, 0, -0.172]], 110, 56), flesh));
  // Fluid-filled transparent shield: only its outline and highlights are visible.
  const dome = new THREE.Mesh(loft([[-0.16, 0, 0, 0.225], [-0.10, 0.070, 0.085, 0.205], [0.06, 0.205, 0.180, 0.125], [0.28, 0.290, 0.222, 0.045], [0.48, 0.272, 0.206, -0.008], [0.64, 0.200, 0.160, -0.060], [0.755, 0.110, 0.102, -0.115], [0.825, 0, 0, -0.150]], 64, 48), skin({ color: '#b9d3d8', opacity: 0.010, edge: 0.30, edgePower: 3.6, rough: 0.04, spec: 1, coat: 1, through: 0.28 })); dome.renderOrder = 9; root.add(dome);
  // Tissue under the shield: a pale membrane between the eyes and the dark floor they stand on.
  root.add(new THREE.Mesh(loft([[0.10, 0, 0, 0.02], [0.18, 0.105, 0.012, 0.02], [0.34, 0.120, 0.014, -0.02], [0.50, 0.060, 0.010, -0.06], [0.58, 0, 0, -0.08]], 24, 14), skin({ color: '#8b8072', tint: '#3a2f26', mottle: 0.6, mottleScale: 16, opacity: 0.55, edge: 0.2, through: 0.3 })));
  const eyes = new THREE.Group(); eyes.position.set(0.35, -0.01, 0); root.add(eyes);
  const barrel = skin({ color: '#2b2d2a', tint: '#0a0b0a', mottle: 0.75, mottleScale: 13, rough: 0.34, spec: 0.8, coat: 0.2 }), iris = skin({ color: '#7d8a74', rough: 0.25, spec: 1, coat: 0.4 }), lens = new THREE.MeshPhysicalMaterial({ color: '#0c3d22', roughness: 0.06, specularIntensity: 1, clearcoat: 1, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#3f9a5c') });
  const tubeG = new THREE.LatheGeometry([[0, -0.085], [0.052, -0.080], [0.080, -0.050], [0.090, -0.010], [0.084, 0.040], [0.074, 0.085], [0.074, 0.112], [0.066, 0.120]].map((q) => new THREE.Vector2(...(q as [number, number]))), 40);
  for (const s of [1, -1]) { const e = new THREE.Group(); e.position.z = s * 0.093; e.rotation.set(s * 0.07, 0, -0.05); e.scale.setScalar(1.2); const l = ball(0.070, lens, 0, 0.112, 0, 36), ring = new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.0055, 10, 44), iris); l.scale.y = 0.86; ring.rotation.x = PI / 2; ring.position.y = 0.116; e.add(new THREE.Mesh(tubeG, barrel), l, ring); eyes.add(e); }
  // The two dark spots above the mouth are nostrils, not eyes.
  for (const s of [1, -1]) { const n = ball(0.017, wetBlack(), 0.800, -0.128, s * 0.060, 16); n.scale.set(1.25, 0.9, 0.6); n.position.set(0.735, -0.092, s * 0.066); root.add(n); }
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0065, 10, 28), skin({ color: '#4a382d', rough: 0.45 })); lip.position.set(0.860, -0.174, 0); lip.rotation.y = PI / 2; lip.scale.set(1.1, 0.62, 1); root.add(lip);
  const tm = finSkin('#3a2c23', 0.50, { wave: w }), fm = finSkin('#3a2c23', 0.50), add = (g: THREE.BufferGeometry, m = tm) => { const q = new THREE.Mesh(g, m); root.add(q); return q; };
  // Forked tail, then dorsal and anal fins set far back.
  for (const s of [1, -1]) add(fan(10, (u) => [-0.96, 0.01 + s * (0.004 + 0.050 * u), -1.18 - 0.22 * pow(u, 1.3), 0.01 + s * (0.05 + 0.32 * u)], 0.012 * s, 0.04));
  add(fan(11, (u) => { const x = -0.40 - u * 0.34; return [x, 0.225 - 0.36 * u * 0.34, x - 0.10 - 0.13 * u, 0.225 + 0.21 * pow(1 - u, 0.6) + 0.03]; }, 0.015)); add(fan(12, (u) => { const x = -0.40 - u * 0.36; return [x, -0.225 + 0.36 * u * 0.34, x - 0.10 - 0.12 * u, -0.245 - 0.20 * pow(1 - u, 0.6)]; }, 0.015));
  const pect: THREE.Group[] = [];
  for (const s of [1, -1]) for (const [x, y, k, n] of [[0.02, -0.165, 1, 15], [-0.30, -0.205, 0.86, 9]] as const) {
    const g = new THREE.Group(), q = new THREE.Mesh(fan(n, (u) => { const a = 0.35 + u * 1.75, L = (0.44 - 0.10 * abs(u - 0.4)) * k; return [-0.09 * u, 0, -0.09 * u - cos(a) * L * 0.8 + 0.10, sin(a) * L]; }, 0.07, 0.04), fm);
    q.rotation.x = s * PI / 2; g.position.set(x, y, s * 0.165); g.add(q); g.userData.s = s; pect.push(g); root.add(g);
  }
  return { root, labelY: 0.48, focus: V(-0.05, -0.02, 0), radius: 1.05, glows: false, rove: hover(0.42, 0.10, 0.22, 0.20, 0.04, 0.21), update(t) {
    // Mostly gazing straight up with small corrections. Every 14 s the eyes roll forward to follow something down to the mouth.
    const c = (t % 14) / 14, k = smooth(c, 0.50, 0.66) * (1 - smooth(c, 0.84, 0.99)); eyes.rotation.z = -1.25 * k + 0.07 * sin(t * 0.8) * (1 - k); eyes.rotation.x = 0.05 * sin(t * 0.53);
    // Pectorals and pelvics scull in turn: a sweep, then a feathering twist a quarter beat later.
    pect.forEach((g, i) => { const b = t * 1.5 + (i % 2) * 0.9 + (i > 1 ? PI : 0), q = i % 2 ? 0.6 : 1; g.rotation.x = g.userData.s * (0.24 + 0.26 * q * sin(b)); g.rotation.z = 0.20 * q * sin(b + 1.4); g.rotation.y = g.userData.s * 0.12 * q * sin(b + 0.7); }); } };
}

function vampire(low: boolean): Model {
  const root = new THREE.Group(); root.position.x = 0.30; const velvet = (c: string, o: Partial<Parameters<typeof skin>[0]> = {}) => skin({ color: c, tint: '#160605', mottle: 0.55, mottleScale: 4.5, rough: 0.72, spec: 0.28, sheen: 0.16, sheenColor: '#8a4440', bump: 0.0045, bumpScale: 17, through: 0.06, ...o }), body = velvet('#260b0b'), breath = { value: 0 };
  // Short, gelatinous mantle: rounded behind, easing into the head without a neck.
  root.add(new THREE.Mesh(loft([[-0.34, 0.215, 0.225], [-0.22, 0.255, 0.265], [-0.08, 0.270, 0.282], [0.08, 0.262, 0.268], [0.24, 0.232, 0.236], [0.38, 0.172, 0.174], [0.47, 0.100, 0.100], [0.515, 0.040, 0.040], [0.522, 0, 0]], 72, 52, (x, a) => 0.030 * noise3(x * 4, cos(a) * 1.5, sin(a) * 1.5) + 0.010 * noise3(x * 13, cos(a) * 4, sin(a) * 4)), velvet('#260b0b', { swell: { u: breath, x: [-0.10, 0.16] } })));
  // Ear-like fins: thick at the root, thin at the rim. They do most of the swimming.
  const fm = velvet('#32110f', { side: DS, through: 0.16 }), fins = [1, -1].map((s) => new Sheet(26, 18, (u, v, t, o) => {
    const a = -0.30 + u * 2.75, L = 0.45 * pow(max(0, sin((u * 0.94 + 0.03) * PI)), 0.75), k = v * L, flap = sin(t * 1.5 - v * 1.5 + 0.35 * cos(a)) * 0.46 * v + 0.42; o.set(0.30 + (0.5 - u) * 0.20 * (1 - v) + cos(a) * k * 0.62, 0.05 + sin(flap) * k + 0.03 * v * sin(u * 7 + t), s * (0.165 + sin(a) * k * cos(flap)));
  }, fm)); fins.forEach((f) => root.add(f.mesh));
  const lid = velvet('#38140f'), eyeM = new THREE.MeshPhysicalMaterial({ color: '#081a2c', roughness: 0.08, specularIntensity: 1, clearcoat: 1, sheen: 0.12, sheenColor: new THREE.Color('#5fa8d8') });
  for (const s of [1, -1]) { const e = new THREE.Group(); e.position.set(-0.17, 0.045, s * 0.232); e.rotation.y = s * 0.14; const rim = new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.017, 14, 40), lid), pu = ball(0.040, wetBlack(), 0, 0, s * 0.030, 24); rim.position.z = s * 0.026; pu.scale.z = 0.75; e.add(ball(0.070, eyeM, 0, 0, 0, 32), rim, pu); root.add(e); }
  // Eight arms joined almost to their tips by a deep web, like an umbrella that slowly fills and empties.
  const L = 1.30, spread = (u: number, t: number) => 0.215 + 0.44 * pow(sin(min(1, u * 0.92) * PI * 0.60), 1.35) * (1 + 0.13 * sin(t * 0.8 - u * 2.2)) - 0.13 * pow(u, 3);
  const arm = (a: number, u: number, t: number, o: THREE.Vector3, web = 0) => { const aa = a + 0.05 * sin(t * 0.6 + u * 3) + 0.10 * u * u * sin(a * 2 + 1), R = spread(u, t) * (1 - web * (0.05 + 0.17 * u)); return o.set(-0.26 - u * L * (1 - web * 0.17 * u * u) + 0.05 * u * sin(a * 3 + t * 0.7), cos(aa) * R - 0.10 * u * u, sin(aa) * R); };
  const cloak = new Sheet(low ? 80 : 144, 26, (a, u, t, o) => { const q = a * TAU, h = abs(sin(q * 4)), k = u * 0.90; arm(q, k, t, o, pow(h, 0.9)); const w = 1 + (0.012 * sin(q * 24 + u * 3) + 0.020 * noise3(cos(q) * 3, sin(q) * 3, u * 4 - t * 0.1)) * u; o.y *= w; o.z *= w; }, velvet('#200908', { side: DS, through: 0.13, sheen: 0.12 }), true); root.add(cloak.mesh);
  const tipM = glowMat('#58b4ff', 1.3), tips: THREE.Mesh[] = [], arms: Tube[] = []; for (let i = 0; i < 8; i++) { const a = new Tube(34, 10, (t) => 0.021 * pow(1 - t * 0.93, 0.8) + 0.003, body); arms.push(a); root.add(a.mesh); const b = glowing(ball(0.0065, tipM, 0, 0, 0, 8)); tips.push(b); root.add(b); }
  // Paired cirri, soft finger-like filaments, along the inside of each arm.
  const NC = 17, cirG = new Tube(6, 5, (t) => 0.050 * pow(1 - t, 0.7) + 0.006, body).update((t, z) => z.set(0.10 * t * t, t, 0)).geo, cir = instances(cirG, velvet('#6b332d', { through: 0.2 }), Array.from({ length: 8 * NC * 2 }, () => ({ p: V(), s: 1 }))); cir.userData.noShadow = true; root.add(cir);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = V(0, 1, 0), n = V(), o = V(), S = V();
  const setCirri = (t: number) => { let k = 0; for (let i = 0; i < 8; i++) for (let j = 0; j < NC; j++) for (const s of [1, -1]) { const a = (i / 8) * TAU, u = 0.16 + (j / NC) * 0.80, l = 0.090 * sin(min(1, (j + 2) / 8) * PI / 2) * (1 - 0.45 * u); arm(a, u, t, o); n.set(-0.30, -cos(a) * 0.62 - s * 0.62 * sin(a), -sin(a) * 0.62 + s * 0.62 * cos(a)).normalize(); cir.setMatrixAt(k++, M.compose(o, Q.setFromUnitVectors(Y, n), S.set(l, l, l))); } cir.instanceMatrix.needsUpdate = true; };
  const fil = [0, 1].map(() => { const f = new Tube(90, 5, (t) => 0.0040 * (1 - 0.5 * t), skin({ color: '#94685e', through: 0.25, rough: 0.5 })); root.add(f.mesh); return f; });
  return { root, labelY: 0.66, focus: V(-0.12, 0, 0), radius: 1.05, glows: true, rove: hover(0.26, 0.13, 0.20, 0.17, 0.05, 0.26), update(t) {
    cloak.update(t); fins.forEach((f) => f.update(t)); setCirri(t); arms.forEach((a, i) => { a.update((u, p) => { arm((i / 8) * TAU, u, t, p); }); arm((i / 8) * TAU, 1, t, o); tips[i].position.copy(o); tips[i].scale.setScalar(0.7 + 0.5 * pow(0.5 + 0.5 * sin(t * 1.1 + i * 1.7), 3)); });
    fil.forEach((f, i) => f.update((u, p) => p.set(-0.40 - u * (1.9 - i * 0.5), (i ? -0.16 : 0.10) - u * 0.55 * (i ? 1.5 : 0.35) + 0.20 * sin(u * 5 - t * 0.5 + i) * u, (i ? -0.15 : 0.15) * (1 + u * 1.8) + 0.20 * sin(u * 4 - t * 0.4 + i * 2) * u))); root.rotation.z = -0.20 + 0.03 * sin(t * 0.4); breath.value = 0.050 * sin(t * 1.0 + 0.4 * sin(t * 1.0)); } };
}

function comb(low: boolean): Model {
  const root = new THREE.Group();
  // One continuous body: a blunt upper pole, eight comb rows, and two broad oral lobes that hang below the mouth.
  const len = (a: number) => 1.02 + 0.74 * (1 - pow(1 - abs(cos(a)), 2.0)) * smooth(abs(cos(a)), 0, 0.35), surf = (a: number, u: number, k: number, o: THREE.Vector3, t = 0) => {
    const s = u * len(a), pulse = 1 + 0.018 * sin(t * 0.9 + s * 2.5), lobeK = smooth(s, 1.0, 1.9), R = (0.60 * pow(sin(min(1, s / 1.20 + 0.015) * PI / 2), 0.62) * (1 - 0.40 * lobeK) + 0.03 * lobeK * sin(t * 0.9)) * k * pulse * (1 + 0.030 * cos(a * 8) * (1 - lobeK));
    return o.set(cos(a) * R, 0.90 - s * (1 + 0.02 * (1 - k)) - (1 - k) * 0.35 * (1 - u), sin(a) * R * (0.70 + 0.22 * lobeK));
  };
  const glass = (c: string, op: number, e: number, p: number) => skin({ color: c, opacity: op, edge: e, edgePower: p, side: DS, rough: 0.24, spec: 0.22, through: 0.24, irid: 0.2 });
  const shell = new Sheet(low ? 72 : 128, low ? 36 : 56, (a, u, t, o) => { surf(a * TAU, u, 1, o, t); }, glass('#8e211b', 0.045, 0.48, 2.4), true); shell.mesh.renderOrder = 8; root.add(shell.mesh);
  const in2 = new Sheet(56, 30, (a, u, t, o) => { surf(a * TAU, u * 0.93, 0.80, o, t); }, glass('#5c0c0b', 0.09, 0.14, 1.6), true); in2.mesh.renderOrder = 6; root.add(in2.mesh);
  // Opaque crimson stomach that hides the glow of swallowed prey, with the paler throat below it.
  const gut = new THREE.Mesh(loft([[-0.62, 0.09, 0.05], [-0.50, 0.15, 0.075], [-0.30, 0.185, 0.125], [-0.06, 0.215, 0.150], [0.16, 0.165, 0.115], [0.32, 0.075, 0.060], [0.44, 0.028, 0.026], [0.52, 0, 0]], 72, 44, (x, a) => 0.15 * noise3(x * 5, cos(a) * 1.6, sin(a) * 1.6) + 0.08 * noise3(x * 12, cos(a) * 4, sin(a) * 4)), skin({ color: '#5a0508', tint: '#1f0103', mottle: 0.7, mottleScale: 6, rough: 0.55, spec: 0.35, bump: 0.0025, bumpScale: 14, side: DS })); gut.rotation.z = PI / 2; gut.position.y = 0.02; root.add(gut);
  // Fine canals: one under each comb row, and winding ones through the lobes.
  const at = [0.42, 1.12, PI - 1.12, PI - 0.42, PI + 0.42, PI + 1.12, -1.12, -0.42], long = (i: number) => i % 4 === 0 || i % 4 === 3, stop = (i: number) => (long(i) ? 0.80 : 0.86), canal: THREE.BufferGeometry[] = [], cm = skin({ color: '#a32a20', opacity: 0.30, edge: 0.2, through: 0.22 });
  at.forEach((a, i) => canal.push(new Tube(48, 5, (t) => 0.0045 * (1 - 0.4 * t), cm).update((t, o) => { surf(a, 0.04 + t * stop(i), 0.965, o); }).geo));
  for (const c of [0, PI]) for (const s of [1, -1]) canal.push(new Tube(130, 4, () => 0.0034, cm).update((t, o) => { surf(c + s * (0.06 + 0.40 * (1 - t) * (0.62 + 0.38 * sin(t * 38))) , 0.60 + 0.36 * t, 0.985, o); }).geo);
  const cn = new THREE.Mesh(mergeGeometries(canal), cm); cn.renderOrder = 7; root.add(cn);
  // Comb rows: ladders of beating plates. They split the lamp light into colour; they do not glow, so they stay out of the bloom layer. Beats and brighter pulses run down each row.
  const T = { value: 0 }, rows: THREE.BufferGeometry[] = [], none = new THREE.MeshBasicMaterial();
  at.forEach((a, i) => { const g = new Sheet(110, 4, (u, v, _t, o) => { const e = (v - 0.5) * 2, k = 0.045 + u * stop(i); surf(a + e * 0.052 / (0.30 + 0.70 * sin(min(1, k * 1.1) * PI / 2)), k, 1.022 - 0.014 * e * e, o); }, none).geo, uv: number[] = []; for (let k = 0; k <= 110; k++) for (let j = 0; j <= 4; j++) uv.push((k / 110) * (long(i) ? 1.35 : 1) + i * 0.13, j / 4); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rows.push(g); });
  const rm = new THREE.Mesh(mergeGeometries(rows), new THREE.ShaderMaterial({ uniforms: { t: T, uLampI: G.uLampI, uAbove: G.uAbove }, transparent: true, depthWrite: false, side: DS, vertexShader: 'varying vec2 vUv; varying vec3 vN,vP; void main(){ vUv=uv; vN=normalMatrix*normal; vec4 p=modelViewMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*p; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN,vP; uniform float t,uLampI,uAbove;
      void main(){ float x=vUv.x*46.; float beat=.5+.5*sin(vUv.x*17.-t*3.4); float surge=pow(.5+.5*sin(vUv.x*5.2-t*1.25),2.); float pl=smoothstep(.16+.10*beat,.40,abs(fract(x+.18*beat)-.5)); float e=1.-pow(abs(vUv.y*2.-1.),3.);
      float f=abs(dot(normalize(vN),normalize(vP))); vec3 hue=.5+.5*cos(6.283*(f*1.2+vUv.x*1.5-t*.16+beat*.30+vec3(0.,.33,.67))); hue*=hue*(3.-2.*hue); float flash=pow(beat,3.);
      vec3 c=mix(vec3(.62,.24,.19),hue*vec3(1.25,1.10,1.35),.40+.60*max(flash,surge))*mix(.55,1.10,flash)*(1.+1.1*surge); gl_FragColor=vec4(c*mix(clamp(uLampI*.05,.35,.80),.8,uAbove),min(1.,pl*e*(.50+.35*flash+.30*surge))); }` })); rm.renderOrder = 10; rm.userData.noShadow = true; root.add(rm);
  root.rotation.order = 'ZYX'; // tilt the axis first, then turn about it
  return { root, labelY: 1.06, focus: V(0, 0.0, 0), radius: 1.05, glows: true, rove: hover(0.60, 0.26, 0.45, 0, 0.07, 0.19), update(t) { T.value = t; shell.update(t); in2.update(t); const b = 0.018 * sin(t * 0.9); gut.scale.set(1 - b, 1 + b, 1 + b); root.rotation.z = 0.34 + 0.07 * sin(t * 0.33); root.rotation.y = 0.60 * sin(t * 0.13); } };
}

function clams(site: Site): Model {
  const { ground, low } = site, root = new THREE.Group(), r = rng(21);
  // One clam: two long valves hinged at the beak, chalky near it and olive-brown toward the growing edge. Long axis is x, hinge up.
  const valve = (side: number, gape: number) => {
    const nu = low ? 16 : 26, nv = low ? 10 : 16, pos: number[] = [], col: number[] = [], idx: number[] = [], chalk = new THREE.Color('#cbc7ba'), olive = new THREE.Color('#77704a'), edge = new THREE.Color('#2c2517'), c = new THREE.Color();
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = (i / nu) * TAU, k = j / nv, ex = cos(a) * (1 - 0.10 * sin(a)), ey = sin(a) * (0.47 + 0.05 * cos(a)), bx = -0.42, by = 0.30, x = bx + (ex - bx) * k, y = by + (ey - by) * k;
      const rib = 0.010 * sin(k * 58 + noise3(x * 2, y * 2, 1) * 2) * smooth(k, 0.1, 0.4), z = 0.235 * pow(max(0, 1 - pow(k, 2.3)), 0.62) + rib;
      pos.push(x, y, side * (z + 0.012 + gape * max(0, 0.42 - y)));
      const n = noise3(x * 5, y * 5, side * 3), old = smooth(k + 0.18 * n, 0.45, 0.86); c.copy(chalk).lerp(olive, old * 0.9).lerp(edge, smooth(k, 0.90, 0.985)).multiplyScalar(0.86 + 0.16 * sin(k * 58) * old + 0.12 * n); col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const whole = mergeGeometries([valve(1, 0.05), valve(-1, 0.05)]), single = valve(1, 0), tints = ['#ffffff', '#e9e2cf', '#d8d0b4', '#c9c2a6', '#f1ede2', '#aaa184'].map((c) => new THREE.Color(c)), shells: Inst[] = [], dead: Inst[] = [], flesh: Inst[] = [];
  for (const [cx, cz, R, n] of [[0, 0, 0.60, 520], [0.80, 0.30, 0.34, 170], [-0.82, -0.3, 0.36, 170], [0.3, -0.82, 0.28, 90], [-0.5, 0.72, 0.28, 90], [1.35, -0.45, 0.18, 26], [-1.45, 0.4, 0.18, 22]]) for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = sqrt(r()) * R * (0.86 + 0.26 * noise3(cos(a) * 1.4 + cx, sin(a) * 1.4, cz)), x = cx + cos(a) * d, z = cz + sin(a) * d, s = 0.036 + r() * 0.030, gap = s * 0.60; if (shells.some((e) => (e.p.x - x) ** 2 + (e.p.z - z) ** 2 < gap * gap)) continue;
    // Living clams wedge themselves into the mud with one end up. Empty valves lie flat among them.
    if (r() < 0.09) { dead.push({ p: V(x, ground(x, z) + 0.006, z), q: euler(-PI / 2 + (r() - 0.5) * 0.5, (r() - 0.5) * 0.4, r() * TAU), s, c: tints[(r() * 6) | 0] }); continue; }
    const lean = 0.35 + r() * 0.75, q = euler((r() - 0.5) * 0.7, noise3(x * 1.8, 1, z * 1.8) * 3.4 + (r() - 0.5) * 1.5, lean), up = V(1, 0, 0).applyQuaternion(q), p = V(x, ground(x, z) + s * (0.10 + 0.22 * r()), z);
    shells.push({ p, q, s, c: tints[(r() * 6) | 0] }); if (r() < 0.62) flesh.push({ p: p.clone().addScaledVector(up, s * 0.93), q, s: s * (0.7 + r() * 0.5) });
  }
  const sm = skin({ color: '#ffffff', tint: '#5b5340', mottle: 0.34, mottleScale: 3, rough: 0.58, spec: 0.35, bump: 0.012, bumpScale: 11, vertexColors: true, side: DS });
  // Red siphon tips, coloured by haemoglobin, just showing between the valves.
  const siphon = mergeGeometries([[0.10, 0.052], [-0.03, 0.040]].map(([y, k]) => new Tube(6, 9, (t) => k * (1 - 0.25 * t) + (t > 0.9 ? -0.012 : 0), new THREE.MeshBasicMaterial()).update((t, o) => o.set(-0.06 + 0.17 * t, y + 0.03 * t, 0)).geo));
  const soft = instances(siphon, skin({ color: '#7a221b', tint: '#c98476', mottle: 0.4, mottleScale: 9, rough: 0.35, through: 0.18, side: DS }), flesh); root.add(instances(whole, sm, shells), instances(single, sm, dead), soft);
  // Patchy bacterial mats: a thin white to orange film that hugs the mud.
  const geos: THREE.BufferGeometry[] = [], none = new THREE.MeshBasicMaterial();
  for (const [x, z, R] of [[0.02, 0.02, 1.15], [0.95, 0.4, 0.7], [-0.95, -0.35, 0.75], [0.4, -1.0, 0.6], [-0.6, 0.95, 0.6], [1.7, -0.55, 0.42], [-1.7, 0.5, 0.42]]) { const s = new Sheet(64, 22, (a, v, _t, o) => { const X = x + cos(a * TAU) * R * v, Z = z + sin(a * TAU) * R * v; o.set(X, ground(X, Z) + 0.008, Z); }, none).geo, uv: number[] = []; for (let i = 0; i <= 64; i++) for (let j = 0; j <= 22; j++) uv.push(i / 64, j / 22); s.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geos.push(s); }
  const bm = skin({ color: '#a5a498', opacity: 0.99, edge: 0, rough: 0.95, spec: 0.1, side: DS, bump: 0.006, bumpScale: 40 }); bm.polygonOffset = true; bm.polygonOffsetFactor = -3; bm.polygonOffsetUnits = -10; bm.defines = { ...bm.defines, USE_UV: '' }; const old = bm.onBeforeCompile;
  bm.onBeforeCompile = (s, rr) => { old.call(bm, s, rr); s.fragmentShader = s.fragmentShader.replace('#include <alphamap_fragment>', `float e=f3(vec3(vL.xz*2.3,1.))*.50+f3(vec3(vL.xz*8.,4.))*.32+n3(vec3(vL.x*60.+.7*sin(uTime*.55+vL.z*9.),vL.z*22.,2.+uTime*.10))*.18; /* loose filaments stir */ float al=smoothstep(.44,.66,e+.20*(1.-vUv.y)-.04)*smoothstep(1.,.70,vUv.y);
    float og=smoothstep(.46,.62,f3(vec3(vL.xz*1.7+7.,9.))); diffuseColor.rgb=mix(vec3(.10,.085,.065),mix(diffuseColor.rgb,vec3(.46,.24,.075),og*.75),smoothstep(.05,.55,al)); diffuseColor.a=al*.78;`); }; bm.customProgramCacheKey = () => 'bacmat4';
  const mat = new THREE.Mesh(mergeGeometries(geos), bm); mat.receiveShadow = true; root.add(mat);
  for (const [x, z, s, k] of [[-1.9, -1.15, 0.50, 1], [2.05, 0.35, 0.34, 2], [1.0, -1.95, 0.62, 3], [-1.35, 1.5, 0.16, 4], [1.45, 1.05, 0.10, 5], [0.2, 1.35, 0.06, 6], [-2.3, 0.2, 0.2, 7]]) { const m = crag(k, s * 1.35, s * 0.72, s, site.rock, low ? 14 : 30); m.position.set(x, ground(x, z) + s * 0.10, z); m.rotation.y = k; root.add(m); }
  // Seeping fluid lifts fine flecks off the mats in a few wavering threads.
  const vents = [[0.10, 0.15], [-0.35, -0.10], [0.42, -0.22], [0.85, 0.42], [-0.80, -0.30], [0.30, -0.85], [-0.52, 0.80]], rise = Array.from({ length: low ? 90 : 230 }, (_, i) => { const [x, z] = vents[i % vents.length], a = r() * TAU, d = 0.09 * sqrt(r()), X = x + cos(a) * d, Z = z + sin(a) * d; return { x: X, y: ground(X, Z) + 0.01, z: Z, ph: r(), v: 0.05 + 0.05 * r(), h: 0.30 + 0.45 * r(), w: (i % vents.length) * 1.7, a }; }), seep = new Motes(rise.length, () => 0.0035 + 0.0065 * pow(r(), 3), '#dfe4d6', 0.55); root.add(seep.mesh);
  const M = new THREE.Matrix4(), S = V();
  return { root, labelY: 0.42, focus: V(0, 0.05, 0), radius: 0.9, glows: false, update(t) {
    rise.forEach((q, i) => { const k = (q.ph + t * q.v) % 1, y = k * q.h, w = 0.02 + 0.16 * k; seep.set(i, q.x + w * sin(t * 0.6 - y * 7 + q.w) + 0.012 * sin(t * 1.9 + q.a), q.y + y, q.z + w * 0.7 * cos(t * 0.47 - y * 6 + q.w) + 0.012 * cos(t * 1.6 + q.a), smooth(k, 0, 0.12) * pow(1 - k, 1.3)); }); seep.flush();
    // Siphons draw in and out, each on its own rhythm.
    flesh.forEach((q, i) => { const b = sin(t * 0.7 + i * 2.4), k = q.s as number; soft.setMatrixAt(i, M.compose(q.p, q.q!, S.set(k * (1 + 0.16 * b), k * (1 - 0.07 * b), k * (1 - 0.07 * b)))); }); soft.instanceMatrix.needsUpdate = true; } };
}

function coral(site: Site): Model {
  const { ground, low } = site, root = new THREE.Group(), r = rng(41), geos: THREE.BufferGeometry[] = [], polyps: Inst[] = [], none = new THREE.MeshBasicMaterial(), X = V(1, 0, 0), pale = new THREE.Color('#c79a86'), red = new THREE.Color('#8e1f2b'), deep = new THREE.Color('#a92b33'), c3 = new THREE.Color();
  const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, R: number, lvl: number, top: number) => {
    // Gnarled growth, mostly in one plane so the fan faces the current. The surface is beaded with polyp clusters.
    const pts = [p.clone()], dir = d.clone(), c0 = p.clone(); for (let i = 1; i <= 5; i++) { dir.x += (r() - 0.5) * 0.40; dir.y += (r() - 0.43) * 0.30; dir.z += (r() - 0.5) * 0.18; dir.normalize(); c0.addScaledVector(dir, len / 5); pts.push(c0.clone()); }
    const c = new THREE.CatmullRomCurve3(pts), end = R * 0.76, ph = r() * 9, thin = 1 - smooth(R, 0.012, 0.035), rad = (t: number) => (R + (end - R) * t) * (1 + (0.10 + 0.17 * thin) * sin((t * len) / 0.0125 + ph + 2 * noise(t * 5 + ph, lvl)) * thin + 0.22 * noise(t * 7 * len / 0.3 + ph, lvl) + 0.09 * noise(t * 19 + ph, 4)) * (lvl === 0 ? 1 + 0.75 * smooth(t, 0.55, 0.9) - 1.45 * smooth(t, 0.93, 1) : 1);
    const rings = low ? 7 : thin > 0.5 ? round(max(10, len * 190)) : 22, sides = low ? 6 : thin > 0.5 ? 8 : 16, g = new Tube(rings, sides, rad, none).update((t, o) => { c.getPoint(t, o); }).geo, col: number[] = [];
    for (let i = 0; i <= rings; i++) { c3.copy(red).lerp(deep, min(1, (top - lvl) / 5)).lerp(pale, 0.75 * smooth(R, 0.024, 0.05) * (1 - 0.5 * (i / rings))); for (let j = 0; j < sides; j++) col.push(c3.r, c3.g, c3.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geos.push(g);
    const n = round(len * (low ? 45 : 190) * (0.35 + 0.65 * thin)); for (let i = 0; i < n; i++) { const t = r(), a = r() * TAU, o = c.getPoint(t), T = c.getTangent(t), N = V(cos(a), sin(a) * 0.4, sin(a)).cross(T).normalize(); polyps.push({ p: o.addScaledVector(N, rad(t) * 0.96), q: new THREE.Quaternion().setFromUnitVectors(X, N), s: 0.0030 + r() * 0.0030 }); }
    if (lvl === 0) return;
    const tip = pts[5], out = c.getTangent(1), kids = lvl > top - 2 ? 3 : r() > 0.62 ? 3 : 2;
    for (let i = 0; i < kids; i++) { const a = (i - (kids - 1) / 2) * (0.62 + r() * 0.34) + (r() - 0.5) * 0.35, nd = V(out.x * cos(a) - out.y * sin(a), out.x * sin(a) + out.y * cos(a), out.z * 0.5 + (r() - 0.5) * 0.30); nd.y = max(nd.y, -0.10); grow(tip, nd.normalize(), len * (0.66 + r() * 0.22), max(low ? 0.0075 : 0.0062, R * 0.70), lvl - 1, top); }
    // Short side twigs fill the gaps in the fan.
    if (lvl > 1 && lvl < top) for (const u of [0.35, 0.68]) { const s = r() > 0.5 ? 1 : -1, T = c.getTangent(u), nd = V(T.x * 0.4 - s * T.y * 0.9, T.y * 0.4 + s * T.x * 0.9, (r() - 0.5) * 0.3); nd.y = max(nd.y, -0.15); grow(c.getPoint(u), nd.normalize(), len * (0.40 + r() * 0.2), max(0.0060, R * 0.42), min(lvl - 2, low ? 0 : 1), top); }
  };
  // Rocky pedestal it grows from.
  const gy = ground(0, 0), base = crag(8, 0.62, 0.34, 0.5, site.rock, low ? 18 : 44); base.position.set(0, gy + 0.06, 0); root.add(base); base.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), top = (x: number, z: number) => { ray.set(V(x, gy + 3, z), V(0, -1, 0)); return ray.intersectObject(base, false)[0]?.point.y ?? ground(x, z); };
  grow(V(0.02, top(0.02, 0) - 0.03, 0), V(0.05, 1, 0), 0.34, 0.052, low ? 4 : 6, low ? 4 : 6); grow(V(-0.26, top(-0.26, 0.1) - 0.02, 0.1), V(-0.45, 1, 0.1).normalize(), 0.16, 0.024, low ? 3 : 4, low ? 3 : 4);
  const sway: [number, number] = [0.050, gy + 0.25], cm = skin({ color: '#ffffff', tint: '#d8a093', mottle: 0.26, mottleScale: 34, rough: 0.74, spec: 0.22, bump: 0.004, bumpScale: 70, sheen: 0.12, sheenColor: '#ffb0a8', through: 0.06, vertexColors: true, sway }), fan = new THREE.Group(); root.add(fan);
  fan.add(new THREE.Mesh(mergeGeometries(geos), cm), instances(new THREE.IcosahedronGeometry(1, 0).scale(1.3, 1, 1), skin({ color: '#a8463f', rough: 0.6, through: 0.14, sway }), polyps));
  for (const [x, z, s, k] of [[-0.95, 0.35, 0.26, 9], [0.95, 0.35, 0.20, 10], [1.35, -0.75, 0.42, 11], [-1.35, -0.6, 0.46, 12], [0.6, 0.85, 0.08, 13], [-0.4, 0.95, 0.06, 14]]) { const m = crag(k, s * 1.3, s * 0.7, s, site.rock, low ? 12 : 26); m.position.set(x, ground(x, z) + s * 0.08, z); m.rotation.y = k; root.add(m); }
  return { root, labelY: gy + 1.78, focus: V(0, gy + 0.92, 0), radius: 0.80, glows: false, update(t) { fan.rotation.z = 0.007 * sin(t * 0.4); fan.rotation.x = 0.006 * sin(t * 0.31 + 1); } };
}

function siphonophore(low: boolean): Model {
  const root = new THREE.Group(), r = rng(31), X = V(1, 0, 0), path = (u: number, t: number, o: THREE.Vector3) => o.set(1.02 - u * 2.2 + 0.10 * u * u, 0.34 - u * 0.62 + 0.17 * sin(u * 4.6 - t * 0.62) * (0.15 + 0.85 * u), 0.20 * sin(u * 4 - t * 0.48) * (0.15 + 0.85 * u));
  const frame = (u: number, t: number, p: THREE.Vector3, T: THREE.Vector3, N: THREE.Vector3, B: THREE.Vector3) => { path(max(0, u - 0.01), t, p); path(u + 0.01, t, T); T.sub(p).normalize(); path(u, t, p); N.set(-T.y, T.x, 0).normalize(); B.crossVectors(T, N); };
  const stem = new Tube(90, 7, (t) => 0.0125 * (1 - 0.45 * t) * smooth(t, -0.02, 0.03), skin({ color: '#c04a1c', through: 0.30, rough: 0.4 })); root.add(stem.mesh);
  // Gas float at the front, amber with a darker cap.
  const float = new THREE.Mesh(loft([[-0.045, 0.012, 0.012], [-0.02, 0.028, 0.028], [0.02, 0.033, 0.033], [0.052, 0.020, 0.020], [0.066, 0, 0]], 22, 18), skin({ color: '#c06a2c', tint: '#7a2410', mottle: 0.4, mottleScale: 20, opacity: 0.82, edge: 0.2, through: 0.35, rough: 0.15, spec: 0.9 })); root.add(float);
  // Glass-clear swimming bells in two ranks. Each opens outward and back, and is outlined by its orange canals.
  const bellG = loft([[0, 0.010, 0.012], [0.02, 0.050, 0.062], [0.075, 0.088, 0.106], [0.14, 0.098, 0.116], [0.20, 0.086, 0.100], [0.235, 0.060, 0.070]], 30, 30, (x, a) => 0.06 * cos(a * 2) * smooth(x, 0, 0.1)), bellM = skin({ color: '#cfdcdf', opacity: 0.018, edge: 0.46, edgePower: 2.7, side: DS, rough: 0.05, spec: 1, coat: 0.6, through: 0.45 }), canalM = skin({ color: '#c4501e', through: 0.35, opacity: 0.72 });
  const canals: THREE.BufferGeometry[] = [new Tube(36, 5, () => 0.0036, canalM).update((u, o) => o.set(0.235, cos(u * TAU) * 0.060, sin(u * TAU) * 0.070)).geo]; for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + PI / 4; canals.push(new Tube(18, 4, () => 0.0016, canalM).update((u, o) => { const q = sin(min(1, u * 1.02) * PI * 0.79 + 0.10); o.set(0.004 + u * 0.231, cos(a) * 0.092 * q, sin(a) * 0.110 * q); }).geo); }
  const cg = mergeGeometries(canals), NB = 18, bells: THREE.Group[] = []; for (let i = 0; i < NB; i++) { const g = new THREE.Group(), b = new THREE.Mesh(bellG, bellM), c = new THREE.Mesh(cg, canalM); b.renderOrder = 8; c.renderOrder = 7; g.add(b, c); bells.push(g); root.add(g); }
  // Feeding colony: a dense orange thicket of stomachs under clear, leaf-like bracts.
  const NZ = low ? 70 : 150, NL = low ? 34 : 64, zg = loft([[0, 0.006, 0.006], [0.03, 0.014, 0.013], [0.08, 0.021, 0.019], [0.13, 0.017, 0.016], [0.165, 0.008, 0.008], [0.185, 0.011, 0.011], [0.19, 0, 0]], 18, 10), lg = loft([[0, 0.006, 0.004], [0.05, 0.034, 0.010], [0.12, 0.048, 0.013], [0.19, 0.032, 0.009], [0.24, 0, 0]], 18, 14), reds = ['#c8431a', '#a82a12', '#d8662a', '#b4351a'].map((c) => new THREE.Color(c));
  const seat = (n: number) => Array.from({ length: n }, (_, i) => ({ u: 0.43 + 0.56 * ((i + r() * 0.8) / n), a: r() * TAU, b: 0.15 + r() * 0.55, s: 0.55 + r() * 0.6 })), zs = seat(NZ), ls = seat(NL), blank = (n: number, c = false): Inst[] => Array.from({ length: n }, () => ({ p: V(), s: 1, ...(c ? { c: reds[(r() * 4) | 0] } : {}) }));
  const zoo = instances(zg, skin({ color: '#ffffff', tint: '#f0b070', mottle: 0.28, mottleScale: 22, rough: 0.4, through: 0.26 }), blank(NZ, true)), leaf = instances(lg, skin({ color: '#d5d8d2', opacity: 0.025, edge: 0.34, edgePower: 2.2, side: DS, through: 0.40, rough: 0.08, spec: 1 }), blank(NL)); leaf.renderOrder = 9; leaf.userData.noShadow = zoo.userData.noShadow = true; root.add(zoo, leaf);
  // Fishing tentacles, hair-thin, each with short side branches.
  const tm = skin({ color: '#cf8a62', opacity: 0.55, through: 0.5 }), NT = low ? 12 : 22, tents = Array.from({ length: NT }, (_, i) => { const t = new Tube(30, 4, (q) => 0.0017 * (1 - 0.5 * q), tm); root.add(t.mesh); return { t, u: 0.45 + (i / NT) * 0.53, a: r() * TAU, l: 0.30 + r() * r() * 0.75 }; }), NS = 9, side = instances(new Tube(5, 3, (t) => 0.030 * (1 - 0.6 * t) + (t > 0.55 && t < 0.95 ? 0.035 : 0), tm).update((t, o) => o.set(0.15 * sin(t * 4), -t, 0)).geo, tm, blank(NT * NS)); side.userData.noShadow = true; root.add(side);
  // Bioluminescent specks on a few tentacle tips.
  const gm = glowMat('#ff7a4a', 0.9), dots = tents.slice(0, 7).map(() => { const d = glowing(ball(0.0045, gm, 0, 0, 0, 6)); root.add(d); return d; });
  const p = V(), T = V(), N = V(), B = V(), d = V(), q = V(), S = V(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  const scatterOn = (im: THREE.InstancedMesh, list: typeof zs, t: number, wide: number) => { list.forEach((z, i) => { frame(z.u, t, p, T, N, B); d.copy(N).multiplyScalar(cos(z.a) * wide).addScaledVector(B, sin(z.a) * wide).addScaledVector(T, z.b + 0.17 * sin(t * 1.1 - z.u * 9 + i)).normalize(); const k = z.s * (1 - 0.35 * smooth(z.u, 0.85, 1)) * (0.6 + 0.4 * smooth(z.u, 0.43, 0.52)); im.setMatrixAt(i, M.compose(p, Q.setFromUnitVectors(X, d), S.set(k, k, k))); }); im.instanceMatrix.needsUpdate = true; };
  return { root, labelY: 0.66, focus: V(-0.08, 0.03, 0), radius: 1.15, glows: true, rove: hover(0.34, 0.06, 0.30, 0.10, 0.05, 0.22), update(t) {
    stem.update((u, o) => { path(u, t, o); }); frame(0, t, p, T, N, B); float.position.copy(p).addScaledVector(T, -0.015); float.quaternion.setFromUnitVectors(X, d.copy(T).negate());
    bells.forEach((g, i) => { const u = 0.030 + i * 0.0215; frame(u, t, p, T, N, B); const s = i % 2 ? 1 : -1; d.copy(N).multiplyScalar(s * 0.86).addScaledVector(T, 0.50).addScaledVector(B, i % 4 < 2 ? 0.14 : -0.14).normalize(); g.position.copy(p).addScaledVector(d, 0.008); g.quaternion.setFromUnitVectors(X, d); const b = t * 2.2 - i * 0.60, k = 1 + 0.13 * sin(b + 0.5 * sin(b)), z = 0.62 + 0.42 * smooth(i, 0, 6); g.scale.set(z / sqrt(k), z * k, z * k); });
    scatterOn(zoo, zs, t, 0.85); scatterOn(leaf, ls, t, 1.0); let n = 0;
    tents.forEach((k, i) => { path(k.u, t, p); const f = (u: number, o: THREE.Vector3) => o.set(p.x - u * 0.22 * k.l + 0.07 * sin(u * 6 - t * 0.7 + k.a) * u, p.y - u * k.l, p.z + sin(k.a) * 0.24 * u + 0.06 * cos(u * 5 - t * 0.5 + k.a) * u); k.t.update((u, o) => { f(u, o); }); for (let j = 0; j < NS; j++) { f(0.16 + j * 0.092, q); const l = 0.035 + 0.02 * sin(j * 2.3 + i); side.setMatrixAt(n++, M.compose(q, Q.setFromAxisAngle(d.set(0, 0, 1), -0.5 + 0.2 * sin(t * 0.8 + j)), S.set(l, l, l))); } if (dots[i]) { f(0.99, q); dots[i].position.copy(q); } }); side.instanceMatrix.needsUpdate = true; } };
}

function octopus(site: Site): Model {
  const { ground, low } = site, root = new THREE.Group(), r = rng(13), gy = ground(0, 0);
  // A bedded rock face leaning away from the camera (+x), with fallen blocks at its foot.
  const face = crag(42, 0.95, 1.25, 1.9, site.rock, low ? 34 : 84); face.position.set(-0.92, gy + 0.42, 0.05); face.rotation.z = 0.20; root.add(face);
  for (const [x, z, s, k] of [[0.5, 1.45, 0.26, 1], [0.25, -1.6, 0.36, 2], [0.9, -1.0, 0.13, 3], [-0.5, 2.3, 0.6, 4], [0.95, 0.75, 0.09, 5], [1.35, -0.3, 0.06, 6], [-0.6, -2.4, 0.7, 7]]) { const m = crag(k + 50, s * 1.1, s * 0.75, s * 1.2, site.rock, low ? 12 : 28); m.position.set(x, ground(x, z) + s * 0.12, z); m.rotation.y = k * 1.7; root.add(m); }
  face.updateMatrixWorld(true); const cy = gy + 0.72, NY = 34, NZ = 44, raw = new Float32Array(NY * NZ), fp = face.geometry.attributes.position, q = V();
  // Smoothed depth map of the rock so arms, web and eggs lie on it.
  raw.fill(-9); for (let i = 0; i < fp.count; i++) { q.fromBufferAttribute(fp, i).applyMatrix4(face.matrixWorld); const a = round(((q.y - cy + 1.0) / 2.0) * (NY - 1)), b = round(((q.z + 1.3) / 2.6) * (NZ - 1)); for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) if (u >= 0 && v >= 0 && u < NY && v < NZ) raw[u * NZ + v] = max(raw[u * NZ + v], q.x); }
  for (let i = 0; i < raw.length; i++) if (raw[i] < -8) raw[i] = -0.3;
  const at = (y: number, z: number) => { const u = min(NY - 1.01, max(0, ((y - cy + 1.0) / 2.0) * (NY - 1))), v = min(NZ - 1.01, max(0, ((z + 1.3) / 2.6) * (NZ - 1))), i = u | 0, j = v | 0, a = u - i, b = v - j, k = i * NZ + j; return (raw[k] * (1 - b) + raw[k + 1] * b) * (1 - a) + (raw[k + NZ] * (1 - b) + raw[k + NZ + 1] * b) * a; };
  const pale = skin({ color: '#6b545f', tint: '#3b2831', mottle: 0.66, mottleScale: 8, rough: 0.56, spec: 0.42, bump: 0.0055, bumpScale: 32, sheen: 0.12, sheenColor: '#d0bcc4', through: 0.03 }), fx = at(cy, 0), body = new THREE.Group(); body.position.set(fx + 0.10, cy, 0); root.add(body);
  // Mantle and head in one continuous form: broad sac, slight neck, rounded brow.
  const wart = (x: number, a: number) => 0.050 * noise3(x * 6 + 3, cos(a) * 1.8, sin(a) * 1.8) + 0.014 * noise3(x * 22, cos(a) * 6, sin(a) * 6), mantle = new THREE.Mesh(loft([[-0.285, 0, 0], [-0.265, 0.060, 0.070], [-0.20, 0.118, 0.138], [-0.08, 0.155, 0.185], [0.05, 0.150, 0.185], [0.16, 0.150, 0.170], [0.34, 0.215, 0.235], [0.54, 0.235, 0.255], [0.70, 0.185, 0.20], [0.80, 0.09, 0.10], [0.825, 0, 0]], low ? 60 : 110, low ? 40 : 72, wart), pale);
  const mw = new THREE.Group(); mantle.rotation.z = PI / 2 + 0.42; mw.add(mantle); mw.rotation.x = 0.62; body.add(mw);
  // Dermal papillae: dense small cones with a few larger, star-like warts.
  { const p = mantle.geometry.attributes.position, n = mantle.geometry.attributes.normal, W: Inst[] = [], up = V(0, 1, 0), nn = V(); for (let i = 0; i < (low ? 260 : 620); i++) { const k = (r() * p.count) | 0; nn.set(n.getX(k), n.getY(k), n.getZ(k)); const b = r() > 0.90; W.push({ p: V(p.getX(k), p.getY(k), p.getZ(k)).addScaledVector(nn, -0.001), q: new THREE.Quaternion().setFromUnitVectors(up, nn), s: b ? V(0.0095, 0.0060, 0.0095) : V(0.0035 + r() * 0.0045, 0.0024 + r() * 0.003, 0.0035 + r() * 0.0045) }); } const wg = new THREE.SphereGeometry(1, 9, 7); mantle.add(instances(wg, skin({ color: '#806772', tint: '#58434d', mottle: 0.5, mottleScale: 1, rough: 0.65, spec: 0.3 }), W)); }
  // Large dark eyes, each inside a raised ring of skin, with a horizontal slit pupil.
  const lid = skin({ color: '#5c4751', tint: '#38262f', mottle: 0.5, mottleScale: 14, rough: 0.55, bump: 0.003, bumpScale: 50 }), eyeM = new THREE.MeshPhysicalMaterial({ color: '#0d1116', roughness: 0.10, clearcoat: 1, sheen: 0.12, sheenColor: new THREE.Color('#6f8fb0') });
  for (const s of [1, -1]) { const e = new THREE.Group(); e.position.set(0.088, 0.045, s * 0.135 - 0.02); e.rotation.y = -s * 0.75; const m = ball(0.064, lid, -0.022, 0, 0, 32), eye = ball(0.037, eyeM, 0.016, 0.002, 0, 32), pu = ball(0.030, wetBlack(), 0.0245, 0.002, 0, 24), ring = new THREE.Mesh(new THREE.TorusGeometry(0.0375, 0.0105, 14, 44), lid), brow = ball(0.036, lid, 0.006, 0.032, 0, 24); m.scale.set(0.8, 0.98, 1.05); pu.scale.set(1, 0.30, 0.86); ring.rotation.y = PI / 2; ring.position.set(0.026, 0.002, 0); ring.scale.set(1.06, 0.88, 1); brow.scale.set(1, 0.42, 1.25); e.add(m, eye, pu, ring, brow); e.scale.setScalar(0.88); body.add(e); }
  const armAt = (a: number, l: number, c: number, u: number, t: number, o: THREE.Vector3) => { const aa = a + c * (pow(u, 1.8) * 1.7 + 1.5 * pow(max(0, u - 0.62), 1.5) * 4 * (1 + 0.30 * sin(t * 0.42 + a * 2.3))) + 0.028 * sin(t * 0.4 + a * 3 + u * 4) * u, R = 0.09 + u * l * (1 - 0.18 * u), y = cy - 0.10 + sin(aa) * R * 0.9, z = cos(aa) * R; o.set(at(y, z) + 0.055 * (1 - u * 0.75) + 0.06 * exp(-u * 6), y, z); };
  const angs = [-0.22, 0.38, -0.80, -1.28, -1.86, -2.36, 2.78, -2.92], curl = [1.0, 0.8, 0.85, 0.5, -0.5, -0.85, -0.8, -1.0], thick = (t: number) => 0.074 * pow(1 - t, 0.80) + 0.0045, arms: { t: Tube; a: number; l: number; c: number }[] = [], suck: { i: number; u: number }[] = [], aw: { i: number; u: number; b: number; s: number }[] = [], o = V(), o2 = V(), blank = (n: number): Inst[] => Array.from({ length: n }, () => ({ p: V(), s: 1 }));
  angs.forEach((a, i) => { const l = 0.66 + (i % 3) * 0.11, tb = new Tube(low ? 30 : 56, low ? 9 : 16, (t) => thick(t) * (1 + 0.05 * noise(t * 30, i)), pale); root.add(tb.mesh); arms.push({ t: tb, a, l, c: curl[i] });
    for (let k = 4; k < 46; k++) suck.push({ i, u: k / 50 }); for (let k = 0; k < (low ? 24 : 60); k++) aw.push({ i, u: r() * 0.8, b: (r() - 0.5) * 2.4, s: 0.0028 + r() * 0.0036 }); });
  const cups = instances(new THREE.TorusGeometry(0.72, 0.34, 7, 14), skin({ color: '#ab939a', rough: 0.42, spec: 0.5 }), blank(suck.length)), bumps = instances(new THREE.SphereGeometry(1, 7, 5), skin({ color: '#7d656f', rough: 0.7 }), blank(aw.length)); root.add(cups, bumps);
  // Suckers and warts ride the arms.
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), K = V(), D = V(), Xa = V(1, 0, 0), Za = V(0, 0, 1);
  const dress = (t: number) => {
    suck.forEach((e, k) => { const { a, l, c } = arms[e.i], R = thick(e.u); armAt(a, l, c, e.u, t, o); armAt(a, l, c, e.u + 0.01, t, o2); S.copy(Xa).cross(o2.sub(o).normalize()).normalize().multiplyScalar(c > 0 ? 1 : -1); D.set(0.34, 0, 0).add(S).normalize(); o.addScaledVector(S, R * 0.90); o.x += R * 0.30; cups.setMatrixAt(k, M.compose(o, Q.setFromUnitVectors(Za, D), K.setScalar(R * 0.34))); });
    Q.identity(); aw.forEach((e, k) => { const { a, l, c } = arms[e.i], R = thick(e.u); armAt(a, l, c, e.u, t, o); o.x += cos(e.b) * R * 0.99; o.y += sin(e.b) * R * 0.7; o.z += sin(e.b) * R * 0.7; bumps.setMatrixAt(k, M.compose(o, Q, K.setScalar(e.s))); }); cups.instanceMatrix.needsUpdate = bumps.instanceMatrix.needsUpdate = true;
  };
  // Webbing stretched between the arm bases.
  const web = new Sheet(low ? 48 : 88, 12, (a, v, t, p) => { const aa = -PI * 1.10 + a * PI * 1.36, R = 0.05 + v * 0.30 * (1 - 0.20 * abs(sin(a * 12))), y = cy - 0.09 + sin(aa) * R, z = cos(aa) * R; p.set(at(y, z) + 0.115 - v * 0.085 + 0.004 * sin(t * 1.1) * (1 - v) + 0.006 * sin(a * 60) * v, y, z); }, skin({ color: '#5a454f', tint: '#33222b', mottle: 0.5, mottleScale: 9, side: DS, rough: 0.56, bump: 0.004, bumpScale: 26, through: 0.08 })); root.add(web.mesh);
  // About 160 pear-shaped eggs glued to the rock beneath her, partly covered by arms.
  const eg = loft([[-0.5, 0, 0], [-0.43, 0.13, 0.13], [-0.12, 0.225, 0.225], [0.2, 0.15, 0.15], [0.44, 0.04, 0.04], [0.62, 0.012, 0.012]], 24, 18), eggs: Inst[] = [], yolk: Inst[] = []; let guard = 0;
  while (eggs.length < 160 && guard++ < 12000) { const a = r() * TAU, d = sqrt(r()), y = cy - 0.41 + sin(a) * d * 0.20, z = 0.02 + cos(a) * d * 0.36; if (eggs.some((e) => (e.p.y - y) ** 2 + (e.p.z - z) ** 2 < 0.00074)) continue; const p = V(at(y, z) + 0.022, y, z), qq = euler((r() - 0.5) * 0.5, (r() - 0.5) * 0.7, 1.95 + (r() - 0.5) * 0.5), s = 0.060 + r() * 0.012; eggs.push({ p, q: qq, s }); yolk.push({ p: p.clone().add(V(-0.12, 0, 0).applyQuaternion(qq).multiplyScalar(s)), q: qq, s: V(s * 0.20, s * 0.14, s * 0.14) }); }
  const em = instances(eg, skin({ color: '#b5a88c', opacity: 0.42, edge: 0.45, edgePower: 1.6, rough: 0.22, spec: 0.7, through: 0.55 }), eggs); em.renderOrder = 6; root.add(instances(new THREE.SphereGeometry(1, 12, 9), skin({ color: '#b48a58', rough: 0.5, through: 0.4 }), yolk), em);
  return { root, labelY: cy + 0.80, focus: V(fx + 0.12, cy - 0.02, 0), radius: 0.72, glows: false, update(t) { arms.forEach((a) => a.t.update((u, p) => armAt(a.a, a.l, a.c, u, t, p))); dress(t); web.update(t); const a = t * 0.85, b = 0.042 * sin(a + 0.45 * sin(a)); /* fills slowly, empties faster */ mantle.scale.set(1 + 0.3 * b, 1 + b, 1 + b); mw.rotation.z = 0.018 * sin(t * 0.31); } };
}

function phantom(low: boolean): Model {
  const root = new THREE.Group(), tissue = (c: string, op: number, e: number, o: Partial<Parameters<typeof skin>[0]> = {}) => skin({ color: c, tint: '#3a0b0a', mottle: 0.30, mottleScale: 1.7, opacity: op, edge: e, edgePower: 1.9, side: DS, rough: 0.42, spec: 0.30, through: 0.62, sheen: 0.25, sheenColor: '#ffb08a', vertexColors: true, ...o });
  /** Shade a sheet by its v coordinate: brightness and opacity. */
  const shade = (s: Sheet, nu: number, nv: number, f: (v: number, u: number) => [number, number]) => { const c: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [b, a] = f(j / nv, i / nu); c.push(b, b * (0.92 + 0.08 * b), b * (0.90 + 0.10 * b), a); } s.geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); return s; };
  /** One swimming beat, -1 open to 1 squeezed: a quick squeeze and a slow refill. The lag runs from crown to rim. */
  const beat = (t: number, lag: number) => { const a = t * 0.78 - lag; return sin(a + 0.5 * sin(a)); };
  // A smooth, rounded dome of thin tissue. The rim curls under, follows the crown late, and carries slow waves around itself.
  const dome = (R0: number, H: number, sweep: number) => (a: number, v: number, t: number, o: THREE.Vector3) => {
    const th = a * TAU, c = cos(th), s = sin(th), p = beat(t, v * 1.25), f = v * sweep, rim = smooth(v, 0.72, 1), vv = v * v;
    const R = R0 * sin(f) * (1 - 0.075 * p * vv + 0.022 * noise3(c * 1.4, s * 1.4, v * 1.2 + t * 0.05) * v) + vv * 0.022 * sin(th * 3 - t * 0.33) + 0.010 * rim * sin(th * 16);
    return o.set(c * R, H * cos(f) + 0.055 * p * (0.35 - vv) + vv * 0.034 * sin(th * 2 + t * 0.41) + 0.012 * rim * cos(th * 16) , s * R);
  };
  const nu = low ? 72 : 128, nv = low ? 28 : 44, bell = shade(new Sheet(nu, nv, dome(0.84, 0.54, 1.86), tissue('#ab3a28', 0.32, 0.62, { streaks: [8, 0.45] }), true), nu, nv, (v) => [0.80 + 0.55 * smooth(v, 0.72, 0.96), 1.05 - 0.25 * smooth(v, 0.15, 0.6) + 0.35 * smooth(v, 0.80, 0.97)]); bell.mesh.renderOrder = 8; root.add(bell.mesh);
  // Inner wall and the dense stomach at its centre, seen through the dome.
  const under = shade(new Sheet(64, 20, dome(0.73, 0.36, 1.62), tissue('#7d2219', 0.26, 0.26, { streaks: [6, 0.40], spec: 0.1 }), true), 64, 20, (v) => [1, 1.25 - 0.7 * v]); under.mesh.position.y = 0.02; under.mesh.renderOrder = 6; root.add(under.mesh);
  const hub = shade(new Sheet(56, 20, (a, v, t, o) => { const th = a * TAU, p = beat(t, 0.4), R = sin(v * PI * 0.93 + 0.02) * (0.250 + 0.055 * cos(th * 4 - 2.2)) * (1 - 0.05 * p); o.set(cos(th) * R, 0.13 + 0.20 * cos(v * PI * 0.93) + 0.03 * p, sin(th) * R); }, tissue('#8c2219', 0.72, 0.25), true), 56, 20, (v) => [1.1 - 0.3 * v, 1]); hub.mesh.renderOrder = 5; root.add(hub.mesh);
  // Four oral arms: long, smooth ribbons with a firm middle and thin frilled margins. Each trails on its own slow travelling wave.
  const au = low ? 130 : 230, av = low ? 10 : 14, arms = [0, 1, 2, 3].map((i) => {
    const th = i * PI / 2 + 0.55, L = [6.4, 5.5, 6.0, 5.1][i], q = V(), q2 = V(), T = V(), W = V(), N = V(); let lu = -1, lt = NaN, w = 0, fr = 0;
    const mid = (u: number, t: number, o: THREE.Vector3) => {
      const g = smooth(u, 0, 0.16) * (0.10 + 0.72 * u), out = 0.10 + 0.24 * smooth(u, 0, 0.30) + 0.26 * u, k = smooth(u, 0.08, 0.35);
      return o.set(cos(th) * out + g * 0.62 * sin(u * 6.2 - t * 0.46 + i * 1.9) + 0.045 * k * sin(u * 15 - t * 0.95 + i) - 0.95 * pow(u, 1.6), 0.02 - u * L * 0.88 + 0.045 * beat(t, 0.8) * (1 - u) + 0.10 * k * sin(u * 5 - t * 0.38 + i * 2.2), sin(th) * out + g * 0.55 * sin(u * 5.3 - t * 0.37 + i * 2.6) + 0.045 * k * cos(u * 13 - t * 0.82 + i));
    };
    const s = new Sheet(au, av, (u, v, t, o) => {
      if (u !== lu || t !== lt) { // one frame per cross-section: T along the arm, W across the ribbon, N out of it
        lu = u; lt = t; mid(max(0, u - 0.006), t, q2); mid(u + 0.006, t, T); T.sub(q2).normalize(); mid(u, t, q); const tw = th + PI / 2 + 1.15 * sin(u * 3.4 + i * 1.3 - t * 0.16) + 0.9 * u; W.set(cos(tw), 0, sin(tw)); W.addScaledVector(T, -W.dot(T)).normalize(); N.crossVectors(T, W);
        w = 0.215 * (0.42 + 0.58 * smooth(u, 0, 0.15)) * pow(1 - u, 0.62) + 0.012; fr = smooth(u, 0.03, 0.14) * (1 - 0.55 * u);
      }
      const e = v * 2 - 1, e2 = e * e, sg = e < 0 ? -1 : 1, frill = e2 * e2 * fr * (0.040 * sin(u * 74 - t * 1.15 + sg * 1.4 + i) + 0.020 * sin(u * 131 - t * 1.7 + sg + i * 2)), cup = w * 0.34 * (e2 - 0.3) * sin(u * 7 + i * 1.7 - t * 0.22);
      o.copy(q).addScaledVector(W, e * w * (1 + 0.10 * e2 * sin(u * 37 - t * 0.7 + sg * 2))).addScaledVector(N, frill + cup);
    }, tissue('#a33524', 0.38, 0.46, { mottle: 0.5, mottleScale: 3, through: 0.52 }));
    shade(s, au, av, (v, u) => { const e = abs(v * 2 - 1); return [0.72 + 0.62 * smooth(e, 0.35, 0.95), (1.45 - 0.85 * smooth(e, 0.20, 0.90)) * (1 - 0.35 * u)]; }); s.mesh.renderOrder = 4; root.add(s.mesh); return s;
  });
  return { root, labelY: 0.66, focus: V(-0.05, -0.10, 0), radius: 0.9, glows: false, rove: hover(0.16, 0.10, 0.16, 0.12, 0.03, 0.17), update(t) { bell.update(t); under.update(t); hub.update(t); arms.forEach((a) => a.update(t)); root.rotation.z = -0.16 + 0.04 * sin(t * 0.22); } };
}

/** Skin that returns almost no light. Only a trace of sheen at grazing angles gives the body away. */
const ultraBlack = (o: Partial<Parameters<typeof skin>[0]> = {}) => skin({ color: '#060506', tint: '#0e0b0b', mottle: 0.5, mottleScale: 9, rough: 0.92, spec: 0.10, sheen: 0.16, sheenColor: '#5f7280', bump: 0.012, bumpScale: 22, ...o });
const toothMat = () => new THREE.MeshPhysicalMaterial({ color: '#aeb9ba', roughness: 0.16, transparent: true, opacity: 0.62, specularIntensity: 1 });
/** Slightly curved, needle-fine tooth, 1 unit long. */
const fang = () => new Tube(7, 6, (t) => 0.075 * pow(1 - t, 0.8) + 0.002, new THREE.MeshBasicMaterial()).update((t, o) => o.set(-0.16 * t * t, t, 0)).geo;

function dragonfish(low: boolean): Model {
  // Modelled on Idiacanthus antrostomus: eel-thin, faintly banded, with a blunt head and long uneven fangs.
  const root = new THREE.Group(), bend = { value: 0 }, w: [number, number, number, number] = [0.085, 3.3, 1.4, 0.45], sw = (x: number) => 0.085 * sin((x - 0.35) * 2.5) * smooth(-x, -0.45, 0.7), black = ultraBlack({ color: '#0b0706', tint: '#3a2a20', mottle: 0.2, mottleScale: 5, bands: [15, 0.42], rough: 0.62, spec: 0.30, sheen: 0.22, bump: 0.0016, bumpScale: 40, wave: w, bend });
  const half = (x: number) => 0.055 * pow(smooth(x, -1.75, 0.2), 0.7) + 0.003, prof: [number, number, number, number][] = []; for (let i = 0; i <= 14; i++) { const x = -1.46 + (i / 14) * 1.94; prof.push([x, half(x), half(x) * 0.72, sw(x)]); }
  root.add(new THREE.Mesh(loft([...prof, [0.56, 0.066, 0.052, 0.002], [0.65, 0.086, 0.070, 0.010], [0.74, 0.092, 0.076, 0.018], [0.83, 0.074, 0.070, 0.026], [0.895, 0.048, 0.054, 0.027], [0.930, 0.022, 0.030, 0.022], [0.938, 0, 0, 0.020]], low ? 110 : 200, low ? 22 : 34), black));
  const head = ultraBlack({ color: '#0d0807', tint: '#2b1d16', rough: 0.55, spec: 0.35, bump: 0.002, bumpScale: 40 }), jaw = new THREE.Group(); jaw.position.set(0.62, -0.042, 0); root.add(jaw);
  jaw.add(new THREE.Mesh(loft([[-0.06, 0.030, 0.050, 0.004], [0.06, 0.028, 0.062], [0.18, 0.024, 0.060], [0.27, 0.022, 0.046, 0.003], [0.325, 0.018, 0.026, 0.008], [0.345, 0, 0, 0.012]], 34, 22), head));
  // Dark throat, so an open mouth reads as a mouth.
  const maw = ball(0.060, new THREE.MeshStandardMaterial({ color: '#120506', roughness: 1 }), 0.745, -0.038, 0, 20); maw.scale.set(1.7, 0.55, 0.92); root.add(maw);
  const tm = toothMat(), tg = fang(), rr = rng(17), up: Inst[] = [], lo: Inst[] = []; for (let i = 0; i < 12; i++) for (const s of [1, -1]) { const u = i / 11, big = i % 3 === 1, L = (big ? 0.066 : 0.026) + 0.018 * rr(), a = u * PI * 0.5; up.push({ p: V(0.725 + 0.195 * sin(a), -0.028 + 0.028 * u, s * (0.062 * cos(a) + 0.004)), q: euler(PI + s * 0.12, 0, -0.10 + 0.25 * (rr() - 0.5)), s: L }); lo.push({ p: V(0.085 + 0.245 * sin(a), 0.018 + 0.008 * u, s * (0.053 * cos(a) + 0.003)), q: euler(-s * 0.10, 0, 0.10 * (rr() - 0.5)), s: L * 1.05 }); }
  root.add(instances(tg, tm, up)); jaw.add(instances(tg, tm, lo));
  const eyeM = new THREE.MeshPhysicalMaterial({ color: '#3a4c50', roughness: 0.08, clearcoat: 1, specularIntensity: 1 });
  for (const s of [1, -1]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0045, 10, 28), head); rim.position.set(0.800, 0.050, s * 0.0635); rim.rotation.set(-s * 0.35, 0, 0); const pu = ball(0.0095, wetBlack(), 0.802, 0.053, s * 0.0735, 14); pu.scale.z = 0.6; root.add(ball(0.0185, eyeM, 0.800, 0.049, s * 0.0585, 22), rim, pu, glowing(ball(0.0052, glowMat('#6fb8ff', 1.0), 0.752, 0.020, s * 0.0755, 8))); }
  // Photophores: a double row along the belly and a sparser one on the flank. They ride the same body wave.
  const dots: THREE.BufferGeometry[] = []; for (let i = 0; i < 74; i++) for (const s of [1, -1]) for (const row of i % 2 ? [0, 1] : [0]) { const x = 0.52 - i * 0.0255, k = half(x) * 0.985, a = row ? 1.75 : 2.62, g = new THREE.SphereGeometry(row ? 0.0021 : 0.0029, 6, 5); g.translate(x, sw(x) + cos(a) * k, s * sin(a) * k * 0.72); dots.push(g); }
  root.add(new THREE.Mesh(mergeGeometries(dots), skin({ color: '#000000', emissive: '#5fa8ff', glow: 0.75, wave: w, bend })));
  // Long, low dorsal and anal fins of separate soft rays, and a small forked tail.
  const fm = finSkin('#241a16', 0.42, { wave: w, bend, through: 0.20 }), add = (g: THREE.BufferGeometry) => root.add(new THREE.Mesh(g, fm));
  add(fan(low ? 26 : 46, (u) => { const x = 0.02 - u * 1.36, y = sw(x) + half(x) * 0.92; return [x, y, x - 0.045, y + 0.075 * pow(sin(min(1, u * 0.9 + 0.09) * PI), 0.5)]; }, 0.006, 0.45, low ? 4 : 6)); add(fan(low ? 18 : 32, (u) => { const x = -0.46 - u * 0.90, y = sw(x) - half(x) * 0.92; return [x, y, x - 0.045, y - 0.070 * pow(sin(min(1, u * 0.9 + 0.09) * PI), 0.5)]; }, 0.006, 0.45, low ? 4 : 6));
  for (const s of [1, -1]) add(fan(7, (u) => [-1.45, sw(-1.45) + s * 0.003, -1.55 - 0.05 * u, sw(-1.45) + s * (0.012 + 0.075 * u)], 0.004)); for (const s of [1, -1]) { const g = fan(6, (u) => [-0.30 - u * 0.02, 0, -0.39 - 0.06 * u, -0.10 + 0.05 * u], 0.01, 0.2); g.rotateX(-s * 0.6); g.translate(0, sw(-0.3) - half(-0.3) * 0.8, s * 0.02); add(g); }
  // Chin barbel, longer than the head, ending in a pale leaf-shaped lure.
  const barb = new Tube(50, 6, (t) => 0.0046 * (1 - t * 0.55), ultraBlack({ color: '#2a1d17', sheen: 0.3 })), lure = new THREE.Group(); root.add(barb.mesh, lure);
  lure.add(new THREE.Mesh(loft([[-0.02, 0.0025, 0.0025], [0.0, 0.007, 0.006], [0.022, 0.012, 0.008], [0.048, 0.008, 0.005], [0.075, 0.0015, 0.001]], 18, 12), skin({ color: '#a9b4b6', opacity: 0.6, edge: 0.3, through: 0.3 })), glowing(ball(0.0085, glowMat('#9fdcff', 2.4), 0.020, 0, 0, 14)));
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(0.80 + u * 0.26 - 0.10 * u * u + 0.09 * sin(t * 0.7 - u * 1.2) * u, -0.082 - u * 0.40 + 0.10 * u * u + 0.04 * u * sin(t * 0.5 + u * 2), 0.13 * sin(t * 0.6 - u * 2) * u), a = V(), b = V(), X = V(1, 0, 0);
  return { root, labelY: 0.22, focus: V(0, -0.02, 0), radius: 1.0, glows: true, rove: lap(1.45, 0.80, 0.55, -1, 72, 0.10, bend), update(t) { barb.update((u, o) => { path(u, t, o); }); path(1, t, a); path(0.94, t, b); lure.position.copy(a); lure.quaternion.setFromUnitVectors(X, b.sub(a).negate().normalize()); lure.children[1].scale.setScalar(0.85 + 0.25 * sin(t * 1.7)); jaw.rotation.z = -0.24 - 0.06 * sin(t * 0.4); } };
}

function whalefall(site: Site): Model {
  const { ground: gy, low } = site, root = new THREE.Group(), r = rng(3), bone = skin({ side: DS, color: '#8d8370', tint: '#40382d', mottle: 0.74, mottleScale: 5.5, rough: 0.92, spec: 0.14, bump: 0.0045, bumpScale: 30 }), none = new THREE.MeshBasicMaterial();
  // Baleen-whale skull, tilted and half sunk in the mud: broad braincase, flared cheekbones, long narrow snout.
  const skull = new THREE.Group(); skull.position.set(1.00, gy(1.00, 0) + 0.060, 0.02); skull.rotation.set(0.14, 0.1, -0.05); root.add(skull);
  const pos = (g: THREE.BufferGeometry) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setIndex(g.index); return q; };
  const brain = loft([[-0.22, 0.03, 0.05, 0.04], [-0.17, 0.105, 0.165, 0.045], [-0.07, 0.150, 0.215, 0.045], [0.04, 0.135, 0.185, 0.035], [0.14, 0.090, 0.120, 0.022], [0.26, 0.050, 0.092, 0.018], [0.50, 0.034, 0.074, 0.030], [0.78, 0.022, 0.046, 0.020], [0.97, 0.010, 0.018, -0.02], [1.0, 0, 0, -0.025]], low ? 60 : 110, low ? 32 : 56, (x, a) => 0.10 * sin(a * 2 + 0.5) * smooth(-x, -0.2, 0.1) - (x > 0.02 ? 0.42 * pow(max(0, cos(a)), 8) * smooth(x, 0.02, 0.16) : 0.16 * pow(max(0, cos(a)), 14)) + 0.09 * noise3(x * 8, cos(a) * 2, sin(a) * 2) + 0.03 * noise3(x * 26, cos(a) * 6, sin(a) * 6));
  const parts: THREE.BufferGeometry[] = [pos(brain)];
  for (const s of [1, -1]) { // cheekbone arch behind the eye socket, then the side plate of the upper jaw
    parts.push(pos(new Tube(30, 12, (t) => 0.020 + 0.036 * pow(abs(t - 0.45) * 2, 2) * (t < 0.45 ? 1.1 : 0.7) + 0.004 * noise(t * 9, s), none).update((t, o) => o.set(-0.13 + 0.36 * t, 0.02 - 0.055 * sin(t * PI) + 0.012 * t, s * (0.165 + 0.150 * sin(t * PI * 0.86) - 0.075 * t))).geo));
    const m = new Tube(26, 10, (t) => 0.034 * (1 - 0.78 * t) + 0.004, none).update((t, o) => o.set(0.18 + 0.76 * t, 0.012 + 0.045 * sin(t * 2.6) - 0.05 * t, s * (0.128 * (1 - t * 0.78) + 0.012 * sin(t * 3)))).geo; m.scale(1, 0.55, 1.15); parts.push(pos(m));
  }
  const sg = mergeGeometries(parts); sg.computeVertexNormals(); skull.add(new THREE.Mesh(sg, bone));
  for (const s of [1, -1]) root.add(new THREE.Mesh(new Tube(56, 14, (t) => (0.040 * (1 - 0.62 * t) * (1 + 0.10 * noise(t * 12, s)) + 0.003) * smooth(t, -0.05, 0.05) * smooth(1 - t, -0.02, 0.04), none).update((t, o) => { const x = 0.90 + t * 1.20 - (s > 0 ? 0 : 0.12), z = s * (0.35 + 0.23 * sin(t * PI * 0.92) - t * 0.22) + (s > 0 ? 0.06 : 0); o.set(x, gy(x, z) + 0.020 + (s > 0 ? 0.012 : 0.05 * sin(t * 2.6)), z); }).geo, bone));
  // Vertebrae: concave drum, flared end plates, neural arch with a thin blade-like spine, and swept side processes.
  const lathe = new THREE.LatheGeometry([[0, -0.046], [0.050, -0.047], [0.066, -0.050], [0.073, -0.045], [0.069, -0.034], [0.055, -0.012], [0.054, 0.012], [0.069, 0.034], [0.073, 0.045], [0.066, 0.050], [0.050, 0.047], [0, 0.046]].map((q) => new THREE.Vector2(...(q as [number, number]))), 28).rotateZ(PI / 2);
  const blade = (pts: [number, number, number, number][]) => new Tube(14, 10, (t) => { const k = t * (pts.length - 1), i = min(pts.length - 2, k | 0); return pts[i][3] + (pts[i + 1][3] - pts[i][3]) * (k - i); }, none).update((t, o) => { const k = t * (pts.length - 1), i = min(pts.length - 2, k | 0), f = k - i; o.set(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, pts[i][2] + (pts[i + 1][2] - pts[i][2]) * f); }).geo;
  const flat = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { g.scale(x, y, z); return g; };
  const spineG = flat(blade([[0.004, 0.06, 0, 0.026], [-0.012, 0.11, 0, 0.025], [-0.034, 0.165, 0, 0.028], [-0.052, 0.205, 0, 0.026], [-0.060, 0.222, 0, 0.012], [-0.062, 0.226, 0, 0.001]]), 1, 1, 0.20), tr = [1, -1].map((s) => flat(blade([[0, 0.03, s * 0.05, 0.026], [-0.014, 0.024, s * 0.11, 0.025], [-0.034, 0.0, s * 0.175, 0.030], [-0.044, -0.015, s * 0.205, 0.020], [-0.046, -0.018, s * 0.212, 0.001]]), 1, 0.24, 1)), arch = [1, -1].map((s) => blade([[0.0, 0.050, s * 0.040, 0.013], [0, 0.082, s * 0.030, 0.011], [-0.008, 0.108, 0, 0.013]]));
  const vg = mergeGeometries([lathe, spineG, ...tr, ...arch].map(pos)); { const p = vg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.05 * noise3(x * 30, y * 30, z * 30); p.setXYZ(i, x * k, y * k, z * k); } } vg.computeVertexNormals();
  const verts: Inst[] = [], spine: THREE.Vector3[] = []; for (let i = 0; i < 25; i++) { const t = i / 24, x = 0.70 - t * 2.55 + (r() - 0.5) * 0.03, z = 0.11 * sin(t * 4.2) + (t > 0.6 ? (r() - 0.5) * 0.10 : 0), s = 1.1 * (1 - pow(t, 1.6) * 0.70), p = V(x, gy(x, z) + (0.055 - 0.04 * r()) * s, z), tip = r() < 0.24; spine.push(p); verts.push({ p, q: euler((r() - 0.5) * 0.5 + (tip ? (r() > 0.5 ? 1.35 : -1.35) : t > 0.55 ? (r() - 0.5) * 2.2 : 0), -0.2 * cos(t * 4.2) + (r() - 0.5) * 0.3, (r() - 0.5) * 0.26), s }); } root.add(instances(vg, bone, verts));
  // Ribs: some still arched, others collapsed and sinking into the mud.
  const ribs: THREE.BufferGeometry[] = []; for (let i = 0; i < 11; i++) for (const s of [1, -1]) { const b = spine[i + 1], len = (0.50 * sin(((i + 2.4) / 14) * PI) + 0.05) * (0.72 + 0.4 * r()), fallen = (s > 0 && [1, 2, 5, 6, 9].includes(i)) || (s < 0 && [0, 3, 4, 7, 8].includes(i)), ph = r() * 5, lean = 0.12 + r() * 0.22, cutT = r() < 0.25 ? 0.62 + r() * 0.2 : 1, g = new Tube(40, 10, (t) => (0.0125 * (1 - 0.45 * t) + 0.004 * exp(-t * 12) + 0.003) * (1 + 0.07 * noise(t * 9 + ph, i)) * smooth(1 - t, -0.03, 0.05), none).update((v, o) => { const t = v * cutT, a = t * PI * 0.78, x = b.x - lean * t * t - (fallen ? 0.30 * t : 0), z = b.z + s * (0.04 + sin(a) * len * 0.62 + (fallen ? 0.12 * t : 0)), h = gy(x, z); o.set(x, fallen ? h + 0.004 + 0.045 * (1 - t) + 0.012 * sin(t * 6 + ph) : max(h - 0.02, b.y + 0.02 + (sin(a * 1.05 + 0.35) - 0.34) * len * 0.80), z); }).geo; ribs.push(g); }
  const ribG = mergeGeometries(ribs); root.add(new THREE.Mesh(ribG, bone));
  // Osedax: centimetre-scale worms in dense patches, each a pale trunk with four long, feathery red palps that arch outward.
  const plume = mergeGeometries([0, 1, 2, 3].map((i) => { const a = i * PI / 2 + 0.4 + 0.25 * (i % 2); return new Tube(low ? 4 : 6, 4, (t) => 0.075 * pow(1 - t, 0.6) * (0.7 + 0.6 * sin(t * PI)) + 0.012, none).update((t, o) => o.set(cos(a) * (0.03 + 0.50 * pow(t, 1.5)), 0.36 + 0.92 * t - 0.34 * t * t * (1 + 0.3 * (i % 2)), sin(a) * (0.03 + 0.50 * pow(t, 1.5)))).geo; })), trunk = new THREE.CylinderGeometry(0.045, 0.07, 0.5, 5).translate(0, 0.18, 0), worms: Inst[] = [], reds = ['#8e120f', '#6b0a0d', '#a3281b', '#7a0f13', '#571012'].map((c) => new THREE.Color(c)), up = V(0, 1, 0), nn = V(), pp = V(), M = new THREE.Matrix4(), one = V();
  const patch = (p: THREE.Vector3) => noise3(p.x * 5 + 3, p.y * 6, p.z * 5) + 0.5 * noise3(p.x * 14, p.y * 14 + 5, p.z * 14), seedOn = (pick: ReturnType<typeof scatter>, m: THREE.Matrix4, n: number, th: number, s: number) => { let k = 0, tries = 0; while (k < n && tries++ < n * 14) { pick(pp, nn); nn.transformDirection(m); if (nn.y < -0.15) continue; pp.applyMatrix4(m); const q = patch(pp); if (q < th + r() * 0.16 || pp.y < gy(pp.x, pp.z) + 0.004) continue; worms.push({ p: pp.clone(), q: new THREE.Quaternion().setFromUnitVectors(up, nn.clone().add(V((r() - 0.5) * 0.9, 0.35, (r() - 0.5) * 0.9)).normalize()).multiply(euler(0, r() * TAU, 0)), s: s * (0.45 + r() * 0.85), c: reds[(r() * 5) | 0] }); k++; } };
  const D = low ? 0.35 : 1, onV = scatter(vg, r); verts.slice(0, 20).forEach((v, i) => { M.compose(v.p, v.q!, one.setScalar(v.s as number)); seedOn(onV, M, round((i < 11 ? 170 : 70) * D), -0.10, 0.0120); }); skull.updateMatrix(); seedOn(scatter(sg, r), skull.matrix, round(1000 * D), 0.16, 0.0115); seedOn(scatter(ribG, r), new THREE.Matrix4(), round(1200 * D), 0.18, 0.0108);
  const wm = instances(plume, skin({ color: '#ffffff', rough: 0.5, spec: 0.35, through: 0.12, plume: 0.26 }), worms), tk = instances(trunk, skin({ color: '#a5806c', rough: 0.5, through: 0.15, plume: 0.26 }), worms.map((q) => ({ p: q.p, q: q.q, s: q.s }))); root.add(wm, tk); wm.userData.noShadow = tk.userData.noShadow = true;
  // Bone-eating snails, and pale squat lobsters picking over the ribs.
  const sn = loft([[-0.5, 0, 0], [-0.46, 0.28, 0.28], [-0.2, 0.34, 0.34], [0.1, 0.23, 0.23], [0.4, 0.12, 0.12], [0.75, 0, 0]], 34, 16, (x) => 0.09 * sin(x * 30)), snails: Inst[] = []; for (let i = 0; i < 70; i++) { const b = spine[1 + ((r() * 18) | 0)], x = b.x + (r() - 0.5) * 0.26, s = r() > 0.5 ? 1 : -1, z = b.z + s * (0.08 + r() * 0.34); snails.push({ p: V(x, gy(x, z) + 0.005, z), q: euler(0, r() * TAU, 0.3), s: 0.011 + r() * 0.008 }); } root.add(instances(sn, skin({ color: '#a3977e', tint: '#5f5543', mottle: 0.5, mottleScale: 3, rough: 0.6 }), snails));
  const lg = (() => { const G: THREE.BufferGeometry[] = [loft([[-0.42, 0.10, 0.16], [-0.2, 0.17, 0.24], [0.15, 0.18, 0.22], [0.4, 0.09, 0.12], [0.62, 0.02, 0.02]], 18, 14)]; for (const s of [1, -1]) { for (let i = 0; i < 3; i++) G.push(new Tube(8, 5, (t) => 0.034 * (1 - 0.6 * t), none).update((t, o) => o.set(0.12 - i * 0.2 - 0.12 * t * (i - 0.6), 0.02 + 0.30 * sin(t * PI * 0.92) - 0.16 * t, s * (0.2 + 0.72 * t))).geo); G.push(new Tube(14, 6, (t) => 0.040 + 0.030 * smooth(t, 0.62, 0.8) - 0.062 * smooth(t, 0.86, 1), none).update((t, o) => o.set(0.3 + 1.5 * t - 0.15 * t * t, 0.05 + 0.22 * sin(t * 2.4), s * (0.2 + 0.34 * sin(t * 2.6)))).geo); } const m = mergeGeometries(G.map(pos)); m.computeVertexNormals(); return m; })();
  const crew = [[0.42, 0.30, 0.6, 0.055], [0.05, -0.34, 2.4, 0.048], [-0.38, 0.40, -0.9, 0.055], [0.80, -0.36, 1.8, 0.043], [0.66, 0.44, 3.6, 0.046], [-0.9, 0.22, 0.2, 0.045]], lobsters = instances(lg, skin({ color: '#b39a86', tint: '#91583f', mottle: 0.45, mottleScale: 2.5, rough: 0.5, through: 0.10 }), crew.map(() => ({ p: V(), s: 1 }))); root.add(lobsters); const Q = new THREE.Quaternion(), E = new THREE.Euler();
  // Squat lobsters pick their way back and forth over a hand's breadth of mud.
  const c = gy(0.35, 0); return { root, labelY: c + 0.52, focus: V(0.35, c + 0.12, 0), radius: 0.62, glows: false, update(t) {
    crew.forEach(([x, z, a, k], i) => { const go = 0.022 * sin(t * 0.21 + i * 1.9), yaw = a + 0.24 * sin(t * 0.17 + i * 2.3), X = x + cos(yaw) * go, Z = z - sin(yaw) * go; pp.set(X, gy(X, Z) + k * (0.24 + 0.04 * sin(t * 1.3 + i)), Z); lobsters.setMatrixAt(i, M.compose(pp, Q.setFromEuler(E.set(0.05 * sin(t * 0.9 + i), yaw, 0.06 * sin(t * 0.7 + i * 2))), one.setScalar(k))); }); lobsters.instanceMatrix.needsUpdate = true; } };
}

function angler(low: boolean): Model {
  // A black seadevil shape: a slack globe of a body that is mostly head, with an upturned gape as wide as the fish.
  const root = new THREE.Group(), hide: Partial<Parameters<typeof skin>[0]> = { color: '#0d0a09', tint: '#241a16', mottle: 0.6, mottleScale: 3.5, rough: 0.60, spec: 0.26, sheen: 0.22, sheenColor: '#6f7f88', bump: 0.006, bumpScale: 12 }, ub = ultraBlack(hide);
  /** Mouth rim. a = 0 is the middle of the upper jaw, PI the chin. g opens the jaw. */
  const rim = (a: number, g: number, o: THREE.Vector3) => { const c = cos(a), s = sin(a), k = c > 0 ? c : -c; return c > 0 ? o.set(0.16 + 0.30 * pow(k, 1.6), 0.06 + 0.27 * pow(k, 1.15), 0.375 * s) : o.set(0.16 + (0.54 - 0.10 * g) * pow(k, 1.5), 0.06 - (0.12 + 0.24 * g) * pow(k, 1.1), 0.375 * s * (1 + 0.04 * k)); };
  const q = V(), lump = (a: number, v: number) => { const c = cos(a), s = sin(a), x = -0.98 + 1.22 * v; return 1 + 0.055 * noise3(x * 3.5, c * 1.8, s * 1.8) + 0.016 * noise3(x * 11, c * 5, s * 5); }, bodyAt = (a: number, v: number, g: number, t: number, o: THREE.Vector3, n = lump(a, v)) => { // v: 0 tail stalk, 1 mouth rim
    const c = cos(a), s = sin(a), x = -0.98 + 1.22 * v, h = 0.055 + 0.50 * pow(smooth(v, 0.02, 0.74), 0.85) * (1 - 0.10 * smooth(v, 0.8, 1)), wide = 0.030 + 0.43 * pow(smooth(v, 0.05, 0.78), 0.9), puff = 1 + 0.018 * sin(t * 0.8) * smooth(v, 0.2, 0.6);
    o.set(x, (c > 0 ? 0.94 : 1.08) * c * h * n * puff, s * wide * n * puff);
    const k = smooth(v, 0.70, 1); if (k > 0) { rim(a, g, q); const e = pow(k, 1.35); o.x += (q.x - o.x) * e; o.y += (q.y - o.y) * k; o.z += (q.z - o.z) * k; const lip = sin(k * PI) * 0.075; o.x += 0.05 * sin(k * PI); o.y += c * lip; o.z += s * lip * 0.6; } return o;
  };
  let gape = 0.7; const nu = low ? 56 : 96, nv = low ? 36 : 64, still: number[] = [], body = new Sheet(nu, nv, (u, v, t, o) => { const k = round(u * nu) * (nv + 1) + round(v * nv); bodyAt(u * TAU, v, gape, t, o, (still[k] ??= lump(u * TAU, v))); }, ub, true); root.add(body.mesh);
  // Inside the mouth: dull, dark red tissue that falls away into the gullet.
  const maw = new Sheet(low ? 40 : 64, 16, (u, v, _t, o) => { const a = u * TAU; rim(a, gape, o); const k = pow(v, 0.8); o.x = o.x * (1 - k) - 0.16 * k + 0.05 * sin(v * PI) * -1; o.y = 0.05 + (o.y - 0.05) * (1 - 0.80 * k * k - 0.04 * v); o.z *= 1 - 0.80 * k * k - 0.04 * v; }, skin({ color: '#1d0909', tint: '#070203', mottle: 0.7, mottleScale: 9, rough: 0.55, spec: 0.3, side: DS, bump: 0.004, bumpScale: 20 })); root.add(maw.mesh);
  const gum = new Tube(low ? 60 : 110, 10, (t) => 0.021 + 0.007 * abs(cos(t * PI)) + 0.003 * noise(t * 40, 2), ultraBlack({ ...hide, color: '#15100e' })); root.add(gum.mesh);
  // Long, clear, depressible fangs of very uneven length.
  const rr = rng(9), teeth: { a: number; l: number; lean: number; tw: number }[] = []; for (let i = 0; i < 19; i++) { const e = (i / 18 - 0.5) * 2; teeth.push({ a: PI + e * 1.36, l: (0.075 + 0.205 * pow(rr(), 1.4)) * (1 - 0.40 * abs(e)), lean: 0.20 + rr() * 0.28, tw: (rr() - 0.5) * 0.4 }); if (i < 15) { const f = (i / 14 - 0.5) * 2; teeth.push({ a: f * 1.30, l: (0.055 + 0.150 * pow(rr(), 1.5)) * (1 - 0.35 * abs(f)), lean: 0.18 + rr() * 0.25, tw: (rr() - 0.5) * 0.4 }); } }
  const tim = instances(fang(), toothMat(), teeth.map(() => ({ p: V(), s: 1 }))); root.add(tim); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = V(0, 1, 0), p = V(), d = V(), S = V();
  const setTeeth = () => { teeth.forEach((k, i) => { rim(k.a, gape, p); const low1 = cos(k.a) < 0; d.set(-k.lean, low1 ? 1 : -1, -p.z * 0.55 + k.tw * 0.4).normalize(); p.y += low1 ? 0.004 : -0.004; tim.setMatrixAt(i, M.compose(p, Q.setFromUnitVectors(Y, d), S.set(k.l * 0.85, k.l, k.l * 0.85))); }); tim.instanceMatrix.needsUpdate = true; };
  // Tiny eyes high on the head, and scattered pale sense organs on the loose skin.
  for (const s of [1, -1]) { bodyAt(s * 0.62, 0.80, 0.7, 0, p); const e = ball(0.026, new THREE.MeshPhysicalMaterial({ color: '#2d3a40', roughness: 0.08, clearcoat: 1 }), p.x, p.y, p.z, 22), pu = ball(0.015, wetBlack(), p.x + 0.010, p.y + 0.008, p.z + s * 0.014, 14), rg = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.010, 10, 28), ub); rg.position.copy(p); rg.quaternion.setFromUnitVectors(V(0, 0, 1), V(0.25, 0.55, s * 0.8).normalize()); root.add(e, pu, rg); }
  const pap: Inst[] = []; for (let i = 0; i < (low ? 60 : 150); i++) { const a = (rr() - 0.5) * TAU; bodyAt(a, 0.12 + 0.72 * rr(), 0.7, 0, p); pap.push({ p: p.clone(), s: 0.003 + 0.004 * rr() * rr() }); } root.add(instances(new THREE.IcosahedronGeometry(1, 1), skin({ color: '#4b423d', rough: 0.6 }), pap));
  const w: [number, number, number, number] = [0.045, 2, 1.7, -0.5], fm = finSkin('#1f1917', 0.62, { wave: w, through: 0.16 }), pm = finSkin('#1f1917', 0.62, { through: 0.16 });
  root.add(new THREE.Mesh(fan(9, (u) => { const a = (u - 0.5) * 2, L = 0.50 - 0.10 * a * a; return [-0.95, a * 0.052, -0.95 - cos(a * 0.80) * L, sin(a * 0.80) * L]; }, 0.03, 0.12), fm), new THREE.Mesh(fan(13, (u) => { const x = -0.42 - u * 0.36, y = 0.415 - u * 0.24; return [x, y, x - 0.16 - 0.05 * u, y + 0.19 * sin((0.25 + u * 0.65) * PI)]; }, 0.02, 0.10), fm), new THREE.Mesh(fan(5, (u) => { const x = -0.62 - u * 0.17, y = -0.33 + u * 0.12; return [x, y, x - 0.17, y - 0.16 * sin((0.3 + u * 0.55) * PI)]; }, 0.02, 0.10), fm));
  const pf = [1, -1].map((s) => { const g = new THREE.Group(), f = new THREE.Mesh(fan(14, (u) => { const a = (u - 0.5) * 1.9; return [-0.02 * cos(a), (u - 0.5) * 0.13, -0.05 - cos(a) * 0.21, sin(a) * 0.23]; }, 0.03 * s, 0.08), pm); bodyAt(s * 1.72, 0.44, 0.7, 0, p); g.position.copy(p); g.add(f); g.userData.s = s; root.add(g); return g; });
  // Illicium: a jointed rod carrying the esca, a small sac of glowing bacteria with a few trailing filaments.
  const rod = new Tube(40, 8, (t) => 0.0135 * (1 - 0.55 * t) + 0.0015 * noise(t * 22, 1), ub), lure = new THREE.Group(); root.add(rod.mesh, lure);
  lure.add(new THREE.Mesh(loft([[-0.055, 0.007, 0.007], [-0.030, 0.024, 0.024], [0.005, 0.036, 0.035], [0.036, 0.025, 0.025], [0.052, 0.008, 0.008], [0.066, 0, 0]], 24, 20), skin({ color: '#2a3638', tint: '#0d1213', mottle: 0.6, mottleScale: 40, opacity: 0.42, edge: 0.40, rough: 0.25, through: 0.2 })), glowing(ball(0.017, glowMat('#7fe8dc', 2.2), 0.016, 0, 0, 16)));
  const wm = skin({ color: '#4d5c5c', opacity: 0.5, through: 0.4 }), wisps = Array.from({ length: 6 }, () => { const f = new Tube(14, 4, (t) => 0.0032 * (1 - t) + 0.0004, wm); root.add(f.mesh); return f; });
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(0.30 + 0.66 * pow(u, 1.7) + 0.10 * u * u * sin(t * 0.6), 0.36 + 0.60 * sin(u * 2.05) - 0.06 * u * u + 0.04 * u * u * sin(t * 0.83), 0.17 * u * u * sin(t * 0.47)), a = V(), b = V(), X = V(1, 0, 0);
  return { root, labelY: 1.08, focus: V(0.0, 0.05, 0), radius: 1.05, glows: true, rove: lap(1.55, 0.95, -0.75, 1, 88, 0.12), update(t) {
    gape = 0.72 + 0.16 * sin(t * 0.45); body.update(t); maw.update(t); setTeeth(); gum.update((u, o) => { rim(u * TAU, gape, o); }); rod.update((u, o) => { path(u, t, o); }); path(1, t, a); path(0.95, t, b); lure.position.copy(a); lure.quaternion.setFromUnitVectors(X, d.subVectors(a, b).normalize()); lure.children[1].scale.setScalar(0.92 + 0.12 * sin(t * 1.3));
    wisps.forEach((f, i) => f.update((u, o) => o.set(a.x + 0.02 + 0.05 * u * cos(i * 1.05) + 0.014 * sin(t + i) * u, a.y - 0.02 - u * (0.09 + 0.02 * (i % 3)), a.z + 0.055 * u * sin(i * 1.05) + 0.02 * sin(t * 0.8 + i * 2) * u))); pf.forEach((f) => (f.rotation.y = f.userData.s * (0.75 + 0.32 * sin(t * 1.9)))); } };
}

/** Stop 1 has no animal: a thin sediment-laden layer slides down the slope toward the axis. */
function sediment(site: Site): Model {
  const root = new THREE.Group(), n = site.low ? 260 : 700, r = rng(4), pos = new Float32Array(n * 3), seed = new Float32Array(n * 2), g = new THREE.BufferGeometry(), T = { value: 0 };
  for (let i = 0; i < n; i++) { const x = (r() - 0.5) * 70, z = (r() - 0.5) * 70; pos.set([x, site.ground(x, z) + 0.2 + pow(r(), 2.5) * 2.2, z], i * 3); seed.set([r(), r()], i * 2); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(seed, 2));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: T },
    vertexShader: 'attribute vec2 aS; varying float vA,vS; uniform float uT; void main(){ vec3 p=position; float k=fract(aS.x+uT*.02); p.x+=(k-.5)*6.; p.z-=(k-.5)*3.; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float d=-mv.z; vA=smoothstep(3.,9.,d)*exp(-d*.028)*sin(k*3.1416); vS=aS.y; gl_PointSize=min(900.*(1.6+3.4*aS.y)/d,420.); }',
    fragmentShader: 'varying float vA,vS; void main(){ vec2 c=gl_PointCoord-.5; float q=length(c); float a=exp(-q*q*16.)*smoothstep(.5,.3,q)*vA*.050; if(a<.001) discard; gl_FragColor=vec4(mix(vec3(.10,.24,.22),vec3(.18,.30,.25),vS),a); }' })); m.frustumCulled = false; m.renderOrder = 4; m.userData.noShadow = true; root.add(m);
  return { root, labelY: 0.6, focus: V(), radius: 0.9, glows: false, update(t) { T.value = t; } };
}

/**
 * Build one animal. The sea surface mesh draws at renderOrder 8 without writing depth, so translucent tissue
 * ordered below it would be painted over wherever open water is the background. Move all of it into 9..11.
 */
export function build(id: CreatureId, site: Site): Model {
  const m = make(id, site); m.root.traverse((o) => {
    const q = o as THREE.Mesh; if (!q.isMesh && !(o as THREE.Points).isPoints) return; const mt = q.material as THREE.Material;
    if (mt.transparent) o.renderOrder = 9 + o.renderOrder * 0.1; if (mt.userData.depth) q.customDepthMaterial = mt.userData.depth;
  });
  return m.rove ? roving(m, m.rove) : m;
}
/** Wrap a model so it travels as a whole. Its label and focal point go with it. */
function roving(m: Model, rove: Rove): Model {
  const rig = new THREE.Group(), base = m.focus.clone(), top = m.labelY; rig.add(m.root);
  const out: Model = { ...m, root: rig, update(t) { m.update(t); rove(t, rig); rig.updateMatrix(); out.focus.copy(base).applyMatrix4(rig.matrix); out.labelY = top + rig.position.y; } };
  return out;
}

/** What an animal looks like at one instant, reduced to a few hashes. Two equal signatures mean nothing moved between them. */
export interface Signature {
  id: string;
  /** Node positions, rotations and scales, plus every instance matrix sampled. */
  transforms: string;
  /** Vertex positions of the meshes, sampled. */
  vertices: string;
  /** Clock that drives vertex-shader motion (body waves, coral and plume sway), seconds. */
  shaderTime: number;
}
/** Read-only. Nothing is computed until this is called. */
export function signature(id: string, root: THREE.Object3D): Signature {
  let a = 0x811c9dc5, b = 0x811c9dc5; const mix = (h: number, x: number) => Math.imul(h ^ (round(x * 1e6) | 0), 0x01000193) >>> 0;
  root.traverse((o) => {
    for (const x of [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]) a = mix(a, x);
    const im = (o as THREE.InstancedMesh).instanceMatrix?.array; if (im) for (let i = 0; i < im.length; i += 7) a = mix(a, im[i]);
    const p = (o as THREE.Mesh).geometry?.attributes.position?.array; if (p) for (let i = 0, k = max(1, (p.length / 97) | 0); i < p.length; i += k) b = mix(b, p[i]);
  });
  return { id, transforms: a.toString(16), vertices: b.toString(16), shaderTime: swim.value };
}
function make(id: CreatureId, site: Site): Model {
  switch (id) {
    case 'sediment': return sediment(site); case 'larvacean': return larvacean(site.low); case 'barreleye': return barreleye(); case 'vampire': return vampire(site.low); case 'comb': return comb(site.low); case 'clams': return clams(site); case 'coral': return coral(site);
    case 'siphonophore': return siphonophore(site.low); case 'octopus': return octopus(site); case 'phantom': return phantom(site.low); case 'dragonfish': return dragonfish(site.low); case 'whalefall': return whalefall(site); case 'angler': return angler(site.low);
  }
}
