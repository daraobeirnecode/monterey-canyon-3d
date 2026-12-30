/**
 * Download real bathymetry + coastal land elevation, merge the two sources,
 * place the tour stops on real canyon walls, and bake compact grids for the app.
 *
 *   node scripts/fetch-bathymetry.mjs            # reuse data-raw/ if present
 *   node scripts/fetch-bathymetry.mjs --refresh  # force new downloads
 *
 * 1. GMRT v4.5.1, resolution=max. CC BY 4.0. Ryan et al. (2009) doi:10.1029/2008GC002332
 * 2. NOAA NCEI DEM_all, restricted to its 1/9 arc-second CUDEM rasters. U.S. Government
 *    work, public domain. Used wherever it has data; GMRT fills the rest.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { NOAA, noaa } from './sources.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'data-raw');
const OUT = path.join(ROOT, 'public', 'data');
const REFRESH = process.argv.includes('--refresh');
const BBOX = { north: 37.05, west: -122.65, east: -121.72, south: 36.32 };
/** Surroundings of the detailed area, so the drained view runs on past the coast ranges and the fan. */
const FAR = { north: 38.05, west: -124.3, east: -120.5, south: 35.4 };
const M_LAT = 110990; // metres per degree of latitude at ~36.7 N
const M_LON = 111320 * Math.cos((36.685 * Math.PI) / 180);
const D = 180 / Math.PI;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
fs.mkdirSync(RAW, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });

async function gmrt(b, resolution, name) {
  const url = `https://www.gmrt.org/services/GridServer?north=${b.north}&west=${b.west}&east=${b.east}&south=${b.south}&layer=topo&format=esriascii&resolution=${resolution}`;
  const asc = path.join(RAW, `${name}.asc`), meta = path.join(RAW, `${name}.meta.json`);
  if (!REFRESH && fs.existsSync(asc) && fs.existsSync(meta)) return { text: fs.readFileSync(asc, 'utf8'), ...JSON.parse(fs.readFileSync(meta, 'utf8')) };
  console.log('GET', url);
  const r = await fetch(url, { signal: AbortSignal.timeout(420000) }), text = await r.text();
  if (!r.ok || !/^ncols/i.test(text)) throw new Error(`GMRT HTTP ${r.status}: ${text.slice(0, 160)}`);
  const cd = r.headers.get('content-disposition') ?? '', v = cd.match(/GMRTv(\d+)_(\d+)(?:_(\d+))?_/);
  const info = { requestedResolution: resolution, filename: cd.match(/filename="?([^";]+)/)?.[1] ?? null, version: v ? [v[1], v[2], v[3]].filter(Boolean).join('.') : 'unknown', downloadDate: new Date().toLocaleDateString('en-CA'), url };
  fs.writeFileSync(asc, text); fs.writeFileSync(meta, JSON.stringify(info, null, 2));
  return { text, ...info };
}

function parse(text) {
  const lines = text.split(/\r?\n/);
  const h = {};
  let i = 0;
  for (; /^[a-z]/i.test(lines[i]); i++) {
    const [k, v] = lines[i].trim().split(/\s+/);
    h[k.toLowerCase()] = Number(v);
  }
  const { ncols: nc, nrows: nr, cellsize: cs, nodata_value: nd } = h;
  const z = new Float32Array(nc * nr);
  for (let r = 0; r < nr; r++) {
    const row = lines[i + r].trim().split(/\s+/);
    if (row.length !== nc) throw new Error(`Row ${r} has ${row.length} values, expected ${nc}`);
    for (let c = 0; c < nc; c++) {
      const v = Number(row[c]);
      if (v === nd || !Number.isFinite(v)) throw new Error(`No-data at row ${r}, col ${c}`);
      z[r * nc + c] = v;
    }
  }
  // Row 0 = north. Bounds refer to cell centres of the outer rows/columns.
  return {
    nc, nr, cs, z,
    west: h.xllcorner + cs / 2, east: h.xllcorner + cs * (nc - 0.5),
    south: h.yllcorner + cs / 2, north: h.yllcorner + cs * (nr - 0.5),
  };
}

const range = (a) => {
  let min = Infinity, max = -Infinity;
  for (const v of a) { if (v < min) min = v; if (v > max) max = v; }
  return { min: +min.toFixed(1), max: +max.toFixed(1) };
};

