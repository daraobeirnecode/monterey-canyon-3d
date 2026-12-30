import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowing, instances, loft, rng, skin, Tube, V } from './shapes';

/**
 * Small midwater animals that pass through the lamp beams between the featured ones: krill, lanternfish and tiny jellies.
 * Every position is a pure function of time, so when the clock stops (reduced motion) they stand still. Each animal lives in
 * a box that wraps around the camera and shrinks away before it reaches an edge, so nothing pops. Stylized, true metres.
 */
type Kind = 'krill' | 'fish' | 'jelly';
interface One { p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; f: number; ph: number; s: number }
interface Shoal { kind: Kind; box: number; near: [number, number]; list: One[]; meshes: THREE.InstancedMesh[]; share: (depth: number) => number }
const { sin, cos, PI, max, min, exp, log, sqrt, abs } = Math, TAU = PI * 2;
const smooth = (x: number, a: number, b: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Give a part one flat colour so it can be merged with the others. */
const paint = (g: THREE.BufferGeometry, hex: string) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const none = new THREE.MeshBasicMaterial(), bead = (r: number, x: number, y: number, z: number, seg = 6) => new THREE.SphereGeometry(r, seg, max(4, seg - 2)).translate(x, y, z);
const thread = (n: number, r: number, f: (t: number, o: THREE.Vector3) => void) => new Tube(n, 3, (t) => r * (1 - 0.7 * t), none).update(f).geo;
/** Flat fin: a fan of triangles from its first point. */
const blade = (pts: [number, number, number][]) => { const g = new THREE.BufferGeometry(), ix: number[] = []; g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); for (let i = 1; i < pts.length - 1; i++) ix.push(0, i, i + 1); g.setIndex(ix); g.computeVertexNormals(); return g; };
const dots = (list: [number, number, number][], r: number) => mergeGeometries(list.map((p) => { const g = bead(r, ...p); g.deleteAttribute('uv'); return g; }));

/** All models are 1 unit long and face +x. The jelly is 1 unit across with its bell up. */
function krill() {
  const G = [paint(loft([[-0.50, 0, 0, -0.10], [-0.44, 0.022, 0.024, -0.085], [-0.25, 0.042, 0.038, -0.035], [-0.05, 0.056, 0.048, 0], [0.12, 0.070, 0.056, 0.012], [0.30, 0.056, 0.046, 0.016], [0.40, 0.018, 0.018, 0.026], [0.44, 0, 0, 0.030]], 14, 8, (x) => (x < 0.02 ? 0.10 * sin(x * 62) : 0)), '#d98f78'),
    paint(blade([[-0.47, -0.09, 0], [-0.60, -0.10, 0.07], [-0.66, -0.13, 0.02], [-0.66, -0.13, -0.02], [-0.60, -0.10, -0.07]]), '#e2a58e')];
  for (const s of [1, -1]) {
    G.push(paint(bead(0.036, 0.385, 0.030, s * 0.048, 8), '#0a0707'), paint(thread(6, 0.007, (t, o) => o.set(0.38 + 0.42 * t, 0.03 + 0.10 * sin(t * 2.4), s * (0.02 + 0.13 * t))), '#d9947c'));
    for (let i = 0; i < 5; i++) G.push(paint(thread(4, 0.008, (t, o) => o.set(0.27 - i * 0.075 + 0.05 * sin(t * 3), -0.03 - 0.17 * t, s * (0.025 + 0.02 * t))), '#e0a18a')); for (let i = 0; i < 4; i++) G.push(paint(thread(3, 0.010, (t, o) => o.set(-0.06 - i * 0.09 - 0.05 * t, -0.045 - i * 0.012 - 0.09 * t, s * 0.02)), '#d9947c'));
  }
  return { body: mergeGeometries(G), glow: dots([[0.14, -0.060, 0], [0.02, -0.058, 0], [-0.10, -0.055, 0], [-0.21, -0.062, 0], [0.36, 0.0, 0.045], [0.36, 0.0, -0.045]], 0.015) };
}
function lanternfish() {
  const G = [paint(loft([[-0.40, 0.022, 0.012, 0.005], [-0.28, 0.034, 0.020, 0.005], [-0.08, 0.075, 0.040], [0.12, 0.104, 0.056], [0.28, 0.106, 0.062], [0.40, 0.080, 0.052, -0.005], [0.47, 0.040, 0.032, -0.012], [0.50, 0, 0, -0.015]], 18, 10), '#5f7380'),
    paint(blade([[-0.39, 0.005, 0], [-0.60, 0.115, 0], [-0.53, 0.03, 0], [-0.50, 0.004, 0], [-0.53, -0.025, 0], [-0.60, -0.105, 0]]), '#7a7468'), paint(blade([[0.14, 0.095, 0], [0.10, 0.215, 0], [-0.02, 0.155, 0], [-0.06, 0.080, 0]]), '#7a7468'), paint(blade([[0.0, -0.085, 0], [-0.05, -0.170, 0], [-0.20, -0.095, 0], [-0.24, -0.040, 0]]), '#7a7468')];
  const D: [number, number, number][] = [];
  for (const s of [1, -1]) {
    G.push(paint(bead(0.036, 0.375, 0.024, s * 0.032, 10), '#2e4650'), paint(bead(0.022, 0.380, 0.024, s * 0.052, 8), '#040506'), paint(blade([[0.20, -0.03, s * 0.055], [0.06, -0.07, s * 0.115], [0.04, -0.03, s * 0.10]]), '#7a7468'));
    for (let i = 0; i < 6; i++) D.push([0.32 - i * 0.095, -0.072 + 0.010 * i, s * (0.034 - 0.003 * i)]); D.push([0.10, -0.015, s * 0.054], [0.26, -0.020, s * 0.060]);
  }
  return { body: mergeGeometries(G), glow: dots(D, 0.010) };
}
function jelly() {
  const bell = loft([[-0.02, 0.44, 0.44], [0.03, 0.50, 0.50], [0.16, 0.47, 0.47], [0.33, 0.33, 0.33], [0.42, 0.14, 0.14], [0.44, 0, 0]], 14, 18).rotateZ(PI / 2), G = [paint(bead(0.11, 0, 0.22, 0, 8).scale(1, 1.5, 1), '#a8452c')];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; G.push(paint(thread(6, 0.018, (t, o) => o.set(cos(a) * 0.46 * sin(t * PI / 2), 0.36 - 0.33 * t * t, sin(a) * 0.46 * sin(t * PI / 2))), '#cf8a6a')); }
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.2; G.push(paint(thread(8, 0.012, (t, o) => o.set(cos(a) * (0.46 + 0.10 * sin(t * 3 + i)), -0.95 * t * (0.75 + 0.25 * sin(i * 2.1)), sin(a) * (0.46 + 0.10 * sin(t * 3 + i * 2)))), '#c9b8ae')); }
  return { bell, body: mergeGeometries(G), glow: dots(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU + 0.2; return [cos(a) * 0.47, -0.01, sin(a) * 0.47]; }), 0.022) };
}

