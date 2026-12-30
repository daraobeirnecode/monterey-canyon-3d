import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './noise';
import { ball, crag, fin, glowing, glowMat, instances, loft, rng, Sheet, skin, Tube, V } from './shapes';

export type CreatureId = 'sediment' | 'larvacean' | 'barreleye' | 'vampire' | 'comb' | 'clams' | 'coral' | 'siphonophore' | 'octopus' | 'phantom' | 'dragonfish' | 'whalefall' | 'angler';

/** Models face +x with y up. Seafloor models sit on y = 0. stops.ts scales each one to a plausible real size. */
export interface Model {
  root: THREE.Group; update(t: number): void;
  /** Label height, focal point and approximate radius, in model units. */
  labelY: number; focus: THREE.Vector3; radius: number;
  /** True if the animal makes its own light. */
  glows: boolean;
}
export interface Site { ground: (x: number, z: number) => number; rock: THREE.Material; low: boolean }
const { sin, cos, PI, max, min, pow, abs, exp, sqrt, round, floor } = Math, TAU = PI * 2, DS = THREE.DoubleSide;
const smooth = (x: number, a: number, b: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wetBlack = () => new THREE.MeshPhysicalMaterial({ color: '#030405', roughness: 0.12, specularIntensity: 0.8 });
const euler = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
type Inst = { p: THREE.Vector3; q?: THREE.Quaternion; s: number | THREE.Vector3; c?: THREE.Color };

function larvacean(): Model {
  const root = new THREE.Group(), r = rng(5);
  const drape = (R: number, k: number, seed: number) => (u: number, v: number, t: number, o: THREE.Vector3) => {
    const a = u * TAU, b = (v - 0.5) * PI, n = 1 + k * (noise(cos(a) * 1.7 + seed, b * 1.6 + sin(a) * 1.7) + 0.5 * noise(cos(a) * 4 + seed, b * 4 + sin(a) * 4)) + 0.012 * sin(t * 0.5 + a * 2 + b * 3);
    o.set(cos(a) * cos(b) * R * n * 1.12, sin(b) * R * n * 0.86 - 0.10 * pow(max(0, -sin(b)), 2), sin(a) * cos(b) * R * n);
  };
  const veil = (o: number, e: number) => skin({ color: '#b9d3da', opacity: o, edge: e, edgePower: 2.6, side: DS, rough: 0.5, spec: 0.25, through: 0.55, bump: 0.02, bumpScale: 5 });
  const outer = new Sheet(72, 40, drape(1.05, 0.13, 3), veil(0.012, 0.20)), mid = new Sheet(56, 30, drape(0.80, 0.18, 11), veil(0.010, 0.10)); outer.mesh.renderOrder = 7; mid.mesh.renderOrder = 6; root.add(outer.mesh, mid.mesh);
  // Marine snow caught on the outer house, strung in short strands.
  const crumbs: Inst[] = [], o = V(), f = drape(1.06, 0.13, 3);
  for (let i = 0; i < 120; i++) { let u = r(), v = 0.12 + r() * 0.76; const du = (r() - 0.5) * 0.02, dv = (r() - 0.5) * 0.02, n = 3 + (r() * 9 | 0); for (let k = 0; k < n; k++) { f(u, v, 0, o); crumbs.push({ p: o.clone(), q: euler(r() * 6, r() * 6, 0), s: V(0.003 + r() * 0.007, 0.003 + r() * 0.004, 0.003 + r() * 0.006) }); u += du + (r() - 0.5) * 0.006; v += dv + (r() - 0.5) * 0.006; } }
  root.add(instances(new THREE.IcosahedronGeometry(1, 1), skin({ color: '#b8b09a', rough: 0.95, through: 0.5 }), crumbs));
  // Inner filter: two ribbed lobes, like a pair of tiny wings.
  const inner = new THREE.Group(); inner.scale.setScalar(0.62); inner.position.set(0.04, 0.02, 0); root.add(inner);
  const lobe = skin({ color: '#d5e8ec', opacity: 0.055, edge: 0.34, edgePower: 1.7, side: DS, rough: 0.35, through: 0.8 }), ribs: THREE.BufferGeometry[] = [], ribM = skin({ color: '#e6f1f2', opacity: 0.36, edge: 0.2, through: 1.0, rough: 0.4 });
  for (const s of [1, -1]) {
    const g = (u: number, v: number, q: THREE.Vector3, puff = 0) => { const a = u * PI * 0.98, R = 0.13 + v * 0.60; q.set(cos(a) * R * 1.02 - 0.08, sin(a) * R * 0.9 - 0.2, s * (0.05 + sin(v * PI) * 0.20 * (0.45 + 0.55 * sin(a)) + puff + 0.012 * sin(a * 30) * v)); };
    for (const puff of [0, 0.09]) inner.add(new Sheet(96, 14, (u, v, _t, q) => g(u, v, q, puff * sin(v * PI)), lobe).mesh);
    for (let i = 0; i <= 26; i++) ribs.push(new Tube(12, 4, (t) => 0.0032 * (1.2 - t * 0.6), ribM).update((t, q) => g(i / 26, t, q, 0.045 * sin(t * PI))).geo);
    for (const v of [1, 0.62]) ribs.push(new Tube(60, 4, () => 0.0042, ribM).update((t, q) => g(t, v, q, 0.045 * sin(v * PI))).geo);
  }
  const rb = new THREE.Mesh(mergeGeometries(ribs), ribM); rb.renderOrder = 8; inner.add(rb);
  // The animal itself: about 9 cm, a small trunk with a broad beating tail.
  const a = new THREE.Group(); a.position.set(0.02, -0.07, 0); a.scale.setScalar(0.34); root.add(a);
  a.add(new THREE.Mesh(loft([[-0.13, 0, 0], [-0.1, 0.075, 0.07], [0.02, 0.105, 0.09], [0.12, 0.075, 0.065], [0.17, 0, 0]], 30, 22), skin({ color: '#d9c3a4', tint: '#a8683c', mottle: 0.55, mottleScale: 11, opacity: 0.86, edge: 0.14, through: 0.6, rough: 0.35 })), ball(0.045, skin({ color: '#b3541f', through: 0.5, rough: 0.4 }), -0.03, -0.015, 0));
  const spine = (u: number, t: number, q: THREE.Vector3) => q.set(-0.02 - u * 0.82 + 0.05 * u * u, -0.08 - 0.20 * sin(u * 1.8) + sin(u * 7 - t * 3.0) * 0.07 * u, 0), tp = V();
  const tail = new Sheet(44, 6, (u, v, t, q) => { spine(u, t, tp); q.set(tp.x, tp.y, (v - 0.5) * 0.27 * pow(max(0, sin(min(1, u * 1.04 + 0.08) * PI)), 0.55)); }, skin({ color: '#cfe0e2', opacity: 0.26, edge: 0.4, side: DS, through: 0.9, rough: 0.3 })), core = new Tube(30, 6, (t) => 0.018 * (1 - t * 0.7), skin({ color: '#e3d2b4', through: 0.7 })); a.add(tail.mesh, core.mesh);
  return { root, labelY: 0.98, focus: V(), radius: 0.95, glows: false, update(t) { outer.update(t); tail.update(t); core.update((u, q) => spine(u, t, q)); inner.scale.setScalar(0.62 * (1 + 0.012 * sin(t * 1.4))); } };
}

function barreleye(): Model {
  const root = new THREE.Group(), w: [number, number, number, number] = [0.04, 3.0, 1.3, -0.15];
  const flesh = skin({ color: '#1f1814', tint: '#40362e', mottle: 0.55, mottleScale: 5, rough: 0.5, spec: 0.55, bump: 0.004, bumpScale: 30, coat: 0.12, wave: w });
  root.add(new THREE.Mesh(loft([[-1.0, 0.052, 0.022], [-0.8, 0.085, 0.045], [-0.45, 0.20, 0.125], [-0.05, 0.285, 0.185], [0.22, 0.235, 0.195, -0.055], [0.5, 0.155, 0.150, -0.135], [0.74, 0.085, 0.082, -0.185], [0.88, 0.040, 0.040, -0.19], [0.91, 0, 0, -0.19]], 90, 44, (x, a) => 0.012 * sin(a * 18 + (floor(x * 34) % 2) * 0.17) * smooth(-x, -0.1, 0.1)), flesh));
  // Fluid-filled transparent shield: only its outline and highlights are visible.
  const dome = new THREE.Mesh(loft([[-0.10, 0, 0, 0.19], [-0.03, 0.085, 0.10, 0.165], [0.16, 0.245, 0.205, 0.085], [0.42, 0.295, 0.225, 0.02], [0.64, 0.225, 0.175, -0.05], [0.80, 0.105, 0.095, -0.135], [0.86, 0, 0, -0.165]], 50, 40), skin({ color: '#c9dfe2', opacity: 0.012, edge: 0.34, edgePower: 3.4, rough: 0.06, spec: 1, coat: 1, through: 0.35 })); dome.renderOrder = 9; root.add(dome);
  const eyes = new THREE.Group(); eyes.position.set(0.36, 0.0, 0); root.add(eyes);
  const tube = skin({ color: '#12130f', tint: '#3c4038', mottle: 0.5, mottleScale: 16, rough: 0.35, spec: 0.7 }), lens = new THREE.MeshPhysicalMaterial({ color: '#0a5a30', roughness: 0.10, specularIntensity: 1, clearcoat: 1, emissive: '#0a5a28', emissiveIntensity: 0.02 });
  for (const s of [1, -1]) { const e = new THREE.Group(); e.position.z = s * 0.092; e.rotation.x = s * 0.06; const c = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.07], [0.07, -0.06], [0.088, 0.0], [0.080, 0.075], [0.076, 0.125], [0.068, 0.132]].map((q) => new THREE.Vector2(...(q as [number, number]))), 32), tube), l = ball(0.086, lens, 0, 0.118, 0, 32); l.scale.y = 0.8; e.add(c, l); eyes.add(e); }
  for (const s of [1, -1]) root.add(ball(0.019, wetBlack(), 0.795, -0.135, s * 0.058, 14));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 8, 22), skin({ color: '#5a4a40', rough: 0.5 })); lip.position.set(0.908, -0.193, 0); lip.rotation.y = PI / 2; lip.scale.y = 0.7; root.add(lip);
  const fm = skin({ color: '#3a2f28', opacity: 0.40, edge: 0.12, rays: [0.02, -0.12, 9], side: DS, rough: 0.5, through: 0.5, bump: 0.004, bumpScale: 60 }), tm = skin({ color: '#3a2f28', opacity: 0.45, edge: 0.12, rays: [-0.62, 0, 11], side: DS, rough: 0.5, through: 0.5, wave: w });
  root.add(fin([[-0.95, 0.04], [-1.14, 0.18], [-1.38, 0.33], [-1.31, 0.15], [-1.23, 0], [-1.31, -0.15], [-1.38, -0.33], [-1.14, -0.18], [-0.95, -0.04]], tm), fin([[-0.36, 0.19], [-0.5, 0.38], [-0.72, 0.42], [-0.7, 0.22], [-0.66, 0.11]], tm), fin([[-0.34, -0.19], [-0.5, -0.37], [-0.74, -0.40], [-0.72, -0.2], [-0.66, -0.11]], tm));
  const pect: THREE.Group[] = [];
  for (const s of [1, -1]) for (const [x, y, k] of [[0.10, -0.15, 1], [-0.24, -0.22, 0.9]] as const) { const g = new THREE.Group(); g.position.set(x, y, s * 0.15); const f = fin([[0, 0], [0.09, 0.2], [0.05, 0.44], [-0.12, 0.58], [-0.27, 0.44], [-0.17, 0.1]], fm); f.rotation.x = s * PI / 2; f.scale.setScalar(k); g.add(f); g.userData.s = s; pect.push(g); root.add(g); }
  return { root, labelY: 0.48, focus: V(0, -0.02, 0), radius: 1.05, glows: false, update(t) { const c = (t % 14) / 14, k = smooth(c, 0.58, 0.7) * (1 - smooth(c, 0.86, 0.97)); eyes.rotation.z = -1.25 * k; pect.forEach((g, i) => (g.rotation.x = g.userData.s * (0.16 + 0.10 * sin(t * 0.9 + i)))); } };
}

