/**
 * Download real bathymetry + coastal land elevation from the GMRT GridServer,
 * verify it, and bake compact binary grids for the web app.
 *
 *   node scripts/fetch-bathymetry.mjs            # reuse data-raw/ if present
 *   node scripts/fetch-bathymetry.mjs --refresh  # force a new download
 *
 * Data: Global Multi-Resolution Topography (GMRT), CC BY 4.0.
 * Ryan et al. (2009) doi:10.1029/2008GC002332; data doi:10.1594/IEDA.100001
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'data-raw');
const OUT = path.join(ROOT, 'public', 'data');
const BBOX = { north: 37.05, west: -122.65, east: -121.72, south: 36.32 };
const VE = 2.5;
const M_LAT = 110990; // metres per degree of latitude at ~36.7 N
const M_LON = 111320 * Math.cos((36.685 * Math.PI) / 180);

const url = (res) =>
  `https://www.gmrt.org/services/GridServer?north=${BBOX.north}&west=${BBOX.west}` +
  `&east=${BBOX.east}&south=${BBOX.south}&layer=topo&format=esriascii&resolution=${res}`;

async function download() {
  fs.mkdirSync(RAW, { recursive: true });
  const asc = path.join(RAW, 'gmrt.asc');
  const meta = path.join(RAW, 'gmrt.meta.json');
  if (fs.existsSync(asc) && fs.existsSync(meta) && !process.argv.includes('--refresh')) {
    console.log('Using cached', asc);
    return { text: fs.readFileSync(asc, 'utf8'), ...JSON.parse(fs.readFileSync(meta, 'utf8')) };
  }
  for (const resolution of ['high', 'default']) {
    console.log('GET', url(resolution));
    try {
      const r = await fetch(url(resolution), { signal: AbortSignal.timeout(180000) });
      const text = await r.text();
      if (!r.ok || !/^ncols/i.test(text)) throw new Error(`HTTP ${r.status}: ${text.slice(0, 160)}`);
      const cd = r.headers.get('content-disposition') ?? '';
      const v = cd.match(/GMRTv(\d+)_(\d+)(?:_(\d+))?_/);
      const info = {
        requestedResolution: resolution,
        filename: cd.match(/filename="?([^";]+)/)?.[1] ?? null,
        version: v ? [v[1], v[2], v[3]].filter(Boolean).join('.') : 'unknown',
        downloadDate: new Date().toLocaleDateString('en-CA'),
        url: url(resolution),
      };
      fs.writeFileSync(asc, text);
      fs.writeFileSync(meta, JSON.stringify(info, null, 2));
      return { text, ...info };
    } catch (e) {
      console.warn(`resolution=${resolution} failed:`, e.message);
    }
  }
  throw new Error('GMRT download failed at every resolution');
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
  const mn = localMin(z, w, h, 11);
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

/**
 * Tour stops. `depth` = depth of the featured subject. `floor` = seafloor depth
 * wanted on the thalweg there. `bench` stops sit on the canyon side: search
 * both walls within 2.5 km along the axis for ground at that depth (+-10 m)
 * and keep the flattest spot, which is a real bench in the grid.
 */
const STOPS = [
  { stop: 1, depth: 80, floor: 135 },
  { stop: 2, depth: 280, floor: 420 },
  { stop: 3, depth: 580, floor: 730 },
  { stop: 4, depth: 750, floor: 850 },
  { stop: 5, depth: 880, floor: 925, bench: true },
  { stop: 6, depth: 1080, floor: 1150, bench: true },
  { stop: 7, depth: 1400, floor: 1440, bench: true },
  { stop: 8, depth: 2100, floor: 2330 },
  { stop: 9, depth: 2950, floor: 2950, onFloor: true },
];
const PATCH_N = 129, PATCH_KM = 7;