export class AmbientLife {
  readonly group = new THREE.Group();
  /** True while any of them shows its own light. */
  glows = false;
  private shoals: Shoal[] = [];
  constructor(light: boolean) {
    const r = rng(77), k = krill(), f = lanternfish(), j = jelly(), DS = THREE.DoubleSide;
    const lamp = (gain: number, o: Parameters<typeof skin>[0] | object = {}) => skin({ color: '#000000', emissive: '#69b4ff', glow: gain, ...o });
    const add = (kind: Kind, n: number, box: number, near: [number, number], make: (i: number) => One, parts: [THREE.BufferGeometry, THREE.Material, boolean?][], share: Shoal['share']) => {
      const list = Array.from({ length: n }, (_, i) => make(i)), meshes = parts.map(([g, m, glow]) => { const q = instances(g, m, list.map((e) => ({ p: e.p, s: 0 }))); if (m.transparent) q.renderOrder = 9.9; q.userData.noShadow = true; if (glow) glowing(q); this.group.add(q); return q; });
      for (const q of meshes) q.instanceMatrix = meshes[0].instanceMatrix; // one set of poses drives every part
      this.shoals.push({ kind, box, near, list, meshes, share });
    };
    const spot = (box: number) => V(r() * box, r() * box, r() * box), gauss = () => (r() + r() + r() - 1.5) / 1.5;
    // Krill: two loose swarms and some stragglers, drifting with the current.
    const swarm = [spot(4), spot(4)];
    add('krill', light ? 30 : 72, 4, [0.45, 0.85], (i) => ({ p: i % 4 === 3 ? spot(4) : swarm[i % 2].clone().add(V(gauss() * 0.9, gauss() * 0.5, gauss() * 0.9)), v: V(0.050 + 0.012 * r(), -0.004, i % 2 ? 0.018 : -0.012), w: V(0.05 + 0.05 * r(), 0.05 + 0.05 * r(), 0.05 + 0.05 * r()), f: 0.5 + 0.6 * r(), ph: r() * TAU, s: 0.018 + 0.010 * r() }),
      [[k.body, skin({ color: '#ffffff', vertexColors: true, rough: 0.4, spec: 0.5, through: 0.40, side: DS })], [k.glow, lamp(1.6), true]], (d) => smooth(d, 40, 90) * (1 - 0.65 * smooth(d, 900, 1800)));
    // Lanternfish: two small schools that hold their spacing, and a few loners going the other way.
    const wave: [number, number, number, number] = [0.13, 5.5, 7.5, 0.16], school = [spot(9), spot(9)];
    add('fish', light ? 12 : 26, 9, [0.75, 1.4], (i) => { const lone = i % 6 === 5, a = i % 2; return { p: lone ? spot(9) : school[a].clone().add(V(gauss() * 1.2, gauss() * 0.45, gauss() * 0.8)), v: lone ? V(-0.10, 0.004, 0.05) : a ? V(0.13, 0, -0.045) : V(-0.09, 0, -0.10), w: V(0.10 * r(), 0.05 + 0.04 * r(), 0.10 * r()), f: 0.35 + 0.25 * r(), ph: r() * TAU, s: 0.055 + 0.035 * r() }; },
      [[f.body, skin({ color: '#ffffff', vertexColors: true, rough: 0.28, spec: 1, coat: 0.3, through: 0.10, side: DS, wave })], [f.glow, lamp(1.5, { wave }), true]], (d) => smooth(d, 140, 260) * (1 - 0.6 * smooth(d, 1200, 2200)));
    // Tiny jellies: they pulse upward a little and sink back.
    add('jelly', light ? 8 : 18, 5, [0.55, 1.0], () => ({ p: spot(5), v: V(0.018, 0.002 * r(), 0.006), w: V(0.04, 0.10, 0.04), f: 0.25 + 0.15 * r(), ph: r() * TAU, s: 0.013 + 0.015 * r() }),
      [[j.body, skin({ color: '#ffffff', vertexColors: true, opacity: 0.38, edge: 0.10, through: 0.25, rough: 0.4, side: DS })], [j.bell, skin({ color: '#a9c6d2', opacity: 0.05, edge: 0.50, edgePower: 2, side: DS, rough: 0.1, spec: 1, through: 0.6 })], [j.glow, lamp(0.8), true]], (d) => smooth(d, 60, 160));
    this.group.visible = false;
  }