function vampire(low: boolean): Model {
  const root = new THREE.Group(), velvet = (c: string, o: Partial<Parameters<typeof skin>[0]> = {}) => skin({ color: c, tint: '#1c0807', mottle: 0.6, mottleScale: 7, rough: 0.86, spec: 0.16, sheen: 0.10, sheenColor: '#7a4038', bump: 0.022, bumpScale: 26, ...o }), body = velvet('#2c0f0c');
  root.add(new THREE.Mesh(loft([[-0.30, 0.27, 0.27], [-0.12, 0.30, 0.30], [0.12, 0.325, 0.32], [0.42, 0.29, 0.285], [0.68, 0.185, 0.18], [0.82, 0.07, 0.07], [0.86, 0, 0]], 60, 44, (x, a) => 0.02 * noise(x * 6, a * 1.5)), body));
  const fm = velvet('#3c1814', { side: DS, opacity: 0.94, edge: 0.05, through: 0.25 }), fins: THREE.Group[] = [];
  for (const s of [1, -1]) { const g = new THREE.Group(); g.position.set(0.50, 0.03, s * 0.225); const f = fin([[0, 0], [0.13, 0.13], [0.11, 0.34], [-0.03, 0.42], [-0.14, 0.25], [-0.13, 0]], fm); f.rotation.x = s * PI / 2; g.add(f); g.userData.s = s; fins.push(g); root.add(g); }
  // Eyes: large for the body, but dark blue and set into the skin.
  for (const s of [1, -1]) { const e = new THREE.Group(); e.position.set(-0.10, 0.05, s * 0.272); e.add(ball(0.092, skin({ color: '#33100e', rough: 0.6 }), 0, 0, -s * 0.012, 26), ball(0.074, new THREE.MeshPhysicalMaterial({ color: '#0a1c30', roughness: 0.10, specularIntensity: 1, clearcoat: 1, emissive: '#0a2440', emissiveIntensity: 0.03 }), 0, 0, s * 0.012, 30), ball(0.050, wetBlack(), -0.006, 0.002, s * 0.040, 22)); root.add(e); }
  const L = 1.08, spread = (u: number, t: number) => 0.265 + 0.34 * pow(sin(min(1, u * 0.95) * PI * 0.62), 1.2) * (1 + 0.10 * sin(t * 0.9 - u * 2.4)) - 0.10 * u * u;
  const arm = (a: number, u: number, t: number, o: THREE.Vector3, web = 0) => { const aa = a + 0.05 * sin(t * 0.6 + u * 3), R = spread(u, t) * (1 - web * 0.20 * u); o.set(-0.24 - u * L * (1 - web * 0.25 * u) + 0.02 * sin(a * 3 + t * 0.8), cos(aa) * R, sin(aa) * R); };
  const cloak = new Sheet(low ? 80 : 128, 22, (a, u, t, o) => { arm(a * TAU, u * 0.86, t, o, pow(abs(sin(a * TAU * 4)), 0.8)); const w = 1 + 0.015 * sin(a * TAU * 24) * u; o.y *= w; o.z *= w; }, velvet('#260c0a', { side: DS, through: 0.10 })); root.add(cloak.mesh);
  const tipM = glowMat('#58b4ff', 1.6), tips: THREE.Mesh[] = [], arms: Tube[] = []; for (let i = 0; i < 8; i++) { const a = new Tube(26, 9, (t) => 0.030 * (1 - t * 0.78), body); arms.push(a); root.add(a.mesh); const b = glowing(ball(0.0085, tipM, 0, 0, 0, 8)); tips.push(b); root.add(b); }
  // Paired cirri along the inside of each arm.
  const cir: THREE.BufferGeometry[] = [], cm = skin({ color: '#6a3a30', rough: 0.6, through: 0.15 }), o = V(), n = V(); for (let i = 0; i < 8; i++) for (let k = 2; k < 15; k++) for (const s of [1, -1]) { const a = (i / 8) * TAU + s * 0.055; arm(a, k / 16, 0, o); n.set(0.1, -cos(a) * 0.5 + s * 0.6 * -sin(a), -sin(a) * 0.5 + s * 0.6 * cos(a)).normalize(); const p = o.clone(), q = n.clone(); cir.push(new Tube(3, 4, (t) => 0.0055 * (1 - t * 0.9), cm).update((t, z) => z.copy(p).addScaledVector(q, t * 0.075)).geo); }
  root.add(new THREE.Mesh(mergeGeometries(cir), cm));
  const fil = [0, 1].map(() => { const f = new Tube(80, 4, () => 0.0034, skin({ color: '#8a6458', through: 0.3, rough: 0.5 })); root.add(f.mesh); return f; });
  return { root, labelY: 0.62, focus: V(-0.28, 0, 0), radius: 1.0, glows: true, update(t) {
    cloak.update(t); arms.forEach((a, i) => { a.update((u, p) => arm((i / 8) * TAU, u, t, p)); arm((i / 8) * TAU, 1, t, o); tips[i].position.copy(o); tips[i].scale.setScalar(0.7 + 0.5 * pow(0.5 + 0.5 * sin(t * 1.1 + i * 1.7), 3)); }); fins.forEach((g) => (g.rotation.x = g.userData.s * (0.1 + 0.42 * sin(t * 1.7))));
    fil.forEach((f, i) => f.update((u, p) => p.set(-0.42 - u * (1.7 - i * 0.35), (i ? -0.18 : 0.1) - u * 0.6 * (i ? 1.6 : 0.4) + 0.10 * sin(u * 6 - t * 0.5 + i) * u, (i ? -0.16 : 0.16) * (1 + u * 1.8) + 0.12 * sin(u * 5 + t * 0.4) * u))); root.rotation.z = -0.22 + 0.03 * sin(t * 0.4); } };
}