function sampler(g) {
  return (lat, lon) => {
    const x = Math.min(g.nc - 1.001, Math.max(0, (lon - g.west) / g.cs));
    const y = Math.min(g.nr - 1.001, Math.max(0, (g.north - lat) / g.cs));
    const c = x | 0, r = y | 0, fx = x - c, fy = y - r, i = r * g.nc + c;
    return (g.z[i] * (1 - fx) + g.z[i + 1] * fx) * (1 - fy) +
      (g.z[i + g.nc] * (1 - fx) + g.z[i + g.nc + 1] * fx) * fy;
  };
}

/** Area-weighted (tent filter) resample; vertices span the exact grid bounds. */
function resample(g, w, h) {
  const out = new Float32Array(w * h);
  const sx = (g.nc - 1) / (w - 1), sy = (g.nr - 1) / (h - 1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const cx = i * sx, cy = j * sy;
    let sum = 0, wt = 0;
    for (let r = Math.max(0, Math.ceil(cy - sy)); r <= Math.min(g.nr - 1, cy + sy); r++)
      for (let c = Math.max(0, Math.ceil(cx - sx)); c <= Math.min(g.nc - 1, cx + sx); c++) {
        const k = Math.max(1e-4, 1 - Math.abs(r - cy) / sy) * Math.max(1e-4, 1 - Math.abs(c - cx) / sx);
        sum += k * g.z[r * g.nc + c]; wt += k;
      }
    out[j * w + i] = sum / wt;
  }
  return out;
}

/** Sliding minimum over a (2r+1)^2 window (separable). */
function localMin(z, nc, nr, rad) {
  const a = new Float32Array(z.length), b = new Float32Array(z.length);
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    let m = Infinity;
    for (let k = Math.max(0, c - rad); k <= Math.min(nc - 1, c + rad); k++) m = Math.min(m, z[r * nc + k]);
    a[r * nc + c] = m;
  }
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    let m = Infinity;
    for (let k = Math.max(0, r - rad); k <= Math.min(nr - 1, r + rad); k++) m = Math.min(m, a[k * nc + c]);
    b[r * nc + c] = m;
  }
  return b;
}

/**
 * Canyon thalweg: least-cost path from the head off Moss Landing to the deep
 * channel, where cost rises with height above the local (±1.2 km) minimum.
 */
function thalweg(g, from, to) {
  const w = Math.round(g.nc / 2), h = Math.round(g.nr / 2);
  const z = resample(g, w, h);
  const lonOf = (c) => g.west + ((g.east - g.west) * c) / (w - 1);
  const latOf = (r) => g.north - ((g.north - g.south) * r) / (h - 1);
  const dx = ((g.east - g.west) / (w - 1)) * M_LON, dy = ((g.north - g.south) / (h - 1)) * M_LAT;
  const mn = localMin(z, w, h, Math.round(1200 / dx));
  const idx = ([lat, lon]) =>
    Math.round(((g.north - lat) / (g.north - g.south)) * (h - 1)) * w +
    Math.round(((lon - g.west) / (g.east - g.west)) * (w - 1));
  const start = idx(from), end = idx(to);
  const dist = new Float64Array(w * h).fill(Infinity), prev = new Int32Array(w * h).fill(-1);
  const heap = [[0, start]]; dist[start] = 0;
  const push = (n) => { heap.push(n); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return t; };
  while (heap.length) {
    const [d, i] = pop();
    if (i === end) break;
    if (d > dist[i]) continue;
    const r = (i / w) | 0, c = i % w;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const rr = r + a, cc = c + b;
      if (rr < 0 || cc < 0 || rr >= h || cc >= w) continue;
      const j = rr * w + cc;
      if (z[j] > 0) continue;
      const nd = d + Math.hypot(a * dy, b * dx) * (1 + ((z[j] - mn[j]) / 12) ** 1.5);
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push([nd, j]); }
    }
  }
  const cells = [];
  for (let i = end; i !== -1; i = prev[i]) cells.push(i);
  cells.reverse();
  let pts = cells.map((i) => ({ lat: latOf((i / w) | 0), lon: lonOf(i % w) }));
  for (let k = 0; k < 4; k++) // light smoothing of the 8-connected staircase
    pts = pts.map((p, i) => i && i < pts.length - 1 ? {
      lat: (pts[i - 1].lat + 2 * p.lat + pts[i + 1].lat) / 4,
      lon: (pts[i - 1].lon + 2 * p.lon + pts[i + 1].lon) / 4 } : p);
  // Resample to an even 250 m spacing.
  const out = [{ ...pts[0], km: 0 }];
  let acc = 0, next = 0.25;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const s = Math.hypot((b.lon - a.lon) * M_LON, (b.lat - a.lat) * M_LAT) / 1000;
    while (acc + s >= next) {
      const t = (next - acc) / s;
      out.push({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t, km: next });
      next += 0.25;
    }
    acc += s;
  }
  return out;
}