function placeStops(g, tw) {
  const at = sampler(g);
  let from = 0, prevEnd = 4;
  return STOPS.map((s) => {
    let i = from;
    while (i < tw.length - 1 && -tw[i].elev < s.floor) i++;
    from = i;
    let bench = null;
    if (s.bench) {
      for (let j = Math.max(i - 10, prevEnd); j <= Math.min(tw.length - 5, i + 10); j++) {
        const u = tw[j - 4], v = tw[j + 4], e0 = (v.lon - u.lon) * M_LON, n0 = (v.lat - u.lat) * M_LAT, L = Math.hypot(e0, n0);
        for (const sg of [1, -1]) for (let d = 60; d < 2200; d += 20) {
          const q = { lat: tw[j].lat + (sg * (e0 / L) * d) / M_LAT, lon: tw[j].lon - (sg * (n0 / L) * d) / M_LON };
          if (Math.abs(at(q.lat, q.lon) + s.depth) > 10) continue;
          let slope = 0;
          for (let k = 0; k < 8; k++) { const t = (k * Math.PI) / 4; slope = Math.max(slope, Math.abs(at(q.lat + (Math.sin(t) * 130) / M_LAT, q.lon + (Math.cos(t) * 130) / M_LON) - at(q.lat, q.lon)) / 130); }
          const cost = slope + d * 2e-5;
          if (!bench || cost < bench.cost) bench = { cost, slope, d, q, sg, j };
        }
      }
      if (!bench) throw new Error(`No bench found for stop ${s.stop}`);
      i = bench.j;
    }
    prevEnd = i;
    const a = tw[Math.max(0, i - 4)], b = tw[Math.min(tw.length - 1, i + 4)];
    let ex = (b.lon - a.lon) * M_LON, ny = (b.lat - a.lat) * M_LAT;
    const l = Math.hypot(ex, ny); ex /= l; ny /= l;
    const p = tw[i];
    let subject = { lat: p.lat, lon: p.lon };
    let side = 0;
    if (bench) { subject = bench.q; side = bench.sg; console.log(`Stop ${s.stop} bench: ${bench.d} m from the axis, slope ${(Math.atan(bench.slope) * 57.3).toFixed(1)} deg`); }
    return {
      stop: s.stop, thalwegKm: p.km, thalwegIndex: i,
      axis: { lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), seafloorDepth: Math.round(-p.elev) },
      subject: { lat: +subject.lat.toFixed(5), lon: +subject.lon.toFixed(5), depth: s.depth, seafloorDepth: Math.round(-at(subject.lat, subject.lon)) },
      axisDirEN: [+ex.toFixed(4), +ny.toFixed(4)], wallSide: side,
    };
  });
}

const src = await download();
const g = parse(src.text);
const at = sampler(g);
const raw = range(g.z);
const cell = { lon: +(g.cs * M_LON).toFixed(1), lat: +(g.cs * M_LAT).toFixed(1) };
console.log(`Raw grid ${g.nc}x${g.nr}, cell ${cell.lon} x ${cell.lat} m, elevation ${raw.min} .. ${raw.max} m`);

const checks = {
  'Santa Cruz / Santa Lucia land above +500 m': raw.max > 500,
  'deep western fan between -3,100 and -3,900 m': raw.min < -3100 && raw.min > -3900,
  'bay shelf (36.88,-121.90) between -30 and -120 m': at(36.88, -121.9) < -30 && at(36.88, -121.9) > -120,
};

const tw = thalweg(g, [36.8045, -121.797], [36.5, -122.62]);
for (const p of tw) p.elev = at(p.lat, p.lon);
// Report how far the axis ever climbs above its running deepest point.
let deepest = 0, rise = 0;
for (const p of tw) { deepest = Math.min(deepest, p.elev); rise = Math.max(rise, p.elev - deepest); }
console.log(`Thalweg ${tw.at(-1).km} km, ${tw[0].elev.toFixed(0)} -> ${tw.at(-1).elev.toFixed(0)} m, max reverse step ${rise.toFixed(0)} m`);
checks['thalweg descends below -2,900 m'] = deepest < -2900;
checks['thalweg reverse steps under 60 m'] = rise < 60;

