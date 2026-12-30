import '@fontsource/spectral/latin-500.css';
import '@fontsource/spectral/latin-400-italic.css';
import '@fontsource/spectral/latin-500-italic.css';
import '@fontsource/barlow-semi-condensed/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { G, LAMP, makeFog, updateOptics } from './optics';
import { Dem } from './data';
import { makeSurfaceMaps } from './textures';
import { groundMaterial, Terrain } from './terrain';
import { makeSea, makeSky, makeSnow, Section } from './water';
import { GLOW, Post } from './post';
import { build, type Model } from './creatures';
import { STOPS } from './stops';
import { swim } from './shapes';
import { UI } from './ui';
import { Minimap } from './minimap';
import { Profile } from './profile';
import { ScaleBar } from './scalebar';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), RAD = Math.PI / 180;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const smooth = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };

interface Pose { pos: THREE.Vector3; look: THREE.Vector3; /** point the headlights aim at */ aim: THREE.Vector3; dist: number; lamp: number; /** how far behind the camera the lights hang, metres */ back: number }
interface Placed { model: Model; id: string; name: string; group: THREE.Group }

async function start() {
  const reducedQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedQ.matches;
  const isPhone = () => innerWidth <= 640;
  const light = isPhone() || (matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600);
  const raw = Number(new URLSearchParams(location.search).get('stop') ?? 0), first = Number.isFinite(raw) ? Math.min(9, Math.max(0, Math.round(raw))) : 0;
  const dem = await Dem.load(light);
  if (first) await dem.loadTile(first - 1);

  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(); scene.fog = makeFog();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 4000);

  // ---- world ----
  const maps = makeSurfaceMaps(renderer, light ? 512 : 1024), terrain = new Terrain(dem, maps);
  const sea = makeSea(dem, terrain.shared.tRelief), snow = makeSnow(light ? 3200 : 11000), section = new Section(dem, 36.6555, -122.117, 24);
  scene.add(makeSky(), terrain.group, sea, section.group, snow.mesh);
  const rig = { hemi: new THREE.HemisphereLight(), sun: new THREE.DirectionalLight(), lamps: [0, 1].map((i) => {
    const l = new THREE.SpotLight(i ? '#e9f3ff' : '#fff1dc', 0, 0, LAMP.angle, LAMP.penumbra, LAMP.decay), s = light ? 512 : 1536;
    l.castShadow = !light || i === 0; l.shadow.mapSize.set(s, s); l.shadow.camera.near = 0.25; l.shadow.camera.far = 60; l.shadow.bias = -0.0012; l.shadow.normalBias = 0.03; l.shadow.radius = light ? 2 : 3.5; return l; }) };
  scene.add(rig.hemi, rig.sun, ...rig.lamps, ...rig.lamps.map((l) => l.target));
  const post = new Post(renderer, light);

  // ---- stop poses and creatures ----
  const pace = { dwell: 15, dive: 7, hop: 5.2, pan: 60 };
  let panT = 0, phone = isPhone(), tall = innerHeight > innerWidth;
  const poses: (Pose | undefined)[] = [], placed = new Map<number, Placed[]>(), frames: { F: THREE.Vector3; R: THREE.Vector3; W: THREE.Vector3 }[] = [];
  const ll = (la: number, lo: number, y = 0) => { const [x, z] = dem.toXZ(la, lo); return V(x, y, z); };
  const siteOf = (i: number) => { const s = dem.meta.stops[i - 1], [x, z] = dem.toXZ(s.subject.lat, s.subject.lon); return { s, x, z, out: [s.outDirEN[0], -s.outDirEN[1]] as [number, number] }; };
  const L2 = section.dir, fl = section.floor;
  /** Opening view: outside the slice, looking up-canyon, with a slow sway. */
  function openPose(): Pose {
    const sway = reduced ? 0 : Math.sin((panT / pace.pan) * Math.PI * 2) * 5, a = (tall ? -4 : -13) + sway, D = tall ? 17000 : 12600, H = 4300, c = Math.cos(a * RAD), s = Math.sin(a * RAD);
    const bx = -(L2.x * c - L2.y * s), bz = -(L2.y * c + L2.x * s), pos = V(fl.x + bx * D, H, fl.z + bz * D), look = V(fl.x + (tall ? 0 : 500), (tall ? -1500 : 620) * (dem.ve > 1 ? (tall ? 2 : -0.6) : 1), fl.z); if (dem.ve > 1) { pos.y *= dem.ve; pos.addScaledVector(V(bx, 0, bz), D * 0.75); }
    return { pos, look, aim: look, dist: D, lamp: 1, back: 1 };
  }
  function prepare(i: number) { // near patch, then the camera pose that depends on it
    if (i === 0) { const p = openPose(); poses[0] = p; frames[0] = { F: p.look, R: V(1), W: V(0, 0, -1) }; return; }
    if (poses[i]) return; const { s, x, z, out } = siteOf(i), v = STOPS[i].view, k = i - 1;
    terrain.makePatch(k, x, z, out, v.pad ? { x, z, r: v.pad } : null);
    const F = V(x, v.h !== undefined ? terrain.ground(x, z, k) + v.h : -s.subject.depth * dem.ve, z); if (v.h === undefined) F.y = Math.max(F.y, terrain.ground(x, z, k) + 1.3);
    const d = V(out[0], 0, out[1]).applyAxisAngle(UP, v.az * RAD), dist = phone ? v.phoneDist ?? v.dist * 1.25 : v.dist, p = (phone ? v.phonePitch ?? v.pitch : v.pitch) * RAD, q = p - (phone ? v.phoneDrop ?? v.drop : v.drop) * RAD;
    const pos = F.clone().addScaledVector(d, dist * Math.cos(q)); pos.y -= dist * Math.sin(q); const g = terrain.ground(pos.x, pos.z, k) + Math.min(0.45, 0.2 + dist * 0.08); if (pos.y < g) pos.y = g;
    const look = pos.clone().addScaledVector(d, -Math.cos(p) * dist); look.y += Math.sin(p) * dist;
    const W = V(-d.x, 0, -d.z), R = V(-W.z, 0, W.x); poses[i] = { pos, look, aim: F.clone().lerp(look, 0.35), dist, lamp: v.lamp ?? 1, back: v.h === undefined ? 3.2 : 0.35 }; frames[i] = { F, R, W };
  }
  const propMats = new Map<number, THREE.Material>();
  function creaturesOf(i: number): Placed[] {
    let list = placed.get(i); if (list) return list; prepare(i); const k = i - 1;
    let prop = propMats.get(i); if (!prop) { const { x, z } = siteOf(Math.max(1, i)); prop = groundMaterial('prop', maps, { ...terrain.shared, uSite: { value: V(x, 0, z) } }, { low: light }); propMats.set(i, prop); }
    list = STOPS[i].place.map((p) => {
      const { F, R, W } = frames[i], at = (phone && p.atPhone) || p.at, g = new THREE.Group(), y = p.yaw * RAD;
      g.position.copy(F).addScaledVector(R, at[0]).addScaledVector(W, at[2]); g.position.y += at[1];
      const face = R.clone().multiplyScalar(Math.cos(y)).addScaledVector(W, -Math.sin(y)); let th = Math.atan2(-face.z, face.x); if (p.id === 'sediment') th = 0;
      if (p.ground !== undefined) g.position.y = terrain.ground(g.position.x, g.position.z, k) + p.ground;
      g.rotation.y = th; g.scale.setScalar(p.scale); const c = Math.cos(th), s = Math.sin(th), o = g.position.clone();
      const ground = (lx: number, lz: number) => (terrain.ground(o.x + (lx * c + lz * s) * p.scale, o.z + (-lx * s + lz * c) * p.scale, k) - o.y) / p.scale;
      const model = build(p.id, { ground, rock: prop!, low: light }); g.add(model.root); model.update(0);
      g.traverse((m) => { const q = m as THREE.Mesh; if (!q.isMesh || m.userData.noShadow) return; const mt = q.material as THREE.Material; if (!mt.transparent) { q.castShadow = true; q.receiveShadow = true; } });
      scene.add(g); g.visible = false;
      return { model, id: p.id, group: g, name: STOPS[i].creatures.find((q) => q.id === p.id)?.name ?? '' };
    });
    placed.set(i, list); return list;
  }
  const freeGroup = (g: THREE.Group) => { scene.remove(g); g.traverse((m) => (m as THREE.Mesh).geometry?.dispose()); };
  function invalidate() { // after a change of scale or layout
    placed.forEach((l) => l.forEach((p) => freeGroup(p.group))); placed.clear(); poses.length = 0; frames.length = 0; labels.filter((l) => l.stop > 0).forEach((l) => l.el.remove()); labels = labels.filter((l) => l.stop === 0);
  }

  // ---- labels ----
  const labelRoot = document.querySelector<HTMLElement>('#labels')!;
  interface Label { el: HTMLElement; at: () => THREE.Vector3; stop: number; id?: string }
  let labels: Label[] = [];
  const addLabel = (text: string, cls: string, stop: number, at: () => THREE.Vector3) => { const el = document.createElement('div'); el.className = `lb ${cls}`; el.innerHTML = `<span>${text}</span>`; labelRoot.append(el); labels.push({ el, at, stop }); };
  for (const [n, la, lo, h] of [['Santa Cruz', 36.965, -122.02, 60], ['Moss Landing', 36.804, -121.785, 40], ['Monterey', 36.598, -121.89, 80]] as const) addLabel(n, '', 0, () => ll(la, lo, h * dem.ve));
  const tmp = V();
  function ensureCreatureLabels(i: number) {
    if (labels.some((l) => l.stop === i)) return;
    for (const p of creaturesOf(i)) if (p.name) addLabel(p.name, 'life', i, () => tmp.set(p.model.focus.x, p.model.labelY, p.model.focus.z).multiplyScalar(p.group.scale.x).applyAxisAngle(UP, p.group.rotation.y).add(p.group.position));
  }
  const bar = new ScaleBar(labelRoot, -fl.elev);

  // ---- state ----
  let stop = 0, playing = false, exploring = false, drainOn = false, drain = 0, dwell = 0, time = 0, manual = false, transit = 0, contours = 0, contourT = 0, goToken = 0;
  interface Flight { path: THREE.Vector3[]; q0: THREE.Quaternion; qm: THREE.Quaternion | null; q1: THREE.Quaternion; t: number; dur: number; from: number; to: number; end: () => void }
  let flight: Flight | null = null;
  const look = V(), aim = V(), shift = { x: 0, y: 0 }; let focus = 3, lampK = 1, back = 1.5;
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false; controls.enableDamping = !reduced; controls.dampingFactor = 0.07; controls.minDistance = 0.25; controls.maxDistance = 90000; controls.zoomSpeed = 1.1; controls.maxPolarAngle = Math.PI * 0.97;

  const act = {
    go: (i: number) => { void goTo(i); }, next: () => { if (!exploring && stop < 9) void goTo(stop + 1); }, prev: () => { if (!exploring && stop > 0) void goTo(stop - 1); },
    play: () => { if (exploring) return; if (!playing && stop === 9 && !flight) void goTo(0); setPlaying(!playing); },
    explore: (on: boolean) => { if (on !== exploring) setExplore(on); }, drain: () => setDrain(!drainOn),
    scale: (ve: number) => setScale(ve), contours: (on: boolean) => { contourT = on ? 1 : 0; if (reduced) contours = contourT; },
  };
  await Promise.all(['600 14px', '500 21px'].map((f) => document.fonts.load(`${f} "Barlow Semi Condensed"`))).catch(() => {});
  const ui = new UI(dem.meta, act), pick = (i: number) => { if (exploring) setExplore(false, i); else void goTo(i); };
  const mini = new Minimap(document.querySelector('#mini')!, dem, pick), profile = new Profile(document.querySelector('#profile')!, dem, pick);

  function setPlaying(p: boolean) { playing = p; dwell = 0; ui.playing(p); ui.progress(0); }
  function setUrl() { const u = new URL(location.href); u.searchParams.set('tour', '1'); u.searchParams.set('stop', String(stop)); if (u.href !== location.href) history.replaceState(null, '', u); }
  const qLook = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, UP));

  function flyPath(a: THREE.Vector3, b: THREE.Vector3, from: number, to: number): THREE.Vector3[] {
    const N = 120, out: THREE.Vector3[] = [], tw = dem.thalweg, axis = from > 0 && to > 0 && Math.abs(from - to) <= 3;
    const ia = axis ? dem.meta.stops[from - 1].thalwegIndex : 0, ib = axis ? dem.meta.stops[to - 1].thalwegIndex : 0;
    const T = (f: number) => { const k = Math.min(tw.length - 1.001, Math.max(0, f)), j = k | 0; return [tw[j].x + (tw[j + 1].x - tw[j].x) * (k - j), tw[j].z + (tw[j + 1].z - tw[j].z) * (k - j)]; };
    const [ax, az] = T(ia), [bx, bz] = T(ib);
    for (let i = 0; i <= N; i++) {
      const s = i / N, p = V();
      if (axis) { const [x, z] = T(ia + (ib - ia) * s); p.set(x + (a.x - ax) * (1 - s) ** 3 + (b.x - bx) * s ** 3, 0, z + (a.z - az) * (1 - s) ** 3 + (b.z - bz) * s ** 3); } else p.lerpVectors(a, b, s);
      const v = from === 0 ? s ** 1.7 : to === 0 ? 1 - (1 - s) ** 1.7 : s; p.y = a.y + (b.y - a.y) * v; out.push(p);
    }
    for (let k = 0; k < 24; k++) for (let i = 1; i < N; i++) {
      const e = Math.min(i, N - i) / 16, c = (from === 0 || to === 0 ? 12 : 70) * Math.min(1, e * e) + 1, p = out[i]; if (k) p.y = (out[i - 1].y + 2 * p.y + out[i + 1].y) / 4;
      const g = Math.max(dem.groundY(p.x, p.z), from > 0 ? terrain.ground(p.x, p.z, from - 1) : -1e9, to > 0 ? terrain.ground(p.x, p.z, to - 1) : -1e9); p.y = Math.max(p.y, g + c);
    }
    return out;
  }

  /** Terrain detail for a stop must be loaded before its camera pose is known. */
  async function goTo(i: number, instant = false) {
    i = Math.min(9, Math.max(0, Math.round(i))); const token = ++goToken;
    if (i === stop && !instant && !flight && poses[i] && camera.position.distanceTo(poses[i]!.pos) < 2) return;
    const from = stop; stop = i; dwell = 0; ui.progress(0); ui.showStop(i); setUrl(); loading = true;
    if (i > 0 && !dem.tiles[i - 1]) { await dem.loadTile(i - 1); if (token !== goToken) return; }
    loading = false; if (i === 0) { panT = 0; poses[0] = undefined; } prepare(i); ensureCreatureLabels(i); const target = poses[i]!;
    const arrive = () => { look.copy(target.look); aim.copy(target.aim); focus = target.dist; lampK = target.lamp; back = target.back; camera.position.copy(target.pos); camera.lookAt(look); };
    if (instant || reduced) { flight = null; transit = 0; arrive(); terrain.setTile(i - 1, 1); showCreatures(i, -1); return; }
    creaturesOf(i); showCreatures(i, from);
    const path = flyPath(camera.position.clone(), target.pos, from, i), q1 = qLook(target.pos, target.look); let qm: THREE.Quaternion | null = null;
    if (i > from && from > 0) { const p = path[50], n = path[92]; qm = qLook(p, V(n.x, p.y + (n.y - p.y) * 0.9, n.z)); }
    else if (from === 0) { const p = path[60], n = path[112]; qm = qLook(p, V(n.x, Math.min(n.y, -400), n.z)); }
    flight = { path, q0: camera.quaternion.clone(), qm, q1, t: 0, dur: from === 0 || i === 0 ? pace.dive : pace.hop * Math.min(1.7, 1 + Math.max(0, Math.abs(i - from) - 1) * 0.14), from, to: i, end: arrive };
    if (i < 9) void dem.loadTile(i);
  }
  let loading = false;
  function showCreatures(a: number, b: number) { placed.forEach((l, k) => l.forEach((p) => (p.group.visible = k === a || k === b))); }

  function setScale(ve: number) {
    if (ve === dem.ve) return; const away = exploring || !!flight, y = camera.position.y / dem.ve, ty = controls.target.y / dem.ve; if (flight) { flight.end(); flight = null; }
    dem.ve = ve; G.uVE.value = ve; const k = terrain.active; terrain.resetPatches(); invalidate(); ui.scale(ve, stop);
    if (away && exploring) { prepare(stop); ensureCreatureLabels(stop); showCreatures(stop, -1); terrain.setTile(k, k >= 0 ? 1 : 0); const near = stop > 0 && poses[stop] && camera.position.distanceTo(controls.target) < 200; if (near) { camera.position.copy(poses[stop]!.pos); controls.target.copy(poses[stop]!.look); } else { camera.position.y = Math.abs(camera.position.y) > 3000 ? camera.position.y : y * ve; controls.target.y = ty * ve; } }
    else void goTo(stop, true);
  }
  function setExplore(on: boolean, to = stop) {
    exploring = on; setPlaying(false); ui.explore(on); ui.drained(false); resizeShift();
    if (on) { if (flight) { flight.end(); flight = null; terrain.setTile(stop - 1, 1); } controls.target.copy(stop ? aim : look); controls.enabled = true; controls.update(); }
    else { controls.enabled = false; if (drainOn) { drainOn = false; if (reduced) drain = 0; } void goTo(to, reduced); }
  }
  let drainFrom: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null, drainTo: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null, drainT = 1;
  function setDrain(on: boolean) {
    if (!exploring) return; drainOn = on; ui.drained(on); drainT = 0; drainFrom = { pos: camera.position.clone(), look: controls.target.clone() }; const p = poses[stop]!;
    drainTo = on ? (phone ? { pos: V(-31000, 46000, 50000), look: V(-3000, -1500, 3000) } : { pos: V(-24000, 21000, 36000), look: V(3500, -1500, 1500) }) : { pos: p.pos.clone(), look: stop ? p.aim.clone() : p.look.clone() };
    if (reduced) { drain = on ? 1 : 0; camera.position.copy(drainTo.pos); controls.target.copy(drainTo.look); drainTo = null; }
  }

  // ---- layout ----
  let sx = 0, sy = 0;
  function resizeShift() {
    const w = innerWidth, h = innerHeight; sx = sy = 0;
    if (!exploring) { if (w <= 640) { const c = document.querySelector('#card')!.getBoundingClientRect(); sy = Math.min(0.24, (document.querySelector('#card.open') ? 0.37 : clamp01((h - c.top) / h)) / 2) - 0.075; } else sx = Math.min(0.2, (22 + (h <= 560 ? 320 : 376) - 96) / w / 2); }
  }
  let ratio = Math.min(devicePixelRatio, light ? 1.5 : 1.75);
  function resize() {
    const w = innerWidth, h = innerHeight, t = h > w;
    if (isPhone() !== phone || t !== tall) { phone = isPhone(); tall = t; invalidate(); if (!exploring) void goTo(stop, true); else { prepare(stop); ensureCreatureLabels(stop); showCreatures(stop, -1); } }
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); post.setSize(Math.round(w * ratio), Math.round(h * ratio)); camera.aspect = w / h; resizeShift(); shift.x = sx; shift.y = sy; applyShift();
  }
  function applyShift() { const w = innerWidth, h = innerHeight; camera.setViewOffset(w, h, -shift.x * w, shift.y * h, w, h); }
  addEventListener('resize', resize);
  reducedQ.addEventListener('change', () => { reduced = reducedQ.matches; controls.enableDamping = !reduced; });
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  // ---- frame ----
  const ft: number[] = []; let last = performance.now(), slow = 0, miniT = 0, frame = 0; const p3 = V(), fw = V(), side = V(), up = V(), dir = V(), at = V();
  const project = (p: THREE.Vector3) => { p3.copy(p).project(camera); return { x: (p3.x * 0.5 + 0.5) * innerWidth, y: (-p3.y * 0.5 + 0.5) * innerHeight, z: p3.z }; };

  function step(dt: number) {
    if (!reduced) time += dt; G.uTime.value = time % 5000; swim.value = time; let speed = 0;
    if (flight) {
      const f = flight; f.t = Math.min(1, f.t + dt / f.dur); const e = ease(f.t), k = Math.min(118.999, e * 120), j = k | 0; at.copy(camera.position); camera.position.lerpVectors(f.path[j], f.path[j + 1], e * 120 - j); speed = at.distanceTo(camera.position) / Math.max(dt, 1e-3);
      const s = smooth(e), qa = f.q0.clone(); if (f.qm) { qa.slerp(f.qm, smooth(e * 1.6)); qa.slerp(f.q1, smooth((e - 0.55) / 0.45)); } else qa.slerp(f.q1, s); camera.quaternion.copy(qa);
      const deep = f.from > 0 && f.to > 0 ? 1 : 0; transit = deep * smooth(e / 0.12) * smooth((1 - e) / 0.10);
      // Swap terrain detail in flight: out on departure, in on approach.
      if (f.from > 0 && e < 0.45) terrain.setTile(f.from - 1, e < 0.012 ? 1 : Math.min(0.998, 1 - smooth((e - 0.05) / 0.38)));
      else if (f.to > 0) terrain.setTile(f.to - 1, e > (deep ? 0.93 : 0.8) ? 1 : Math.min(0.998, smooth((e - 0.45) / 0.4))); else terrain.setTile(-1, 0);
      const T = poses[f.to]!; focus += (T.dist - focus) * smooth(e); lampK += (T.lamp - lampK) * smooth(e); back += (T.back - back) * smooth(e);
      if (f.t >= 1) { f.end(); terrain.setTile(f.to - 1, 1); showCreatures(f.to, -1); flight = null; transit = 0; }
    } else if (exploring) {
      if (drainTo && drainFrom) { drainT = Math.min(1, drainT + dt / 3.4); const s = ease(drainT); camera.position.lerpVectors(drainFrom.pos, drainTo.pos, s); controls.target.lerpVectors(drainFrom.look, drainTo.look, s); if (drainT >= 1) drainTo = null; }
      controls.update(); const g = terrain.ground(camera.position.x, camera.position.z) + 0.3; if (camera.position.y < g) camera.position.y = g; focus = camera.position.distanceTo(controls.target); transit = clamp01((focus - 40) / 500);
      camera.position.x = Math.min(dem.x1 + 30000, Math.max(dem.x0 - 30000, camera.position.x)); camera.position.z = Math.min(dem.z1 + 40000, Math.max(dem.z0 - 30000, camera.position.z));
    } else if (poses[stop] && !loading) {
      if (!stop) { if (!reduced) panT += dt; poses[0] = openPose(); }
      const p = poses[stop]!; camera.position.copy(p.pos); look.copy(p.look); aim.copy(p.aim); focus = p.dist;
      if (!reduced && stop) { // a neutrally buoyant vehicle holding station
        const a = 0.010 * Math.min(3, p.dist) + 0.004; camera.position.x += Math.sin(time * 0.37) * a; camera.position.y += (Math.sin(time * 0.53) * 0.7 + Math.sin(time * 1.13) * 0.2) * a; camera.position.z += Math.sin(time * 0.29 + 1) * a - Math.sin(1) * a;
        look.x += Math.sin(time * 0.23) * a * 0.6; look.y += Math.sin(time * 0.31) * a * 0.5; }
      camera.lookAt(look);
      if (playing) { dwell += dt; ui.progress(clamp01(dwell / pace.dwell)); if (dwell >= pace.dwell) { if (stop < 9) void goTo(stop + 1); else setPlaying(false); } }
    }
    drain += ((drainOn ? 1 : 0) - drain) * (reduced ? 1 : Math.min(1, dt * 2.6)); if (Math.abs(drain - +drainOn) < 0.004) drain = +drainOn;
    contours += (contourT - contours) * (reduced ? 1 : Math.min(1, dt * 6)); G.uContour.value = contours;
    const kS = reduced ? 1 : Math.min(1, dt * 5); if (Math.abs(shift.x - sx) + Math.abs(shift.y - sy) > 1e-5) { shift.x += (sx - shift.x) * kS; shift.y += (sy - shift.y) * kS; }
    const y = camera.position.y, above = y > 0 || drain > 0.5, open = smooth((y - 5) / 400), hi = Math.max(y, focus * 0.4);
    camera.fov = THREE.MathUtils.lerp(tall ? 56 : 46, tall ? 46 : 38, exploring ? 0 : open); camera.near = above ? Math.max(0.5, hi * 0.02) : 0.05; camera.far = above ? 260000 : transit > 0.01 ? 30000 : 5000; applyShift(); camera.updateMatrixWorld();

    const depth = -y / dem.ve; G.uCamY.value = y; terrain.axis.visible = drain > 0.5;
    if (exploring) back = 0.8 + Math.min(1.2, focus * 0.35); const wide = 0.34 + Math.min(1.1, focus * 0.25) + Math.max(0, back - 2) * 1.15, reach = Math.min(9, focus) + back;
    updateOptics(Math.max(depth, above ? -1e9 : 0.01), drain, transit, 3.3 * lampK * Math.pow(reach, LAMP.decay) * (1 - transit * 0.6), rig);
    G.uVolK.value = Math.min(1, 3.2 / reach) * (back > 2 ? 0.42 : 1) * (1 - transit * 0.95); section.update(camera.position, drain); sea.visible = drain < 0.4;
    camera.getWorldDirection(fw); side.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    if (flight) dir.copy(fw).lerp(at.subVectors(poses[flight.to]!.aim, poses[flight.to]!.pos).normalize(), smooth((flight.t - 0.8) / 0.2)).normalize(); else dir.subVectors(exploring ? controls.target : aim, camera.position).normalize();
    rig.lamps.forEach((l, i) => {
      const sg = i ? 1 : -1; l.position.copy(camera.position).addScaledVector(side, sg * wide).addScaledVector(up, wide * 0.8).addScaledVector(fw, -back); l.target.position.copy(camera.position).addScaledVector(dir, Math.min(9, focus)).addScaledVector(side, sg * wide * 0.15); l.target.updateMatrixWorld(); l.updateMatrixWorld();
      G.uLampP.value[i].copy(l.position).applyMatrix4(camera.matrixWorldInverse); G.uLampD.value[i].copy(l.target.position).applyMatrix4(camera.matrixWorldInverse).sub(G.uLampP.value[i]).normalize();
    });
    renderer.shadowMap.autoUpdate = !above && (!light || frame % 2 === 0 || !!flight); snow.mesh.visible = !above; snow.uFade.value = Math.max(0.15, 1 - speed / 260) * (1 - transit * 0.7); snow.uPx.value = (innerHeight * ratio) / (2 * Math.tan((camera.fov * RAD) / 2));

    let glow = false; placed.forEach((list) => list.forEach((p) => { if (!p.group.visible) return; if (!reduced || frame < 3) p.model.update(time); glow ||= p.model.glows; }));
    for (const l of labels) {
      const p = project(l.at()), on = l.stop === stop && !loading && !drainOn && !flight && p.z < 1 && p.x > 30 && p.x < innerWidth - 30 && p.y > 40 && p.y < innerHeight && !(stop === 0 && innerWidth <= 640 && p.y < 205); l.el.style.opacity = on ? '1' : '0';
      if (on) { const hw = l.el.firstElementChild!.clientWidth / 2 + 8, x = Math.min(innerWidth - hw, Math.max(hw, p.x)); l.el.style.transform = `translate(${x.toFixed(1)}px,${Math.max(p.y, innerWidth > 640 ? 96 : x + hw > innerWidth * 0.48 ? 222 : 168).toFixed(1)}px)`; }
    }
    const tx = -L2.y, tz = L2.x, off0 = tall ? 0 : 0; bar.draw(stop === 0 && !flight && !drainOn && above && section.group.visible, innerWidth, innerHeight, (d, o) => project(at.set(fl.x + tx * (o + off0), -d * dem.ve, fl.z + tz * (o + off0))));
    ui.depth(depth); miniT += dt; if (miniT > 0.08 || frame < 3) { miniT = 0; mini.draw(camera.position.x, camera.position.z, fw.x, fw.z, stop); profile.draw(camera.position.x, camera.position.z, depth, stop); }
    renderer.info.reset(); post.render(scene, camera, glow && !above, reduced ? 0.37 : (frame * 0.618) % 1); frame++;
  }
  function loop(now: number) {
    requestAnimationFrame(loop); if (manual) { last = now; return; } const ms = now - last; last = now; if (ms <= 0) return; ft.push(ms); if (ft.length > 600) ft.shift();
    // Lower the render resolution if this device cannot keep up.
    slow = ms > 26 && ms < 400 ? slow + 1 : Math.max(0, slow - 2); if (slow > 60 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; resize(); }
    step(Math.min(0.06, ms / 1000));
  }

  // ---- test and capture hooks ----
  const modelFocus = (p: Placed) => p.group.localToWorld(p.model.focus.clone());
  const clearLine = (a: THREE.Vector3, b: THREE.Vector3) => { for (let i = 1; i < 40; i++) { const q = V().lerpVectors(a, b, i / 41); if (q.y < terrain.ground(q.x, q.z) - 0.03) return false; } return true; };
  (window as unknown as Record<string, unknown>).__MONTEREY_DEBUG__ = {
    get cameraDepth() { return -camera.position.y / dem.ve; }, get stopIndex() { return stop; }, get settled() { return !flight && !loading; }, get playing() { return playing; }, get exploring() { return exploring; }, get reduced() { return reduced; }, get drain() { return drain; }, get exaggeration() { return dem.ve; }, get contours() { return contours; },
    get pitch() { camera.getWorldDirection(fw); return Math.asin(fw.y) / RAD; }, get position() { return camera.position.toArray(); },
    /** Elevation angle of the wall skyline ahead of the camera, true metres. */
    get wallAngle() { camera.getWorldDirection(fw); const l = Math.hypot(fw.x, fw.z); let m = -90; for (let d = 5; d < 1500; d *= 1.12) m = Math.max(m, Math.atan2(terrain.ground(camera.position.x + (fw.x / l) * d, camera.position.z + (fw.z / l) * d) - camera.position.y, d) / RAD); return m; },
    get focalPoint() { const p = project(stop && frames[stop] ? frames[stop].F : look); return { x: p.x, y: p.y }; },
    get subjects() { return (placed.get(stop) ?? []).map((p) => { const f = modelFocus(p), c = project(f), r = p.model.radius * p.group.scale.x, u = V().setFromMatrixColumn(camera.matrixWorld, 1), e = project(f.clone().addScaledVector(u, r)); return { id: p.id, x: c.x, y: c.y, r: Math.hypot(e.x - c.x, e.y - c.y), lineOfSight: clearLine(camera.position, f), depth: -f.y / dem.ve }; }); },
    get labels() { return labels.filter((l) => l.stop === stop && l.el.style.opacity === '1').map((l) => { const b = l.el.firstElementChild!.getBoundingClientRect(); return { text: l.el.textContent, x: b.x, y: b.y, w: b.width, h: b.height }; }); },
    get clearance() { return camera.position.y - terrain.ground(camera.position.x, camera.position.z); },
    get stats() { const a = [...ft].sort((x, z) => x - z), n = a.length, avg = a.reduce((x, z) => x + z, 0) / Math.max(1, n); return { samples: n, fps: 1000 / avg, avgFrameMs: avg, p95FrameMs: a[Math.floor(n * 0.95)] ?? 0, pixelRatio: ratio, triangles: renderer.info.render.triangles, tier: light ? 'mobile' : 'desktop' }; },
    get tier() { return { regional: dem.w, tile: dem.tiles[Math.max(0, stop - 1)]?.n, shadow: rig.lamps[0].shadow.mapSize.x, shadowLights: rig.lamps.filter((l) => l.castShadow).length, snow: snow.mesh.geometry.attributes.position.count, pixelRatio: ratio }; },
    resetStats() { ft.length = 0; last = performance.now(); }, renderer: (() => { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; })(),
    setPan(t: number) { panT = t; }, setRatio(r: number) { ratio = r; resize(); }, manual(on: boolean) { manual = on; }, step(s: number) { step(s); renderer.getContext().finish(); }, pace, go: goTo, play: () => setPlaying(true), async preload() { for (let i = 0; i < 9; i++) await dem.loadTile(i); for (let i = 1; i <= 9; i++) { creaturesOf(i).forEach((p) => (p.group.visible = i === stop)); } },
    /** Free camera for development: true metres relative to a stop's subject. */
    view(p: number[], t: number[]) { const F = frames[stop].F; setExplore(true); camera.position.set(F.x + p[0], F.y + p[1], F.z + p[2]); controls.target.set(F.x + t[0], F.y + t[1], F.z + t[2]); }, scene, camera, G, post, rig, GLOW,
  };

  // ---- go ----
  document.querySelector('#card')!.addEventListener('click', () => requestAnimationFrame(resizeShift));
  await document.fonts.ready.catch(() => {}); stop = first; G.uVE.value = dem.ve;
  await goTo(first, true); resize(); step(0); step(0);
  document.querySelector('#veil')!.classList.add('off'); document.body.dataset.ready = '1'; requestAnimationFrame((t) => { last = t; loop(t); });
  // Build the neighbouring stops while idle so flights start without a hitch.
  const idle = (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200))) as (f: () => void) => void; let warmed = -1;
  const warm = async () => { const i = stop + 1; if (!flight && !loading && i !== warmed && i <= 9 && !exploring) { warmed = i; await dem.loadTile(i - 1); idle(() => { if (!flight && !loading && !placed.has(i)) { creaturesOf(i).forEach((p) => (p.group.visible = i === stop)); } }); } setTimeout(() => idle(() => void warm()), 700); }; setTimeout(() => void warm(), 300);
}

start().catch((e) => {
  console.error(e); const p = document.querySelector('#veil p'); if (p) p.textContent = 'The 3D view could not start. This page needs WebGL 2 and its data files. Try reloading, or use a current browser.';
});