/** Distance (cells, capped) from each valid cell to the nearest gap or grid edge, for feathering. */
function feather(z, w, h, cap) {
  const d = new Float32Array(w * h).fill(cap);
  for (let i = 0; i < d.length; i++) { const c = i % w, r = (i / w) | 0; if (Number.isNaN(z[i])) d[i] = 0; else if (!c || !r || c === w - 1 || r === h - 1) d[i] = 1; }
  for (let i = 0; i < d.length; i++) { if (i % w) d[i] = Math.min(d[i], d[i - 1] + 1); if (i >= w) d[i] = Math.min(d[i], d[i - w] + 1); }
  for (let i = d.length - 1; i >= 0; i--) { if ((i + 1) % w) d[i] = Math.min(d[i], d[i + 1] + 1); if (i + w < d.length) d[i] = Math.min(d[i], d[i + w] + 1); }
  return d;
}

/** Compact grid: uint16 steps, left-neighbour deltas, high and low bytes split, gzip. */
function pack(name, z, w, h) {
  let lo = Infinity, hi = -Infinity; for (const v of z) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const step = Math.max(0.05, (hi - lo) / 65000), n = w * h, q = new Uint16Array(n), b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) q[i] = Math.round((z[i] - lo) / step);
  for (let i = 0; i < n; i++) { const d = (q[i] - (i % w ? q[i - 1] : i ? q[i - w] : 0)) & 65535, s = d & 32768 ? ((~d & 65535) << 1) | 1 : d << 1; b[i] = (s >> 8) & 255; b[n + i] = s & 255; }
  const f = zlib.gzipSync(b, { level: 9 }); fs.writeFileSync(path.join(OUT, name), f);
  return { file: name, width: w, height: h, min: +lo.toFixed(2), step, max: +hi.toFixed(1) };
}

// ---- 1. sources -----------------------------------------------------------
const RW = 2048, RH = Math.round((RW * (BBOX.north - BBOX.south)) / (BBOX.east - BBOX.west));
const [src, farSrc, reg] = await Promise.all([gmrt(BBOX, 'max', 'gmrt-max'), gmrt(FAR, 'med', 'gmrt-far'), noaa(RAW, 'regional', BBOX, RW, RH, REFRESH)]);
const g = parse(src.text), gAt = sampler(g), raw = range(g.z);
const cell = { lon: +(g.cs * M_LON).toFixed(1), lat: +(g.cs * M_LAT).toFixed(1) };
console.log(`GMRT ${g.nc}x${g.nr}, cell ${cell.lon} x ${cell.lat} m, ${raw.min} .. ${raw.max} m`);
const fg = parse(farSrc.text), farCell = { lon: +(fg.cs * M_LON).toFixed(0), lat: +(((fg.north - fg.south) / (fg.nr - 1)) * M_LAT).toFixed(0) };
console.log(`GMRT surroundings ${fg.nc}x${fg.nr}, cell ${farCell.lon} x ${farCell.lat} m`);
console.log(`NOAA regional ${reg.w}x${reg.h}, ${(reg.px * M_LON).toFixed(1)} x ${(reg.py * M_LAT).toFixed(1)} m, ${((1 - reg.missing) * 100).toFixed(1)}% covered`);