function comb(low: boolean): Model {
  const root = new THREE.Group(), prof = (u: number) => pow(sin(min(1, u) * PI * 0.93 + 0.14), 0.66);
  const surf = (a: number, u: number, k: number, o: THREE.Vector3) => { const R = prof(u) * k * (1 + 0.055 * cos(a * 8)); o.set(cos(a) * R * 0.56, 0.90 - u * 1.80, sin(a) * R * 0.44); };
  const glass = (c: string, op: number, e: number, p: number) => skin({ color: c, opacity: op, edge: e, edgePower: p, side: DS, rough: 0.12, spec: 0.9, through: 0.8, irid: 0.25 });
  const shell = new Sheet(low ? 72 : 112, 48, (a, u, t, o) => { surf(a * TAU, u, 1 + 0.010 * sin(t * 0.8 + u * 4), o); }, glass('#c98a80', 0.02, 0.28, 2.6)); shell.mesh.renderOrder = 8; root.add(shell.mesh);
  const in2 = new Sheet(56, 30, (a, u, _t, o) => surf(a * TAU, 0.05 + u * 0.9, 0.86, o), glass('#b8574f', 0.035, 0.14, 1.8)).mesh; in2.renderOrder = 6; root.add(in2);
  // Opaque crimson stomach that hides the glow of swallowed prey.
  const gut = new THREE.Mesh(loft([[-0.55, 0, 0], [-0.46, 0.15, 0.11], [-0.1, 0.25, 0.18], [0.22, 0.17, 0.13], [0.5, 0.06, 0.05], [0.72, 0, 0]], 60, 36, (x, a) => 0.16 * sin(a * 4 + x * 6) * 0.6 + 0.10 * noise(x * 7, a * 2)), skin({ color: '#5e060a', tint: '#2a0204', mottle: 0.6, mottleScale: 6, rough: 0.72, spec: 0.3, bump: 0.02, bumpScale: 14 })); gut.rotation.z = PI / 2; gut.position.y = -0.06; root.add(gut);
  // Canals under each comb row.
  const canal: THREE.BufferGeometry[] = [], cm = skin({ color: '#9c2a26', opacity: 0.55, edge: 0.2, through: 0.5 }); for (let i = 0; i < 8; i++) canal.push(new Tube(40, 5, () => 0.0075, cm).update((t, o) => surf((i / 8) * TAU, 0.05 + t * 0.78, 0.955, o)).geo); root.add(new THREE.Mesh(mergeGeometries(canal), cm));
  const T = { value: 0 }, rows: THREE.BufferGeometry[] = [], none = new THREE.MeshBasicMaterial();
  for (let i = 0; i < 8; i++) { const g = new Sheet(90, 1, (u, v, _t, o) => surf((i / 8) * TAU + (v - 0.5) * 0.062, 0.06 + u * (i % 2 ? 0.80 : 0.70), 1.012, o), none).geo, uv: number[] = []; for (let k = 0; k <= 90; k++) uv.push(k / 90 + i * 0.13, 0, k / 90 + i * 0.13, 1); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rows.push(g); }
  const rm = glowing(new THREE.Mesh(mergeGeometries(rows), new THREE.ShaderMaterial({ uniforms: { t: T }, transparent: true, depthWrite: false, side: DS, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float t; void main(){ float pl=smoothstep(.10,.42,abs(fract(vUv.x*64.)-.5)); vec3 c=.5+.5*cos(6.283*(vUv.x*1.7-t*.32+vec3(0.,.33,.67))); c=mix(c,vec3(1.),.12);
      float run=.10+1.0*pow(.5+.5*sin(vUv.x*13.-t*3.2),6.); float e=1.-pow(abs(vUv.y*2.-1.),2.); gl_FragColor=vec4(c*pl*run*e*.62,1.); }` }))); rm.renderOrder = 10; root.add(rm);
  const lm = glass('#c98a80', 0.02, 0.26, 2.1), lobes = [1, -1].map((s) => { const l = new Sheet(28, 22, (u, v, t, o) => { const a = (u - 0.5) * 2.1, k = 1 + 0.07 * sin(t * 1.0); o.set(s * (0.22 + 0.27 * sin(v * 2.1) * k), -0.60 - v * 0.50 * cos(a * 0.75), sin(a) * 0.42 * (1 - v * 0.25)); }, lm); l.mesh.renderOrder = 7; root.add(l.mesh); return l; });
  return { root, labelY: 1.06, focus: V(0, -0.08, 0), radius: 1.05, glows: true, update(t) { T.value = t; shell.update(t); lobes.forEach((l) => l.update(t)); root.rotation.z = 0.24 + 0.05 * sin(t * 0.45); } };
}

function clams(site: Site): Model {
  const { ground } = site, root = new THREE.Group(), r = rng(21), g = new THREE.SphereGeometry(1, 34, 24), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = sqrt((x + 0.25) ** 2 + (y + 0.6) ** 2), rib = 1 + 0.012 * sin(d * 42) + 0.01 * sin(d * 19 + 1); p.setXYZ(i, (x + 0.16 * (1 - y * y) - 0.05 * y) * rib, y * 0.60 * (1 - 0.12 * x), (z * 0.30 + Math.sign(z) * 0.026 * smooth(y, 0, 0.9)) * rib); }
  g.computeVertexNormals();
  const cols = ['#cfc8b2', '#b3a88c', '#a09478', '#d8d2c0', '#8d8064', '#6e6350'].map((c) => new THREE.Color(c)), shells: Inst[] = [], lips: Inst[] = [], half: Inst[] = [];
  for (const [cx, cz, R, n] of [[0, 0, 0.62, 230], [0.82, 0.32, 0.36, 90], [-0.85, -0.3, 0.38, 90], [0.3, -0.85, 0.30, 50], [-0.5, 0.75, 0.30, 50], [1.35, -0.45, 0.2, 16], [-1.45, 0.4, 0.2, 14]]) for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = sqrt(r()) * R, x = cx + cos(a) * d, z = cz + sin(a) * d, s = 0.040 + r() * 0.036; if (shells.some((e) => (e.p.x - x) ** 2 + (e.p.z - z) ** 2 < 0.0016)) continue;
    // Living clams stand on edge, half buried; a few empty shells lie flat.
    if (r() < 0.10) { half.push({ p: V(x, ground(x, z) + 0.010, z), q: euler(PI / 2 + (r() - 0.5) * 0.5, 0, r() * TAU), s: V(s, s, s * 0.6), c: cols[(r() * 6) | 0] }); continue; }
    const q = euler((r() - 0.5) * 0.6, r() * TAU, (r() - 0.5) * 0.7), at = V(x, ground(x, z) + s * (0.02 + r() * 0.26), z); shells.push({ p: at, q, s, c: cols[(r() * 6) | 0] }); lips.push({ p: at.clone().add(V(0.03 * s, s * 0.565, 0).applyQuaternion(q)), q, s: V(s * 0.40, s * 0.055, s * 0.05) });
  }
  const sm = skin({ color: '#ffffff', tint: '#4a4234', mottle: 0.55, mottleScale: 2.2, rough: 0.62, spec: 0.4, bump: 0.02, bumpScale: 9 }); root.add(instances(g, sm, [...shells, ...half]), instances(new THREE.SphereGeometry(1, 12, 8), skin({ color: '#7d1d17', rough: 0.4, through: 0.3 }), lips));
  // Patchy bacterial mats: a pale, orange-edged film that hugs the mud.
  const geos: THREE.BufferGeometry[] = [], none = new THREE.MeshBasicMaterial();
  for (const [x, z, R] of [[0.02, 0.02, 1.15], [0.95, 0.4, 0.7], [-0.95, -0.35, 0.75], [0.4, -1.0, 0.6], [-0.6, 0.95, 0.6], [1.7, -0.55, 0.42], [-1.7, 0.5, 0.42]]) { const s = new Sheet(64, 22, (a, v, _t, o) => { const X = x + cos(a * TAU) * R * v, Z = z + sin(a * TAU) * R * v; o.set(X, ground(X, Z) + 0.008, Z); }, none).geo, uv: number[] = []; for (let i = 0; i <= 64; i++) for (let j = 0; j <= 22; j++) uv.push(i / 64, j / 22); s.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geos.push(s); }
  const bm = skin({ color: '#b9b6a4', opacity: 0.99, edge: 0, rough: 0.95, spec: 0.1, side: DS, bump: 0.006, bumpScale: 40 }); bm.polygonOffset = true; bm.polygonOffsetFactor = -3; bm.polygonOffsetUnits = -10; bm.defines = { ...bm.defines, USE_UV: '' }; const old = bm.onBeforeCompile;
  bm.onBeforeCompile = (s, rr) => { old.call(bm, s, rr); s.fragmentShader = s.fragmentShader.replace('#include <alphamap_fragment>', 'float e=f3(vec3(vL.xz*3.1,1.))*.62+f3(vec3(vL.xz*13.,4.))*.38; float al=smoothstep(.40,.62,e+.34*(1.-vUv.y)-.06)*smoothstep(1.,.75,vUv.y); diffuseColor.rgb=mix(vec3(.42,.26,.10),diffuseColor.rgb,smoothstep(.12,.7,al)); diffuseColor.a=al*.80;'); }; bm.customProgramCacheKey = () => 'bacmat2';
  const mat = new THREE.Mesh(mergeGeometries(geos), bm); mat.receiveShadow = true; root.add(mat);
  for (const [x, z, s, k] of [[-1.9, -1.15, 0.50, 1], [2.05, 0.35, 0.34, 2], [1.0, -1.95, 0.62, 3], [-1.35, 1.5, 0.16, 4], [1.45, 1.05, 0.10, 5], [0.2, 1.35, 0.06, 6], [-2.3, 0.2, 0.2, 7]]) { const m = crag(k, s * 1.35, s * 0.72, s, site.rock, site.low ? 14 : 30); m.position.set(x, ground(x, z) + s * 0.10, z); m.rotation.y = k; root.add(m); }
  return { root, labelY: 0.42, focus: V(0, 0.05, 0), radius: 0.9, glows: false, update() {} };
}

function coral(site: Site): Model {
  const { ground, low } = site, root = new THREE.Group(), r = rng(77), geos: THREE.BufferGeometry[] = [], knobs: Inst[] = [], polyps: Inst[] = [], none = new THREE.MeshBasicMaterial(), X = V(1, 0, 0);
  const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, R: number, lvl: number) => {
    // Gnarled growth: each branch wanders, swells into knobs and thins only a little.
    const pts = [p.clone()], dir = d.clone(), c0 = p.clone(); for (let i = 1; i <= 6; i++) { dir.x += (r() - 0.5) * 0.42; dir.y += (r() - 0.42) * 0.30; dir.z += (r() - 0.5) * 0.30; dir.normalize(); c0.addScaledVector(dir, len / 6); pts.push(c0.clone()); }
    const c = new THREE.CatmullRomCurve3(pts), end = R * 0.74, ph = r() * 9, rad = (t: number) => (R + (end - R) * t) * (1 + 0.17 * noise(t * 7 * len / 0.3 + ph, lvl) + 0.09 * noise(t * 19 + ph, 4));
    geos.push(new Tube(low ? 9 : 18, low ? 7 : 11, rad, none).update((t, o) => { c.getPoint(t, o); }).geo);
    const n = round(len * (low ? 60 : 210)); for (let i = 0; i < n; i++) { const t = r(), a = r() * TAU, o = c.getPoint(t), T = c.getTangent(t), N = V(cos(a), sin(a) * 0.4, sin(a)).cross(T).normalize(); polyps.push({ p: o.addScaledVector(N, rad(t) * 0.98), q: new THREE.Quaternion().setFromUnitVectors(X, N), s: 0.0042 + r() * 0.0036 }); }
    const tip = pts[6], out = c.getTangent(1); if (r() > 0.45) knobs.push({ p: c.getPoint(0.35 + r() * 0.4), s: V(R * 1.35, R * 1.15, R * 1.3) });
    if (lvl === 0) { knobs.push({ p: tip, q: euler(r() * 3, r() * 3, 0), s: V(end * 1.75, end * 1.45, end * 1.6) }); return; }
    const kids = lvl > 3 ? 3 : r() > 0.5 ? 3 : 2; for (let i = 0; i < kids; i++) { const a = (i - (kids - 1) / 2) * (0.66 + r() * 0.3) + (r() - 0.5) * 0.3, nd = V(out.x * cos(a) - out.y * sin(a), out.x * sin(a) + out.y * cos(a), out.z * 0.6 + (r() - 0.5) * 0.55); nd.y = max(nd.y, -0.08); grow(tip, nd.normalize(), len * (0.70 + r() * 0.20), max(0.0085, R * 0.72), lvl - 1); }
  };
  // Rocky pedestal she grows from.
  const gy = ground(0, 0), base = crag(8, 0.62, 0.34, 0.5, site.rock, low ? 18 : 44); base.position.set(0, gy + 0.06, 0); root.add(base); base.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), top = (x: number, z: number) => { ray.set(V(x, gy + 3, z), V(0, -1, 0)); return ray.intersectObject(base, false)[0]?.point.y ?? ground(x, z); };
  grow(V(0.02, top(0.02, 0) - 0.03, 0), V(0.05, 1, 0), 0.34, 0.050, 5); grow(V(-0.24, top(-0.24, 0.1) - 0.02, 0.1), V(-0.45, 1, 0.1).normalize(), 0.22, 0.030, 4); grow(V(0.30, top(0.3, 0.08) - 0.02, 0.08), V(0.4, 1, 0.05).normalize(), 0.17, 0.026, 3);
  const cm = skin({ color: '#8f2233', tint: '#b5564f', mottle: 0.5, mottleScale: 9, rough: 0.82, spec: 0.2, bump: 0.010, bumpScale: 48, sheen: 0.25, sheenColor: '#ffb0a8', through: 0.10 }), fan = new THREE.Group(); root.add(fan);
  fan.add(new THREE.Mesh(mergeGeometries(geos), cm), instances(new THREE.IcosahedronGeometry(1, 3), cm, knobs), instances(new THREE.ConeGeometry(0.8, 2.2, 6).rotateZ(-PI / 2), skin({ color: '#c98d84', rough: 0.6, through: 0.2 }), polyps));
  for (const [x, z, s, k] of [[-0.95, 0.35, 0.26, 9], [0.95, 0.35, 0.20, 10], [1.35, -0.75, 0.42, 11], [-1.35, -0.6, 0.46, 12], [0.6, 0.85, 0.08, 13], [-0.4, 0.95, 0.06, 14]]) { const m = crag(k, s * 1.3, s * 0.7, s, site.rock, low ? 12 : 26); m.position.set(x, ground(x, z) + s * 0.08, z); m.rotation.y = k; root.add(m); }
  return { root, labelY: gy + 1.78, focus: V(0, gy + 0.92, 0), radius: 0.80, glows: false, update(t) { fan.rotation.z = 0.007 * sin(t * 0.4); } };
}

function siphonophore(): Model {
  const root = new THREE.Group(), r = rng(31), path = (u: number, t: number, o: THREE.Vector3) => o.set(1.0 - u * 2.3, 0.30 - u * 0.5 + 0.15 * sin(u * 5.2 - t * 0.42) * u, 0.2 * sin(u * 4 - t * 0.33) * u);
  const stem = new Tube(80, 6, (t) => 0.012 * (1 - 0.5 * t), skin({ color: '#b5331c', through: 0.6, rough: 0.4 })); root.add(stem.mesh); const float = ball(0.036, skin({ color: '#b8452a', opacity: 0.8, edge: 0.2, through: 0.7, rough: 0.2 }), 0, 0, 0, 20); float.scale.set(1.7, 1, 1); root.add(float);
  // Glass-clear swimming bells, visible by their rims and radial canals.
  const bellG = loft([[-0.02, 0.015, 0.015], [0.03, 0.075, 0.07], [0.12, 0.115, 0.105], [0.22, 0.115, 0.105], [0.285, 0.075, 0.07]], 26, 26), bellM = skin({ color: '#e8cfc6', opacity: 0.03, edge: 0.50, edgePower: 2.0, side: DS, rough: 0.08, spec: 1, through: 0.8 }), canalM = skin({ color: '#c23c22', through: 0.6, opacity: 0.8 }), bells: THREE.Group[] = [];
  const canals: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.072, 0.0032, 6, 28).rotateY(PI / 2).translate(0.285, 0, 0)]; for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; const g = new Tube(12, 4, () => 0.0028, canalM).update((u, o) => { const R = 0.105 * sin(min(1, u * 1.02) * PI * 0.8); o.set(0.01 + u * 0.27, cos(a) * R, sin(a) * R); }).geo; g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); canals.push(g); }
  const cg = mergeGeometries(canals); for (let i = 0; i < 16; i++) { const g = new THREE.Group(), b = new THREE.Mesh(bellG, bellM); b.renderOrder = 8; g.add(b, new THREE.Mesh(cg, canalM)); bells.push(g); root.add(g); }
  const zg = loft([[0, 0.010, 0.010], [0.05, 0.024, 0.022], [0.12, 0.028, 0.024], [0.18, 0.012, 0.012], [0.2, 0, 0]], 14, 12), zm = skin({ color: '#a32414', tint: '#d8593a', mottle: 0.5, mottleScale: 20, rough: 0.45, through: 0.45 }), bract = skin({ color: '#e3b5a6', opacity: 0.06, edge: 0.42, side: DS, through: 0.7, rough: 0.15 }), zoo: { m: THREE.Mesh; u: number; a: number }[] = [], tents: { t: Tube; u: number; a: number; l: number }[] = [];
  for (let i = 0; i < 54; i++) { const m = new THREE.Mesh(zg, i % 3 === 2 ? bract : zm); m.scale.setScalar(i % 3 === 2 ? 1.5 : 0.6 + r() * 0.5); root.add(m); zoo.push({ m, u: 0.40 + (i / 54) * 0.59, a: r() * TAU }); }
  const tm = skin({ color: '#d7a594', opacity: 0.7, through: 0.9 }); for (let i = 0; i < 16; i++) { const t = new Tube(24, 4, () => 0.0022, tm); root.add(t.mesh); tents.push({ t, u: 0.42 + (i / 16) * 0.55, a: r() * TAU, l: 0.35 + r() * 0.65 }); }
  // Bioluminescent specks on the tentilla.
  const gm = glowMat('#ff7a4a', 1.1), dots = tents.slice(0, 8).map(() => { const d = glowing(ball(0.006, gm, 0, 0, 0, 6)); root.add(d); return d; });
  const a = V(), b = V(), X = V(1, 0, 0);
  return { root, labelY: 0.62, focus: V(-0.1, 0.03, 0), radius: 1.15, glows: true, update(t) {
    stem.update((u, o) => path(u, t, o)); path(0, t, a); float.position.copy(a);
    bells.forEach((g, i) => { const u = 0.03 + floor(i / 2) * 0.045; path(u, t, a); path(u + 0.02, t, b); const s = i % 2 ? 1 : -1; g.position.copy(a); g.quaternion.setFromUnitVectors(X, b.sub(a).normalize().multiplyScalar(0.62).add(V(0, s * 0.78, i % 4 < 2 ? 0.16 : -0.16)).normalize()); const k = 1 + 0.10 * sin(t * 2.6 - i * 0.45); g.scale.set(1 / sqrt(k), k * 0.92, k * 0.92); });
    zoo.forEach((z) => { path(z.u, t, z.m.position); b.set(-0.45, cos(z.a) * 0.9 - 0.3, sin(z.a)).normalize(); z.m.quaternion.setFromUnitVectors(X, b); });
    tents.forEach((k, i) => { path(k.u, t, a); const f = (u: number, o: THREE.Vector3) => o.set(a.x - u * 0.18 + 0.06 * sin(u * 6 - t * 0.8 + k.a) * u, a.y - u * k.l, a.z + sin(k.a) * 0.22 * u + 0.05 * cos(u * 5 - t * 0.6 + k.a) * u); k.t.update(f); if (dots[i]) { f(0.98, b); dots[i].position.copy(b); } }); } };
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
  const pale = skin({ color: '#a3929e', tint: '#6d5966', mottle: 0.62, mottleScale: 7, rough: 0.66, spec: 0.38, bump: 0.013, bumpScale: 30, sheen: 0.2, sheenColor: '#d9c8d8', through: 0.05 }), fx = at(cy, 0), body = new THREE.Group(); body.position.set(fx + 0.10, cy, 0); root.add(body);
  // Mantle and head in one continuous form: broad sac, slight neck, rounded brow.
  const wart = (x: number, a: number) => 0.045 * noise(x * 7 + 3, a * 2.2) + 0.016 * noise(x * 24, a * 7), mantle = new THREE.Mesh(loft([[-0.20, 0.13, 0.15], [-0.08, 0.155, 0.185], [0.05, 0.150, 0.185], [0.16, 0.150, 0.170], [0.34, 0.215, 0.235], [0.54, 0.235, 0.255], [0.70, 0.185, 0.20], [0.80, 0.09, 0.10], [0.825, 0, 0]], low ? 60 : 110, low ? 40 : 72, wart), pale);
  const mw = new THREE.Group(); mantle.rotation.z = PI / 2 + 0.42; mw.add(mantle); mw.rotation.x = 0.62; body.add(mw);
  // Dermal papillae: dense small cones with a few larger, star-like warts.
  { const p = mantle.geometry.attributes.position, n = mantle.geometry.attributes.normal, W: Inst[] = [], up = V(0, 1, 0), nn = V(); for (let i = 0; i < (low ? 260 : 620); i++) { const k = (r() * p.count) | 0; nn.set(n.getX(k), n.getY(k), n.getZ(k)); const b = r() > 0.86; W.push({ p: V(p.getX(k), p.getY(k), p.getZ(k)).addScaledVector(nn, -0.001), q: new THREE.Quaternion().setFromUnitVectors(up, nn), s: b ? V(0.011, 0.009, 0.011) : V(0.0045 + r() * 0.004, 0.004 + r() * 0.004, 0.0045 + r() * 0.004) }); } const wg = new THREE.SphereGeometry(1, 9, 7); mantle.add(instances(wg, skin({ color: '#c2b2ba', tint: '#94828d', mottle: 0.4, mottleScale: 1, rough: 0.7, spec: 0.3 }), W)); }
  // Heavy-lidded eyes set in low mounds.
  const lid = skin({ color: '#97858f', tint: '#6d5966', mottle: 0.5, mottleScale: 14, rough: 0.6, bump: 0.008, bumpScale: 50 });
  for (const s of [1, -1]) { const e = new THREE.Group(); e.position.set(0.085, 0.045, s * 0.135 - 0.02); e.rotation.y = -s * 0.75; const m = ball(0.058, lid, -0.012, 0, 0, 28), eye = ball(0.036, new THREE.MeshPhysicalMaterial({ color: '#3a2a20', roughness: 0.14, clearcoat: 1 }), 0.020, 0.002, 0, 24), pu = ball(0.030, wetBlack(), 0.0275, 0.002, 0, 20), up = new THREE.Mesh(new THREE.SphereGeometry(0.0405, 26, 14, 0, TAU, 0, PI * 0.40), lid), lo = new THREE.Mesh(new THREE.SphereGeometry(0.0405, 26, 14, 0, TAU, PI * 0.66, PI * 0.34), lid); m.scale.set(0.8, 0.95, 1.05); pu.scale.set(1, 0.42, 1); up.position.x = lo.position.x = 0.020; e.add(m, eye, pu, up, lo); body.add(e); }
  const armAt = (a: number, l: number, c: number, u: number, t: number, o: THREE.Vector3) => { const aa = a + c * pow(u, 1.8) * 1.9 + 0.02 * sin(t * 0.4 + a * 3 + u * 4) * u, R = 0.09 + u * l * (1 - 0.18 * u), y = cy - 0.10 + sin(aa) * R * 0.9, z = cos(aa) * R; o.set(at(y, z) + 0.055 * (1 - u * 0.75) + 0.06 * exp(-u * 6), y, z); };
  const angs = [-0.22, 0.38, -0.80, -1.28, -1.86, -2.36, 2.78, -2.92], curl = [1.0, 0.8, 0.85, 0.5, -0.5, -0.85, -0.8, -1.0], thick = (t: number) => 0.066 * pow(1 - t, 0.75) + 0.0045, arms: { t: Tube; a: number; l: number; c: number }[] = [], suck: Inst[] = [], aw: Inst[] = [], o = V(), o2 = V();
  angs.forEach((a, i) => { const l = 0.66 + (i % 3) * 0.11, tb = new Tube(low ? 30 : 56, low ? 9 : 16, (t) => thick(t) * (1 + 0.05 * noise(t * 30, i)), pale); root.add(tb.mesh); arms.push({ t: tb, a, l, c: curl[i] });
    for (let k = 4; k < 46; k++) { const u = k / 50; armAt(a, l, curl[i], u, 0, o); armAt(a, l, curl[i], u + 0.01, 0, o2); const T = o2.sub(o).normalize(), S = V(1, 0, 0).cross(T).normalize().multiplyScalar(curl[i] > 0 ? 1 : -1), R = thick(u); suck.push({ p: o.clone().addScaledVector(S, R * 0.88).add(V(-R * 0.25, 0, 0)), q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), S), s: R * 0.30 }); }
    for (let k = 0; k < (low ? 24 : 60); k++) { const u = r() * 0.8, b = (r() - 0.5) * 2.4, R = thick(u); armAt(a, l, curl[i], u, 0, o); aw.push({ p: o.clone().add(V(cos(b) * R * 0.99, sin(b) * R * 0.7, sin(b) * R * 0.7)), s: 0.0028 + r() * 0.0036 }); } });
  root.add(instances(new THREE.TorusGeometry(0.72, 0.34, 7, 14), skin({ color: '#c9b3b4', rough: 0.45, spec: 0.5 }), suck), instances(new THREE.SphereGeometry(1, 7, 5), skin({ color: '#bcabb4', rough: 0.7 }), aw));
  // Webbing stretched between the arm bases.
  const web = new Sheet(low ? 48 : 88, 12, (a, v, t, p) => { const aa = -PI * 1.10 + a * PI * 1.36, R = 0.05 + v * 0.30 * (1 - 0.20 * abs(sin(a * 12))), y = cy - 0.09 + sin(aa) * R, z = cos(aa) * R; p.set(at(y, z) + 0.115 - v * 0.085 + 0.004 * sin(t * 1.1) * (1 - v) + 0.006 * sin(a * 60) * v, y, z); }, skin({ color: '#93808c', tint: '#64505c', mottle: 0.5, mottleScale: 9, side: DS, rough: 0.62, bump: 0.008, bumpScale: 26, through: 0.12 })); root.add(web.mesh);
  // About 160 pear-shaped eggs glued to the rock beneath her, partly covered by arms.
  const eg = loft([[-0.5, 0, 0], [-0.43, 0.13, 0.13], [-0.12, 0.225, 0.225], [0.2, 0.15, 0.15], [0.44, 0.04, 0.04], [0.62, 0.012, 0.012]], 24, 18), eggs: Inst[] = [], yolk: Inst[] = []; let guard = 0;
  while (eggs.length < 160 && guard++ < 12000) { const a = r() * TAU, d = sqrt(r()), y = cy - 0.41 + sin(a) * d * 0.20, z = 0.02 + cos(a) * d * 0.36; if (eggs.some((e) => (e.p.y - y) ** 2 + (e.p.z - z) ** 2 < 0.00074)) continue; const p = V(at(y, z) + 0.022, y, z), qq = euler((r() - 0.5) * 0.5, (r() - 0.5) * 0.7, 1.95 + (r() - 0.5) * 0.5), s = 0.060 + r() * 0.012; eggs.push({ p, q: qq, s }); yolk.push({ p: p.clone().add(V(-0.12, 0, 0).applyQuaternion(qq).multiplyScalar(s)), q: qq, s: V(s * 0.20, s * 0.14, s * 0.14) }); }
  const em = instances(eg, skin({ color: '#b5a88c', opacity: 0.42, edge: 0.45, edgePower: 1.6, rough: 0.22, spec: 0.7, through: 0.55 }), eggs); em.renderOrder = 6; root.add(instances(new THREE.SphereGeometry(1, 12, 9), skin({ color: '#b48a58', rough: 0.5, through: 0.4 }), yolk), em);
  return { root, labelY: cy + 0.80, focus: V(fx + 0.12, cy - 0.02, 0), radius: 0.72, glows: false, update(t) { arms.forEach((a) => a.t.update((u, p) => armAt(a.a, a.l, a.c, u, t, p))); web.update(t); const b = 1 + 0.020 * sin(t * 0.9); mantle.scale.set(1, b, b); } };
}

function phantom(low: boolean): Model {
  const root = new THREE.Group(), wine = (op: number, e: number, th = 0.5) => skin({ color: '#7a2a20', tint: '#3a0d10', mottle: 0.5, mottleScale: 2.6, opacity: op, edge: e, edgePower: 1.7, side: DS, rough: 0.5, spec: 0.35, through: th, bump: 0.014, bumpScale: 9, sheen: 0.4, sheenColor: '#c87850' });
  const bell = new Sheet(low ? 64 : 104, 32, (a, v, t, o) => { const p = sin(t * 0.72 - v * 1.3), th = a * TAU, R = 0.72 * pow(max(0, sin(v * PI * 0.56)), 0.78) * (1 + 0.055 * p * v) * (1 + (0.014 * sin(th * 20) + 0.02 * noise(cos(th) * 3, sin(th) * 3)) * v * v); o.set(cos(th) * R, 0.40 * cos(v * PI * 0.60) + 0.04 * p * v - 0.10 * pow(v, 6) - 0.02 * abs(sin(th * 10)) * pow(v, 8), sin(th) * R); }, wine(0.55, 0.38)); bell.mesh.renderOrder = 7; root.add(bell.mesh);
  const under = new Sheet(56, 14, (a, v, t, o) => { const th = a * TAU, R = 0.62 * v, p = sin(t * 0.72 - 1.2); o.set(cos(th) * R * (1 + 0.05 * p), 0.06 - 0.12 * v * v + 0.035 * cos(th * 4) * v + 0.03 * p, sin(th) * R * (1 + 0.05 * p)); }, wine(0.5, 0.3)); under.mesh.renderOrder = 6; root.add(under.mesh);
  // Four oral arms: broad, ruffled, semi-sheer ribbons many bell-widths long.
  const arms = [0, 1, 2, 3].map((i) => { const L = 5.6 + i * 0.5, s = new Sheet(low ? 110 : 190, 10, (u, v, t, o) => {
      const th = i * PI / 2 + 0.6, w = (0.30 * pow(1 - u, 0.5) + 0.05) * (0.40 + 0.60 * smooth(u, 0, 0.08)), tw = th + u * (3.0 + i * 0.7) + 0.35 * sin(t * 0.2 + i + u * 4), e = v - 0.5, ruf = 0.055 * abs(e) * 2 * sin(u * (60 + i * 7) - t * 0.9 + i) * (1 - 0.5 * u);
      const sx = 0.55 * u * sin(u * 4.6 - t * 0.36 + i * 1.7), sz = 0.45 * u * sin(u * 3.7 - t * 0.29 + i * 2.6); o.set(cos(th) * 0.11 * (1 + u) + sx + cos(tw) * w * e - 1.5 * u * u + ruf * sin(tw), -0.02 - u * L * 0.86 + ruf * 0.4, sin(th) * 0.11 * (1 + u) + sz + sin(tw) * w * e - ruf * cos(tw)); }, wine(0.42, 0.40, 0.55)); s.mesh.renderOrder = 5; root.add(s.mesh); return s; });
  return { root, labelY: 0.60, focus: V(-0.05, -0.25, 0), radius: 0.9, glows: false, update(t) { bell.update(t); under.update(t); arms.forEach((a) => a.update(t)); root.rotation.z = -0.20 + 0.03 * sin(t * 0.22); } };
}

/** Skin that returns almost no light. Only a trace of sheen at grazing angles gives the body away. */
const ultraBlack = (o: Partial<Parameters<typeof skin>[0]> = {}) => skin({ color: '#060506', tint: '#0e0b0b', mottle: 0.5, mottleScale: 9, rough: 0.92, spec: 0.10, sheen: 0.16, sheenColor: '#5f7280', bump: 0.012, bumpScale: 22, ...o });
const toothMat = () => new THREE.MeshPhysicalMaterial({ color: '#aeb9ba', roughness: 0.16, transparent: true, opacity: 0.62, specularIntensity: 1 });
/** Slightly curved, needle-fine tooth, 1 unit long. */
const fang = () => new Tube(7, 6, (t) => 0.075 * pow(1 - t, 0.8) + 0.002, new THREE.MeshBasicMaterial()).update((t, o) => o.set(-0.16 * t * t, t, 0)).geo;

function dragonfish(): Model {
  const root = new THREE.Group(), w: [number, number, number, number] = [0.07, 3.1, 1.5, 0.5], black = ultraBlack({ wave: w });
  root.add(new THREE.Mesh(loft([[-1.28, 0.010, 0.006], [-1.0, 0.026, 0.017], [-0.5, 0.054, 0.038], [0.1, 0.078, 0.056], [0.5, 0.088, 0.068], [0.68, 0.092, 0.074, 0.010], [0.82, 0.066, 0.060, 0.022], [0.92, 0.030, 0.036, 0.028], [0.955, 0, 0, 0.026]], 120, 30), black));
  const jaw = new THREE.Group(); jaw.position.set(0.63, -0.045, 0); root.add(jaw); jaw.add(new THREE.Mesh(loft([[-0.04, 0.020, 0.058], [0.12, 0.018, 0.054], [0.26, 0.014, 0.040], [0.345, 0.011, 0.016], [0.365, 0, 0]], 28, 18), ultraBlack()));
  const tm = toothMat(), tg = fang(), up: Inst[] = [], lo: Inst[] = []; for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const L = i % 3 === 1 ? 0.070 : 0.030 + 0.012 * (i % 2); up.push({ p: V(0.71 + i * 0.026, -0.022 + i * 0.004, s * (0.054 - i * 0.0038)), q: euler(PI, 0, 0.1), s: L }); lo.push({ p: V(0.07 + i * 0.032, 0.012, s * (0.047 - i * 0.0040)), q: euler(0, 0, 0), s: L * 1.15 }); }
  root.add(instances(tg, tm, up)); jaw.add(instances(tg, tm, lo));
  for (const s of [1, -1]) root.add(ball(0.0195, new THREE.MeshPhysicalMaterial({ color: '#28414a', roughness: 0.1, clearcoat: 1 }), 0.80, 0.044, s * 0.050, 20), ball(0.0115, wetBlack(), 0.804, 0.046, s * 0.0625, 14), glowing(ball(0.0065, glowMat('#6fb8ff', 1.1), 0.752, 0.016, s * 0.068, 8)));
  const dots: THREE.BufferGeometry[] = []; for (let i = 0; i < 58; i++) for (const s of [1, -1]) { const x = 0.56 - i * 0.030, k = 0.078 - i * 0.00112; const g = new THREE.SphereGeometry(0.0036, 6, 5); g.translate(x, -k * 0.88, s * k * 0.36); dots.push(g); } // photophores ride the same body wave
  const pm = skin({ color: '#000000', emissive: '#5fa8ff', glow: 0.9, wave: w }), ph = new THREE.Mesh(mergeGeometries(dots), pm); root.add(ph);
  const fm = skin({ color: '#0d0e10', opacity: 0.35, edge: 0.3, side: DS, rough: 0.7, spec: 0.2, through: 0.3, wave: w }); root.add(fin([[-0.55, 0.05], [-0.72, 0.13], [-1.0, 0.09], [-1.14, 0.03], [-1.16, 0.015]], fm), fin([[-0.45, -0.05], [-0.65, -0.13], [-1.0, -0.09], [-1.14, -0.03], [-1.16, -0.015]], fm), fin([[-1.22, 0.008], [-1.34, 0.07], [-1.44, 0.09], [-1.36, 0], [-1.44, -0.09], [-1.34, -0.07], [-1.22, -0.008]], fm));
  // Chin barbel ending in a small luminous lure.
  const barb = new Tube(34, 5, (t) => 0.0042 * (1 - t * 0.5), ultraBlack({ color: '#1a1716' })), lure = glowing(new THREE.Group()); root.add(barb.mesh, lure); lure.add(ball(0.0125, glowMat('#9fdcff', 3.0), 0, 0, 0, 14), ball(0.019, new THREE.MeshBasicMaterial({ color: '#4a90c8', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0, 14)); glowing(lure);
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(0.80 + u * 0.20 + 0.05 * sin(t * 0.7) * u, -0.07 - u * 0.36 + 0.03 * u * sin(t * 0.5), 0.07 * sin(t * 0.6 + u * 3) * u);
  return { root, labelY: 0.22, focus: V(0.1, -0.02, 0), radius: 1.0, glows: true, update(t) { barb.update((u, o) => path(u, t, o)); path(1, t, lure.position); lure.scale.setScalar(0.85 + 0.25 * sin(t * 1.7)); jaw.rotation.z = -0.30 - 0.06 * sin(t * 0.4); } };
}

function whalefall(site: Site): Model {
  const { ground: gy, low } = site, root = new THREE.Group(), r = rng(3), bone = skin({ side: DS, color: '#99907f', tint: '#4d463b', mottle: 0.72, mottleScale: 5.5, rough: 0.9, spec: 0.18, bump: 0.005, bumpScale: 26 }), none = new THREE.MeshBasicMaterial();
  // Balaenid-like skull, tilted and half sunk in the mud.
  const skull = new THREE.Group(); skull.position.set(1.02, gy(1.02, 0) + 0.055, 0.02); skull.rotation.set(0.12, 0.1, -0.06); root.add(skull);
  const sg = loft([[-0.23, 0.04, 0.06, 0.03], [-0.17, 0.12, 0.19, 0.03], [-0.03, 0.155, 0.255, 0.035], [0.10, 0.125, 0.215, 0.03], [0.26, 0.075, 0.115, 0.018], [0.6, 0.042, 0.070, 0.005], [0.95, 0.018, 0.028, -0.03], [1.0, 0, 0, -0.03]], 90, 48, (x, a) => 0.10 * sin(a * 2 + 0.5) * smooth(-x, -0.2, 0.1) - (x > 0.02 ? 0.34 * pow(max(0, cos(a)), 10) * smooth(x, 0.02, 0.16) : 0) + 0.07 * noise(x * 9, a * 2.4)); skull.add(new THREE.Mesh(sg, bone));
  for (const s of [1, -1]) { const e = ball(0.052, new THREE.MeshStandardMaterial({ color: '#0c0a08', roughness: 1 }), 0.075, 0.03, s * 0.213, 18); e.scale.set(1.3, 0.8, 0.45); skull.add(e); root.add(new Tube(40, 10, (t) => 0.030 * (1 - 0.55 * t) * (1 + 0.08 * noise(t * 12, s)) + 0.003, bone).update((t, o) => { const x = 0.92 + t * 1.14, z = s * (0.33 + 0.18 * sin(t * PI * 0.92) - t * 0.20); o.set(x, gy(x, z) + 0.016 + 0.02 * sin(t * 5 + s), z); }).mesh); }
  // Vertebrae: concave drum, flared end plates, neural arch with spine, and swept transverse processes.
  const lathe = new THREE.LatheGeometry([[0, -0.050], [0.060, -0.050], [0.074, -0.045], [0.070, -0.034], [0.055, -0.012], [0.054, 0.012], [0.070, 0.034], [0.074, 0.045], [0.060, 0.050], [0, 0.050]].map((q) => new THREE.Vector2(...(q as [number, number]))), 26).rotateZ(PI / 2);
  const blade = (pts: [number, number, number, number, number][]) => new Tube(10, 8, (t) => { const k = t * (pts.length - 1), i = min(pts.length - 2, k | 0); return pts[i][3] + (pts[i + 1][3] - pts[i][3]) * (k - i); }, none).update((t, o) => { const k = t * (pts.length - 1), i = min(pts.length - 2, k | 0), f = k - i; o.set(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, pts[i][2] + (pts[i + 1][2] - pts[i][2]) * f); }).geo;
  const flat = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { const c = g.clone(); c.scale(x, y, z); return c; }, pos = (g: THREE.BufferGeometry) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setIndex(g.index); return q; };
  const spineG = flat(blade([[0, 0.05, 0, 0.030, 0], [-0.015, 0.12, 0, 0.034, 0], [-0.045, 0.20, 0, 0.036, 0], [-0.06, 0.235, 0, 0.022, 0]]), 1, 1, 0.34), tr = [1, -1].map((s) => flat(blade([[0, 0.015, s * 0.05, 0.030, 0], [-0.012, 0.012, s * 0.12, 0.032, 0], [-0.03, 0.0, s * 0.19, 0.034, 0], [-0.035, -0.005, s * 0.215, 0.016, 0]]), 1, 0.36, 1)), arch = [1, -1].map((s) => blade([[0.0, 0.055, s * 0.045, 0.014, 0], [0, 0.09, s * 0.032, 0.013, 0], [-0.01, 0.12, 0, 0.016, 0]]));
  const vg = mergeGeometries([lathe, spineG, ...tr, ...arch].map(pos)); vg.computeVertexNormals();
  const verts: Inst[] = [], spine: THREE.Vector3[] = []; for (let i = 0; i < 25; i++) { const t = i / 24, x = 0.70 - t * 2.55 + (r() - 0.5) * 0.02, z = 0.11 * sin(t * 4.2) + (t > 0.6 ? (r() - 0.5) * 0.10 : 0), s = 1.1 * (1 - pow(t, 1.6) * 0.70), p = V(x, gy(x, z) + (0.055 - 0.03 * r()) * s, z); spine.push(p); verts.push({ p, q: euler((r() - 0.5) * 0.35 + (t > 0.55 ? (r() - 0.5) * 2.2 : 0), -0.2 * cos(t * 4.2) + (r() - 0.5) * 0.22, (r() - 0.5) * 0.18), s }); } root.add(instances(vg, bone, verts));
  // Ribs: some still arched, others collapsed and sinking into the mud.
  const ribs: THREE.BufferGeometry[] = []; for (let i = 0; i < 11; i++) for (const s of [1, -1]) { const b = spine[i + 1], len = (0.50 * sin(((i + 2.4) / 14) * PI) + 0.05) * (0.72 + 0.4 * r()), fallen = (s > 0 && [1, 2, 5, 6, 9].includes(i)) || (s < 0 && [0, 3, 4, 7, 8].includes(i)), ph = r() * 5, lean = 0.12 + r() * 0.22; ribs.push(new Tube(34, 9, (t) => (0.0125 * (1 - 0.5 * t) + 0.003) * (1 + 0.03 * noise(t * 9 + ph, i)), none).update((t, o) => { const a = t * PI * 0.78, x = b.x - lean * t * t - (fallen ? 0.30 * t : 0), z = b.z + s * (0.04 + sin(a) * len * 0.62 + (fallen ? 0.12 * t : 0)), g = gy(x, z); o.set(x, fallen ? g + 0.004 + 0.045 * (1 - t) + 0.012 * sin(t * 6 + ph) : max(g - 0.02, b.y + 0.02 + (sin(a * 1.05 + 0.35) - 0.34) * len * 0.80), z); }).geo); }
  const ribG = mergeGeometries(ribs); root.add(new THREE.Mesh(ribG, bone));
  // Osedax: dense carpets of centimetre-scale worms, each a pale trunk with four crimson palps.
  const plume = mergeGeometries([0, 1, 2, 3].map((i) => { const a = i * PI / 2 + 0.4; return new Tube(4, 4, (t) => 0.105 * (1 - t * 0.72), none).update((t, o) => o.set(cos(a) * (0.05 + 0.46 * t * t), 0.40 + t * 0.62 - 0.14 * t * t, sin(a) * (0.05 + 0.46 * t * t))).geo; })), trunk = new THREE.CylinderGeometry(0.05, 0.075, 0.5, 5).translate(0, 0.2, 0), worms: Inst[] = [], reds = ['#a3120e', '#7d0a0e', '#b8281a', '#8f0f14'].map((c) => new THREE.Color(c)), up = V(0, 1, 0), nn = V(), pp = V(), M = new THREE.Matrix4(), one = V();
  const patch = (x: number, y: number, z: number) => noise(x * 4.2 + 3, z * 4.2 + y * 3) + 0.5 * noise(x * 11, z * 11 + 5), seedOn = (g: THREE.BufferGeometry, m: THREE.Matrix4, n: number, th: number, s: number) => { const p = g.attributes.position, no = g.attributes.normal; let k = 0, tries = 0; while (k < n && tries++ < n * 40) { const i = (r() * p.count) | 0; nn.fromBufferAttribute(no, i).transformDirection(m); if (nn.y < -0.05) continue; pp.fromBufferAttribute(p, i).applyMatrix4(m); if (patch(pp.x, pp.y, pp.z) < th || pp.y < gy(pp.x, pp.z) + 0.004) continue; pp.x += (r() - 0.5) * 0.010; pp.z += (r() - 0.5) * 0.010; worms.push({ p: pp.clone(), q: new THREE.Quaternion().setFromUnitVectors(up, nn.clone().add(V((r() - 0.5) * 0.7, 0.45, (r() - 0.5) * 0.7)).normalize()), s: s * (0.6 + r() * 0.7), c: reds[(r() * 4) | 0] }); k++; } };
  const D = low ? 0.35 : 1; verts.slice(0, 20).forEach((v, i) => { M.compose(v.p, v.q!, one.setScalar(v.s as number)); seedOn(vg, M, round((i < 11 ? 190 : 80) * D), -0.05, 0.0105); }); skull.updateMatrix(); seedOn(sg, skull.matrix, round(1100 * D), 0.16, 0.0100); seedOn(ribG, new THREE.Matrix4(), round(1300 * D), 0.18, 0.0095);
  const wm = instances(plume, skin({ color: '#ffffff', rough: 0.55, spec: 0.35, through: 0.22 }), worms), tk = instances(trunk, skin({ color: '#b98f7c', rough: 0.5, through: 0.3 }), worms.map((q) => ({ p: q.p, q: q.q, s: q.s }))); root.add(wm, tk); wm.userData.noShadow = tk.userData.noShadow = true;
  // Bone-eating snails, and pale squat lobsters picking over the ribs.
  const sn = loft([[-0.5, 0, 0], [-0.46, 0.28, 0.28], [-0.2, 0.34, 0.34], [0.1, 0.23, 0.23], [0.4, 0.12, 0.12], [0.75, 0, 0]], 34, 16, (x) => 0.09 * sin(x * 30)), snails: Inst[] = []; for (let i = 0; i < 70; i++) { const b = spine[1 + ((r() * 18) | 0)], x = b.x + (r() - 0.5) * 0.26, s = r() > 0.5 ? 1 : -1, z = b.z + s * (0.08 + r() * 0.34); snails.push({ p: V(x, gy(x, z) + 0.005, z), q: euler(0, r() * TAU, 0.3), s: 0.011 + r() * 0.008 }); } root.add(instances(sn, skin({ color: '#b5aa92', tint: '#6f6552', mottle: 0.5, mottleScale: 3, rough: 0.6 }), snails));
  const lg = (() => { const G: THREE.BufferGeometry[] = [loft([[-0.42, 0.10, 0.16], [-0.2, 0.17, 0.24], [0.15, 0.18, 0.22], [0.4, 0.09, 0.12], [0.62, 0.02, 0.02]], 18, 14)]; for (const s of [1, -1]) { for (let i = 0; i < 3; i++) G.push(new Tube(8, 5, (t) => 0.034 * (1 - 0.6 * t), none).update((t, o) => o.set(0.12 - i * 0.2 - 0.12 * t * (i - 0.6), 0.02 + 0.30 * sin(t * PI * 0.92) - 0.16 * t, s * (0.2 + 0.72 * t))).geo); G.push(new Tube(14, 6, (t) => 0.040 + 0.030 * smooth(t, 0.62, 0.8) - 0.062 * smooth(t, 0.86, 1), none).update((t, o) => o.set(0.3 + 1.5 * t - 0.15 * t * t, 0.05 + 0.22 * sin(t * 2.4), s * (0.2 + 0.34 * sin(t * 2.6)))).geo); } const m = mergeGeometries(G.map(pos)); m.computeVertexNormals(); return m; })();
  const lob: Inst[] = []; for (const [x, z, a, k] of [[0.42, 0.30, 0.6, 0.055], [0.05, -0.34, 2.4, 0.048], [-0.38, 0.40, -0.9, 0.055], [0.80, -0.36, 1.8, 0.043], [0.66, 0.44, 3.6, 0.046], [-0.9, 0.22, 0.2, 0.045]]) lob.push({ p: V(x, gy(x, z) + k * 0.24, z), q: euler(0, a, 0), s: k }); root.add(instances(lg, skin({ color: '#c9b3a0', tint: '#a8705a', mottle: 0.45, mottleScale: 2.5, rough: 0.5, through: 0.12 }), lob));
  const c = gy(0.35, 0); return { root, labelY: c + 0.52, focus: V(0.35, c + 0.12, 0), radius: 0.62, glows: false, update() {} };
}

function angler(): Model {
  const root = new THREE.Group(), ub = ultraBlack({ bump: 0.03, bumpScale: 9 });
  root.add(new THREE.Mesh(loft([[-0.98, 0.045, 0.028], [-0.84, 0.11, 0.065], [-0.55, 0.31, 0.24], [-0.15, 0.51, 0.42], [0.2, 0.55, 0.46], [0.44, 0.42, 0.39, 0.06], [0.58, 0.24, 0.29, 0.15], [0.655, 0.07, 0.14, 0.21], [0.665, 0, 0, 0.21]], 90, 60, (x, a) => 0.05 * noise(x * 5, a * 2) + 0.018 * noise(x * 17, a * 6)), ub));
  const maw = new THREE.Mesh(new THREE.SphereGeometry(0.31, 30, 20), new THREE.MeshStandardMaterial({ color: '#0d0404', roughness: 1 })); maw.position.set(0.42, -0.04, 0); maw.scale.set(0.86, 0.72, 1.06); root.add(maw);
  const jaw = new THREE.Group(); jaw.position.set(0.12, -0.2, 0); root.add(jaw); jaw.add(new Tube(56, 12, (t) => 0.042 + 0.022 * sin(t * PI), ub).update((t, o) => { const a = (t - 0.5) * PI; o.set(0.05 + cos(a) * 0.60, -0.03 + cos(a) * 0.07, sin(a) * 0.38); }).mesh, new THREE.Mesh(loft([[-0.1, 0.12, 0.29, -0.14], [0.2, 0.16, 0.34, -0.12], [0.46, 0.10, 0.25, -0.06], [0.62, 0, 0.05, -0.03]], 30, 28, (x, a) => 0.04 * noise(x * 8, a * 3)), ub));
  const tm = toothMat(), tg = fang(), lo: Inst[] = [], hi: Inst[] = [], rr = rng(9); for (let i = 0; i < 23; i++) { const a = (i / 22 - 0.5) * PI * 0.94, L = 0.07 + rr() * 0.20 * (i % 2 ? 1 : 0.5); lo.push({ p: V(0.05 + cos(a) * 0.60, 0.0 + cos(a) * 0.07, sin(a) * 0.38), q: euler(-sin(a) * 0.2, -a, 0), s: V(L * 0.85, L, L * 0.85) }); const m = 0.06 + rr() * 0.14; if (i % 2 === 0) hi.push({ p: V(0.32 + cos(a) * 0.31, 0.13, sin(a) * 0.32), q: euler(PI, a, 0), s: V(m * 0.85, m, m * 0.85) }); } jaw.add(instances(tg, tm, lo)); root.add(instances(tg, tm, hi));
  for (const s of [1, -1]) root.add(ball(0.030, new THREE.MeshPhysicalMaterial({ color: '#26343a', roughness: 0.1, clearcoat: 1 }), 0.42, 0.325, s * 0.235, 20), ball(0.018, wetBlack(), 0.438, 0.331, s * 0.250, 14));
  const fm = skin({ color: '#1a181a', opacity: 0.55, edge: 0.2, rays: [-0.45, 0, 11], side: DS, rough: 0.8, spec: 0.15, through: 0.25, bump: 0.01, bumpScale: 20, wave: [0.04, 2, 1.7, -0.4] }); root.add(fin([[-0.92, 0.05], [-1.12, 0.24], [-1.38, 0.30], [-1.45, 0], [-1.38, -0.30], [-1.12, -0.24], [-0.92, -0.05]], fm), fin([[-0.55, 0.27], [-0.66, 0.46], [-0.86, 0.42], [-0.84, 0.12]], fm), fin([[-0.55, -0.27], [-0.66, -0.45], [-0.86, -0.40], [-0.84, -0.11]], fm));
  const pf = [1, -1].map((s) => { const f = fin([[0, 0.07], [-0.17, 0.15], [-0.29, 0.07], [-0.26, -0.1], [0, -0.07]], fm); f.position.set(-0.2, -0.05, s * 0.41); f.userData.s = s; root.add(f); return f; });
  // Illicium: a thin rod carrying a small sac of glowing bacteria.
  const rod = new Tube(36, 7, (t) => 0.0125 * (1 - 0.5 * t), ub), lure = new THREE.Group(); root.add(rod.mesh, lure); lure.add(ball(0.036, skin({ color: '#1a2224', opacity: 0.55, edge: 0.3, rough: 0.3 }), 0, 0, 0, 20), glowing(ball(0.023, glowMat('#7fe8dc', 2.6), 0.006, 0.008, 0, 16)));
  const wm = skin({ color: '#3a4a4a', opacity: 0.6, through: 0.6 }), wisps = [0, 1, 2].map(() => { const q = new Tube(10, 4, (t) => 0.0045 * (1 - t), wm); root.add(q.mesh); return q; });
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(0.30 + 0.72 * u * u + 0.04 * u * sin(t * 0.6), 0.47 + 0.50 * sin(u * 2.15) - 0.10 * u * u, 0.08 * u * sin(t * 0.5));
  return { root, labelY: 1.08, focus: V(0.05, 0.05, 0), radius: 1.05, glows: true, update(t) { rod.update((u, o) => path(u, t, o)); path(1, t, lure.position); lure.scale.setScalar(0.94 + 0.10 * sin(t * 1.3)); const L = lure.position; wisps.forEach((q, i) => q.update((u, o) => o.set(L.x + (i - 1) * 0.05 * u + 0.015 * sin(t + i), L.y - 0.03 - u * 0.12, L.z + 0.03 * sin(t + i * 2) * u))); jaw.rotation.z = -0.09 - 0.035 * sin(t * 0.45); pf.forEach((f) => (f.rotation.y = f.userData.s * (0.7 + 0.35 * sin(t * 1.9)))); } };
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

export function build(id: CreatureId, site: Site): Model {
  switch (id) {
    case 'sediment': return sediment(site); case 'larvacean': return larvacean(); case 'barreleye': return barreleye(); case 'vampire': return vampire(site.low); case 'comb': return comb(site.low); case 'clams': return clams(site); case 'coral': return coral(site);
    case 'siphonophore': return siphonophore(); case 'octopus': return octopus(site); case 'phantom': return phantom(site.low); case 'dragonfish': return dragonfish(); case 'whalefall': return whalefall(site); case 'angler': return angler();
  }
}
