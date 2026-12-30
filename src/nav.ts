import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Dem } from './data';

const UP = new THREE.Vector3(0, 1, 0), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** Ease-out for long dives: covers most of the distance early and settles gently. */
const plunge = (s: number) => 1 - (Math.exp(4 * (1 - s)) - 1) / (Math.exp(4) - 1);

// ---------------------------------------------------------------------------------------------------------------------
// Clickable stops over the profile and map canvases
// ---------------------------------------------------------------------------------------------------------------------

export interface StopName { stop: number; title: string }
interface Pt { x: number; y: number }
/**
 * Real buttons over the dots of a canvas inset, one per stop, with `data-stop-index`. Where dots crowd together each
 * button is cut to the area nearest its own dot, so no button covers another. Everywhere else the canvas takes the click.
 */
export class Hotspots {
  /** Stop under the pointer or keyboard focus, or 0. */
  hover = 0;
  /** Pointer position over the bare canvas, CSS pixels. */
  point: Pt | null = null;
  private buttons: HTMLButtonElement[]; private tip = document.createElement('div');
  constructor(canvas: HTMLCanvasElement, private names: StopName[], onStop: (i: number) => void, onPoint: (p: Pt) => void, private describe: (p: Pt) => string) {
    const root = document.createElement('div'); root.className = 'hots'; this.tip.className = 'tip'; this.tip.hidden = true;
    this.buttons = names.map(({ stop, title }) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.stopIndex = String(stop); b.setAttribute('aria-label', `Go to stop ${stop}: ${title}`);
      const on = () => { this.hover = stop; this.point = null; this.say(); }, off = () => { if (this.hover === stop) this.hover = 0; this.say(); };
      b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') on(); }); b.addEventListener('pointerleave', off);
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) on(); }); b.addEventListener('blur', off); b.addEventListener('click', () => onStop(stop));
      root.append(b); return b;
    });
    canvas.after(root, this.tip);
    const local = (e: MouseEvent): Pt => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; this.point = local(e); this.say(); });
    canvas.addEventListener('pointerleave', () => { this.point = null; this.say(); });
    canvas.addEventListener('click', (e) => onPoint(local(e)));
  }
  private say() { const s = this.names.find((n) => n.stop === this.hover), t = s ? `${s.stop}. ${s.title}` : this.point ? this.describe(this.point) : ''; this.tip.hidden = !t; this.tip.textContent = t; }
  /** Dot centres in CSS pixels, in stop order. */
  layout(dots: Pt[]) {
    const touch = matchMedia('(pointer:coarse)').matches, w = touch ? 28 : 18, h = touch ? 44 : 24;
    dots.forEach((d, i) => {
      let poly: Pt[] = [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
      dots.forEach((o, j) => { // keep the half nearer to this dot
        const nx = o.x - d.x, ny = o.y - d.y, lim = (nx * nx + ny * ny) / 2; if (i === j || !lim) return; const side = (p: Pt) => p.x * nx + p.y * ny - lim, out: Pt[] = [];
        poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], a = side(p), b = side(q); if (a <= 0) out.push(p); if (a * b < 0) { const t = a / (a - b); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); } }); poly = out;
      });
      const s = this.buttons[i].style; s.left = `${d.x - w / 2}px`; s.top = `${d.y - h / 2}px`; s.width = `${w}px`; s.height = `${h}px`; s.clipPath = `polygon(${poly.map((p) => `${(p.x + w / 2).toFixed(1)}px ${(p.y + h / 2).toFixed(1)}px`).join(',')})`;
    });
  }
  active(stop: number) { this.buttons.forEach((b) => { const on = +b.dataset.stopIndex! === stop; if (on !== b.hasAttribute('aria-current')) { if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); } }); }
}

// ---------------------------------------------------------------------------------------------------------------------
// Free Explore camera
// ---------------------------------------------------------------------------------------------------------------------