// ---- 2. merged regional grid (NOAA feathered into GMRT over ~1.2 km) ------
const fd = feather(reg.z, reg.w, reg.h, 40);
const grid = { nc: reg.w, nr: reg.h, z: new Float32Array(reg.w * reg.h), cs: reg.px, west: reg.west + reg.px / 2, north: reg.north - reg.py / 2 };
grid.east = grid.west + reg.px * (reg.w - 1); grid.south = grid.north - reg.py * (reg.h - 1);
for (let r = 0, i = 0; r < reg.h; r++) for (let c = 0; c < reg.w; c++, i++) {
  const k = smooth(0, 30, fd[i]), b = k < 1 ? gAt(grid.north - r * reg.py, grid.west + c * reg.px) : 0;
  grid.z[i] = k > 0 ? reg.z[i] * k + b * (1 - k) : b;
}
const at = sampler(grid);
const covered = (lat, lon) => { const c = Math.round((lon - grid.west) / reg.px), r = Math.round((grid.north - lat) / reg.py); return c >= 0 && r >= 0 && c < reg.w && r < reg.h ? smooth(0, 30, fd[r * reg.w + c]) : 0; };

// ---- 3. thalweg -----------------------------------------------------------
const tw = thalweg(grid, [36.8042, -121.7905], [36.5, -122.62]);
for (const p of tw) p.elev = at(p.lat, p.lon);
let deepest = 0, rise = 0;
for (const p of tw) { deepest = Math.min(deepest, p.elev); rise = Math.max(rise, p.elev - deepest); }
console.log(`Thalweg ${tw.at(-1).km} km, ${tw[0].elev.toFixed(0)} -> ${tw.at(-1).elev.toFixed(0)} m, max reverse step ${rise.toFixed(0)} m`);

// ---- 4. stops on real walls -----------------------------------------------
/**
 * depth: featured depth. floor: thalweg depth near which to search. kind:
 *  wall  - subject hangs `off` metres out from the steepest wall found at that depth
 *  ledge - gentler ground at that depth with the steepest wall rising behind it
 *  floor - canyon floor, as close as possible to the foot of a wall
 */
const STOPS = [
  { stop: 1, depth: 80, floor: 150, kind: 'wall', off: 9 },
  { stop: 2, depth: 280, floor: 420, kind: 'wall', off: 6.5 },
  { stop: 3, depth: 580, floor: 730, kind: 'wall', off: 6 },
  { stop: 4, depth: 750, floor: 860, kind: 'wall', off: 6.5 },
  { stop: 5, depth: 880, floor: 980, kind: 'ledge' },
  { stop: 6, depth: 1080, floor: 1230, kind: 'ledge' },
  { stop: 7, depth: 1400, floor: 1560, kind: 'ledge' },
  { stop: 8, depth: 2100, floor: 2330, kind: 'wall', off: 9 },
  { stop: 9, depth: 2950, floor: 2950, kind: 'floor' },
];
const TILE_KM = 5, SEARCH_KM = 8;
const box = (p, km) => ({ west: p.lon - (km * 500) / M_LON, east: p.lon + (km * 500) / M_LON, south: p.lat - (km * 500) / M_LAT, north: p.lat + (km * 500) / M_LAT });
const move = (p, e, n) => ({ lat: p.lat + n / M_LAT, lon: p.lon + e / M_LON });

