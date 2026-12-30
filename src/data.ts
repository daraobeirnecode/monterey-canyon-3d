export interface StopSite {
  stop: number; kind: 'wall' | 'ledge' | 'floor'; thalwegKm: number; thalwegIndex: number;
  axis: { lat: number; lon: number; seafloorDepth: number };
  subject: { lat: number; lon: number; depth: number; seafloorDepth: number };
  axisDirEN: [number, number]; outDirEN: [number, number]; wallAnglesDeg: number[];
}
interface Packed { file: string; width: number; height: number; min: number; step: number; max: number }
export interface SourceMeta {
  id: string; name: string; url: string; license: string; licenseUrl?: string; downloadDate: string; note?: string;
  version?: string; columns?: number; rows?: number; cellSizeMeters?: { lon: number; lat: number }; citation?: string;
  surroundings?: { url: string; columns: number; rows: number; cellSizeMeters: { lon: number; lat: number }; downloadDate: string }; doi?: string; dataDoi?: string; dataDoiUrl?: string;
  nativeResolution?: string; verticalDatum?: string; share?: number;
}
export interface DemMeta {
  sources: SourceMeta[];
  bounds: { north: number; south: number; east: number; west: number };
  minElevation: number; maxElevation: number;
  projection: { lat0: number; lon0: number; metersPerDegreeLat: number; metersPerDegreeLon: number };
  regional: { cellMeters: number; desktop: Packed; mobile: Packed };
  relief: { desktop: Packed; mobile: Packed };
  /** Coarser GMRT surroundings, about 340 x 290 km. */
  far: { bounds: { north: number; south: number; east: number; west: number }; desktop: Packed; mobile: Packed };
  tiles: { widthKm: number; list: { stop: number; noaaShare: number; noaaCellMeters: number; desktop: Packed; mobile: Packed }[] };
  thalweg: { points: [number, number, number][] };
  stops: StopSite[];
}
/** A plain elevation raster: row 0 = north, column 0 = west, spanning x0..x1 and z0..z1. */
export interface Raster { z: Float32Array; w: number; h: number; x0: number; x1: number; z0: number; z1: number }
export const sample = (g: Raster, x: number, z: number) => {
  const u = Math.min(g.w - 1.001, Math.max(0, ((x - g.x0) / (g.x1 - g.x0)) * (g.w - 1))), v = Math.min(g.h - 1.001, Math.max(0, ((z - g.z0) / (g.z1 - g.z0)) * (g.h - 1)));
  const c = u | 0, r = v | 0, fx = u - c, fy = v - r, i = r * g.w + c, a = g.z;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + g.w] * (1 - fx) + a[i + g.w + 1] * fx) * fy;
};
export interface Tile { z: Float32Array; n: number; cx: number; cz: number; half: number }

const base = import.meta.env.BASE_URL + 'data/';
async function get(f: string) {
  const r = await fetch(base + f);
  if (!r.ok) throw new Error(`Could not load ${f} (${r.status})`);
  return r;
}
/** Reverse of pack() in scripts/fetch-bathymetry.mjs. */
async function unpack(p: Packed): Promise<Float32Array> {
  const s = (await get(p.file)).body!.pipeThrough(new DecompressionStream('gzip'));
  const b = new Uint8Array(await new Response(s).arrayBuffer()), w = p.width, n = w * p.height, z = new Float32Array(n);
  let left = 0, first = 0;
  for (let i = 0; i < n; i++) {
    const v = (b[i] << 8) | b[n + i], d = v & 1 ? ~(v >> 1) : v >> 1;
    if (i % w === 0) { left = (first + d) & 65535; first = left; } else left = (left + d) & 65535;
    z[i] = p.min + p.step * left;
  }
  return z;
}