export interface NavEnv {
  /** Drawn seafloor or land height at a point, including the fine detail around the current stop. */
  ground(x: number, z: number): number;
  reduced(): boolean;
  /** True while the view is centred on the animals of the current stop. Zooming then closes in on them, not on the wall behind. */
  pinned(target: THREE.Vector3): boolean;
  changed(s: { cruising: boolean; level: 'rim' | 'floor' | null }): void;
}
interface Move { path: THREE.Vector3[]; q0: THREE.Quaternion; qm: THREE.Quaternion | null; q1: THREE.Quaternion; look: THREE.Vector3; d0: number; t: number; dur: number; then?: () => void }
interface Spot { pos: THREE.Vector3; look: THREE.Vector3 }

const KEYS: Record<string, [number, number, number]> = { KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1] };
/** First and last usable axis points (0.25 km apart). The very head is shallower than the camera's clearance. */
const HEAD = 3, MIN_DIST = 0.25, MAX_DIST = 135000;
/** Cruise speed of "Fly along canyon", axis points per second: about 1.6 km/s. */
const CRUISE = 6.4;

export class FreeNav {
  private on = false; private move: Move | null = null; private cruise: { f: number; v: number } | null = null; private level: 'rim' | 'floor' | null = null; private bend = 0;
  private held = new Set<string>(); private fast = false; private vel = new THREE.Vector3(); private heldFor = 0; private base = 1;
  private zoom = 0; private zoomAt = new THREE.Vector3(); private touches = new Set<number>(); private lastDist = 0;
  private lane: THREE.Vector3[] = []; private floor: number[] = []; private laneVe = 0;
  constructor(private cam: THREE.PerspectiveCamera, private el: HTMLElement, private controls: OrbitControls, private dem: Dem, private env: NavEnv) {
    controls.minDistance = MIN_DIST; controls.maxDistance = MAX_DIST; controls.maxPolarAngle = Math.PI * 0.97; controls.zoomSpeed = 1.1; controls.rotateSpeed = 0.85;
    // Capture, so a gesture stops any flight before OrbitControls reads the camera.
    el.addEventListener('pointerdown', (e) => { if (!this.on) return; this.touches.add(e.pointerId); this.stop(); this.anchor(); }, true);
    for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, (e) => this.touches.delete(e.pointerId));
    el.addEventListener('wheel', (e) => { if (this.on) this.wheel(e); }, { capture: true, passive: false });
    addEventListener('keydown', (e) => {
      if (!this.on) return; this.fast = e.shiftKey; if (!KEYS[e.code] || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      e.preventDefault(); if (!this.held.size) { this.stop(); this.heldFor = 0; const d = this.dist(), p = cam.position; this.base = Math.max(d * 0.9, this.pinned() ? 0.6 : Math.max(2, (p.y - env.ground(p.x, p.z)) * 0.5)); } this.held.add(e.code);
    });
    addEventListener('keyup', (e) => { this.held.delete(e.code); this.fast = e.shiftKey; }); addEventListener('blur', () => this.held.clear());
  }
  get flying() { return !!this.move; }
  get cruising() { return !!this.cruise; }
  private dist() { return this.cam.position.distanceTo(this.controls.target); }
  private pinned() { return this.dist() < 300 && this.env.pinned(this.controls.target); }
  private tell() { this.env.changed({ cruising: !!this.cruise, level: this.level }); }
  enable(on: boolean) { this.on = on; this.controls.enabled = on; this.stop(); this.held.clear(); this.vel.set(0, 0, 0); this.touches.clear(); this.calm(); this.lastDist = this.dist(); }
  /** Forget leftover drag inertia, so it cannot turn the camera after a flight. */
  private calm() { this.zoom = 0; const c = this.controls as unknown as { _sphericalDelta: THREE.Spherical; _panOffset: THREE.Vector3 }; c._sphericalDelta.set(0, 0, 0); c._panOffset.set(0, 0, 0); }
  /** Stop any flight where it is. The view does not change. */
  stop() { if (!this.move && !this.cruise && !this.level) return; this.move = this.cruise = this.level = null; this.tell(); }