let from = 0;
const seeds = STOPS.map((s) => { let i = from; while (i < tw.length - 1 && -tw[i].elev < s.floor) i++; from = i; return { ...s, i, p: tw[i] }; });
const placed = await Promise.all(seeds.map(async (s) => {
  const t = await noaa(RAW, `search${s.stop}`, box(s.p, SEARCH_KM), 800, 800, REFRESH);
  const e = (la, lo) => { const v = t.at(la, lo); return Number.isNaN(v) ? at(la, lo) : v; };
  let best = null;
  const R = SEARCH_KM * 500 - 900;
  for (let y = -R; y <= R; y += 20) for (let x = -R; x <= R; x += 20) {
    const p = move(s.p, x, y), z = e(p.lat, p.lon); if (Math.abs(z + s.depth) > (s.kind === 'floor' ? 25 : 9)) continue;
    // Nearest point of the main axis keeps us in the main canyon, not a side gully.
    let da = 1e9, ia = 0; for (let k = Math.max(0, s.i - 4); k <= Math.min(tw.length - 1, s.i + 9); k++) { const d = Math.hypot((tw[k].lon - p.lon) * M_LON, (tw[k].lat - p.lat) * M_LAT); if (d < da) { da = d; ia = k; } }
    if (da > 2200 || ia === s.i - 4 || ia === s.i + 9) continue;
    let top = null;
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12, u = [Math.cos(a), Math.sin(a)], E = (d) => { const q = move(p, u[0] * d, u[1] * d); return e(q.lat, q.lon); };
      const near = s.kind === 'wall' ? [20, 40, 80, 160, 320] : s.kind === 'ledge' ? [30, 50, 90, 170, 320] : [60, 110, 180, 300, 500];
      const ang = near.map((d) => Math.atan2(E(d) - z, d) * D), out = E(-s.off || -20) - z, open = Math.atan2(E(-120) - z, 120) * D;
      if (open > (s.kind === 'floor' ? 6 : -2)) continue;
      if (s.kind === 'wall' && (out > -s.off * 0.55 || E(-s.off - 14) - z > -7)) continue;
      const flat = s.kind === 'ledge' ? Math.abs(Math.atan2(E(8) - E(-12), 20) * D) : 0;
      const score = ang.reduce((q, v) => q + v, 0) / 5 - flat * 0.45 - da / 260 + Math.min(...ang.slice(0, 4)) * 0.4 - (s.kind === 'floor' ? Math.abs(z + s.depth) * 0.2 : 0);
      if (!top || score > top.score) top = { score, u, ang, flat, out };
    }
    if (top && (!best || top.score > best.score)) best = { ...top, p, z, da, ia };
  }
  if (!best) throw new Error(`No site for stop ${s.stop}`);
  const off = s.off ?? 0, sub = move(best.p, -best.u[0] * off, -best.u[1] * off), a = tw[Math.max(0, best.ia - 4)], b = tw[Math.min(tw.length - 1, best.ia + 4)];
  let ex = (b.lon - a.lon) * M_LON, ny = (b.lat - a.lat) * M_LAT; const l = Math.hypot(ex, ny); ex /= l; ny /= l;
  return { s, sub, best, e, axis: tw[best.ia], out: {
    stop: s.stop, kind: s.kind, thalwegKm: tw[best.ia].km, thalwegIndex: best.ia,
    axis: { lat: +tw[best.ia].lat.toFixed(6), lon: +tw[best.ia].lon.toFixed(6), seafloorDepth: Math.round(-tw[best.ia].elev) },
    subject: { lat: +sub.lat.toFixed(6), lon: +sub.lon.toFixed(6), depth: s.depth, seafloorDepth: Math.round(-e(sub.lat, sub.lon)) },
    axisDirEN: [+ex.toFixed(4), +ny.toFixed(4)], outDirEN: [+(-best.u[0]).toFixed(4), +(-best.u[1]).toFixed(4)],
    wallAnglesDeg: best.ang.map((v) => +v.toFixed(0)),
  } };
}));
const stops = placed.map((p) => p.out);
console.table(stops.map((s) => ({ stop: s.stop, km: s.thalwegKm, axis: s.axis.seafloorDepth, lat: s.subject.lat, lon: s.subject.lon, depth: s.subject.depth, floor: s.subject.seafloorDepth, wall: s.wallAnglesDeg.join(' ') })));

// ---- 5. detail tiles ------------------------------------------------------
const TN = 512;
const tiles = await Promise.all(placed.map(async ({ s, sub }) => {
  const c = { lat: +sub.lat.toFixed(6), lon: +sub.lon.toFixed(6) }, t = await noaa(RAW, `tile${s.stop}`, box(c, TILE_KM + 0.1), 522, 522, REFRESH), z = new Float32Array(TN * TN);
  let hi = 0;
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const p = move(c, (i / (TN - 1) - 0.5) * TILE_KM * 1000, (0.5 - j / (TN - 1)) * TILE_KM * 1000), v = t.at(p.lat, p.lon), k = Number.isNaN(v) ? 0 : covered(p.lat, p.lon);
    z[j * TN + i] = k > 0 ? v * k + at(p.lat, p.lon) * (1 - k) : at(p.lat, p.lon); hi += k;
  }
  const small = resample({ nc: TN, nr: TN, z }, 256, 256);
  return { z, meta: { stop: s.stop, noaaShare: +(hi / (TN * TN)).toFixed(3), noaaCellMeters: +(t.px * M_LON).toFixed(1), desktop: pack(`tile-${s.stop}.bin`, z, TN, TN), mobile: pack(`tile-${s.stop}-m.bin`, small, 256, 256) } };
}));
console.table(tiles.map((t) => ({ stop: t.meta.stop, noaa: t.meta.noaaShare, cell: t.meta.noaaCellMeters, min: t.meta.desktop.min, max: t.meta.desktop.max })));