  /**
   * cam: camera position. dir: unit vector from the camera to the subject, focus metres away; the view between them is kept open.
   * depth: true metres. fade: 0 hides everything (in air, or flying fast). ground: seafloor height at x, z.
   */
  update(t: number, cam: THREE.Vector3, dir: THREE.Vector3, focus: number, depth: number, fade: number, ground: (x: number, z: number) => number) {
    this.group.visible = fade > 0.01; this.glows = this.group.visible && depth > 150; if (!this.group.visible) return;
    this.group.position.copy(cam); // instance offsets stay small, so 32-bit floats never jitter far from the map origin
    const wrap = (x: number, b: number) => ((x % b) + b) % b - b / 2;
    for (const h of this.shoals) {
      const half = h.box / 2, alive = h.share(depth) * h.list.length; for (const m of h.meshes) m.visible = alive > 0 && (m.layers.mask === 1 || this.glows);
      if (alive > 0) h.list.forEach((e, i) => {
        const a = t * e.f + e.ph; q.set(sin(a), sin(a * 1.31 + 1), sin(a * 0.83 + 2)).multiply(e.w);
        q.set(wrap(e.p.x + e.v.x * t + q.x - cam.x, h.box), wrap(e.p.y + e.v.y * t + q.y - cam.y, h.box), wrap(e.p.z + e.v.z * t + q.z - cam.z, h.box));
        let k = (1 - smooth(max(abs(q.x), abs(q.y), abs(q.z)) / half, 0.76, 0.98)) * smooth(alive - i, 0, 1) * fade;
        // Part around the line of sight, so nothing crosses in front of the featured animal.
        const along = q.dot(dir), open = 0.05 + 0.17 * along; if (along > 0) { const free = open * (1 - smooth(along, focus, focus * 1.35)), px = q.x - dir.x * along, py = q.y - dir.y * along, pz = q.z - dir.z * along, rr = sqrt(px * px + py * py + pz * pz) + 1e-4, g = sqrt(rr * rr + free * free) / rr - 1; q.x += px * g; q.y += py * g; q.z += pz * g; }
        k *= smooth(q.length(), h.near[0], h.near[1]);
        if (k > 0.002) { // rise over the seafloor; anything deep inside a wall fades out
          const pen = ground(cam.x + q.x, cam.z + q.z) + 0.12 - (cam.y + q.y), s = 0.10; q.y += pen > 2 ? pen : s * log(1 + exp(pen / s)); k *= 1 - smooth(pen, 0.25, 0.9);
        }
        // Heading follows the actual path: steady swim plus the slope of the wander.
        X.set(e.v.x + e.w.x * e.f * cos(a), 0.6 * (e.v.y + e.w.y * e.f * 1.31 * cos(a * 1.31 + 1)), e.v.z + e.w.z * e.f * 0.83 * cos(a * 0.83 + 2)).normalize();
        if (h.kind === 'jelly') { const b = t * (1.6 + e.f) + e.ph * 3, p = sin(b + 0.5 * sin(b)); Q.setFromEuler(E.set(0.25 * sin(a), e.ph, 0.25 * cos(a * 0.8))); S.set(1 - 0.13 * p, 1 + 0.16 * p, 1 - 0.13 * p).multiplyScalar(e.s * k); q.y += 0.12 * e.s * sin(b - 0.9); }
        else { if (h.kind === 'krill') X.y += 0.22; X.normalize(); Z.crossVectors(X, UP).normalize(); Y.crossVectors(Z, X); Q.setFromRotationMatrix(M.makeBasis(X, Y, Z)); S.setScalar(e.s * k); }
        h.meshes[0].setMatrixAt(i, M.compose(q, Q, S));
      });
      h.meshes[0].instanceMatrix.needsUpdate = true;
    }
  }
}
const q = V(), X = V(), Y = V(), Z = V(), S = V(), UP = V(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
