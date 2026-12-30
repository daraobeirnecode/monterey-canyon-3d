import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, fin, glowMat, instances, loft, rng, rock, Sheet, skin, Tube, V } from './shapes';

export type CreatureId = 'sediment' | 'larvacean' | 'barreleye' | 'vampire' | 'comb' | 'clams' | 'coral' | 'siphonophore' | 'octopus' | 'phantom' | 'dragonfish' | 'whalefall' | 'angler';

/** Models face +x, are roughly 2 units long and use y up. Seafloor models sit on y = 0. */
export interface Model {
  root: THREE.Group;
  update(t: number): void;
  /** Local-space height for the name label, focal point, and approximate radius for framing checks. */
  labelY: number; focus: THREE.Vector3; radius: number;
  light?: { at: THREE.Vector3; color: string; gain: number };
}
type Ground = (x: number, z: number) => number;
const { sin, cos, PI, max, min, pow, abs, exp } = Math;
const TAU = PI * 2;
const DS = THREE.DoubleSide;
const eyeBlack = () => new THREE.MeshStandardMaterial({ color: '#05070a', roughness: 0.08 });

function larvacean(): Model {
  const root = new THREE.Group(), r = rng(5);
  const blob = (g: THREE.BufferGeometry, k: number) => {
    const p = g.attributes.position, v = V();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + k * sin(v.x * 4.1 + 1) * sin(v.y * 3.7) + k * 0.7 * sin(v.z * 5.3 + v.y * 2)); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g;
  };
  // Coarse outer house with strands of trapped particles.
  const outer = new THREE.Mesh(blob(new THREE.SphereGeometry(1.12, 48, 32), 0.06), skin({ color: '#7fc4de', opacity: 0.035, rim: '#4fb0dc', rimGain: 0.55, rimPower: 2.2, side: DS, rough: 0.3 }));
  outer.scale.set(1.12, 0.92, 1); root.add(outer);
  const web: number[] = [];
  for (let i = 0; i < 70; i++) {
    let a = r() * TAU, b = (r() - 0.5) * 2.6; const da = (r() - 0.5) * 0.16, db = (r() - 0.5) * 0.16; let last: number[] | null = null;
    for (let k = 0; k < 14; k++) { a += da + (r() - 0.5) * 0.08; b += db; const R = 1.1; const p = [cos(a) * cos(b) * R * 1.12, sin(b) * R * 0.92, sin(a) * cos(b) * R]; if (last) web.push(...last, ...p); last = p; }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(web, 3));
  root.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#8fd6f0', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })));
  const crumbs = Array.from({ length: 130 }, () => { const a = r() * TAU, b = Math.asin(r() * 2 - 1); return { p: V(cos(a) * cos(b) * 1.24, sin(b) * 1.02, sin(a) * cos(b) * 1.1), s: 0.006 + r() * 0.013 }; });
  root.add(instances(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#c8dfd8', transparent: true, opacity: 0.65 }), crumbs));
  // Inner filter: two ribbed, wing-like lobes.
  const lobeMat = skin({ color: '#9fe2ff', opacity: 0.16, rim: '#7fd8ff', rimGain: 0.95, rimPower: 1.6, side: DS, rough: 0.2 });
  const ribMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#9fe8ff').multiplyScalar(1.35), transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false });
  const inner = new THREE.Group(); root.add(inner);
  for (const s of [1, -1]) {
    const f = (u: number, v: number, o: THREE.Vector3, puff = 0) => {
      const a = u * PI * 0.96, R = 0.16 + v * 0.62;
      o.set(cos(a) * R * 1.05 - 0.1, sin(a) * R * 0.92 - 0.18 + v * 0.05, s * (0.07 + (sin(v * PI) * 0.21 + 0.03 * sin(a * 24) * v) * (0.5 + 0.5 * sin(a)) + puff));
    };
    for (const puff of [0, 0.12]) inner.add(new Sheet(80, 12, (u, v, _t, o) => f(u, v, o, puff * sin(v * PI)), lobeMat).mesh);
    const ln: number[] = [], o = V();
    for (let i = 0; i <= 34; i++) for (let k = 0; k < 12; k++) for (const q of [k, k + 1]) { f(i / 34, q / 12, o, 0.06); ln.push(o.x, o.y, o.z); }
    for (const v of [1, 0.66, 0.33]) for (let i = 0; i < 60; i++) for (const q of [i, i + 1]) { f(q / 60, v, o, 0.06); ln.push(o.x, o.y, o.z); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(ln, 3));
    inner.add(new THREE.LineSegments(lg, ribMat));
  }
  // The animal: a small trunk with a broad, beating tail.
  const animal = new THREE.Group(); animal.position.set(-0.08, -0.14, 0); root.add(animal);
  const body = new THREE.Mesh(loft([[-0.12, 0.0, 0.0], [-0.09, 0.075, 0.07], [0.02, 0.105, 0.09], [0.12, 0.075, 0.065], [0.17, 0.0, 0.0]], 24, 18), skin({ color: '#ffd9b0', rim: '#ffe6c8', rimGain: 0.9, emissive: '#c8743a', glow: 0.5, rough: 0.35 }));
  animal.add(body, ball(0.045, skin({ color: '#ff8e4a', emissive: '#ff6a22', glow: 0.9 }), -0.03, -0.02, 0));
  const tail = new Sheet(40, 6, (u, v, t, o) => {
    const w = (v - 0.5) * 0.24 * pow(sin(min(1, u * 1.06 + 0.08) * PI), 0.55), sw = sin(u * 7 - t * 3.2) * 0.075 * u;
    o.set(-0.02 - u * 0.78 + 0.05 * u * u, -0.09 - 0.20 * sin(u * 1.8) + sw, w);
  }, skin({ color: '#bfeaff', opacity: 0.5, rim: '#5fc8ff', rimGain: 1.7, rimPower: 1.4, side: DS, emissive: '#2a86c8', glow: 0.55 }));
  const core = new Tube(30, 6, (t) => 0.018 * (1 - t * 0.7), skin({ color: '#fff0dc', emissive: '#ffb27a', glow: 0.7 }));
  animal.add(tail.mesh, core.mesh);
  return { root, labelY: 1.18, focus: V(0, 0, 0), radius: 1.1, light: { at: V(), color: '#6fd0ff', gain: 0.05 },
    update(t) { tail.update(t); core.update((u, o) => o.set(-0.02 - u * 0.74 + 0.05 * u * u, -0.09 - 0.2 * sin(u * 1.8) + sin(u * 7 - t * 3.2) * 0.075 * u, 0)); inner.scale.setScalar(1 + 0.018 * sin(t * 1.6)); root.rotation.y += 0; outer.rotation.y = t * 0.02; } };
}

function barreleye(): Model {
  const root = new THREE.Group();
  const dark = skin({ color: '#3d2f2a', rim: '#6fa3c8', rimGain: 0.42, rough: 0.6, mottle: 0.55, mottleScale: 26, wave: [0.05, 3.2, 1.6, -0.1] });
  root.add(new THREE.Mesh(loft([[-1.02, 0.05, 0.02], [-0.8, 0.085, 0.045], [-0.45, 0.21, 0.13], [-0.05, 0.31, 0.2], [0.3, 0.27, 0.215, -0.045], [0.6, 0.17, 0.16, -0.14], [0.82, 0.085, 0.08, -0.19], [0.93, 0.035, 0.035, -0.185], [0.95, 0, 0, -0.185]], 60, 32), dark));
  // Transparent, fluid-filled shield.
  const dome = new THREE.Mesh(loft([[-0.08, 0.0, 0.0, 0.2], [-0.02, 0.09, 0.1, 0.17], [0.18, 0.27, 0.215, 0.09], [0.45, 0.32, 0.235, 0.03], [0.68, 0.235, 0.18, -0.045], [0.84, 0.10, 0.095, -0.13], [0.9, 0, 0, -0.16]], 40, 32), skin({ color: '#a9d8e8', opacity: 0.1, rim: '#a8e4ff', rimGain: 0.75, rimPower: 2.4, rough: 0.05 }));
  dome.renderOrder = 6; root.add(dome);
  // Tubular eyes with green lenses, turning from upward to forward.
  const eyes = new THREE.Group(); eyes.position.set(0.4, 0.05, 0);
  const tubeM = skin({ color: '#1f2a2c', rim: '#79c9a0', rimGain: 0.35, rough: 0.35 });
  const lens = new THREE.MeshPhysicalMaterial({ color: '#35e07a', emissive: '#1fae55', emissiveIntensity: 1.15, roughness: 0.06, clearcoat: 1 });
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.position.z = s * 0.098;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.094, 0.19, 24), tubeM); c.position.y = 0.05;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.012, 8, 28), skin({ color: '#c9b46a', emissive: '#6b5a20', glow: 0.5 })); ring.rotation.x = PI / 2; ring.position.y = 0.145;
    const l = ball(0.082, lens, 0, 0.145, 0, 24); l.scale.y = 0.72;
    e.add(c, ring, l); eyes.add(e);
  }
  root.add(eyes);
  // Nostril pits that look like eyes, and a small mouth.
  for (const s of [1, -1]) root.add(ball(0.024, eyeBlack(), 0.84, -0.13, s * 0.062));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 20), skin({ color: '#7a5a4c' })); lip.position.set(0.945, -0.19, 0); lip.rotation.y = PI / 2; root.add(lip);
  const finM = skin({ color: '#54443c', opacity: 0.72, rim: '#86bcd8', rimGain: 0.4, side: DS });
  const tailM = skin({ color: '#54443c', opacity: 0.78, rim: '#86bcd8', rimGain: 0.4, side: DS, wave: [0.05, 3.2, 1.6, -0.1] });
  root.add(fin([[-0.96, 0.03], [-1.16, 0.2], [-1.42, 0.36], [-1.34, 0.16], [-1.24, 0], [-1.34, -0.16], [-1.42, -0.36], [-1.16, -0.2], [-0.96, -0.03]], tailM));
  root.add(fin([[-0.36, 0.2], [-0.5, 0.42], [-0.7, 0.46], [-0.68, 0.24], [-0.66, 0.12]], tailM), fin([[-0.34, -0.2], [-0.5, -0.4], [-0.72, -0.42], [-0.7, -0.22], [-0.66, -0.12]], tailM));
  const pect: THREE.Object3D[] = [];
  for (const s of [1, -1]) {
    for (const [x, y, k] of [[0.12, -0.16, 1], [-0.24, -0.24, 0.85]] as const) {
      const g = new THREE.Group(); g.position.set(x, y, s * 0.17);
      const f = fin([[0, 0], [0.08, 0.22], [0.02, 0.46], [-0.16, 0.56], [-0.26, 0.4], [-0.16, 0.1]], finM); f.rotation.x = s * PI / 2; f.scale.setScalar(k); g.add(f); g.userData.s = s; pect.push(g); root.add(g);
    }
  }
  return { root, labelY: 0.6, focus: V(0.1, 0, 0), radius: 0.95, light: { at: V(0.4, 0.4, 0), color: '#46ff9a', gain: 0.012 },
    update(t) {
      const c = (t % 9) / 9, k = c < 0.55 ? 0 : c < 0.67 ? (c - 0.55) / 0.12 : c < 0.86 ? 1 : 1 - (c - 0.86) / 0.14;
      eyes.rotation.z = -1.3 * k * k * (3 - 2 * k);
      pect.forEach((g, i) => (g.rotation.x = g.userData.s * (0.22 + 0.16 * sin(t * 1.3 + i))));
      root.position.y += 0;
    } };
}