// ---- 6. checks ------------------------------------------------------------
const mr = range(grid.z), checks = {
  'land above +500 m': mr.max > 500, 'deep fan between -3,100 and -3,900 m': mr.min < -3100 && mr.min > -3900,
  'bay shelf (36.88,-121.90) between -30 and -120 m': at(36.88, -121.9) < -30 && at(36.88, -121.9) > -120,
  'thalweg descends below -2,900 m': deepest < -2900, 'thalweg reverse steps under 60 m': rise < 60,
  'every subject is at or above the seafloor': stops.every((s) => s.subject.seafloorDepth >= s.subject.depth - 25),
  'every tile is mostly NOAA 1/9 arc-second data': tiles.every((t) => t.meta.noaaShare > 0.6),
};
for (const [k, v] of Object.entries(checks)) console.log(v ? 'PASS' : 'FAIL', k);
if (Object.values(checks).some((v) => !v)) process.exitCode = 1;

// ---- 7. write -------------------------------------------------------------
const farGrid = (w) => { const h = Math.round((w * fg.nr) / fg.nc); return [resample(fg, w, h), w, h]; };
const lines = [1024, Math.round((1024 * reg.h) / reg.w)];
const meta = {
  sources: [
    { id: 'noaa', name: 'NOAA NCEI DEM_all ImageServer (1/9 arc-second CUDEM, 2023)', url: NOAA, license: 'Public domain (U.S. Government work)', nativeResolution: '1/9 arc-second (about 3.4 m)', verticalDatum: 'NAVD 88', downloadDate: reg.date, share: +(1 - reg.missing).toFixed(3),
      note: 'Only the ncei19 rasters are used. DEM_all fills other areas with 15 arc-second ETOPO, which is coarser than GMRT, so those areas use GMRT.' },
    { id: 'gmrt', name: 'Global Multi-Resolution Topography (GMRT) Synthesis, GridServer API', url: src.url, version: src.version, file: src.filename, requestedResolution: 'max', columns: g.nc, rows: g.nr, cellSizeMeters: cell, license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', downloadDate: src.downloadDate,
      surroundings: { url: farSrc.url, requestedResolution: 'med', columns: fg.nc, rows: fg.nr, cellSizeMeters: farCell, downloadDate: farSrc.downloadDate },
      citation: 'Ryan, W. B. F., et al. (2009), Global Multi-Resolution Topography synthesis, Geochem. Geophys. Geosyst., 10, Q03014', doi: '10.1029/2008GC002332', dataDoi: '10.1594/IEDA.100001', dataDoiUrl: 'https://www.gmrt.org/about/terms_of_use.php' },
  ],
  bounds: { north: grid.north, south: grid.south, east: grid.east, west: grid.west }, minElevation: mr.min, maxElevation: mr.max,
  projection: { lat0: 36.685, lon0: -122.185, metersPerDegreeLat: M_LAT, metersPerDegreeLon: M_LON },
  layout: 'row-major, row 0 = north, column 0 = west. gzip of split high/low bytes of zigzag left-deltas; elevation = min + step * value',
  regional: { cellMeters: +(reg.px * M_LON).toFixed(1), desktop: pack('regional.bin', resample(grid, 512, 512), 512, 512), mobile: pack('regional-m.bin', resample(grid, 256, 256), 256, 256) },
  relief: { desktop: pack('relief.bin', grid.z, reg.w, reg.h), mobile: pack('relief-m.bin', resample(grid, ...lines), ...lines) },
  far: { bounds: { north: fg.north, south: fg.south, east: fg.east, west: fg.west }, desktop: pack('far.bin', ...farGrid(1536)), mobile: pack('far-m.bin', ...farGrid(768)) },
  tiles: { widthKm: TILE_KM, list: tiles.map((t) => t.meta) },
  thalweg: { method: 'Least-cost path over height above the local minimum (about 1.2 km radius), sampled every 250 m', maxReverseStepMeters: +rise.toFixed(1), points: tw.map((p) => [+p.lat.toFixed(5), +p.lon.toFixed(5), Math.round(p.elev)]) },
  stops,
};
fs.writeFileSync(path.join(OUT, 'monterey-dem.json'), JSON.stringify(meta));
let total = 0; for (const f of fs.readdirSync(OUT)) total += fs.statSync(path.join(OUT, f)).size; console.log(`public/data ${(total / 1e6).toFixed(1)} MB`);