  // ---- terrain ----
  /** Highest ground right around a point, so the camera also stays out of steep walls beside it. */
  private highest(x: number, z: number, r: number) { const g = this.env.ground; return Math.max(g(x, z), g(x + r, z), g(x - r, z), g(x, z + r), g(x, z - r)); }
  /** First point where a ray from the camera meets the terrain. */
  private hit(dir: THREE.Vector3, max: number): THREE.Vector3 | null {
    const o = this.cam.position, p = new THREE.Vector3(); let a = 0, t = 0;
    for (let i = 0; i < 220 && t < max; i++) {
      p.copy(o).addScaledVector(dir, t); const h = p.y - this.env.ground(p.x, p.z);
      if (h < 0) { for (let k = 0; k < 18; k++) { const m = (a + t) / 2; p.copy(o).addScaledVector(dir, m); if (p.y < this.env.ground(p.x, p.z)) t = m; else a = m; } return p.copy(o).addScaledVector(dir, a); }
      a = t; t += Math.max(0.05, h * 0.4, t * 0.004);
    }
    return null;
  }
  /** Put the orbit centre on the terrain in the middle of the view. The view direction stays the same. */
  private anchor() {
    const { target } = this.controls; if (this.pinned()) return; const h = this.hit(target.clone().sub(this.cam.position).normalize(), MAX_DIST); if (h && h.distanceTo(this.cam.position) > MIN_DIST * 2) target.copy(h);
  }
  /** Keep the camera above the seafloor and inside the mapped area. Returns how far it was lifted. */
  private clear(dt: number): number {
    const p = this.cam.position, { target } = this.controls, f = this.dem.far, d = this.dist(), c = clamp(0.3 + d * 0.01, 0.3, 30), y = p.y;
    const x = clamp(p.x, f.x0 + 20000, f.x1 - 20000), z = clamp(p.z, f.z0 + 20000, f.z1 - 20000); target.x += x - p.x; target.z += z - p.z; p.x = x; p.z = z;
    const want = this.highest(x, z, c) + c; if (p.y < want) p.y += (want - p.y) * (1 - Math.exp(-dt * 14)); // ease up to the full clearance
    p.y = Math.max(p.y, this.env.ground(x, z) + 0.3); // and never go below the hard limit
    return p.y - y;
  }