/** World units are metres: x east, y up, z south. Elevations here are always unexaggerated. */
export class Dem {
  /** Vertical exaggeration: 1 (true scale) or 2.5. */
  ve = 1;
  readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number;
  readonly thalweg: { x: number; z: number; elev: number; km: number }[];
  readonly tiles: (Tile | undefined)[] = [];
  private pending = new Map<number, Promise<Tile>>();
  readonly w: number; readonly h: number;
  /** The full merged grid (about 40 x 50 m) and the coarser surroundings. */
  readonly near: Raster; readonly far: Raster;
  constructor(readonly meta: DemMeta, readonly grid: Float32Array, readonly relief: Float32Array, readonly rw: number, readonly rh: number, far: Float32Array, readonly mobile: boolean) {
    const m = mobile ? meta.regional.mobile : meta.regional.desktop; this.w = m.width; this.h = m.height;
    const b = meta.bounds;
    [this.x0, this.z0] = this.toXZ(b.north, b.west);
    [this.x1, this.z1] = this.toXZ(b.south, b.east);
    this.near = { z: relief, w: rw, h: rh, x0: this.x0, x1: this.x1, z0: this.z0, z1: this.z1 };
    const q = meta.far.bounds, p = meta.far[mobile ? 'mobile' : 'desktop'], [fx0, fz0] = this.toXZ(q.north, q.west), [fx1, fz1] = this.toXZ(q.south, q.east); this.far = { z: far, w: p.width, h: p.height, x0: fx0, x1: fx1, z0: fz0, z1: fz1 };
    this.thalweg = meta.thalweg.points.map(([la, lo, elev], i) => { const [x, z] = this.toXZ(la, lo); return { x, z, elev, km: i * 0.25 }; });
  }
  static async load(mobile: boolean): Promise<Dem> {
    const meta = (await (await get('monterey-dem.json')).json()) as DemMeta, k = mobile ? 'mobile' : 'desktop';
    const [g, r, f] = await Promise.all([unpack(meta.regional[k]), unpack(meta.relief[k]), unpack(meta.far[k])]);
    return new Dem(meta, g, r, meta.relief[k].width, meta.relief[k].height, f, mobile);
  }
  loadTile(k: number): Promise<Tile> {
    let p = this.pending.get(k);
    if (!p) {
      const m = this.meta.tiles.list[k][this.mobile ? 'mobile' : 'desktop'], s = this.meta.stops[k].subject, [cx, cz] = this.toXZ(s.lat, s.lon);
      p = unpack(m).then((z) => (this.tiles[k] = { z, n: m.width, cx, cz, half: this.meta.tiles.widthKm * 500 }));
      this.pending.set(k, p);
    }
    return p;
  }
  toXZ(lat: number, lon: number): [number, number] {
    const p = this.meta.projection;
    return [(lon - p.lon0) * p.metersPerDegreeLon, -(lat - p.lat0) * p.metersPerDegreeLat];
  }
  /** Elevation on the regional mesh, matching its triangulation exactly. */
  baseElev(x: number, z: number): number {
    const u = Math.min(this.w - 1.0001, Math.max(0, ((x - this.x0) / (this.x1 - this.x0)) * (this.w - 1)));
    const v = Math.min(this.h - 1.0001, Math.max(0, ((z - this.z0) / (this.z1 - this.z0)) * (this.h - 1)));
    const c = u | 0, r = v | 0, fx = u - c, fy = v - r, i = r * this.w + c;
    const a = this.grid[i], b = this.grid[i + 1], d = this.grid[i + this.w], e = this.grid[i + this.w + 1];
    return fx + fy <= 1 ? a + (b - a) * fx + (d - a) * fy : e + (d - e) * (1 - fx) + (b - e) * (1 - fy);
  }
  /** 1 inside a tile, easing to 0 at its rim so it meets the regional mesh without a seam. */
  tileBlend(t: Tile, x: number, z: number): number {
    const d = Math.max(Math.abs(x - t.cx), Math.abs(z - t.cz)) / t.half, k = Math.min(1, Math.max(0, (0.98 - d) / 0.22));
    return k * k * (3 - 2 * k);
  }
  /** Tile elevation, matching the triangulation of its mesh exactly. */
  tileElev(t: Tile, x: number, z: number): number {
    const n = t.n, u = Math.min(n - 1.0001, Math.max(0, ((x - t.cx) / (2 * t.half) + 0.5) * (n - 1))), v = Math.min(n - 1.0001, Math.max(0, ((z - t.cz) / (2 * t.half) + 0.5) * (n - 1)));
    const c = u | 0, r = v | 0, fx = u - c, fy = v - r, i = r * n + c, g = t.z, a = g[i], b = g[i + 1], d = g[i + n], e = g[i + n + 1];
    return fx + fy <= 1 ? a + (b - a) * fx + (d - a) * fy : e + (d - e) * (1 - fx) + (b - e) * (1 - fy);
  }
  /** Smooth (cubic B-spline) tile elevation, so no 10 m facets show near the camera. */
  tileCubic(t: Tile, x: number, z: number): number {
    const n = t.n, u = ((x - t.cx) / (2 * t.half) + 0.5) * (n - 1), v = ((z - t.cz) / (2 * t.half) + 0.5) * (n - 1);
    const c = Math.min(n - 3, Math.max(1, Math.floor(u))), r = Math.min(n - 3, Math.max(1, Math.floor(v))), a = u - c, b = v - r;
    const W = (f: number) => [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6];
    const wx = W(a), wy = W(b); let s = 0;
    for (let j = 0; j < 4; j++) { const q = (r + j - 1) * n + c - 1, g = t.z; s += wy[j] * (g[q] * wx[0] + g[q + 1] * wx[1] + g[q + 2] * wx[2] + g[q + 3] * wx[3]); }
    return s;
  }
  /** Elevation in metres; k = stop tile index or -1 for the regional mesh. */
  elev(x: number, z: number, k = -1): number {
    const b = this.baseElev(x, z), t = k >= 0 ? this.tiles[k] : undefined;
    if (!t) return b;
    const f = this.tileBlend(t, x, z);
    return f > 0 ? b + (this.tileElev(t, x, z) - b) * f : b;
  }
  groundY(x: number, z: number, k = -1) { return this.elev(x, z, k) * this.ve; }
}