function vampire(): Model {
  const root = new THREE.Group();
  const red = skin({ color: '#6d1f1c', rim: '#d8604a', rimGain: 0.5, rough: 0.5, mottle: 0.5, mottleScale: 18 });
  // Arms lead toward -x and the mantle toward +x; tilt later for a hovering pose.
  root.add(new THREE.Mesh(loft([[-0.28, 0.27, 0.27], [-0.1, 0.33, 0.33], [0.15, 0.35, 0.34], [0.45, 0.31, 0.3], [0.7, 0.19, 0.185], [0.84, 0.07, 0.07], [0.88, 0, 0]], 40, 32), red));
  const finM = skin({ color: '#7c2622', rim: '#e8745a', rimGain: 0.6, side: DS });
  const fins: THREE.Group[] = [];
  for (const s of [1, -1]) { const g = new THREE.Group(); g.position.set(0.52, 0.02, s * 0.25); const f = fin([[0, 0], [0.15, 0.18], [0.1, 0.42], [-0.06, 0.46], [-0.16, 0.25], [-0.15, 0]], finM); f.rotation.x = s * PI / 2; g.add(f); g.userData.s = s; fins.push(g); root.add(g); }
  for (const s of [1, -1]) {
    const e = ball(0.125, new THREE.MeshPhysicalMaterial({ color: '#4d9fd8', emissive: '#1b6fc0', emissiveIntensity: 0.8, roughness: 0.08, clearcoat: 1 }), -0.1, 0.03, s * 0.29, 24);
    const p = ball(0.07, eyeBlack(), -0.12, 0.035, s * 0.365, 18); root.add(e, p);
  }
  // Webbed cloak of eight arms.
  const L = 1.12, spread = (u: number, t: number) => 0.24 + 0.52 * pow(sin(min(1, u * 0.94) * PI * 0.62), 1.15) * (1 + 0.13 * sin(t * 1.15 - u * 2.4)) - 0.10 * u * u;
  const arm = (a: number, u: number, t: number, o: THREE.Vector3, web = 0) => {
    const R = spread(u, t) * (1 - web * 0.16 * u), aa = a + 0.05 * sin(t * 0.7 + u * 3);
    o.set(-0.22 - u * L * (1 - web * 0.24 * u) + 0.02 * sin(a * 3 + t), cos(aa) * R, sin(aa) * R);
  };
  const cloak = new Sheet(96, 16, (a, u, t, o) => arm(a * TAU, u * 0.84, t, o, pow(abs(sin(a * TAU * 4)), 0.8)), skin({ color: '#591713', rim: '#d0523e', rimGain: 0.5, side: DS, rough: 0.55, mottle: 0.35, mottleScale: 9 }));
  root.add(cloak.mesh);
  const tips: THREE.Mesh[] = [], arms: Tube[] = [], tipM = glowMat('#5fc4ff', 3);
  for (let i = 0; i < 8; i++) { const a = new Tube(22, 8, (t) => 0.036 * (1 - t * 0.72), red); arms.push(a); root.add(a.mesh); const b = ball(0.022, tipM, 0, 0, 0, 10); tips.push(b); root.add(b); }
  const cirri: { p: THREE.Vector3; s: number }[] = []; for (let i = 0; i < 8; i++) for (let k = 2; k < 14; k++) for (const s of [1, -1]) { const o = V(); arm((i / 8) * TAU + s * 0.07, k / 15, 0, o); o.y *= 0.93; o.z *= 0.93; cirri.push({ p: o, s: 0.014 }); }
  root.add(instances(new THREE.SphereGeometry(1, 6, 5), skin({ color: '#e8a08c', emissive: '#8c3a2a', glow: 0.35 }), cirri));
  const filM = skin({ color: '#ffd8c8', emissive: '#e09a84', glow: 0.75 });
  const fil = [0, 1].map(() => { const f = new Tube(60, 5, () => 0.0085, filM); root.add(f.mesh); return f; });
  const o = V();
  return { root, labelY: 0.72, focus: V(-0.25, 0, 0), radius: 1.05, light: { at: V(-1, 0, 0), color: '#4fb0ff', gain: 0.03 },
    update(t) {
      cloak.update(t);
      arms.forEach((a, i) => { a.update((u, p) => arm((i / 8) * TAU, u, t, p)); arm((i / 8) * TAU, 1, t, o); tips[i].position.copy(o); tips[i].scale.setScalar(0.75 + 0.55 * pow(0.5 + 0.5 * sin(t * 1.7 + i), 3)); });
      fins.forEach((g) => (g.rotation.x = g.userData.s * 0.55 * sin(t * 2.1)));
      fil.forEach((f, i) => f.update((u, p) => p.set(-0.2 - u * (1.5 - i * 0.35), (i ? -0.2 : 0.1) - u * 0.55 * (i ? 1.5 : 0.4) + 0.09 * sin(u * 6 - t * 0.6 + i) * u, (i ? -0.3 : 0.34) * (1 + u * 0.8) + 0.1 * sin(u * 5 + t * 0.5) * u)));
      root.rotation.z = -0.24 + 0.04 * sin(t * 0.5);
    } };
}

