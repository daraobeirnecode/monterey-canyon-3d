import '@fontsource/spectral/latin-500.css';
import '@fontsource/spectral/latin-400-italic.css';
import '@fontsource/spectral/latin-500-italic.css';
import '@fontsource/barlow-semi-condensed/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Dem } from './data';
import { heightTexture, makeSea, makeSky, makeSnow, U, updateAtmosphere } from './environment';
import { Terrain } from './terrain';
import { build, type Model } from './creatures';
import { STOPS } from './stops';
import { swim } from './shapes';
import { UI } from './ui';
import { Minimap } from './minimap';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const smooth = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };

interface Pose { pos: THREE.Vector3; look: THREE.Vector3 }
const fovFor = (stop0: number) => { const tall = innerHeight > innerWidth; return THREE.MathUtils.lerp(tall ? 58 : 48, tall ? 40 : 30, stop0); };
interface Placed { model: Model; id: string; name: string; group: THREE.Group }

async function start() {
  const reducedQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedQ.matches;
  const isPhone = () => innerWidth <= 640;
  const light = isPhone() || (matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600);

  const dem = await Dem.load(light);
  const YS = dem.yScale;
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.03, 3000);

  // ---- world ----
  const tex = heightTexture(dem);
  const terrain = new Terrain(dem, tex);
  const sea = makeSea(dem, tex), snow = makeSnow(light ? 900 : 2200, 1);
  scene.add(makeSky(), terrain.group, sea, snow.mesh);
  const lights = {
    hemi: new THREE.HemisphereLight(), sun: new THREE.DirectionalLight(),
    lamp: new THREE.SpotLight('#ffe9cc', 0, 0, 0.62, 0.7, 1), fill: new THREE.PointLight('#a8d4ff', 0, 0, 1),
  };
  lights.sun.position.set(-0.3, 1, 0.25); scene.add(lights.hemi, lights.sun, lights.lamp, lights.lamp.target, lights.fill);

  // ---- post ----
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: light ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.55, 0.86); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- stop poses and creatures ----
  const pace = { dwell: 15, dive: 6.5, hop: 4.6, pan: 60 };
  let panT = 0;
  let phone = isPhone();
  const poses: Pose[] = [], placed = new Map<number, Placed[]>(), frames: { F: THREE.Vector3; R: THREE.Vector3; W: THREE.Vector3 }[] = [];
  const ll = (la: number, lo: number, y = 0) => { const [x, z] = dem.toXZ(la, lo); return V(x, y, z); };
  /** Stop 0 pans slowly from Santa Cruz, past Moss Landing, to the Monterey Peninsula. */
  function panLook(from: THREE.Vector3, out: THREE.Vector3) {
    const deg = reduced ? 136 : 80 - 60 * Math.cos((panT / pace.pan) * Math.PI * 2), a = (deg * Math.PI) / 180;
    return out.set(from.x + Math.sin(a) * 200, from.y - 7, from.z - Math.cos(a) * 200);
  }
  function computePoses() {
    poses.length = 0; frames.length = 0;
    STOPS.forEach((s, i) => {
      if (i === 0) {
        const pos = ll(36.785, -122.06, 420 * YS), look = panLook(pos, V());
        poses.push({ pos, look }); frames.push({ F: look, R: V(1), W: V(0, 0, -1) }); return;
      }
      const site = dem.meta.stops[i - 1], k = i - 1, [x, z] = dem.toXZ(site.subject.lat, site.subject.lon);
      const F = V(x, s.view.h !== undefined ? dem.groundY(x, z, k) + s.view.h : -s.depth * YS, z);
      let d: THREE.Vector3;
      if (site.wallSide) { const [ax, az] = dem.toXZ(site.axis.lat, site.axis.lon); d = V(ax - x, 0, az - z).normalize(); }
      else d = V(-site.axisDirEN[0], 0, site.axisDirEN[1]);
      d.applyAxisAngle(V(0, 1, 0), (s.view.az * Math.PI) / 180);
      const dist = phone ? s.view.phoneDist ?? s.view.dist * 1.22 : s.view.dist;
      const pos = F.clone().addScaledVector(d, dist); pos.y += s.view.lift * (dist / s.view.dist);
      pos.y = Math.max(pos.y, dem.groundY(pos.x, pos.z, k) + 0.28);
      const W = V(F.x - pos.x, 0, F.z - pos.z).normalize(), R = V(-W.z, 0, W.x);
      poses.push({ pos, look: F }); frames.push({ F, R, W });
    });
  }
  function creaturesOf(i: number): Placed[] {
    let list = placed.get(i); if (list) return list;
    list = STOPS[i].place.map((p) => {
      const { F, R, W } = frames[i], k = i - 1, at = (phone && p.atPhone) || p.at, g = new THREE.Group(), y = (p.yaw * Math.PI) / 180;
      g.position.copy(F).addScaledVector(R, at[0]).addScaledVector(W, at[2]); g.position.y += at[1];
      const face = R.clone().multiplyScalar(Math.cos(y)).addScaledVector(W, -Math.sin(y)); let th = Math.atan2(-face.z, face.x);
      if (p.id === 'sediment') th = 0;
      const gy = dem.groundY(g.position.x, g.position.z, k); if (p.ground !== undefined) g.position.y = gy + p.ground;
      g.rotation.y = th; g.scale.setScalar(p.scale);
      const c = Math.cos(th), s = Math.sin(th), o = g.position.clone();
      const ground = (lx: number, lz: number) => (dem.groundY(o.x + (lx * c + lz * s) * p.scale, o.z + (-lx * s + lz * c) * p.scale, k) - o.y) / p.scale;
      const t0 = dem.meta.stops[Math.max(0, k)].thalwegIndex;
      const axis = dem.thalweg.slice(Math.max(0, t0 - 7), t0 + 34).map((q) => V(q.x, dem.groundY(q.x, q.z, k), q.z).sub(o));
      const model = build(p.id, ground, axis); g.add(model.root); model.update(0);
      if (p.id === 'sediment') g.traverse((m) => (m.renderOrder = 4));
      scene.add(g); g.visible = false;
      return { model, id: p.id, group: g, name: STOPS[i].creatures.find((q) => q.id === p.id)?.name ?? '' };
    });
    placed.set(i, list); return list;
  }
  computePoses();

  // ---- labels ----
  const labelRoot = document.querySelector('#labels')!;
  interface Label { el: HTMLElement; at: () => THREE.Vector3; stop: number }
  let labels: Label[] = [];
  const addLabel = (text: string, cls: string, stop: number, at: () => THREE.Vector3) => { const el = document.createElement('div'); el.className = `lb ${cls}`; el.innerHTML = `<span>${text}</span>`; labelRoot.append(el); labels.push({ el, at, stop }); };
  const places: [string, string, number, number, number][] = [['Santa Cruz', '', 36.965, -122.02, 40], ['Moss Landing', '', 36.804, -121.785, 40], ['Monterey', '', 36.598, -121.89, 60], ['Monterey Canyon', 'sea', 36.79, -121.885, 0]];
  for (const [n, c, la, lo, h] of places) { const p = ll(la, lo, h * YS); addLabel(n, c, 0, () => p); }
  const tmp = V();
  function ensureCreatureLabels(i: number) {
    if (labels.some((l) => l.stop === i)) return;
    for (const p of creaturesOf(i)) if (p.name) addLabel(p.name, 'life', i, () => tmp.set(p.model.focus.x, p.model.labelY, p.model.focus.z).multiplyScalar(p.group.scale.x).applyAxisAngle(V(0, 1, 0), p.group.rotation.y).add(p.group.position));
  }

  // ---- state ----
  let stop = 0, playing = false, exploring = false, drainOn = false, drain = 0, dwell = 0, time = 0, manual = false;
  interface Flight { path: THREE.Vector3[]; q0: THREE.Quaternion; qm: THREE.Quaternion | null; q1: THREE.Quaternion; t: number; dur: number; from: number; to: number; dive: boolean; end: () => void }
  let flight: Flight | null = null;
  const look = V();
  const shift = { x: 0, y: 0 };
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false; controls.enableDamping = !reduced; controls.dampingFactor = 0.07; controls.minDistance = 0.5; controls.maxDistance = 900; controls.zoomSpeed = 0.9; controls.maxPolarAngle = Math.PI * 0.97;

  const act = {
    go: (i: number) => goTo(i), next: () => { if (!exploring && stop < 9) goTo(stop + 1); }, prev: () => { if (!exploring && stop > 0) goTo(stop - 1); },
    play: () => { if (exploring) return; if (!playing && stop === 9 && !flight) goTo(0); setPlaying(!playing); },
    explore: (on: boolean) => { if (on !== exploring) setExplore(on); },
    drain: () => setDrain(!drainOn),
  };
  const ui = new UI(dem.meta, act);
  const mini = new Minimap(document.querySelector('#mini')!, dem, (i) => { if (exploring) setExplore(false, i); else goTo(i); });

  function setPlaying(p: boolean) { playing = p; dwell = 0; ui.playing(p); ui.progress(0); }
  function setUrl() {
    const u = new URL(location.href); u.searchParams.set('tour', '1'); u.searchParams.set('stop', String(stop));
    if (u.href !== location.href) history.replaceState(null, '', u);
  }
  const qLook = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, V(0, 1, 0)));

  function flyPath(a: THREE.Vector3, b: THREE.Vector3, from: number, to: number): THREE.Vector3[] {
    const N = 96, out: THREE.Vector3[] = [], tw = dem.thalweg;
    const useAxis = from > 0 && to > 0 && Math.abs(from - to) <= 3;
    const ia = useAxis ? dem.meta.stops[from - 1].thalwegIndex : 0, ib = useAxis ? dem.meta.stops[to - 1].thalwegIndex : 0;
    const T = (f: number) => { const k = Math.min(tw.length - 1.001, Math.max(0, f)), j = k | 0; return [tw[j].x + (tw[j + 1].x - tw[j].x) * (k - j), tw[j].z + (tw[j + 1].z - tw[j].z) * (k - j)]; };
    const [ax, az] = T(ia), [bx, bz] = T(ib);
    for (let i = 0; i <= N; i++) {
      const s = i / N, p = V();
      if (useAxis) { const [x, z] = T(ia + (ib - ia) * s); p.set(x + (a.x - ax) * (1 - s) + (b.x - bx) * s, 0, z + (a.z - az) * (1 - s) + (b.z - bz) * s); }
      else p.lerpVectors(a, b, s);
      // Leaving the surface: hold altitude, then plunge.
      const v = from === 0 ? Math.pow(s, 2.1) : to === 0 ? 1 - Math.pow(1 - s, 2.1) : s;
      p.y = a.y + (b.y - a.y) * v; out.push(p);
    }
    const gnd = (p: THREE.Vector3) => Math.max(dem.groundY(p.x, p.z), from > 0 ? dem.groundY(p.x, p.z, from - 1) : -1e9, to > 0 ? dem.groundY(p.x, p.z, to - 1) : -1e9);
    for (let k = 0; k < 26; k++) for (let i = 1; i < N; i++) {
      const c = 1.3 * Math.min(1, Math.min(i, N - i) / 14), p = out[i];
      if (k) p.y = (out[i - 1].y + 2 * p.y + out[i + 1].y) / 4;
      p.y = Math.max(p.y, gnd(p) + 0.15 + c);
    }
    return out;
  }

  function goTo(i: number, instant = false) {
    i = Math.min(9, Math.max(0, Math.round(i)));
    if (i === stop && !instant && !flight && camera.position.distanceTo(poses[i].pos) < 0.01) return;
    const from = stop; stop = i; if (i === 0) { panT = 0; panLook(poses[0].pos, poses[0].look); } dwell = 0; ui.progress(0); ui.showStop(i); setUrl(); ensureCreatureLabels(i);
    const target = poses[i];
    if (instant || reduced) {
      flight = null; camera.position.copy(target.pos); look.copy(target.look); camera.lookAt(look); terrain.setTile(i - 1, 1);
      showCreatures(i, -1); return;
    }
    creaturesOf(i); showCreatures(i, from);
    const path = flyPath(camera.position.clone(), target.pos, from, i), q1 = qLook(target.pos, target.look), dive = from === 0 && i === 1;
    let qm: THREE.Quaternion | null = null;
    if (i > from) { const p = path[42], n = path[78]; qm = qLook(p, V(n.x, p.y + (n.y - p.y) * 0.8, n.z)); }
    const far = Math.min(1.7, 1 + Math.max(0, Math.abs(i - from) - 1) * 0.14);
    flight = { path, q0: camera.quaternion.clone(), qm, q1, t: 0, dur: from === 0 || i === 0 ? pace.dive : pace.hop * far, from, to: i, dive, end: () => { look.copy(target.look); camera.position.copy(target.pos); camera.lookAt(look); } };
  }
  function showCreatures(a: number, b: number) { placed.forEach((l, k) => l.forEach((p) => (p.group.visible = k === a || k === b))); }

  function setExplore(on: boolean, to = stop) {
    exploring = on; setPlaying(false); ui.explore(on); ui.drained(false); resizeShift();
    if (on) {
      if (flight) { flight.end(); flight = null; terrain.setTile(stop - 1, 1); }
      controls.target.copy(look); controls.enabled = true; controls.update();
    } else {
      controls.enabled = false; if (drainOn) { drainOn = false; drain = reduced ? 0 : drain; }
      goTo(to, reduced); if (to === 0 || stop === 0) terrain.setTile(-1, 0);
    }
  }
  let drainFrom: Pose | null = null, drainTo: Pose | null = null, drainT = 1;
  function setDrain(on: boolean) {
    if (!exploring) return;
    drainOn = on; ui.drained(on); drainT = reduced ? 1 : 0; drainFrom = { pos: camera.position.clone(), look: controls.target.clone() };
    drainTo = on ? (phone ? { pos: V(-330, 620, 560), look: V(-40, -30, 30) } : { pos: V(-250, 330, 470), look: V(0, -40, 40) }) : { pos: poses[stop].pos.clone(), look: poses[stop].look.clone() };
    if (reduced) { drain = on ? 1 : 0; camera.position.copy(drainTo.pos); controls.target.copy(drainTo.look); drainTo = null; }
  }

  // ---- layout ----
  let sx = 0, sy = 0;
  function resizeShift() {
    const w = innerWidth, h = innerHeight; sx = sy = 0;
    if (!exploring) {
      if (w <= 640) { const c = document.querySelector('#card')!.getBoundingClientRect(); sy = Math.min(0.24, (document.querySelector('#card.open') ? 0.37 : clamp01((h - c.top) / h)) / 2); sy -= 0.055; }
      else sx = Math.min(0.2, (22 + (h <= 560 ? 320 : 376) - 96) / w / 2);
    }
  }
  let ratio = Math.min(devicePixelRatio, light ? 1.75 : 2);
  function resize() {
    const w = innerWidth, h = innerHeight;
    if (isPhone() !== phone) {
      phone = isPhone(); placed.forEach((l) => l.forEach((p) => scene.remove(p.group))); placed.clear();
      labels.filter((l) => l.stop > 0).forEach((l) => l.el.remove()); labels = labels.filter((l) => l.stop === 0); computePoses(); ensureCreatureLabels(stop); showCreatures(stop, -1);
      if (!exploring) goTo(stop, true);
    }
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h);
    camera.aspect = w / h; snow.uPx.value = ratio * h / 900; resizeShift(); shift.x = sx; shift.y = sy; applyShift();
  }
  function applyShift() { const w = innerWidth, h = innerHeight; camera.setViewOffset(w, h, -shift.x * w, shift.y * h, w, h); }
  addEventListener('resize', resize);
  reducedQ.addEventListener('change', () => { reduced = reducedQ.matches; controls.enableDamping = !reduced; });
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  // ---- frame ----
  const ft: number[] = []; let last = performance.now(), slow = 0, miniT = 0, frame = 0;
  const p3 = V(), fw = V();
  const project = (p: THREE.Vector3) => { p3.copy(p).project(camera); return { x: (p3.x * 0.5 + 0.5) * innerWidth, y: (-p3.y * 0.5 + 0.5) * innerHeight, z: p3.z }; };

  function step(dt: number) {
    if (!reduced) time += dt;
    U.uTime.value = time; swim.value = time;
    if (flight) {
      const f = flight; f.t = Math.min(1, f.t + dt / f.dur); const e = ease(f.t), k = Math.min(94.999, e * 96), j = Math.min(95, k | 0);
      camera.position.lerpVectors(f.path[j], f.path[j + 1], e * 96 - j);
      const s = smooth(e), qa = f.q0.clone();
      if (f.qm) { qa.slerp(f.qm, s); const qb = f.qm.clone().slerp(f.q1, s); qa.slerp(qb, s); } else qa.slerp(f.q1, s);
      camera.quaternion.copy(qa);
      // Morph the detailed tile out at departure and in on approach.
      if (e < 0.4 && f.from > 0) terrain.setTile(f.from - 1, 1 - smooth(e / 0.38));
      else if (f.to > 0) terrain.setTile(f.to - 1, smooth((e - 0.42) / 0.4)); else terrain.setTile(-1, 0);
      if (f.t >= 1) { f.end(); terrain.setTile(f.to - 1, 1); showCreatures(f.to, -1); flight = null; }
    } else if (exploring) {
      if (drainTo && drainFrom) { drainT = Math.min(1, drainT + dt / 3.2); const s = ease(drainT); camera.position.lerpVectors(drainFrom.pos, drainTo.pos, s); controls.target.lerpVectors(drainFrom.look, drainTo.look, s); if (drainT >= 1) drainTo = null; }
      controls.update();
      const g = dem.groundY(camera.position.x, camera.position.z, terrain.active) + 0.3; if (camera.position.y < g) camera.position.y = g;
      camera.position.x = Math.min(dem.x1 + 300, Math.max(dem.x0 - 300, camera.position.x)); camera.position.z = Math.min(dem.z1 + 400, Math.max(dem.z0 - 300, camera.position.z));
    } else {
      // A barely perceptible hover, like an ROV holding station.
      const p = poses[stop]; camera.position.copy(p.pos); const a = stop ? 0.022 : 0.25;
      if (!reduced) { camera.position.x += Math.sin(time * 0.31) * a; camera.position.y += Math.sin(time * 0.43) * a * 0.6; camera.position.z += Math.cos(time * 0.27) * a - a; }
      if (!stop) { if (!reduced) panT += dt; panLook(p.pos, p.look); look.copy(p.look); }
      camera.lookAt(p.look);
      if (playing) { dwell += dt; ui.progress(clamp01(dwell / pace.dwell)); if (dwell >= pace.dwell) { if (stop < 9) goTo(stop + 1); else setPlaying(false); } }
    }
    drain += ((drainOn ? 1 : 0) - drain) * (reduced ? 1 : Math.min(1, dt * 2.6)); if (Math.abs(drain - +drainOn) < 0.003) drain = +drainOn;
    const kS = reduced ? 1 : Math.min(1, dt * 5); if (Math.abs(shift.x - sx) + Math.abs(shift.y - sy) > 1e-5) { shift.x += (sx - shift.x) * kS; shift.y += (sy - shift.y) * kS; }
    const above = camera.position.y > 0;
    camera.fov = fovFor(exploring ? 0 : smooth((camera.position.y - 1) / 8)); camera.near = above || drain > 0.5 ? 0.6 : 0.03; camera.far = above || drain > 0.5 ? 3500 : 700; applyShift(); camera.updateMatrixWorld();

    const depth = -camera.position.y / YS;
    updateAtmosphere(depth, drain, lights);
    sea.visible = drain < 0.4; U.uAxis.value = exploring ? 0.75 : 0.5;
    bloom.strength = drain > 0.5 ? 0.15 : above ? 0.10 : 0.42; bloom.threshold = above ? 1.0 : 0.82;
    camera.getWorldDirection(fw); const side = p3.setFromMatrixColumn(camera.matrixWorld, 0);
    U.uLampPos.value.copy(camera.position).addScaledVector(fw, -0.1); U.uLampSide.value.copy(side);
    const near = !exploring ? look : controls.target; const aim = flight ? fw : V().subVectors(near, camera.position).normalize(); U.uLampDir.value.copy(aim);
    lights.lamp.position.copy(camera.position).addScaledVector(side, -0.55); lights.lamp.position.y += 0.35; lights.lamp.target.position.copy(camera.position).addScaledVector(aim, 3);
    lights.fill.position.copy(camera.position).addScaledVector(side, 0.9); lights.fill.position.y += 0.2;

    let gi = 0; U.uGlowCol.value.forEach((c) => c.setRGB(0, 0, 0));
    placed.forEach((list) => list.forEach((p) => {
      if (!p.group.visible) return; if (!reduced || frame < 3) p.model.update(time);
      if (p.model.light && gi < 2) { const l = p.model.light; U.uGlowPos.value[gi].copy(l.at); p.group.localToWorld(U.uGlowPos.value[gi]); U.uGlowCol.value[gi].set(l.color).multiplyScalar(l.gain * 8 * (1 - U.uAbove.value)); gi++; }
    }));

    for (const l of labels) {
      const p = project(l.at()), on = l.stop === stop && !drainOn && !(flight && flight.t < 0.8) && p.z < 1 && p.x > 30 && p.x < innerWidth - 30 && p.y > 40 && p.y < innerHeight; l.el.style.opacity = on ? '1' : '0';
      if (on) { const hw = l.el.firstElementChild!.clientWidth / 2 + 8, x = Math.min(innerWidth - hw, Math.max(hw, p.x)); l.el.style.transform = `translate(${x.toFixed(1)}px,${Math.max(p.y, innerWidth <= 640 ? 148 : 92).toFixed(1)}px)`; }
    }
    ui.depth(depth); miniT += dt; if (miniT > 0.08 || frame < 3) { miniT = 0; mini.draw(camera.position.x, camera.position.z, fw.x, fw.z, stop); }
    composer.render(dt); frame++;
  }
  function loop(now: number) {
    requestAnimationFrame(loop); if (manual) { last = now; return; }
    const ms = now - last; last = now; if (ms <= 0) return;
    ft.push(ms); if (ft.length > 600) ft.shift();
    // Lower the render resolution if this device cannot keep up.
    slow = ms > 26 && ms < 400 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 60 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; resize(); }
    step(Math.min(0.06, ms / 1000));
  }

  // ---- test and capture hooks ----
  const modelFocus = (p: Placed) => p.group.localToWorld(p.model.focus.clone());
  const clearLine = (a: THREE.Vector3, b: THREE.Vector3) => { for (let i = 1; i < 40; i++) { const q = V().lerpVectors(a, b, i / 41); if (q.y < dem.groundY(q.x, q.z, terrain.active) - 0.01) return false; } return true; };
  (window as unknown as Record<string, unknown>).__MONTEREY_DEBUG__ = {
    get cameraDepth() { return -camera.position.y / YS; }, get stopIndex() { return stop; }, get settled() { return !flight; }, get playing() { return playing; }, get exploring() { return exploring; }, get reduced() { return reduced; }, get drain() { return drain; },
    get focalPoint() { const p = project(look); return { x: p.x, y: p.y }; },
    get subjects() { return (placed.get(stop) ?? []).map((p) => { const f = modelFocus(p), c = project(f), r = p.model.radius * p.group.scale.x, up = V().setFromMatrixColumn(camera.matrixWorld, 1), e = project(f.clone().addScaledVector(up, r)); return { id: p.id, x: c.x, y: c.y, r: Math.hypot(e.x - c.x, e.y - c.y), lineOfSight: clearLine(camera.position, f), depth: -f.y / YS }; }); },
    get clearance() { return (camera.position.y - dem.groundY(camera.position.x, camera.position.z, terrain.active)) / YS; },
    get stats() { const a = [...ft].sort((x, y) => x - y), n = a.length, avg = a.reduce((x, y) => x + y, 0) / Math.max(1, n); return { samples: n, fps: 1000 / avg, avgFrameMs: avg, p95FrameMs: a[Math.floor(n * 0.95)] ?? 0, pixelRatio: ratio }; },
    resetStats() { ft.length = 0; last = performance.now(); },
    renderer: (() => { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; })(),
    setPan(t: number) { panT = t; }, setRatio(r: number) { ratio = r; resize(); }, manual(on: boolean) { manual = on; }, step(s: number) { step(s); renderer.getContext().finish(); }, pace, go: goTo, play: () => setPlaying(true),
  };

  // ---- go ----
  document.querySelector('#card')!.addEventListener('click', () => requestAnimationFrame(resizeShift));
  const raw = Number(new URLSearchParams(location.search).get('stop') ?? 0);
  await document.fonts.ready.catch(() => {});
  stop = Number.isFinite(raw) ? Math.min(9, Math.max(0, Math.round(raw))) : 0;
  goTo(stop, true); resize(); step(0); step(0);
  document.querySelector('#veil')!.classList.add('off'); document.body.dataset.ready = '1';
  requestAnimationFrame((t) => { last = t; loop(t); });
  // Build the next stop's models while idle so flights start without a hitch.
  const idle = (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200))) as (f: () => void) => void;
  let k = 1; const warm = () => { if (k > 9) return; const i = k++; if (!flight) { creaturesOf(i); if (i !== stop) placed.get(i)!.forEach((p) => (p.group.visible = false)); } idle(warm); }; idle(warm);
}

start().catch((e) => {
  console.error(e);
  const p = document.querySelector('#veil p'); if (p) p.textContent = 'The 3D view could not start. This page needs WebGL 2 and its data files. Try reloading, or use a current browser.';
});