  // ---- places along the canyon ----
  /** Smoothed flying line above the canyon axis, for the current vertical scale. */
  private line() {
    if (this.laneVe === this.dem.ve) return this.lane; const { thalweg: tw, ve } = this.dem, n = tw.length; this.laneVe = ve;
    const mean = (i: number, r: number, get: (k: number) => number) => { r = Math.min(r, i, n - 1 - i); let s = 0; for (let k = i - r; k <= i + r; k++) s += get(k); return s / (2 * r + 1); };
    this.floor = tw.map((_, i) => mean(i, 6, (k) => tw[k].elev) * ve);
    const L = (this.lane = tw.map((_, i) => new THREE.Vector3(mean(i, 9, (k) => tw[k].x), Math.min(-20 * ve, this.floor[i] + 60 + 280 * smooth(i / 45)), mean(i, 9, (k) => tw[k].z))));
    for (let k = 0; k < 30; k++) for (let i = 0; i < n; i++) { const p = L[i]; if (k && i && i < n - 1) p.y = (L[i - 1].y + 2 * p.y + L[i + 1].y) / 4; let g = -1e9; for (const [a, b] of [[0, 0], [150, 0], [-150, 0], [0, 150], [0, -150]]) g = Math.max(g, this.dem.groundY(p.x + a, p.z + b)); p.y = Math.max(p.y, g + 20 + 70 * smooth(i / 45)); }
    return L;
  }
  private on_(f: number) { const L = this.line(), k = clamp(f, 0, L.length - 1.001), j = k | 0; return L[j].clone().lerp(L[j + 1], k - j); }
  private nearest(x: number, z: number) { let b = 1e18, k = 0; this.dem.thalweg.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) { b = d; k = i; } }); return { i: k, d: Math.sqrt(b) }; }
  /** View down-canyon from above the axis at point f. */
  private along(f: number): Spot {
    const n = this.dem.thalweg.length, k = clamp(f, HEAD, n - 2), pos = this.on_(k), e = Math.min(k, n - 12), dir = this.on_(e + 9).sub(this.on_(e)); dir.y = 0; dir.normalize();
    const fl = this.floor[Math.min(n - 1, Math.round(k + 6))]; return { pos, look: pos.clone().addScaledVector(dir, 1500).setY(Math.min(pos.y - 60, fl + (pos.y - fl) * 0.35)) };
  }
  /** Where the user is along the axis. From high up, the middle of the view counts, not the camera. */
  private here() { const p = this.cam.position.y > 2500 ? this.controls.target : this.cam.position; return this.nearest(p.x, p.z).i; }

  /** Jump to a distance along the canyon axis. */
  toKm(km: number) { this.go(this.along(km / 0.25)); }
  /** Where a jump to a map point lands: on the axis if the point is close to it, or on land or in shallows. */
  snap(x: number, z: number): [number, number] { const { i, d } = this.nearest(x, z), a = this.dem.thalweg[Math.max(HEAD, i)]; return d < 2500 || this.dem.baseElev(x, z) > -60 ? [a.x, a.z] : [x, z]; }
  to(x: number, z: number) {
    const { i } = this.nearest(x, z), [sx, sz] = this.snap(x, z), a = this.dem.thalweg[i]; if (sx !== x || sz !== z) { this.go(this.along(i)); return; }
    const pos = new THREE.Vector3(x, 0, z), g = this.highest(x, z, 200), dir = new THREE.Vector3(a.x - x, 0, a.z - z).normalize(); pos.y = Math.max(g + 40, Math.min(g + 300, -20)); // off the axis: look toward the main canyon
    const look = pos.clone().addScaledVector(dir, 1500); look.y = Math.min(pos.y - 120, this.dem.groundY(look.x, look.z) + 60); this.go({ pos, look });
  }
  /** Fly to the rim above this part of the canyon, or down to its floor. */
  rimFloor() {
    const to = this.level === 'rim' ? 'floor' : this.level === 'floor' ? 'rim' : null, L = this.line(), i = (this.bend = to ? this.bend : clamp(this.here(), HEAD, L.length - 12)) /* rim and floor stay a pair */, a = L[i], t = this.along(i).look.sub(a).setY(0).normalize(), side = new THREE.Vector3(-t.z, 0, t.x), fl = this.dem.groundY(a.x, a.z);
    let best = { v: -1, d: 0, s: 1, y: fl };
    for (const s of [-1, 1]) { // the rim is where the wall has made most of its climb
      const h: number[] = []; let top = fl; for (let d = 100; d <= 7000; d += 100) { const y = this.dem.groundY(a.x + side.x * s * d, a.z + side.z * s * d); h.push(y); top = Math.max(top, y); }
      const k = h.findIndex((y) => y >= fl + (top - fl) * 0.88), d = (k + 1) * 100, v = (top - fl) / (d + 1500); if (v > best.v) best = { v, d, s, y: h[k] };
    }
    const goal = to ?? (this.cam.position.y > fl + (best.y - fl) * 0.6 ? 'floor' : 'rim');
    if (goal === 'floor') { const pos = a.clone(); pos.y = this.highest(a.x, a.z, 60) + 45; this.go({ pos, look: pos.clone().addScaledVector(t, 900).setY(pos.y + 90) }); }
    else { const pos = a.clone().addScaledVector(side, best.s * (best.d + 200)); const g = this.highest(pos.x, pos.z, 200); pos.y = Math.max(g + 40, Math.min(g + 160, -15)); /* under the surface where there is room */ this.go({ pos, look: new THREE.Vector3(a.x + t.x * 1800, fl + (best.y - fl) * 0.25, a.z + t.z * 1800) }); }
    this.level = goal; this.tell();
  }
  /** Cruise down the canyon from here, or from the head if the camera is outside it. Press again to stop. */
  flyAlong() {
    if (this.cruise || this.move?.then) { this.stop(); return; }
    const n = this.dem.thalweg.length, high = this.cam.position.y > 2500, p = this.cam.position, q = this.nearest(p.x, p.z), from = high || q.d > 8000 || q.i > n - 40 ? HEAD : Math.max(HEAD, q.i);
    if (this.env.reduced()) { this.go(this.along(from === HEAD && q.i > HEAD ? HEAD : from + 32)); return; } // no long motion: step 8 km at a time
    this.go(this.along(from), () => { this.cruise = { f: from, v: 0 }; this.tell(); }); this.env.changed({ cruising: true, level: null });
  }

  // ---- flights ----
  go(to: Spot, then?: () => void, dur?: number) {
    this.stop(); this.calm(); const { cam, controls } = this, a = cam.position.clone(), b = to.pos;
    if (this.env.reduced()) { cam.position.copy(b); controls.target.copy(to.look); cam.lookAt(to.look); this.lastDist = this.dist(); return; }
    const N = 160, L = this.line(), ka = this.nearest(a.x, a.z), kb = this.nearest(b.x, b.z), axis = ka.d < 5000 && kb.d < 5000 && Math.abs(ka.i - kb.i) > 6 && a.y < 1500 && b.y < 1500, out: THREE.Vector3[] = [], far = a.distanceTo(b);
    const A = L[ka.i], B = L[kb.i], down = a.y > 4000 && b.y < 4000, up = b.y > 4000 && a.y < 4000;
    for (let i = 0; i <= N; i++) {
      const t = i / N, s = down ? plunge(t) : up ? 1 - plunge(1 - t) : t, p = new THREE.Vector3().lerpVectors(a, b, s);
      if (axis) { const c = this.on_(ka.i + (kb.i - ka.i) * s), u = (1 - s) ** 3, v = s ** 3; p.set(c.x + (a.x - A.x) * u + (b.x - B.x) * v, p.y, c.z + (a.z - A.z) * u + (b.z - B.z) * v); } out.push(p);
    }
    if (far > 1) for (let k = 0; k < 24; k++) for (let i = 1; i < N; i++) { // lift the path over the terrain, then smooth it
      const p = out[i], e = Math.min(i, N - i) / 20; if (k) p.y = (out[i - 1].y + 2 * p.y + out[i + 1].y) / 4; p.y = Math.max(p.y, this.env.ground(p.x, p.z) + 0.5 + Math.min(70, far * 0.05) * Math.min(1, e * e));
    }
    const face = (p: THREE.Vector3, q: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, q, UP)); let qm: THREE.Quaternion | null = null;
    if (axis && far > 4000) { const p = out[60], q = out[110]; qm = face(p, new THREE.Vector3(q.x, p.y + (q.y - p.y) * 0.8, q.z)); }
    this.move = { path: out, q0: cam.quaternion.clone(), qm, q1: face(b, to.look), look: to.look.clone(), d0: this.dist(), t: 0, dur: dur ?? clamp(2.4 + Math.sqrt(far) / 55, 2.4, 6.5), then };
  }
  private fly(m: Move, dt: number) {
    m.t = Math.min(1, m.t + dt / m.dur); const { cam, controls } = this, N = m.path.length - 1, e = ease(m.t), k = Math.min(N - 0.001, e * N), j = k | 0, q = m.q0.clone(); cam.position.lerpVectors(m.path[j], m.path[j + 1], k - j);
    cam.position.y = Math.max(cam.position.y, this.env.ground(cam.position.x, cam.position.z) + 0.3);
    if (m.qm) q.slerp(m.qm, smooth(e * 2)).slerp(m.q1, smooth((e - 0.55) / 0.45)); else q.slerp(m.q1, smooth(e * 1.3));
    const d1 = m.path[N].distanceTo(m.look); this.aim(new THREE.Vector3(0, 0, -1).applyQuaternion(q), m.d0 * (d1 / m.d0) ** smooth(e));
    if (m.t >= 1) { this.move = null; controls.target.copy(m.look); cam.lookAt(m.look); if (m.then) m.then(); else this.tell(); }
  }
  private aim(dir: THREE.Vector3, d: number) { this.controls.target.copy(this.cam.position).addScaledVector(dir, Math.max(MIN_DIST, d)); this.cam.lookAt(this.controls.target); }
  private cruiseStep(c: { f: number; v: number }, dt: number) {
    const n = this.dem.thalweg.length, left = n - 3 - c.f; c.v += (CRUISE * Math.min(1, 0.08 + left / 14) - c.v) * (1 - Math.exp(-dt * 1.2)); c.f += c.v * dt; const s = this.along(c.f);
    this.cam.position.copy(s.pos); this.clear(dt); const d = s.look.sub(this.cam.position), len = d.length(), now = this.controls.target.clone().sub(this.cam.position).normalize(); this.aim(now.lerp(d.normalize(), 1 - Math.exp(-dt * 1.8)).normalize(), len);
    if (left <= 0.3) this.stop();
  }

  // ---- hands-on control ----
  private wheel(e: WheelEvent) {
    e.preventDefault(); e.stopImmediatePropagation(); this.stop(); const dy = e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? 6 : 1); if (dy * this.zoom < 0) this.zoom = 0;
    if (dy < 0) this.anchor(); this.zoom = clamp(this.zoom + clamp(dy, -240, 240) * 0.0016, -1.6, 1.6); const { target } = this.controls; this.zoomAt.copy(target); if (dy > 0 || this.pinned()) return;
    // Zoom in on what is under the pointer.
    const r = this.el.getBoundingClientRect(), dir = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize(), h = this.hit(dir, this.dist() * 4);
    this.zoomAt.copy(h ?? dir.multiplyScalar(this.dist()).add(this.cam.position));
  }
  private dolly(dt: number) {
    if (Math.abs(this.zoom) < 1e-4) { this.zoom = 0; return; } const z = this.zoom * (1 - Math.exp(-dt * 9)), d = this.dist(), s = clamp(Math.exp(z), Math.min(1, MIN_DIST / d), Math.max(1, MAX_DIST / d)); this.zoom -= z;
    for (const p of [this.cam.position, this.controls.target]) p.sub(this.zoomAt).multiplyScalar(s).add(this.zoomAt);
  }
  /** WASD or arrows. Speed follows the size of the view and builds up while a key is held. */
  private walk(dt: number): boolean {
    const w = new THREE.Vector3(); this.held.forEach((k) => { const [x, f, u] = KEYS[k]; w.x += x; w.z += f; w.y += u; }); if (w.lengthSq()) w.normalize(); this.heldFor = this.held.size ? this.heldFor + dt : 0;
    const v = Math.min(this.base * Math.min(60, 1 + 1.4 * this.heldFor ** 2) * (this.fast ? 2.5 : 1), Math.max(3000, this.base)); this.vel.lerp(w.multiplyScalar(v), this.env.reduced() ? 1 : 1 - Math.exp(-dt * 6)); const speed = this.vel.length(); if (speed < this.base * 0.004) { this.vel.set(0, 0, 0); return false; }
    const { cam, controls } = this, dir = controls.target.clone().sub(cam.position), d = dir.length(), fw = dir.clone().setY(0); if (fw.lengthSq() < d * d * 1e-4) fw.setFromMatrixColumn(cam.matrixWorld, 1).setY(0); fw.normalize(); const step = new THREE.Vector3(-fw.z, 0, fw.x).multiplyScalar(this.vel.x).addScaledVector(fw, this.vel.z); step.y = this.vel.y; step.multiplyScalar(dt);
    cam.position.add(step); controls.target.add(step); if (speed * 0.35 > d) controls.target.copy(cam.position).addScaledVector(dir.normalize(), speed * 0.35); return true;
  }
  update(dt: number) {
    const { cam, controls } = this; if (this.move) this.fly(this.move, dt); else if (this.cruise) this.cruiseStep(this.cruise, dt);
    else {
      const walking = this.walk(dt), out = this.zoom > 0; this.dolly(dt); controls.dampingFactor = 1 - Math.exp(-dt * 5); controls.update();
      const d = this.dist(), low = 0.37 * smooth((d - 300) / 20000); // zooming out also climbs, from the gorge up to the coastal overview
      if ((out || (this.touches.size > 1 && d > this.lastDist)) && low) { const y = controls.target.y + d * Math.sin(low); if (cam.position.y < y) cam.position.y += (y - cam.position.y) * (1 - Math.exp(-dt * 4)); }
      const lift = this.clear(dt); if (walking) controls.target.y += lift;
      const t = controls.target; if (t.y < this.env.ground(t.x, t.z) - 0.02) this.anchor(); // the orbit centre stays on or above the seafloor, so zooming never stalls against it
      cam.lookAt(t); 
    }
    this.lastDist = this.dist();
  }
}