function comb(): Model {
  const root = new THREE.Group();
  const prof = (u: number) => pow(sin(min(1, u) * PI * 0.93 + 0.14), 0.62);
  const surf = (a: number, u: number, k: number, o: THREE.Vector3) => { const R = prof(u) * k * (1 + 0.075 * cos(a * 8)); o.set(cos(a) * R * 0.60, 0.92 - u * 1.86, sin(a) * R * 0.48); };
  const shell = new Sheet(96, 40, (a, u, _t, o) => surf(a * TAU, u, 1, o), skin({ color: '#d84a48', opacity: 0.13, rim: '#ff8f80', rimGain: 0.72, rimPower: 1.9, side: DS, rough: 0.12 }));
  root.add(shell.mesh);
  root.add(new Sheet(48, 24, (a, u, _t, o) => { surf(a * TAU, u, 0.8, o); }, skin({ color: '#b02a30', opacity: 0.10, rim: '#ff5f58', rimGain: 0.35, side: DS })).mesh);
  // Blood-red stomach.
  const gut = new THREE.Mesh(loft([[-0.52, 0, 0], [-0.44, 0.15, 0.12], [-0.1, 0.26, 0.2], [0.22, 0.2, 0.16], [0.5, 0.08, 0.07], [0.72, 0, 0]], 34, 22, (x, a) => 0.09 * sin(a * 5 + x * 9)), skin({ color: '#a80a12', emissive: '#8a040c', glow: 0.85, rim: '#ff4a3a', rimGain: 0.6, rough: 0.3 }));
  gut.rotation.z = PI / 2; gut.position.y = -0.08; root.add(gut);
  // Eight comb rows with running diffraction colours.
  const rowU = { value: 0 }, rows: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const g = new Sheet(60, 1, (u, v, _t, o) => { surf((i / 8) * TAU + (v - 0.5) * 0.13, 0.05 + u * (i % 2 ? 0.8 : 0.7), 1.02, o); }, new THREE.Material()).geo;
    const uv: number[] = []; for (let k = 0; k <= 60; k++) uv.push(k / 60 + i * 0.13, 0, k / 60 + i * 0.13, 1);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rows.push(g);
  }
  const rowMat = new THREE.ShaderMaterial({ uniforms: { t: rowU }, transparent: true, depthWrite: false, side: DS, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float t; void main(){ float plates=smoothstep(.15,.5,abs(fract(vUv.x*34.)-.5)); vec3 c=.5+.5*cos(6.283*(vUv.x*2.3-t*.55+vec3(0.,.33,.67)));
      float run=.22+1.7*pow(.5+.5*sin(vUv.x*17.-t*5.),3.); float e=1.-pow(abs(vUv.y*2.-1.),3.); gl_FragColor=vec4(c*plates*run*e*1.15,1.); }` });
  const rm = new THREE.Mesh(mergeGeometries(rows), rowMat); rm.renderOrder = 7; root.add(rm);
  // Oral lobes.
  const lobe = skin({ color: '#d84a48', opacity: 0.12, rim: '#ff9a8a', rimGain: 0.65, rimPower: 1.7, side: DS });
  const lobes = [1, -1].map((s) => { const l = new Sheet(20, 16, (u, v, t, o) => { const a = (u - 0.5) * 2.1, k = 1 + 0.06 * sin(t * 1.4); o.set(s * (0.24 + 0.3 * sin(v * 2.1) * k), -0.62 - v * 0.52 * cos(a * 0.75), sin(a) * 0.46 * (1 - v * 0.25)); }, lobe); root.add(l.mesh); return l; });
  return { root, labelY: 1.08, focus: V(0, -0.05, 0), radius: 1.05, light: { at: V(), color: '#ff5a50', gain: 0.012 },
    update(t) { rowU.value = t; lobes.forEach((l) => l.update(t)); root.rotation.z = 0.2 + 0.05 * sin(t * 0.6); } };
}

function clams(ground: Ground): Model {
  const root = new THREE.Group(), r = rng(21);
  const g = new THREE.SphereGeometry(1, 22, 16), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // valve pair with an open seam at the top
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rib = 1 + 0.02 * sin(y * 34);
    p.setXYZ(i, x * 1.0 * rib + 0.12 * (1 - y * y), y * 0.66, (z * 0.34 + Math.sign(z) * 0.035 * smooth(y, 0, 0.9)) * rib);
  }
  g.computeVertexNormals();
  const cream = ['#ece6d2', '#d9cfb4', '#c9bfa8', '#f2eee0', '#b9ab8e'].map((c) => new THREE.Color(c));
  const shells: { p: THREE.Vector3; q: THREE.Quaternion; s: number; c: THREE.Color }[] = [], feet: { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
  const cl = [[0, 0, 0.66, 190], [0.95, 0.42, 0.38, 60], [-0.92, -0.36, 0.38, 60], [0.35, -0.95, 0.32, 34], [-0.6, 0.85, 0.3, 34]];
  for (const [cx, cz, R, n] of cl) for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * R, x = cx + cos(a) * d, z = cz + sin(a) * d, s = 0.062 + r() * 0.036;
    if (shells.some((e) => (e.p.x - x) ** 2 + (e.p.z - z) ** 2 < 0.0040)) continue;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.7, r() * TAU, PI / 2 * 0.0 + (r() - 0.5) * 0.9));
    const pos = V(x, ground(x, z) + s * 0.26, z);
    shells.push({ p: pos, q, s, c: cream[(r() * 5) | 0] });
    feet.push({ p: pos.clone().add(V(0, s * 0.6, 0).applyQuaternion(q)), q, s: V(s * 0.42, s * 0.1, s * 0.09) });
  }
  root.add(instances(g, new THREE.MeshStandardMaterial({ roughness: 0.5 }), shells));
  root.add(instances(new THREE.SphereGeometry(1, 10, 8), skin({ color: '#c8322a', emissive: '#7c140e', glow: 0.6 }), feet));
  // Bacterial mats draped on the sediment.
  const matGeo: THREE.BufferGeometry[] = [];
  for (const [x, z, R] of [[0.02, 0.02, 0.98], [1.0, 0.45, 0.55], [-0.95, -0.4, 0.6], [0.4, -1.0, 0.5], [-0.65, 0.92, 0.48], [1.5, -0.5, 0.36], [-1.5, 0.45, 0.34]]) {
    const s = new Sheet(40, 12, (a, v, _t, o) => { const q = R * v * (1 + 0.22 * sin(a * TAU * 3 + x * 5) + 0.12 * sin(a * TAU * 7 + z * 9)); const X = x + cos(a * TAU) * q, Z = z + sin(a * TAU) * q; o.set(X, ground(X, Z) + 0.012, Z); }, new THREE.Material()).geo;
    const uv: number[] = []; for (let i = 0; i <= 40; i++) for (let j = 0; j <= 12; j++) uv.push(i / 40, j / 12); s.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); matGeo.push(s);
  }
  const bm = skin({ color: '#e6e2cf', opacity: 0.999, rough: 0.95, side: DS, emissive: '#5a6a5c', glow: 0.10 }); bm.transparent = true; bm.depthWrite = false; bm.polygonOffset = true; bm.polygonOffsetFactor = -3; bm.polygonOffsetUnits = -20;
  const old = bm.onBeforeCompile; bm.defines = { USE_UV: '' };
  bm.onBeforeCompile = (s, rr) => { old.call(bm, s, rr); s.fragmentShader = s.fragmentShader.replace('#include <alphamap_fragment>', `float e=n3(vec3(vL.xz*5.,1.))*.6+n3(vec3(vL.xz*15.,4.))*.4; float al=smoothstep(.30,.56,e+.42*(1.-vUv.y)-.12)*smoothstep(1.,.8,vUv.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.52,.20),smoothstep(.55,.75,n3(vec3(vL.xz*2.6,9.)))*.75); diffuseColor.a=al*.86;`); };
  bm.customProgramCacheKey = () => 'bacmat';
  root.add(new THREE.Mesh(mergeGeometries(matGeo), bm));
  const rk = skin({ color: '#8d8b84', mottle: 0.6, mottleScale: 9, rough: 0.95 });
  for (const [x, z, s, k] of [[-1.75, -0.95, 0.42, 1], [1.95, 0.25, 0.36, 2], [0.95, -1.75, 0.5, 3], [-1.2, 1.55, 0.24, 4], [1.3, 1.25, 0.16, 5]]) { const m = rock(k, s * 1.3, s * 0.7, s, rk); m.position.set(x, ground(x, z) - s * 0.08, z); root.add(m); }
  // Seep shimmer rising from the mats.
  const n = 90, sp = new Float32Array(n * 3), seed = Array.from({ length: n }, () => [r(), r(), r()]), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const seep = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#9fe0e8', size: 0.012, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); seep.frustumCulled = false; root.add(seep);
  return { root, labelY: 0.55, focus: V(0, 0.1, 0), radius: 1.05,
    update(t) { seed.forEach(([a, b, c], i) => { const k = (c + t * 0.05) % 1, x = (a - 0.5) * 1.5, z = (b - 0.5) * 1.3; sp.set([x + 0.05 * sin(t + i) * k, ground(x, z) + k * 0.75, z], i * 3); }); sg.attributes.position.needsUpdate = true; } };
}
const smooth = (x: number, a: number, b: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function coral(ground: Ground): Model {
  const root = new THREE.Group(), r = rng(77), geos: THREE.BufferGeometry[] = [];
  const knobs: { p: THREE.Vector3; s: number; c: THREE.Color }[] = [], polyps: { p: THREE.Vector3; s: number }[] = [];
  const pink = new THREE.Color('#ff6f86'), red = new THREE.Color('#e0384f');
  const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, R: number, lvl: number) => {
    const bend = V((r() - 0.5) * 0.5, 0.25, (r() - 0.5) * 0.18), pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(p.clone().addScaledVector(d, len * t).addScaledVector(bend, len * t * t * 0.5)); }
    const c = new THREE.CatmullRomCurve3(pts), end = R * 0.72;
    geos.push(new Tube(12, 9, (t) => (R + (end - R) * t) * (1 + 0.10 * sin(t * 19 + lvl)), pink as unknown as THREE.Material).update((t, o) => { c.getPoint(t, o); }).geo);
    const q = Math.round(len * 34);
    for (let i = 0; i < q; i++) { const t = r(), a = r() * TAU, o = c.getPoint(t), rr = R + (end - R) * t; polyps.push({ p: o.add(V(cos(a) * rr, (r() - 0.5) * rr, sin(a) * rr)), s: 0.010 + r() * 0.007 }); }
    const tip = pts[8], dir = c.getTangent(1);
    if (lvl === 0) { knobs.push({ p: tip, s: end * 1.75, c: pink.clone().lerp(red, r()) }); return; }
    if (r() > 0.35) knobs.push({ p: c.getPoint(0.6), s: R * 1.35, c: red });
    const kids = lvl > 3 ? 3 : r() > 0.45 ? 3 : 2;
    for (let i = 0; i < kids; i++) {
      const a = (i - (kids - 1) / 2) * (0.62 + r() * 0.25) + (r() - 0.5) * 0.2;
      const nd = V(dir.x * cos(a) - dir.y * sin(a), dir.x * sin(a) + dir.y * cos(a), dir.z + (r() - 0.5) * 0.5).normalize(); nd.y = max(nd.y, -0.05);
      grow(tip, nd.normalize(), len * (0.70 + r() * 0.16), max(0.013, R * 0.70), lvl - 1);
    }
  };
  const gy = ground(0, 0);
  grow(V(0, gy + 0.12, 0), V(0.05, 1, 0), 0.36, 0.062, 4);
  grow(V(-0.32, gy + 0.05, 0.22), V(-0.35, 1, 0.1).normalize(), 0.2, 0.036, 3);
  grow(V(0.42, gy + 0.02, 0.12), V(0.35, 1, 0.05).normalize(), 0.16, 0.03, 3);
  const cm = skin({ color: '#e8526a', rim: '#ffa3b0', rimGain: 0.5, rough: 0.7, mottle: 0.35, mottleScale: 22, emissive: '#5a0a18', glow: 0.35 });
  const fan = new THREE.Group(); root.add(fan);
  fan.add(new THREE.Mesh(mergeGeometries(geos), cm));
  fan.add(instances(new THREE.SphereGeometry(1, 12, 9), skin({ color: '#ffffff', rim: '#ffb0bc', rimGain: 0.5, rough: 0.7, emissive: '#5a0a18', glow: 0.3 }), knobs));
  fan.add(instances(new THREE.IcosahedronGeometry(1, 0), skin({ color: '#ffd9dc', emissive: '#a04a58', glow: 0.4 }), polyps));
  const rk = skin({ color: '#85837e', mottle: 0.65, mottleScale: 8, rough: 0.95 });
  for (const [x, z, s, k] of [[0.05, 0.02, 0.4, 8], [-0.55, 0.25, 0.3, 9], [0.62, 0.2, 0.26, 10], [1.2, -0.4, 0.34, 11], [-1.15, -0.35, 0.36, 12]]) { const m = rock(k, s * 1.35, s * 0.62, s, rk); m.position.set(x, ground(x, z) - s * 0.18, z); root.add(m); }
  return { root, labelY: gy + 1.42, focus: V(0, gy + 0.68, 0), radius: 0.85,
    update(t) { fan.rotation.z = 0.018 * sin(t * 0.5); fan.rotation.x = 0.012 * sin(t * 0.37); } };
}

function siphonophore(): Model {
  const root = new THREE.Group(), r = rng(31);
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(1.0 - u * 2.35, 0.34 - u * 0.55 + 0.17 * sin(u * 5.2 - t * 0.55) * u, 0.2 * sin(u * 4 - t * 0.4) * u);
  const stem = new Tube(70, 6, (t) => 0.017 * (1 - 0.5 * t), skin({ color: '#ff4a2e', emissive: '#d02410', glow: 0.8 })); root.add(stem.mesh);
  const float = ball(0.05, skin({ color: '#ff7a55', emissive: '#d63818', glow: 0.9, rim: '#ffd0b8' })); float.scale.set(1.6, 1, 1); root.add(float);
  // Paired swimming bells (nectophores).
  const bellG = loft([[-0.02, 0.02, 0.02], [0.03, 0.085, 0.08], [0.13, 0.125, 0.115], [0.24, 0.12, 0.11], [0.30, 0.075, 0.07]], 20, 18);
  const bellM = skin({ color: '#ffb9a4', opacity: 0.15, rim: '#ffb096', rimGain: 0.95, rimPower: 1.7, side: DS, rough: 0.1 });
  const canalM = skin({ color: '#ff5533', emissive: '#e02c10', glow: 0.8 });
  const bells: THREE.Group[] = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(bellG, bellM));
    const c = new Tube(10, 5, () => 0.0055, canalM).update((u, o) => o.set(0.01 + u * 0.27, sin(u * PI) * 0.10, 0)); g.add(c.mesh);
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.006, 6, 20), canalM); ringM.rotation.y = PI / 2; ringM.position.x = 0.3; g.add(ringM);
    bells.push(g); root.add(g);
  }
  // Feeding zooids with fine tentacles behind them.
  const zoo: { m: THREE.Mesh; u: number; a: number }[] = [], tents: { t: Tube; u: number; a: number; l: number }[] = [];
  const zg = loft([[0, 0.012, 0.012], [0.05, 0.03, 0.028], [0.12, 0.034, 0.03], [0.19, 0.014, 0.014], [0.21, 0, 0]], 12, 10), zm = skin({ color: '#e8341c', emissive: '#a81406', glow: 0.75, rim: '#ff9a78', rimGain: 0.7 });
  const bract = skin({ color: '#ff9c84', opacity: 0.16, rim: '#ff9074', rimGain: 0.7, side: DS });
  for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(zg, i % 3 === 2 ? bract : zm); if (i % 3 === 2) m.scale.setScalar(1.5); root.add(m); zoo.push({ m, u: 0.40 + (i / 30) * 0.58, a: r() * TAU }); }
  const tm = skin({ color: '#ffb09c', emissive: '#d85a40', glow: 0.6 });
  for (let i = 0; i < 11; i++) { const t = new Tube(18, 4, () => 0.0045, tm); root.add(t.mesh); tents.push({ t, u: 0.42 + (i / 11) * 0.55, a: r() * TAU, l: 0.35 + r() * 0.5 }); }
  const a = V(), b = V(), X = V(1, 0, 0);
  return { root, labelY: 0.68, focus: V(-0.1, 0.05, 0), radius: 1.15, light: { at: V(), color: '#ff6a40', gain: 0.02 },
    update(t) {
      stem.update((u, o) => path(u, t, o)); path(0, t, a); float.position.copy(a);
      bells.forEach((g, i) => { const u = 0.03 + Math.floor(i / 2) * 0.05; path(u, t, a); path(u + 0.02, t, b); const s = i % 2 ? 1 : -1;
        g.position.copy(a); g.quaternion.setFromUnitVectors(X, b.sub(a).normalize().multiplyScalar(0.62).add(V(0, s * 0.78, (i % 4 < 2 ? 0.16 : -0.16))).normalize());
        const k = 1 + 0.11 * sin(t * 3.4 - i * 0.45); g.scale.set(1.02 / Math.sqrt(k), k * 0.92, k * 0.92); });
      zoo.forEach((z) => { path(z.u, t, z.m.position); b.set(-0.45, cos(z.a) * 0.9 - 0.3, sin(z.a)).normalize(); z.m.quaternion.setFromUnitVectors(X, b); });
      tents.forEach((k) => { path(k.u, t, a); k.t.update((u, o) => o.set(a.x - u * 0.14 + 0.05 * sin(u * 6 - t + k.a) * u, a.y - u * k.l, a.z + sin(k.a) * 0.22 * u + 0.05 * cos(u * 5 - t * 0.8 + k.a) * u)); });
    } };
}

function octopus(ground: Ground): Model {
  const root = new THREE.Group(), r = rng(13);
  const gy = ground(0, 0);
  const rk = skin({ color: '#8f8a82', mottle: 0.7, mottleScale: 6, rough: 0.95 });
  // A leaning rock face facing +x (toward the camera), with broken blocks at its foot.
  const slab = rock(42, 0.55, 1.35, 1.55, rk, 6); slab.position.set(-0.62, gy + 0.5, 0); slab.rotation.z = 0.1; root.add(slab);
  for (const [x, z, s, k] of [[0.35, 1.0, 0.27, 1], [0.15, -1.25, 0.38, 2], [0.6, -0.75, 0.16, 3], [-0.5, 1.75, 0.5, 4], [0.75, 0.55, 0.12, 5]]) { const m = rock(k + 50, s, s * 0.75, s * 1.15, rk); m.position.set(x, ground(x, z) - s * 0.1, z); root.add(m); }
  // Find the rock surface so she and her eggs sit on it.
  slab.updateMatrixWorld(true); const ray = new THREE.Raycaster();
  const face = (y: number, z: number) => { ray.set(V(3, y, z), V(-1, 0, 0)); const h = ray.intersectObject(slab, false)[0]; return h ? h.point.x : -0.4; };
  const cy = gy + 0.86, fx = face(cy, 0);
  const pale = skin({ color: '#b98a94', rim: '#e8c4d8', rimGain: 0.38, rough: 0.62, mottle: 0.5, mottleScale: 20 });
  const body = new THREE.Group(); body.position.set(fx + 0.14, cy, 0); root.add(body);
  // Mantle: swollen sac above the head, covered in warts.
  const wart = (x: number, a: number) => 0.022 * max(0, sin(x * 46) * sin(a * 13)) + 0.02 * sin(a * 3 + x * 7);
  const mantle = new THREE.Mesh(loft([[-0.22, 0.14, 0.15], [-0.08, 0.17, 0.19], [0.06, 0.18, 0.19], [0.24, 0.25, 0.27], [0.46, 0.27, 0.29], [0.64, 0.19, 0.21], [0.74, 0.07, 0.08], [0.76, 0, 0]], 70, 64, wart), pale);
  mantle.rotation.z = PI / 2 - 0.12; mantle.rotation.y = 0.0; const mw = new THREE.Group(); mw.add(mantle); mw.rotation.x = 0.55; body.add(mw);
  const eyeM = skin({ color: '#d8a890', rim: '#fff', rimGain: 0.2 });
  for (const s of [1, -1]) { const e = ball(0.068, eyeM, 0.12, 0.05, s * 0.145 - 0.02, 20), p = ball(0.05, eyeBlack(), 0.158, 0.056, s * 0.165 - 0.02, 16); p.scale.set(0.7, 0.62, 1.1); body.add(e, p); }
  const warts: { p: THREE.Vector3; s: number }[] = [];
  mantle.updateMatrixWorld(true); { const p = mantle.geometry.attributes.position, n = mantle.geometry.attributes.normal; for (let i = 0; i < 240; i++) { const k = (r() * p.count) | 0; warts.push({ p: V(p.getX(k), p.getY(k), p.getZ(k)).addScaledVector(V(n.getX(k), n.getY(k), n.getZ(k)), -0.003), s: 0.008 + r() * 0.012 }); } }
  mantle.add(instances(new THREE.SphereGeometry(1, 8, 6), skin({ color: '#dcb4b4', rough: 0.6, rim: '#ffe6ee', rimGain: 0.2 }), warts));
  // Eight arms splayed on the rock, curling around the clutch.
  const arms: { t: Tube; a: number; l: number; c: number }[] = [], suckers: { p: THREE.Vector3; s: number }[] = [];
  const armPath = (a: number, l: number, c: number, u: number, t: number, o: THREE.Vector3) => {
    const aa = a + c * pow(u, 1.7) * 1.7 + 0.05 * sin(t * 0.6 + a * 3 + u * 4) * u, R = 0.1 + u * l;
    const y = cy - 0.1 + sin(aa) * R * 0.92, z = cos(aa) * R; o.set(face0(y, z) + 0.075 * (1 - u * 0.8) + 0.05 * exp(-u * 7), y, z);
  };
  // Cache rock depth on a small grid so arms can move without raycasting each frame.
  const GN = 40, cache = new Float32Array(GN * GN); for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++) cache[i * GN + j] = face(cy - 1.0 + (i / (GN - 1)) * 1.7, -1.1 + (j / (GN - 1)) * 2.2);
  function face0(y: number, z: number) { const u = min(GN - 1.01, max(0, ((y - cy + 1.0) / 1.7) * (GN - 1))), v = min(GN - 1.01, max(0, ((z + 1.1) / 2.2) * (GN - 1))), i = u | 0, j = v | 0, a = u - i, b = v - j, q = i * GN + j; return (cache[q] * (1 - b) + cache[q + 1] * b) * (1 - a) + (cache[q + GN] * (1 - b) + cache[q + GN + 1] * b) * a; }
  const angs = [-0.28, 0.42, -0.86, -1.3, -1.86, -2.3, 2.72, -2.9];
  const curls = [0.9, 0.7, 0.8, 0.5, -0.5, -0.8, -0.7, -0.9];
  angs.forEach((a, i) => { const l = 0.62 + (i % 3) * 0.1, tb = new Tube(36, 10, (t) => 0.074 * pow(1 - t, 0.8) + 0.006, pale); root.add(tb.mesh); arms.push({ t: tb, a, l, c: curls[i] });
    for (let k = 3; k < 22; k++) { const o = V(), u = k / 24; armPath(a + 0.05, l, curls[i], u, 0, o); o.y -= 0.045 * (1 - u); o.x += 0.012; suckers.push({ p: o, s: 0.014 * (1 - u * 0.75) }); } });
  root.add(instances(new THREE.SphereGeometry(1, 8, 6), skin({ color: '#f2d6cf', rough: 0.4 }), suckers));
  const web = new Sheet(48, 8, (a, v, t, o) => { const aa = -PI * 1.08 + a * PI * 1.3, R = 0.06 + v * 0.27 * (1 - 0.2 * abs(sin(a * 13))); const y = cy - 0.08 + sin(aa) * R, z = cos(aa) * R; o.set(face0(y, z) + 0.13 - v * 0.085 + 0.008 * sin(t * 1.2) * (1 - v), y, z); }, skin({ color: '#a87682', rim: '#e0b4c8', rimGain: 0.35, side: DS, rough: 0.6, mottle: 0.4 })); root.add(web.mesh);
  // About 160 teardrop eggs cemented beneath her, each with a dark-eyed embryo.
  const eg = loft([[-0.5, 0, 0], [-0.42, 0.16, 0.16], [-0.1, 0.27, 0.27], [0.2, 0.18, 0.18], [0.42, 0.06, 0.06], [0.6, 0, 0]], 16, 12), eggs: { p: THREE.Vector3; q: THREE.Quaternion; s: number }[] = [], emb: { p: THREE.Vector3; s: number }[] = [];
  let guard = 0; while (eggs.length < 160 && guard++ < 9000) {
    const a = r() * TAU, d = Math.sqrt(r()), y = cy - 0.44 + sin(a) * d * 0.27, z = cos(a) * d * 0.52;
    if (eggs.some((e) => (e.p.y - y) ** 2 + (e.p.z - z) ** 2 < 0.00092)) continue;
    const p = V(face0(y, z) + 0.05, y, z); eggs.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.9, -1.15 + (r() - 0.5) * 0.4)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), PI)), s: 0.082 + r() * 0.02 });
    emb.push({ p: p.clone().add(V(0.022, -0.012, 0.004)), s: 0.0065 }, { p: p.clone().add(V(0.022, -0.012, -0.010)), s: 0.0065 });
  }
  root.add(instances(eg, skin({ color: '#f6ecd4', rim: '#fff4d8', rimGain: 0.6, rough: 0.25, emissive: '#b89a5c', glow: 0.32 }), eggs), instances(new THREE.SphereGeometry(1, 6, 5), eyeBlack(), emb));
  return { root, labelY: cy + 0.86, focus: V(fx + 0.1, cy, 0), radius: 0.8, light: { at: V(fx + 0.6, cy - 0.3, 0), color: '#ffd9a0', gain: 0.02 },
    update(t) { arms.forEach((a) => a.t.update((u, o) => armPath(a.a, a.l, a.c, u, t, o))); web.update(t); const b = 1 + 0.028 * sin(t * 1.25); mantle.scale.set(1, b, b); } };
}

function phantom(): Model {
  const root = new THREE.Group();
  const wine = skin({ color: '#5a1626', rim: '#e0708a', rimGain: 0.62, rimPower: 2.0, side: DS, rough: 0.42, mottle: 0.3, mottleScale: 6, emissive: '#2a0610', glow: 0.6 });
  const bell = new Sheet(64, 22, (a, v, t, o) => {
    const pulse = sin(t * 1.05 - v * 1.3), th = a * TAU, R = 0.78 * pow(sin(v * PI * 0.56), 0.8) * (1 + 0.07 * pulse * v) * (1 + 0.018 * sin(th * 20) * v * v);
    o.set(cos(th) * R, 0.42 * cos(v * PI * 0.60) + 0.05 * pulse * v - 0.10 * pow(v, 6), sin(th) * R);
  }, wine);
  root.add(bell.mesh);
  const under = new Sheet(40, 10, (a, v, t, o) => { const th = a * TAU, R = 0.70 * v, pulse = sin(t * 1.05 - 1.2); o.set(cos(th) * R * (1 + 0.06 * pulse), 0.06 - 0.12 * v * v + 0.035 * cos(th * 4) * v + 0.04 * pulse, sin(th) * R * (1 + 0.06 * pulse)); }, skin({ color: '#7a2036', rim: '#ff88a0', rimGain: 0.3, side: DS })); root.add(under.mesh);
  // Four ribbon-like oral arms, about ten bell-widths long, streaming back in the current.
  const arms = [0, 1, 2, 3].map((i) => {
    const s = new Sheet(110, 6, (u, v, t, o) => {
      const L = 4.6, th = i * PI / 2 + 0.6, w = (0.24 * pow(1 - u, 0.6) + 0.055) * (0.55 + 0.45 * smooth(u, 0, 0.06)), tw = th + u * (1.8 + i * 0.5) + 0.35 * sin(t * 0.3 + i + u * 4), e = v - 0.5;
      const sway = 0.34 * u * sin(u * 5.2 - t * 0.55 + i * 1.7), sway2 = 0.28 * u * sin(u * 4.1 - t * 0.43 + i * 2.6), ruf = 0.035 * abs(e) * 2 * sin(u * 70 - t * 1.6 + i);
      o.set(cos(th) * 0.13 * (1 + u) + sway + cos(tw) * w * e - 0.55 * u * u + ruf, -0.02 - u * L * (0.76 + 0.05 * i) + ruf, sin(th) * 0.13 * (1 + u) + sway2 + sin(tw) * w * e);
    }, wine); root.add(s.mesh); return s;
  });
  return { root, labelY: 0.62, focus: V(-0.05, -0.35, 0), radius: 0.95, light: { at: V(0, -0.4, 0), color: '#ff7090', gain: 0.02 },
    update(t) { bell.update(t); under.update(t); arms.forEach((a) => a.update(t)); root.rotation.z = -0.2 + 0.04 * sin(t * 0.3); } };
}

function dragonfish(): Model {
  const root = new THREE.Group(), w: [number, number, number, number] = [0.075, 3.1, 2.0, 0.55];
  const black = skin({ color: '#07080b', rim: '#4d7ea8', rimGain: 0.62, rimPower: 2.2, rough: 0.42, wave: w });
  root.add(new THREE.Mesh(loft([[-1.25, 0.012, 0.008], [-1.0, 0.03, 0.02], [-0.5, 0.062, 0.045], [0.1, 0.09, 0.066], [0.5, 0.105, 0.082], [0.68, 0.115, 0.092, 0.012], [0.82, 0.085, 0.075, 0.03], [0.93, 0.04, 0.045, 0.036], [0.97, 0, 0, 0.034]], 90, 24), black));
  const jaw = new THREE.Group(); jaw.position.set(0.62, -0.055, 0); root.add(jaw);
  jaw.add(new THREE.Mesh(loft([[-0.04, 0.03, 0.07], [0.12, 0.028, 0.066], [0.26, 0.022, 0.05], [0.36, 0.016, 0.02], [0.39, 0, 0]], 24, 16), black));
  const fangM = new THREE.MeshPhysicalMaterial({ color: '#dff2ff', emissive: '#7fb4d8', emissiveIntensity: 0.35, roughness: 0.1, transparent: true, opacity: 0.9 });
  const cone = new THREE.ConeGeometry(1, 1, 7), up: any[] = [], lo: any[] = [], flip = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), PI);
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const L = i % 3 === 0 ? 0.085 : 0.042, x = 0.70 + i * 0.028; up.push({ p: V(x, -0.03 - L * 0.35 + i * 0.003, s * (0.068 - i * 0.004)), q: flip, s: V(0.0065, L, 0.0065) }); lo.push({ p: V(0.06 + i * 0.034, 0.022 + L * 0.4, s * (0.056 - i * 0.0042)), s: V(0.0065, L * 1.1, 0.0065) }); }
  root.add(instances(cone, fangM, up)); jaw.add(instances(cone, fangM, lo));
  const eyeG = new THREE.MeshPhysicalMaterial({ color: '#9fd4e8', emissive: '#3a90c0', emissiveIntensity: 0.6, roughness: 0.05, clearcoat: 1 });
  for (const s of [1, -1]) root.add(ball(0.03, eyeG, 0.80, 0.055, s * 0.066, 18), ball(0.017, eyeBlack(), 0.808, 0.057, s * 0.086, 12), ball(0.014, glowMat('#8fd8ff', 2.2), 0.745, 0.022, s * 0.088, 10));
  // Light organs along the belly. These ride the same body wave as the skin.
  const dots: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) for (const s of [1, -1]) { const x = 0.55 - i * 0.037, k = 0.09 - i * 0.0014; const g = new THREE.SphereGeometry(0.0085, 6, 5); g.translate(x, -k * 0.86, s * k * 0.42); dots.push(g); }
  root.add(new THREE.Mesh(mergeGeometries(dots), skin({ color: '#000', emissive: '#6fc8ff', glow: 2.4, wave: w })));
  const fm = skin({ color: '#141a22', opacity: 0.5, rim: '#5a94c0', rimGain: 0.8, side: DS, wave: w });
  root.add(fin([[-0.1, 0.07], [-0.35, 0.17], [-0.8, 0.14], [-1.1, 0.05], [-1.12, 0.02]], fm), fin([[-0.35, -0.06], [-0.55, -0.16], [-0.9, -0.12], [-1.1, -0.04], [-1.12, -0.02]], fm), fin([[-1.2, 0.01], [-1.36, 0.1], [-1.48, 0.12], [-1.38, 0], [-1.48, -0.12], [-1.36, -0.1], [-1.2, -0.01]], fm));
  const barb = new Tube(28, 5, (t) => 0.0065 * (1 - t * 0.4), skin({ color: '#30455a', rim: '#7fc0f0', rimGain: 0.8 })), lure = new THREE.Group(); root.add(barb.mesh, lure);
  lure.add(ball(0.03, glowMat('#9fe4ff', 3.4), 0, 0, 0, 14), ball(0.062, new THREE.MeshBasicMaterial({ color: '#4fb8ff', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0, 14));
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(0.82 + u * 0.2 + 0.05 * sin(t * 0.9) * u, -0.10 - u * 0.44 + 0.05 * u * sin(t * 0.7), 0.09 * sin(t * 0.8 + u * 3) * u);
  const light = { at: V(1, -0.5, 0), color: '#7fd0ff', gain: 0.05 };
  return { root, labelY: 0.28, focus: V(0.2, 0, 0), radius: 0.95, light,
    update(t) { barb.update((u, o) => path(u, t, o)); path(1, t, lure.position); light.at.copy(lure.position); lure.scale.setScalar(0.85 + 0.3 * sin(t * 2.3)); jaw.rotation.z = -0.36 - 0.10 * sin(t * 0.55); } };
}

function whalefall(ground: Ground): Model {
  const root = new THREE.Group(), r = rng(3);
  const bone = skin({ color: '#cfc3a4', rim: '#efe6cc', rimGain: 0.14, rough: 0.85, mottle: 0.55, mottleScale: 13 });
  const gy = (x: number, z: number) => ground(x, z);
  // Skull with a long tapering rostrum, half settled into the mud.
  const skull = new THREE.Group(); skull.position.set(1.02, gy(1.02, 0) + 0.12, 0.02); skull.rotation.z = -0.05; root.add(skull);
  skull.add(new THREE.Mesh(loft([[-0.22, 0.05, 0.06, 0.05], [-0.16, 0.17, 0.2, 0.05], [0.0, 0.2, 0.27, 0.05], [0.14, 0.14, 0.2, 0.03], [0.34, 0.085, 0.125, 0.0], [0.7, 0.045, 0.07, -0.02], [1.0, 0.02, 0.03, -0.045], [1.04, 0, 0, -0.045]], 50, 26, (x, a) => 0.05 * sin(a * 2 + 0.5) + (x > 0.1 ? 0.12 * -pow(max(0, cos(a)), 14) : 0)), bone));
  const socket = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 1 });
  for (const s of [1, -1]) { const e = ball(0.055, socket, 0.08, 0.06, s * 0.225, 14); e.scale.set(1.25, 0.9, 0.5); skull.add(e); }
  for (const s of [1, -1]) root.add(new Tube(30, 9, (t) => 0.034 * (1 - 0.55 * t) + 0.004, bone).update((t, o) => { const x = 0.92 + t * 1.22, z = s * (0.34 + 0.17 * sin(t * PI * 0.92) - t * 0.22); o.set(x, gy(x, z) + 0.035, z); }).mesh);
  // Vertebral column with processes.
  const vg = mergeGeometries([new THREE.CylinderGeometry(0.066, 0.066, 0.085, 16).rotateZ(PI / 2), new THREE.CylinderGeometry(0.078, 0.078, 0.014, 16).rotateZ(PI / 2).translate(0.042, 0, 0), new THREE.CylinderGeometry(0.078, 0.078, 0.014, 16).rotateZ(PI / 2).translate(-0.042, 0, 0),
    new THREE.BoxGeometry(0.05, 0.17, 0.018).translate(-0.012, 0.13, 0), new THREE.BoxGeometry(0.045, 0.016, 0.3).translate(0, 0.012, 0)].map((g) => g.toNonIndexed()));
  const verts: any[] = [], spine: THREE.Vector3[] = [];
  for (let i = 0; i < 25; i++) { const t = i / 24, x = 0.72 - t * 2.55, z = 0.11 * sin(t * 4.2), s = 1.14 * (1 - pow(t, 1.6) * 0.72), p = V(x, gy(x, z) + 0.12 * s + 0.05 * sin(PI * min(1, t * 1.6)), z); spine.push(p); verts.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.3 + (t > 0.7 ? (r() - 0.5) * 1.2 : 0), -0.2 * cos(t * 4.2), (r() - 0.5) * 0.12)), s }); }
  root.add(instances(vg, bone, verts));
  // Rib cage arching up from the mud; a few have collapsed.
  const ribs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 10; i++) for (const s of [1, -1]) {
    const b = spine[i + 1], len = 0.62 * sin(((i + 2.2) / 13) * PI) + 0.08, fallen = (i === 7 && s > 0) || (i === 3 && s < 0);
    ribs.push(new Tube(22, 7, (t) => 0.0185 * (1 - 0.5 * t) + 0.003, bone).update((t, o) => {
      const a = t * PI * 0.80, z = b.z + s * (0.03 + sin(a) * len * 0.66), x = b.x - 0.20 * t * t - (fallen ? 0.24 * t : 0), g = gy(x, z);
      const y = fallen ? g + 0.02 + 0.05 * (1 - t) : max(g + 0.006, b.y + 0.02 + (sin(a * 1.05 + 0.35) - 0.34) * len * 0.78);
      o.set(x, y, z);
    }).geo);
  }
  root.add(new THREE.Mesh(mergeGeometries(ribs), bone));
  // Osedax: tufts of red plumes on pale trunks, rooted in the bones.
  const plume = mergeGeometries([0, 1, 2, 3].map((i) => { const a = i * PI / 2 + 0.4; return new Tube(7, 5, (t) => 0.09 * (1 - t * 0.75), bone).update((t, o) => o.set(cos(a) * (0.06 + 0.42 * t * t), 0.42 + t * 0.58 - 0.12 * t * t, sin(a) * (0.06 + 0.42 * t * t))).geo; }));
  const trunk = new THREE.CylinderGeometry(0.055, 0.075, 0.5, 7).translate(0, 0.22, 0);
  const worms: any[] = [], reds = ['#ff2a1c', '#e01420', '#ff5238', '#c80e22'].map((c) => new THREE.Color(c));
  const addW = (p: THREE.Vector3, n: THREE.Vector3, s: number) => { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n.clone().add(V((r() - 0.5) * 0.6, 0.35, (r() - 0.5) * 0.6)).normalize()); worms.push({ p, q, s: s * (0.7 + r() * 0.6), c: reds[(r() * 4) | 0] }); };
  spine.slice(0, 21).forEach((p, i) => { const n = 13 - (i * 0.3 | 0); for (let k = 0; k < n; k++) { const a = (r() - 0.5) * 2.7, s = verts[i].s * 0.074; addW(V(p.x + (r() - 0.5) * 0.09, p.y + cos(a) * s, p.z + sin(a) * s), V(0, cos(a), sin(a)), 0.082); } });
  { const sm = skull.children[0] as THREE.Mesh, p = sm.geometry.attributes.position, n = sm.geometry.attributes.normal; skull.updateMatrixWorld(true); let k = 0, g2 = 0; while (k < 125 && g2++ < 4000) { const i = (r() * p.count) | 0; if (n.getY(i) < -0.1 || sin(p.getX(i) * 11) + sin(p.getZ(i) * 17 + 1) < 0.05) continue; addW(V(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(skull.matrix), V(n.getX(i), n.getY(i), n.getZ(i)), 0.075); k++; } }
  root.add(instances(plume, skin({ color: '#ffffff', emissive: '#a00c10', glow: 0.75, rim: '#ff8070', rimGain: 0.7, rough: 0.5 }), worms));
  root.add(instances(trunk, skin({ color: '#f2c4b0', rough: 0.5, emissive: '#5a2a20', glow: 0.3 }), worms.map((w) => ({ p: w.p, q: w.q, s: w.s }))));
  // Rubyspira snails: small pale spires on and around the bones.
  const sn = loft([[-0.5, 0.0, 0.0], [-0.46, 0.3, 0.3], [-0.2, 0.36, 0.36], [0.1, 0.24, 0.24], [0.4, 0.12, 0.12], [0.75, 0, 0]], 30, 14, (x) => 0.09 * sin(x * 30)), snails: any[] = [];
  for (let i = 0; i < 44; i++) { const p = spine[2 + ((r() * 18) | 0)], x = p.x + (r() - 0.5) * 0.26, s = r() > 0.5 ? 1 : -1, z = p.z + s * (0.09 + r() * 0.3); snails.push({ p: V(x, gy(x, z) + 0.014, z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * TAU, 0.3)), s: 0.034 + r() * 0.02 }); }
  root.add(instances(sn, skin({ color: '#d8cdb8', rough: 0.45, rim: '#fff', rimGain: 0.12 }), snails));
  const c = gy(0, 0);
  return { root, labelY: c + 0.86, focus: V(0.25, c + 0.2, 0), radius: 1.25, light: { at: V(0.5, c + 0.6, 0.6), color: '#ff8060', gain: 0.015 }, update() {} };
}

function angler(): Model {
  const root = new THREE.Group();
  const ub = skin({ color: '#0a090b', rim: '#5a86a8', rimGain: 0.6, rimPower: 2.1, rough: 0.6, mottle: 0.4, mottleScale: 16 });
  // Globular body with a huge, upturned mouth.
  root.add(new THREE.Mesh(loft([[-0.98, 0.05, 0.03], [-0.84, 0.12, 0.07], [-0.55, 0.34, 0.26], [-0.15, 0.55, 0.46], [0.2, 0.58, 0.5], [0.44, 0.45, 0.42, 0.06], [0.58, 0.27, 0.32, 0.14], [0.66, 0.08, 0.16, 0.2], [0.67, 0, 0, 0.2]], 60, 36, (x, a) => 0.022 * sin(a * 9 + x * 13) * sin(x * 21)), ub));
  const maw = new THREE.Mesh(new THREE.SphereGeometry(0.33, 24, 16), new THREE.MeshStandardMaterial({ color: '#1c0608', roughness: 0.9, emissive: '#1a0406' })); maw.position.set(0.44, -0.05, 0); maw.scale.set(0.82, 0.72, 1.06); root.add(maw);
  const jaw = new THREE.Group(); jaw.position.set(0.12, -0.2, 0); root.add(jaw);
  jaw.add(new THREE.Mesh(new Tube(40, 10, (t) => 0.055 + 0.03 * sin(t * PI), ub).update((t, o) => { const a = (t - 0.5) * PI; o.set(0.05 + cos(a) * 0.62, -0.04 + cos(a) * 0.06, sin(a) * 0.40); }).geo, ub));
  jaw.add(new THREE.Mesh(loft([[-0.1, 0.12, 0.3, -0.14], [0.2, 0.16, 0.36, -0.12], [0.48, 0.10, 0.26, -0.06], [0.64, 0.0, 0.05, -0.03]], 20, 20), ub));
  const tooth = new THREE.MeshPhysicalMaterial({ color: '#dff0f4', roughness: 0.12, transparent: true, opacity: 0.86, emissive: '#6fa0b8', emissiveIntensity: 0.4 }), cone = new THREE.ConeGeometry(1, 1, 7), lo: any[] = [], up: any[] = [], fl = new THREE.Quaternion().setFromEuler(new THREE.Euler(PI, 0, 0.12)), rr = rng(9);
  for (let i = 0; i < 19; i++) { const a = (i / 18 - 0.5) * PI * 0.92, L = 0.10 + rr() * 0.14; lo.push({ p: V(0.03 + cos(a) * 0.62, 0.04 + cos(a) * 0.05 + L * 0.42, sin(a) * 0.39), s: V(0.014, L, 0.014) }); const M = 0.08 + rr() * 0.12; if (i % 2 === 0 || i > 14) up.push({ p: V(0.32 + cos(a) * 0.31, 0.12 - M * 0.4, sin(a) * 0.33), q: fl, s: V(0.013, M, 0.013) }); }
  jaw.add(instances(cone, tooth, lo)); root.add(instances(cone, tooth, up));
  for (const s of [1, -1]) root.add(ball(0.042, new THREE.MeshPhysicalMaterial({ color: '#a8d0dc', emissive: '#4c8fa8', emissiveIntensity: 0.7, roughness: 0.06 }), 0.4, 0.34, s * 0.265, 16), ball(0.022, eyeBlack(), 0.425, 0.348, s * 0.29, 12));
  const fm = skin({ color: '#16161a', opacity: 0.6, rim: '#6a9cc0', rimGain: 0.8, side: DS, wave: [0.05, 2, 2.2, -0.4] });
  root.add(fin([[-0.92, 0.06], [-1.15, 0.28], [-1.42, 0.34], [-1.5, 0], [-1.42, -0.34], [-1.15, -0.28], [-0.92, -0.06]], fm), fin([[-0.5, 0.3], [-0.62, 0.56], [-0.86, 0.5], [-0.84, 0.14]], fm), fin([[-0.5, -0.3], [-0.62, -0.54], [-0.86, -0.46], [-0.84, -0.12]], fm));
  const pf: THREE.Mesh[] = []; for (const s of [1, -1]) { const f = fin([[0, 0.08], [-0.2, 0.18], [-0.34, 0.08], [-0.3, -0.12], [0, -0.08]], fm); f.position.set(-0.2, -0.05, s * 0.44); f.userData.s = s; pf.push(f); root.add(f); }
  // Illicium with a bacterial esca.
  const rod = new Tube(30, 6, (t) => 0.021 * (1 - 0.6 * t), ub), lure = new THREE.Group(); root.add(rod.mesh, lure);
  lure.add(ball(0.062, glowMat('#a8fff0', 3.6), 0, 0, 0, 16), ball(0.15, new THREE.MeshBasicMaterial({ color: '#3fe0d8', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0, 16));
  const wisps = [0, 1, 2].map(() => { const w = new Tube(8, 4, (t) => 0.008 * (1 - t), glowMat('#7ff0e8', 1.4)); root.add(w.mesh); return w; });
  const path = (u: number, t: number, o: THREE.Vector3) => o.set(0.28 + 0.9 * u * u * 0.95 + 0.05 * u * sin(t * 0.8), 0.5 + 0.62 * sin(u * 2.15) - 0.12 * u * u, 0.1 * u * sin(t * 0.62));
  const light = { at: V(1.1, 0.8, 0), color: '#7ffff0', gain: 0.075 };
  return { root, labelY: 1.22, focus: V(0.1, 0.15, 0), radius: 1.15, light,
    update(t) { rod.update((u, o) => path(u, t, o)); path(1, t, lure.position); light.at.copy(lure.position); lure.scale.setScalar(0.92 + 0.16 * sin(t * 1.9)); const L = lure.position; wisps.forEach((w, i) => w.update((u, o) => o.set(L.x + (i - 1) * 0.06 * u + 0.02 * sin(t + i), L.y - 0.04 - u * 0.17, L.z + 0.04 * sin(t * 1.3 + i * 2) * u))); jaw.rotation.z = -0.10 - 0.05 * sin(t * 0.6); pf.forEach((f) => (f.rotation.y = f.userData.s * (0.7 + 0.4 * sin(t * 2.6)))); } };
}

/** Stop 1 has no animal: a sediment-laden flow creeps down the real canyon axis. */
function sediment(axis: THREE.Vector3[]): Model {
  const root = new THREE.Group(), n = 7000, r = rng(4), seed = new Float32Array(n * 4), pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 4; i++) seed[i] = r();
  const g = new THREE.BufferGeometry(), pa = new THREE.BufferAttribute(pos, 3); g.setAttribute('position', pa); g.setAttribute('aS', new THREE.BufferAttribute(Float32Array.from({ length: n }, () => r()), 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 900 } },
    vertexShader: 'attribute float aS; varying float vA; varying float vS; uniform float uH; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; float d=-mv.z; vA=smoothstep(.6,2.5,d)*exp(-d*.07); vS=aS; gl_PointSize=min(uH*(.07+.20*aS*aS)/d,120.); }',
    fragmentShader: 'varying float vA; varying float vS; void main(){ float q=length(gl_PointCoord-.5); float a=smoothstep(.5,.0,q); a*=a*vA*.16; if(a<.003) discard; gl_FragColor=vec4(mix(vec3(.52,.50,.38),vec3(.82,.76,.56),vS),a); }' }));
  m.frustumCulled = false; m.renderOrder = 4; root.add(m);
  const curve = new THREE.CatmullRomCurve3(axis), N = 200, pts = curve.getSpacedPoints(N), a = V();
  return { root, labelY: 0.6, focus: V(), radius: 0.9,
    update(t) { for (let i = 0; i < n; i++) { const s = seed[i * 4], u = (s + t * 0.012 * (0.7 + 0.6 * seed[i * 4 + 1])) % 1, k = min(N - 1.001, u * N), j = k | 0; a.copy(pts[j]).lerp(pts[j + 1], k - j); const w = 0.55 + 0.5 * u;
      const q = seed[i * 4 + 2] - 0.5; pos[i * 3] = a.x + q * w * 1.7 + 0.12 * sin(t * 0.8 + i); pos[i * 3 + 1] = a.y + 0.06 + pow(seed[i * 4 + 3], 3) * 0.42 * (1 - q * q * 3) + 0.03 * sin(t + i * 1.7); pos[i * 3 + 2] = a.z + (seed[i * 4 + 1] - 0.5) * w * 1.7; } pa.needsUpdate = true; } };
}

export function build(id: CreatureId, ground: Ground, axis: THREE.Vector3[]): Model {
  switch (id) {
    case 'sediment': return sediment(axis);
    case 'larvacean': return larvacean();
    case 'barreleye': return barreleye();
    case 'vampire': return vampire();
    case 'comb': return comb();
    case 'clams': return clams(ground);
    case 'coral': return coral(ground);
    case 'siphonophore': return siphonophore();
    case 'octopus': return octopus(ground);
    case 'phantom': return phantom();
    case 'dragonfish': return dragonfish();
    case 'whalefall': return whalefall(ground);
    case 'angler': return angler();
  }
}
