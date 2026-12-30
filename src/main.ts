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
import { Dem, sample } from './data';
import { makeSurfaceMaps } from './textures';
import { groundMaterial, Terrain } from './terrain';
import { makeSea, makeSky, makeSnow } from './water';
import { GLOW, Post } from './post';
import { AmbientLife } from './ambient-life';
import { build, signature, type Model } from './creatures';
import { STOPS } from './stops';
import { swim } from './shapes';
import { UI } from './ui';
import { Minimap } from './minimap';
import { Profile } from './profile';
import { ScaleBar } from './scalebar';
import { FreeNav } from './nav';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), RAD = Math.PI / 180;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** Ease-out for the long dive: covers most of the distance early and settles gently. */
const plunge = (s: number) => 1 - (Math.exp(4 * (1 - s)) - 1) / (Math.exp(4) - 1);
const smooth = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };

interface Pose { pos: THREE.Vector3; look: THREE.Vector3; /** point the headlights aim at */ aim: THREE.Vector3; dist: number; lamp: number; /** how far behind the camera the lights hang, metres */ back: number }
interface Placed { model: Model; id: string; name: string; group: THREE.Group }

async function start() {
  const reducedQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedQ.matches;
  const isPhone = () => innerWidth <= 640;
  const light = isPhone() || matchMedia('(pointer: coarse)').matches; // phones and tablets
  const query = new URLSearchParams(location.search), raw = Number(query.get('stop') ?? 0), first = Number.isFinite(raw) ? Math.min(9, Math.max(0, Math.round(raw))) : 0;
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
  const sea = makeSea(dem), snow = makeSnow(light ? 3200 : 11000);
  const ambient = new AmbientLife(light);
  scene.add(makeSky(), terrain.group, sea, snow.mesh, ambient.group);
  const rig = { hemi: new THREE.HemisphereLight(), sun: new THREE.DirectionalLight(), lamps: [0, 1].map((i) => {
    const l = new THREE.SpotLight(i ? '#e9f3ff' : '#fff1dc', 0, 0, LAMP.angle, LAMP.penumbra, LAMP.decay), s = light ? 512 : 1536;
    l.castShadow = !light || i === 0; l.shadow.mapSize.set(s, s); l.shadow.camera.near = 0.25; l.shadow.camera.far = 60; l.shadow.bias = -0.0012; l.shadow.normalBias = 0.03; l.shadow.radius = light ? 2 : 3.5; return l; }) };
  scene.add(rig.hemi, rig.sun, ...rig.lamps, ...rig.lamps.map((l) => l.target));
  const post = new Post(renderer, light);

  // ---- stop poses and creatures ----
  const pace = { dwell: 15, water: 2.6, dive: 9, hop: 5.2, pan: 60 };
  let panT = 0, phone = isPhone(), tall = innerHeight > innerWidth;
  const poses: (Pose | undefined)[] = [], placed = new Map<number, Placed[]>(), frames: { F: THREE.Vector3; R: THREE.Vector3; W: THREE.Vector3 }[] = [];
  /** Underwater framing per stop, in angles, so the camera can also orbit the subject. air = orbit offset in degrees for the drained view. */
  const specs: { F: THREE.Vector3; out: THREE.Vector3; dist: number; p: number; q: number; lamp: number; back: number; air?: number }[] = [];
  const ll = (la: number, lo: number, y = 0) => { const [x, z] = dem.toXZ(la, lo); return V(x, y, z); };
  const siteOf = (i: number) => { const s = dem.meta.stops[i - 1], [x, z] = dem.toXZ(s.subject.lat, s.subject.lon); return { s, x, z, out: [s.outDirEN[0], -s.outDirEN[1]] as [number, number] }; };
  /**
   * Opening view, offshore and high, looking up the canyon to the coast. target: lat, lon. az: compass bearing from the
   * target to the camera. dist and height in metres. lift: height of the look-at point. bar: where the depth scale stands.
   */
  const OPEN = {
    wide: { target: [36.69, -122.10], az: 243, dist: 60000, height: 18500, lift: -5200, bar: [36.523, -122.197] },
    tall: { target: [36.69, -122.09], az: 236, dist: 108000, height: 52000, lift: -1000, bar: [36.47, -122.29] },
  };
  function openPose(): Pose {
    const o = tall ? OPEN.tall : OPEN.wide, a = (o.az + (reduced ? 0 : Math.sin((panT / pace.pan) * Math.PI * 2) * 1.5)) * RAD, look = ll(o.target[0], o.target[1], o.lift);
    return { pos: V(look.x + Math.sin(a) * o.dist, o.height * (dem.ve > 1 ? 1.12 : 1), look.z - Math.cos(a) * o.dist), look, aim: look, dist: o.dist, lamp: 1, back: 1 };
  }
  function prepare(i: number) { // near patch, then the camera pose that depends on it
    if (i === 0) { const p = openPose(); poses[0] = p; frames[0] = { F: p.look, R: V(1), W: V(0, 0, -1) }; return; }
    if (poses[i]) return; const { s, x, z, out } = siteOf(i), v = STOPS[i].view, k = i - 1;
    terrain.makePatch(k, x, z, out, v.pad ? { x, z, r: v.pad } : null);
    const F = V(x, v.h !== undefined ? terrain.ground(x, z, k) + v.h : -s.subject.depth * dem.ve, z); if (v.h === undefined) F.y = Math.max(F.y, terrain.ground(x, z, k) + 1.3);
    const d = V(out[0], 0, out[1]).applyAxisAngle(UP, v.az * RAD); const dist = phone ? v.phoneDist ?? v.dist * 1.25 : v.dist, p = (phone ? v.phonePitch ?? v.pitch : v.pitch) * RAD, q = p - (phone ? v.phoneDrop ?? v.drop : v.drop) * RAD;
    const W = V(-d.x, 0, -d.z), R = V(-W.z, 0, W.x); frames[i] = { F, R, W }; specs[i] = { F, out: d, dist, p, q, lamp: v.lamp ?? 1, back: v.h === undefined ? 3.2 : 0.35 }; poses[i] = poseAt(i, 0, 0);
  }
  /** Pose orbited by `turn` degrees around the subject. k = 0 is the underwater framing, 1 the slightly wider one used in air. */
  function poseAt(i: number, turn: number, k: number): Pose {
    const s = specs[i], d = s.out.clone().applyAxisAngle(UP, turn * RAD), dist = s.dist * (1 + 0.35 * k), p = s.p + (6 * RAD - s.p) * k, q = p - (s.p - s.q);
    const pos = s.F.clone().addScaledVector(d, dist * Math.cos(q)); pos.y -= dist * Math.sin(q); const g = terrain.ground(pos.x, pos.z, i - 1) + Math.min(0.45, 0.2 + dist * 0.08); if (pos.y < g) pos.y = g;
    const flat = Math.hypot(pos.x - s.F.x, pos.z - s.F.z), tilt = p + (Math.atan2(s.F.y - pos.y, flat) + s.p - s.q + 3 * RAD - p) * k; // in air the subject keeps its height in the frame
    const look = pos.clone().addScaledVector(d, -Math.cos(tilt) * dist); look.y += Math.sin(tilt) * dist;
    return { pos, look, aim: s.F.clone().lerp(look, 0.35), dist, lamp: s.lamp, back: s.back };
  }
  const offAxis = (t: THREE.Vector3, pos: THREE.Vector3, out: THREE.Vector3) => V(t.x - pos.x, 0, t.z - pos.z).angleTo(out.clone().negate()) / RAD;
  /** With the water gone, swing around the subject to look along the canyon: far view and high walls, animals still in sight. */
  function airTurn(i: number): number {
    const s = specs[i]; if (s.air !== undefined) return s.air; let best = 0, top = -1; const targets = creaturesOf(i).filter((p) => p.name).map(modelFocus);
    for (const turn of [0, 35, -35, 50, -50, 65, -65, 80, -80, 95, -95, 110, -110]) {
      const { pos } = poseAt(i, turn, 1), d = s.out.clone().applyAxisAngle(UP, turn * RAD); if (![s.F, ...targets].every((t) => clearLine(pos, t, i - 1) && offAxis(t, pos, d) < (tall ? 13 : 24))) continue; let score = 0;
      for (let a = -24; a <= 24; a += 8) { const r = d.clone().negate().applyAxisAngle(UP, a * RAD); let reach = 6000, sky = 0; for (let t = 4; t < 6000; t *= 1.09) { const an = Math.atan2(terrain.ground(pos.x + r.x * t, pos.z + r.z * t, i - 1) - pos.y, t) / RAD; if (an > 5 && reach === 6000) reach = t; sky = Math.max(sky, an); } score += Math.log(reach / 4) / 7.3 + Math.min(sky, 22) / 30; }
      if (targets.length > 1 && targets[0].clone().sub(pos).angleTo(targets[1].clone().sub(pos)) < 12 * RAD) score -= 3;
      if (score > top) { top = score; best = turn; }
    }
    return (s.air = best);
  }
  const posed = (i: number, k: number) => (k <= 0 ? poseAt(i, 0, 0) : poseAt(i, airTurn(i) * k, k));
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

  const modelFocus = (p: Placed) => p.group.localToWorld(p.model.focus.clone());
  const clearLine = (a: THREE.Vector3, b: THREE.Vector3, k = terrain.active) => { for (let i = 1; i < 40; i++) { const q = V().lerpVectors(a, b, i / 41); if (q.y < terrain.ground(q.x, q.z, k) - 0.03) return false; } return true; };

  // ---- labels ----
  const labelRoot = document.querySelector<HTMLElement>('#labels')!;
  interface Label { el: HTMLElement; at: () => THREE.Vector3; stop: number; id?: string; /** which of the places around the animal the name last used */ spot?: number }
  let labels: Label[] = [];
  const addLabel = (text: string, cls: string, stop: number, at: () => THREE.Vector3) => { const el = document.createElement('div'); el.className = `lb ${cls}`; el.innerHTML = `<span>${text}</span>`; labelRoot.append(el); labels.push({ el, at, stop }); };
  for (const [n, la, lo, h] of [['Santa Cruz', 36.962, -122.02, 20], ['Moss Landing', 36.804, -121.788, 10], ['Monterey', 36.603, -121.893, 20]] as const) addLabel(n, '', 0, () => ll(la, lo, h * dem.ve));
  for (const [n, la, lo] of [['Soquel Canyon', 36.86, -121.945], ['Carmel Canyon', 36.584, -122.064], ['Monterey Canyon', 36.645, -122.20], ['To the deep fan', 36.60, -122.42]] as const) addLabel(n, 'sea', 0, () => { const [x, z] = dem.toXZ(la, lo); return V(x, dem.groundY(x, z), z); });
  const tmp = V();
  function ensureCreatureLabels(i: number) {
    if (labels.some((l) => l.stop === i)) return;
    for (const p of creaturesOf(i)) if (p.name) addLabel(p.name, 'life', i, () => tmp.set(p.model.focus.x, p.model.labelY, p.model.focus.z).multiplyScalar(p.group.scale.x).applyAxisAngle(UP, p.group.rotation.y).add(p.group.position));
  }
  const bar = new ScaleBar(labelRoot);

  // ---- state ----
  let stop = 0, playing = false, exploring = false, dwell = 0, time = 0, manual = false, transit = 0, contours = 0, contourT = 0, goToken = 0;
  /**
   * Water rule. Each stop has a default: stop 0 is drained, stops 1 to 9 have water. `waterPref` is null while the
   * defaults apply. The first press of the Water toggle (or ?water=0 / ?water=1) overrides them, and the choice then
   * holds on every stop and in Free Explore until the toggle is pressed again. A press that brings the current stop
   * back to its own default clears the override, so the automatic drain and refill resume.
   * Canyon Overview drains the bay only for as long as it is on screen: `borrowed` keeps the earlier choice, and the
   * next move elsewhere brings it back, unless the toggle was pressed in between.
   */
  let waterPref: boolean | null = null, borrowed: { pref: boolean | null } | null = null;
  const waterDefault = (i: number) => i !== 0, waterOn = () => waterPref ?? waterDefault(stop), choose = (on: boolean) => { waterPref = on === waterDefault(stop) ? null : on; };
  /** drain runs from 0 (sea level at 0 m) to 1 (sea level below the deepest seafloor on the map). */
  let drain = 0, tide: { from: number; to: number; t: number; dur: number } | null = null;
  const seaFloor = dem.far.z.reduce((a, b) => Math.min(a, b), dem.meta.minElevation) - 30, seaLevel = () => (drain < 0.96 ? ((dem.meta.minElevation - 30) * drain) / 0.96 : dem.meta.minElevation - 30 + ((seaFloor - dem.meta.minElevation + 30) * (drain - 0.96)) / 0.04) * dem.ve;
  function setWater(dur: number, delay = 0) {
    const to = waterOn() ? 0 : 1; ui.water(!to, stop); if (dur <= 0 || reduced) { drain = to; tide = null; } else if (to !== (tide ? tide.to : drain)) tide = { from: drain, to, t: -delay, dur };
  }
  interface Flight { path: THREE.Vector3[]; q0: THREE.Quaternion; qm: THREE.Quaternion | null; q1: THREE.Quaternion; t: number; dur: number; from: number; to: number; end: () => void }
  let flight: Flight | null = null;
  const look = V(), aim = V(), shift = { x: 0, y: 0 }; let focus = 3, lampK = 1, back = 1.5;
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false; controls.enableDamping = !reduced;
  const nearStop = (t: THREE.Vector3) => stop > 0 && !!frames[stop] && t.distanceTo(frames[stop].F) < 12;
  const nav = new FreeNav(camera, canvas, controls, dem, { ground: (x, z) => terrain.ground(x, z), reduced: () => reduced, pinned: nearStop, changed: (n) => ui.nav(n) });

  const act = {
    go: (i: number) => { void goTo(i); }, next: () => { if (!exploring && stop < 9) void goTo(stop + 1); }, prev: () => { if (!exploring && stop > 0) void goTo(stop - 1); },
    play: () => { if (exploring) return; if (!playing && stop === 9 && !flight) void goTo(0); setPlaying(!playing); },
    explore: (on: boolean) => { if (on !== exploring) setExplore(on); }, water: () => { borrowed = null; choose(!waterOn()); setWater(pace.water); setUrl(); }, overview: () => overview(),
    along: () => { if (exploring) { giveBack(); nav.flyAlong(); } }, rim: () => { if (exploring) { giveBack(); nav.rimFloor(); } }, reset: () => resetView(),
    scale: (ve: number) => setScale(ve), contours: (on: boolean) => { contourT = on ? 1 : 0; if (reduced) contours = contourT; },
  };
  await Promise.all(['600 14px', '500 21px'].map((f) => document.fonts.load(`${f} "Barlow Semi Condensed"`))).catch(() => {});
  const ui = new UI(dem.meta, act), pick = (i: number) => { if (exploring) setExplore(false, i); else void goTo(i); };
  const names = STOPS.map((s, i) => ({ stop: i, title: s.title })).slice(1);
  /** Insets, away from a dot: fly to that place in Free Explore. */
  const jump = (go: () => void) => { if (loading) { setTimeout(() => jump(go), 60); return; } if (!exploring) setExplore(true, stop, false); giveBack(); go(); };
  const mini = new Minimap(document.querySelector('#mini')!, dem, names, pick, (x, z) => jump(() => nav.to(x, z)), (x, z) => nav.snap(x, z)), profile = new Profile(document.querySelector('#profile')!, dem, names, pick, (km) => jump(() => nav.toKm(km)));

  function setPlaying(p: boolean) { playing = p; dwell = 0; ui.playing(p); ui.progress(0); }
  function setUrl() { const u = new URL(location.href); u.searchParams.set('tour', '1'); u.searchParams.set('stop', String(stop)); if (waterPref === null) u.searchParams.delete('water'); else u.searchParams.set('water', waterPref ? '1' : '0'); if (u.href !== location.href) history.replaceState(null, '', u); }
  const qLook = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, UP));

  function flyPath(a: THREE.Vector3, b: THREE.Vector3, from: number, to: number): THREE.Vector3[] {
    const N = 120, out: THREE.Vector3[] = [], tw = dem.thalweg, axis = from > 0 && to > 0 && Math.abs(from - to) <= 3;
    const ia = axis ? dem.meta.stops[from - 1].thalwegIndex : 0, ib = axis ? dem.meta.stops[to - 1].thalwegIndex : 0;
    const T = (f: number) => { const k = Math.min(tw.length - 1.001, Math.max(0, f)), j = k | 0; return [tw[j].x + (tw[j + 1].x - tw[j].x) * (k - j), tw[j].z + (tw[j + 1].z - tw[j].z) * (k - j)]; };
    const [ax, az] = T(ia), [bx, bz] = T(ib);
    for (let i = 0; i <= N; i++) {
      const s = from === 0 ? plunge(i / N) : to === 0 ? 1 - plunge(1 - i / N) : i / N, p = V();
      if (axis) { const [x, z] = T(ia + (ib - ia) * s); p.set(x + (a.x - ax) * (1 - s) ** 3 + (b.x - bx) * s ** 3, 0, z + (a.z - az) * (1 - s) ** 3 + (b.z - bz) * s ** 3); } else p.lerpVectors(a, b, s);
      p.y = a.y + (b.y - a.y) * s; out.push(p);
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
    loading = false; if (i === 0) { panT = 0; poses[0] = undefined; } prepare(i); ensureCreatureLabels(i); if (i) poses[i] = posed(i, waterOn() ? 0 : 1); const target = poses[i]!;
    const arrive = () => { look.copy(target.look); aim.copy(target.aim); focus = target.dist; lampK = target.lamp; back = target.back; camera.position.copy(target.pos); camera.lookAt(look); };
    if (instant || reduced) { setWater(0); flight = null; transit = 0; arrive(); terrain.setTile(i - 1, 1); showCreatures(i, -1); return; }
    creaturesOf(i); showCreatures(i, from);
    const path = flyPath(camera.position.clone(), target.pos, from, i), q1 = qLook(target.pos, target.look); let qm: THREE.Quaternion | null = null;
    if (i > from && from > 0) { const p = path[50], n = path[92]; qm = qLook(p, V(n.x, p.y + (n.y - p.y) * 0.9, n.z)); }
    else if (from === 0) qm = qLook(camera.position, target.pos); // nose down along the dive
    flight = { path, q0: camera.quaternion.clone(), qm, q1, t: 0, dur: from === 0 || i === 0 ? pace.dive : pace.hop * Math.min(1.7, 1 + Math.max(0, Math.abs(i - from) - 1) * 0.14), from, to: i, end: arrive };
    // Leaving the surface, the sea rises under the camera before it dives. Coming back, it drains once the camera is out.
    if (from === 0) setWater(flight.dur * 0.46); else if (i === 0) setWater(flight.dur * 0.55, flight.dur * 0.25); else setWater(pace.water);
    if (i < 9) void dem.loadTile(i);
  }
  let loading = false;
  function showCreatures(a: number, b: number) { placed.forEach((l, k) => l.forEach((p) => (p.group.visible = k === a || k === b))); }

  function setScale(ve: number) {
    if (ve === dem.ve) return; nav.stop(); const away = exploring || !!flight, y = camera.position.y / dem.ve, ty = controls.target.y / dem.ve; if (flight) { flight.end(); flight = null; }
    dem.ve = ve; G.uVE.value = ve; const k = terrain.active; terrain.resetPatches(); invalidate(); ui.scale(ve, stop);
    if (away && exploring) { prepare(stop); ensureCreatureLabels(stop); showCreatures(stop, -1); terrain.setTile(k, k >= 0 ? 1 : 0); const near = stop > 0 && poses[stop] && camera.position.distanceTo(controls.target) < 200; if (near) { camera.position.copy(poses[stop]!.pos); controls.target.copy(poses[stop]!.look); } else { camera.position.y = Math.abs(camera.position.y) > 3000 ? camera.position.y : y * ve; controls.target.y = ty * ve; } }
    else void goTo(stop, true);
  }
  /** settle: turn gently to the subject on the way in. Off when another flight follows at once. */
  function setExplore(on: boolean, to = stop, settle = true) {
    if (on && loading) { setTimeout(() => { if (!exploring) setExplore(on, to, settle); }, 60); return; }
    exploring = on; setPlaying(false); ui.explore(on); resizeShift();
    if (on) {
      if (flight) { if (settle) flight.end(); flight = null; terrain.setTile(stop - 1, 1); showCreatures(stop, -1); }
      if (settle) controls.target.copy(stop ? aim : look); else controls.target.copy(camera.position).add(camera.getWorldDirection(fw).multiplyScalar(Math.max(1, focus)));
      nav.enable(true); if (settle && stop) nav.go({ pos: camera.position.clone(), look: controls.target.clone() }, undefined, 0.6);
    } else { nav.enable(false); giveBack(); void goTo(to, reduced); }
  }
  /** Put back the water that Canyon Overview took away. */
  function giveBack() { if (!borrowed) return; waterPref = borrowed.pref; borrowed = null; setWater(pace.water); }
  /** Free Explore: fly out to the coastline view with the water removed. */
  function overview() {
    if (!exploring) return; if (waterOn()) { borrowed = { pref: waterPref }; choose(false); setWater(pace.dive * 0.4, camera.position.y < 0 ? 1.6 : 0); }
    const o = openPose(); nav.go(o);
  }
  /** Free Explore: back to the framing of the current stop. */
  function resetView() { if (!exploring) return; giveBack(); const p = stop ? posed(stop, waterOn() ? 0 : 1) : openPose(); nav.go({ pos: p.pos, look: stop ? p.aim : p.look }); }

  // ---- layout ----
  let sx = 0, sy = 0, cardY = innerHeight, panels: DOMRect[] = [];
  const sheetUI = () => innerWidth <= 640 || (innerWidth <= 940 && innerHeight > innerWidth);
  function resizeShift() {
    const w = innerWidth, h = innerHeight; sx = sy = 0;
    if (!exploring) { if (sheetUI()) { const c = document.querySelector('#card')!.getBoundingClientRect(); cardY = c.top; sy = document.querySelector('#card.open') ? Math.max(0.05, 0.57 - (150 + c.top) / 2 / h) /* centre the animal between the inset and the raised sheet */ : Math.min(0.24, clamp01((h - c.top) / h) / 2) - 0.075; } else sx = Math.min(0.2, (22 + (h <= 560 ? 320 : 376) - 96) / w / 2); }
  }
  const measure = () => { panels = ['#card', '#gauge', '.read', '#map .frame', '#bar', '#xbar', '.tools'].map((q) => document.querySelector(q)!.getBoundingClientRect()).filter((b) => b.width); };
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
  const ft: number[] = []; let last = performance.now(), settleAt = Infinity /* shaders still compiling before this */, slow = 0, miniT = 0, frame = 0; const p3 = V(), fw = V(), side = V(), up = V(), dir = V(), at = V();
  const project = (p: THREE.Vector3) => { p3.copy(p).project(camera); return { x: (p3.x * 0.5 + 0.5) * innerWidth, y: (-p3.y * 0.5 + 0.5) * innerHeight, z: p3.z }; };

  function step(dt: number) {
    if (!reduced) time += dt; G.uTime.value = time % 5000; swim.value = time; let speed = 0;
    if (flight) {
      const f = flight; f.t = Math.min(1, f.t + dt / f.dur); const e = ease(f.from === 0 ? clamp01((f.t - 0.14) / 0.86) : f.t) /* the dive waits while the canyon fills */, k = Math.min(118.999, e * 120), j = k | 0; at.copy(camera.position); camera.position.lerpVectors(f.path[j], f.path[j + 1], e * 120 - j); camera.position.y = Math.max(camera.position.y, terrain.ground(camera.position.x, camera.position.z) + 0.25); /* detail tiles swap in flight, so check the ground as drawn */ speed = at.distanceTo(camera.position) / Math.max(dt, 1e-3);
      const s = smooth(e), qa = f.q0.clone(); if (f.qm) { qa.slerp(f.qm, smooth(e * 1.6)); qa.slerp(f.q1, smooth(f.from ? (e - 0.55) / 0.45 : (e - 0.88) / 0.12)); } else qa.slerp(f.q1, f.to ? s : smooth(e * 2.2)); camera.quaternion.copy(qa);
      const deep = f.from > 0 && f.to > 0 ? 1 : 0; transit = deep * smooth(e / 0.12) * smooth((1 - e) / 0.10);
      // Swap terrain detail in flight: out on departure, in on approach.
      if (f.from > 0 && e < 0.45) terrain.setTile(f.from - 1, e < 0.012 ? 1 : Math.min(0.998, 1 - smooth((e - 0.05) / 0.38)));
      else if (f.to > 0) terrain.setTile(f.to - 1, e > (deep ? 0.93 : 0.8) ? 1 : Math.min(0.998, smooth((e - 0.45) / 0.4))); else terrain.setTile(-1, 0);
      const T = poses[f.to]!; focus += (T.dist - focus) * smooth(e); lampK += (T.lamp - lampK) * smooth(e); back += (T.back - back) * smooth(e);
      if (f.t >= 1) { f.end(); terrain.setTile(f.to - 1, 1); showCreatures(f.to, -1); flight = null; transit = 0; }
    } else if (exploring) {
      nav.update(dt); const d = camera.position.distanceTo(controls.target); focus = reduced ? d : focus * (d / focus) ** Math.min(1, dt * 5); transit = clamp01((focus - 40) / 500); // eased, because the orbit centre can jump to the terrain behind it
    } else if (poses[stop] && !loading) {
      if (!stop) { if (!reduced) panT += dt; poses[0] = openPose(); }
      if (stop) poses[stop] = posed(stop, drain);
      const p = poses[stop]!; camera.position.copy(p.pos); look.copy(p.look); aim.copy(p.aim); focus = p.dist;
      if (!reduced && stop) { // a neutrally buoyant vehicle holding station
        const a = 0.010 * Math.min(3, p.dist) + 0.004; camera.position.x += Math.sin(time * 0.37) * a; camera.position.y += (Math.sin(time * 0.53) * 0.7 + Math.sin(time * 1.13) * 0.2) * a; camera.position.z += Math.sin(time * 0.29 + 1) * a - Math.sin(1) * a;
        look.x += Math.sin(time * 0.23) * a * 0.6; look.y += Math.sin(time * 0.31) * a * 0.5; }
      camera.lookAt(look);
      if (playing) { dwell += dt; ui.progress(clamp01(dwell / pace.dwell)); if (dwell >= pace.dwell) { if (stop < 9) void goTo(stop + 1); else setPlaying(false); } }
    }
    if (tide) { tide.t += dt; const s = clamp01(tide.t / tide.dur); drain = tide.from + (tide.to - tide.from) * smooth(s); if (s >= 1) { drain = tide.to; tide = null; } }
    G.uSea.value = seaLevel();
    contours += (contourT - contours) * (reduced ? 1 : Math.min(1, dt * 6)); G.uContour.value = contours;
    const kS = reduced ? 1 : Math.min(1, dt * 5); if (Math.abs(shift.x - sx) + Math.abs(shift.y - sy) > 1e-5) { shift.x += (sx - shift.x) * kS; shift.y += (sy - shift.y) * kS; }
    const y = camera.position.y, sea0 = G.uSea.value, above = y > sea0 || drain === 1, open = smooth((y - 5) / 400), clear = y - terrain.ground(camera.position.x, camera.position.z);
    camera.fov = THREE.MathUtils.lerp(tall ? 56 : 46, tall ? 46 : 38, open) + (above ? 12 * drain * (1 - open) : 0); camera.near = above ? Math.max(0.05, Math.min(0.5, focus * 0.2), Math.min(clear, Math.max(y, focus * 0.4)) * 0.02) : 0.05; camera.far = above ? 260000 : transit > 0.01 ? 30000 : 5000; applyShift(); camera.updateMatrixWorld();

    const depth = -y / dem.ve; G.uCamY.value = y; terrain.axis.visible = above && drain === 1 && contours > 0.5; terrain.setShore(above ? drain : 0);
    if (exploring) back = 0.8 + Math.min(1.2, focus * 0.35); const wide = 0.34 + Math.min(1.1, focus * 0.25) + Math.max(0, back - 2) * 1.15, reach = Math.min(9, focus) + back;
    updateOptics(Math.max(0.01, (sea0 - y) / dem.ve), Math.max(0, depth), above, drain, transit, 3.3 * lampK * Math.pow(reach, LAMP.decay) * (1 - transit * 0.6), rig);
    G.uVolK.value = Math.min(1, 3.2 / reach) * (back > 2 ? 0.42 : 1) * (1 - transit * 0.95); sea.visible = drain < 1;
    camera.getWorldDirection(fw); side.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    if (flight) dir.copy(fw).lerp(at.subVectors(poses[flight.to]!.aim, poses[flight.to]!.pos).normalize(), smooth((flight.t - 0.8) / 0.2)).normalize(); else dir.subVectors(exploring ? controls.target : aim, camera.position).normalize();
    rig.lamps.forEach((l, i) => {
      const sg = i ? 1 : -1; l.position.copy(camera.position).addScaledVector(side, sg * wide).addScaledVector(up, wide * 0.8).addScaledVector(fw, -back); l.target.position.copy(camera.position).addScaledVector(dir, Math.min(9, focus)).addScaledVector(side, sg * wide * 0.15); l.target.updateMatrixWorld(); l.updateMatrixWorld();
      G.uLampP.value[i].copy(l.position).applyMatrix4(camera.matrixWorldInverse); G.uLampD.value[i].copy(l.target.position).applyMatrix4(camera.matrixWorldInverse).sub(G.uLampP.value[i]).normalize();
    });
    renderer.shadowMap.autoUpdate = !above && (!light || frame % 2 === 0 || !!flight); snow.mesh.visible = !above; snow.uFade.value = Math.max(0.15, 1 - speed / 260) * (1 - transit * 0.7); snow.uPx.value = (innerHeight * ratio) / (2 * Math.tan((camera.fov * RAD) / 2));

    let glow = false; placed.forEach((list) => list.forEach((p) => { if (!p.group.visible) return; if (p.id === 'sediment') p.model.root.visible = drain < 0.5; /* no current without water */ if (!reduced || frame < 3) p.model.update(time); glow ||= p.model.glows; }));
    ambient.update(time, camera.position, dir, focus, depth, above ? 0 : (1 - transit) * clamp01(1.2 - speed / 12), (x, z) => terrain.ground(x, z)); glow ||= ambient.glows;
    const hideAt = (x: number, w: number, y: number) => panels.some((b) => x + w > b.left && x - w < b.right && y > b.top && y - 26 < b.bottom);
    const sheet = sheetUI(), cardTop = !sheet ? Infinity : exploring ? document.querySelector('#xbar')!.getBoundingClientRect().top : cardY; // names never slide under the bottom sheet
    const high = exploring && y > 2500, scene0 = high || (stop === 0 && !exploring) || (stop === 0 && y > 0), raised = document.body.classList.contains('sheet-open'); // place names belong to the view from above, animal names to their stop
    interface Box { l: number; r: number; t: number; b: number }
    const taken: Box[] = [], meets = (a: Box) => taken.some((b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b), life: { l: Label; x: number; y: number; hw: number; h: number; foot: number; mid: number }[] = [];
    const animals = scene0 || !stop ? [] : (placed.get(stop) ?? []).filter((q) => q.name).map((q) => { const f = modelFocus(q), c = project(f), e = project(f.addScaledVector(up, q.model.radius * q.group.scale.x)); return { name: q.name, x: c.x, y: c.y, r: Math.hypot(e.x - c.x, e.y - c.y) }; });
    for (const l of labels) {
      const p = project(l.at()), span = l.el.firstElementChild as HTMLElement, hw = span.clientWidth / 2 + 8, seaName = l.el.classList.contains('sea'), mine = l.stop ? l.stop === stop && !scene0 && (!exploring || tmp.copy(camera.position).distanceTo(frames[stop]?.F ?? tmp) < 150) : scene0;
      const on = mine && !loading && !flight && p.z < 1 && p.x > 30 && p.x < innerWidth - 30 && p.y > 40 && p.y < innerHeight && p.y < cardTop - 6 && !(scene0 && innerWidth <= 640 && p.y < 205) && !(seaName && hideAt(p.x, hw - 8, p.y)); l.el.style.opacity = on ? '1' : '0'; if (!on) continue;
      const x = Math.min(innerWidth - hw, Math.max(hw, p.x)), yMin = innerWidth > 640 ? 96 : raised ? 96 : scene0 ? 236 : x + hw > innerWidth * 0.48 ? 222 : 168, ly = Math.max(p.y, yMin);
      if (l.stop) { const a = animals.find((q) => q.name === l.el.textContent); if (raised && a && hideAt(a.x, 0, a.y + 13)) { l.el.style.opacity = '0'; continue; } /* its animal is behind the inset */ life.push({ l, x, y: raised ? p.y : ly, hw, h: span.offsetHeight, foot: a ? a.y + a.r : ly, mid: a ? a.y : ly }); continue; }
      // A feature name gives way to a town. A town moves up, or down if a panel is in the way.
      const at0 = (v: number): Box => ({ l: x - hw, r: x + hw, t: v - 42, b: v }); let v = ly;
      if (meets(at0(v))) { if (seaName) { l.el.style.opacity = '0'; continue; } v = p.y - 42; if (v < 60 || meets(at0(v)) || hideAt(x, hw, v)) v = ly + 42; }
      taken.push(at0(v)); l.el.style.transform = `translate(${x.toFixed(1)}px,${v.toFixed(1)}px)`;
    }
    // Animal names, highest animal first. Each sits above its animal. If another name or animal is there, it goes below its own animal, or failing that higher up.
    life.sort((a, b) => a.mid - b.mid);
    for (const q of life) {
      const chip = drain > 0.5 ? 12 : 0, box = (v: number, under: boolean): Box => ({ l: q.x - q.hw + 4, r: q.x + q.hw - 4, t: under ? v + 10 : v - chip - q.h - 3, b: under ? v + 16 + q.h : v - chip + 3 });
      const free = (b: Box) => !meets(b) && b.b < cardTop - 4 && b.t > (raised ? 56 : 44) && !hideAt(q.x, q.hw - 8, b.b) && !animals.some((a) => a.name !== q.l.el.textContent && a.x + a.r * 0.4 > b.l && a.x - a.r * 0.4 < b.r && a.y + a.r * 0.4 > b.t && a.y - a.r * 0.4 < b.b);
      const spots: [number, boolean][] = [[q.y, false], [q.foot, true], [q.y - q.h - 10, false], [q.y - 2 * q.h - 20, false], [q.foot + q.h + 10, true]], was = q.l.spot; if (was) spots.unshift(spots.splice(was, 1)[0]); // stay put while the last place is still free, so names do not flicker
      const k = spots.findIndex(([v, u]) => free(box(v, u))); if (k < 0) { q.l.spot = 0; q.l.el.style.opacity = '0'; continue; }
      const [v, under] = spots[k]; q.l.spot = was ? (k === 0 ? was : k <= was ? k - 1 : k) : k; taken.push(box(v, under)); q.l.el.classList.toggle('under', under); q.l.el.style.transform = `translate(${q.x.toFixed(1)}px,${v.toFixed(1)}px)`;
    }
    { const o = tall ? OPEN.tall : OPEN.wide, [bx, bz] = dem.toXZ(o.bar[0], o.bar[1]); bar.draw(scene0 && !flight && y > 1500, innerWidth, innerHeight, Math.round(-sample(dem.near, bx, bz)), (d) => project(at.set(bx, -d * dem.ve, bz))); }
    ui.depth(depth); miniT += dt; if (miniT > 0.08 || frame < 3) { miniT = 0; measure(); mini.draw(camera.position.x, camera.position.z, fw.x, fw.z, stop); profile.draw(camera.position.x, camera.position.z, depth, stop); }
    renderer.info.reset(); post.render(scene, camera, glow && !above, reduced ? 0.37 : (frame * 0.618) % 1); frame++;
  }
  const about = document.querySelector<HTMLDialogElement>('#about')!;
  function loop(now: number) {
    requestAnimationFrame(loop); if (manual) { last = now; return; } const ms = now - last; last = now; if (ms <= 0 || about.open) return; // the About panel hides the scene, so rest the GPU
    ft.push(ms); if (ft.length > 600) ft.shift();
    // Lower the render resolution if this device cannot keep up.
    slow = ms > 26 && ms < 400 && now > settleAt ? slow + 1 : Math.max(0, slow - 2); if (slow > 60 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; resize(); }
    step(Math.min(0.06, ms / 1000));
  }

  // ---- test and capture hooks ----
  (window as unknown as Record<string, unknown>).__MONTEREY_DEBUG__ = {
    get cameraDepth() { return -camera.position.y / dem.ve; }, get stopIndex() { return stop; }, get settled() { return !flight && !loading; }, get playing() { return playing; }, get exploring() { return exploring; }, get navBusy() { return nav.flying || nav.cruising; }, get target() { return controls.target.toArray(); }, get reduced() { return reduced; }, get drain() { return drain; }, get waterOn() { return waterOn(); }, get waterPref() { return waterPref; }, get above() { return G.uAbove.value > 0.5; }, get seaLevel() { return G.uSea.value / dem.ve; }, OPEN, get exaggeration() { return dem.ve; }, get contours() { return contours; },
    get pitch() { camera.getWorldDirection(fw); return Math.asin(fw.y) / RAD; }, get position() { return camera.position.toArray(); },
    /** Elevation angle of the wall skyline ahead of the camera, true metres. */
    get wallAngle() { camera.getWorldDirection(fw); const l = Math.hypot(fw.x, fw.z); let m = -90; for (let d = 5; d < 1500; d *= 1.12) m = Math.max(m, Math.atan2(terrain.ground(camera.position.x + (fw.x / l) * d, camera.position.z + (fw.z / l) * d) - camera.position.y, d) / RAD); return m; },
    /** Lat, lon and depth of the seafloor under a screen point. */ pick(sx: number, sy: number) { const o = camera.position, d = V(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(o).normalize(); let t = 0; for (; t < 3e5; t += 100) if (o.y + d.y * t < dem.groundY(o.x + d.x * t, o.z + d.z * t)) break; const x = o.x + d.x * t, z = o.z + d.z * t, p = dem.meta.projection; return [+(p.lat0 - z / p.metersPerDegreeLat).toFixed(3), +(p.lon0 + x / p.metersPerDegreeLon).toFixed(3), Math.round(-dem.baseElev(x, z)), Math.round(t)]; },
    get scaleBar() { return bar.box; }, get scalePole() { return bar.pole; }, get coast() { return ([[36.962, -122.02], [36.804, -121.788], [36.603, -121.893]] as const).map(([a, b]) => project(ll(a, b))); }, /** Screen positions along the canyon axis, head to fan. */ get axis() { return dem.thalweg.filter((_, i) => i % 40 === 0).map((p) => project(V(p.x, p.elev * dem.ve, p.z))); },
    get focalPoint() { const p = project(stop && frames[stop] ? frames[stop].F : look); return { x: p.x, y: p.y }; },
    get subjects() { return (placed.get(stop) ?? []).map((p) => { const f = modelFocus(p), c = project(f), r = p.model.radius * p.group.scale.x, u = V().setFromMatrixColumn(camera.matrixWorld, 1), e = project(f.clone().addScaledVector(u, r)); return { id: p.id, x: c.x, y: c.y, r: Math.hypot(e.x - c.x, e.y - c.y), lineOfSight: clearLine(camera.position, f), depth: -f.y / dem.ve }; }); },
    get labels() { return labels.filter((l) => l.stop === stop && l.el.style.opacity === '1').map((l) => { const b = l.el.firstElementChild!.getBoundingClientRect(); return { text: l.el.textContent, x: b.x, y: b.y, w: b.width, h: b.height }; }); },
    get clearance() { return camera.position.y - terrain.ground(camera.position.x, camera.position.z); },
    get stats() { const a = [...ft].sort((x, z) => x - z), n = a.length, avg = a.reduce((x, z) => x + z, 0) / Math.max(1, n); return { samples: n, fps: 1000 / avg, avgFrameMs: avg, p95FrameMs: a[Math.floor(n * 0.95)] ?? 0, pixelRatio: ratio, triangles: renderer.info.render.triangles, tier: light ? 'mobile' : 'desktop' }; },
    get tier() { return { regional: dem.w, tile: dem.tiles[Math.max(0, stop - 1)]?.n, shadow: rig.lamps[0].shadow.mapSize.x, shadowLights: rig.lamps.filter((l) => l.castShadow).length, snow: snow.mesh.geometry.attributes.position.count, pixelRatio: ratio }; },
    resetStats() { ft.length = 0; last = performance.now(); }, renderer: (() => { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; })(),
    setPan(t: number) { panT = t; }, setRatio(r: number) { ratio = r; resize(); }, manual(on: boolean) { manual = on; }, step(s: number) { step(s); renderer.getContext().finish(); }, pace, go: goTo, play: () => setPlaying(true), async preload() { for (let i = 0; i < 9; i++) await dem.loadTile(i); for (let i = 1; i <= 9; i++) { creaturesOf(i).forEach((p) => (p.group.visible = i === stop)); } },
    /** Free camera for development: true metres relative to a stop's subject. */
    view(p: number[], t: number[]) { const F = frames[stop].F; setExplore(true); nav.stop(); camera.position.set(F.x + p[0], F.y + p[1], F.z + p[2]); controls.target.set(F.x + t[0], F.y + t[1], F.z + t[2]); }, scene, camera, G, post, rig, GLOW,
  };

  /** Read-only: is the sea life moving? Compare two calls. Every signature changes between frames, and none do under reduced motion. */
  (window as unknown as Record<string, unknown>).__montereyFauna = Object.freeze({
    get reducedMotion() { return reduced; }, get time() { return time; }, get stop() { return stop; },
    signatures: () => [...(placed.get(stop) ?? []).filter((p) => p.name).map((p) => signature(p.id, p.model.root)), ...(ambient.group.visible ? [signature('ambient', ambient.group)] : [])],
  });

  // ---- go ----
  document.querySelector('#card')!.addEventListener('click', () => requestAnimationFrame(resizeShift));
  await document.fonts.ready.catch(() => {}); stop = first; G.uVE.value = dem.ve;
  const wq = query.get('water'); if (wq === '0' || wq === '1') choose(wq === '1');
  await goTo(first, true); resize(); step(0); step(0);
  document.querySelector('#veil')!.classList.add('off'); document.body.dataset.ready = '1'; requestAnimationFrame((t) => { last = t; settleAt = t + 2000; loop(t); }); void post.precompile(terrain.group, camera, scene);
  // Build the neighbouring stops while idle so flights start without a hitch.
  const idle = (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200))) as (f: () => void) => void; let warmed = -1;
  const warm = async () => { const i = stop + 1; if (!flight && !loading && i !== warmed && i <= 9 && !exploring) { warmed = i; await dem.loadTile(i - 1); idle(() => { if (!flight && !loading && !placed.has(i)) { const list = creaturesOf(i); list.forEach((p) => { p.group.visible = i === stop; void post.precompile(p.group, camera, scene); }); idle(() => { if (flight) return; terrain.prebuild(i - 1); void post.precompile(terrain.group, camera, scene); }); } }); } setTimeout(() => idle(() => void warm()), 700); }; setTimeout(() => void warm(), 300);
}

start().catch((e) => {
  console.error(e); const p = document.querySelector('#veil p'); if (p) p.textContent = 'The 3D view could not start. This page needs WebGL 2 and its data files. Try reloading, or use a current browser.';
});