const stops = placeStops(g, tw);
console.table(stops.map((s) => ({ stop: s.stop, km: s.thalwegKm, ...s.axis, sLat: s.subject.lat, sLon: s.subject.lon, depth: s.subject.depth, sFloor: s.subject.seafloorDepth })));
checks['every subject is at or above the seafloor'] = stops.every((s) => s.subject.seafloorDepth >= s.subject.depth - 12);
for (const [k, v] of Object.entries(checks)) console.log(v ? 'PASS' : 'FAIL', k);
if (Object.values(checks).some((v) => !v)) process.exit(1);

fs.mkdirSync(OUT, { recursive: true });
const write = (name, arr) => { fs.writeFileSync(path.join(OUT, name), Buffer.from(arr.buffer)); return name; };
const desktop = resample(g, 256, 256), mobile = resample(g, 160, 160);
const rw = 848, rh = 664;
const relief = Int16Array.from(resample(g, rw, rh), Math.round);

// Near-native-resolution terrain tiles around each underwater stop.
const patches = new Float32Array(stops.length * PATCH_N * PATCH_N);
stops.forEach((s, k) => {
  for (let j = 0; j < PATCH_N; j++) for (let i = 0; i < PATCH_N; i++) {
    const e = (i / (PATCH_N - 1) - 0.5) * PATCH_KM * 1000, n = (0.5 - j / (PATCH_N - 1)) * PATCH_KM * 1000;
    let sum = 0, wt = 0; // 3x3 binomial filter at the native cell size
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const q = (2 - Math.abs(a)) * (2 - Math.abs(b));
      sum += q * at(s.subject.lat + (n + a * cell.lat) / M_LAT, s.subject.lon + (e + b * cell.lon) / M_LON); wt += q;
    }
    patches[(k * PATCH_N + j) * PATCH_N + i] = sum / wt;
  }
});

const meta = {
  source: 'Global Multi-Resolution Topography (GMRT) Synthesis, GridServer API',
  gmrtVersion: src.version, sourceFile: src.filename, sourceUrl: src.url,
  license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  citation: 'Ryan, W. B. F., et al. (2009), Global Multi-Resolution Topography synthesis, Geochem. Geophys. Geosyst., 10, Q03014, doi:10.1029/2008GC002332',
  doi: '10.1029/2008GC002332', dataDoi: '10.1594/IEDA.100001',
  // The data DOI does not resolve to a landing page (checked 2026-12-29), so link to GMRT's citation page.
  dataDoiUrl: 'https://www.gmrt.org/about/terms_of_use.php',
  downloadDate: src.downloadDate,
  raw: { requestedResolution: src.requestedResolution, columns: g.nc, rows: g.nr, cellSizeDegrees: g.cs, cellSizeMeters: cell, minElevation: raw.min, maxElevation: raw.max },
  bounds: { north: g.north, south: g.south, east: g.east, west: g.west },
  minElevation: raw.min, maxElevation: raw.max, verticalExaggeration: VE,
  projection: { lat0: 36.685, lon0: -122.185, metersPerDegreeLat: M_LAT, metersPerDegreeLon: M_LON },
  layout: 'row-major, row 0 = north, column 0 = west, little-endian, metres relative to sea level',
  meshes: {
    desktop: { file: write('monterey-dem.bin', desktop), type: 'float32', width: 256, height: 256, ...range(desktop) },
    mobile: { file: write('monterey-dem-mobile.bin', mobile), type: 'float32', width: 160, height: 160, ...range(mobile) },
  },
  relief: { file: write('monterey-relief.bin', relief), type: 'int16', width: rw, height: rh, use: 'hillshade normals and minimap' },
  stopTiles: { file: write('monterey-tiles.bin', patches), type: 'float32', count: stops.length, size: PATCH_N, widthKm: PATCH_KM, use: 'near-native-resolution terrain around each underwater stop' },
  thalweg: { method: 'Least-cost path over height above the local minimum (about 1.2 km radius), sampled every 250 m', maxReverseStepMeters: +rise.toFixed(1),
    points: tw.map((p) => [+p.lat.toFixed(5), +p.lon.toFixed(5), Math.round(p.elev)]) },
  stops,
};
fs.writeFileSync(path.join(OUT, 'monterey-dem.json'), JSON.stringify(meta));
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB');
