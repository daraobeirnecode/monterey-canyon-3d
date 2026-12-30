export interface StopSite {
  stop: number; thalwegKm: number; thalwegIndex: number;
  axis: { lat: number; lon: number; seafloorDepth: number };
  subject: { lat: number; lon: number; depth: number; seafloorDepth: number };
  axisDirEN: [number, number]; wallSide: number;
}
interface GridMeta { file: string; width: number; height: number; min: number; max: number }
export interface DemMeta {
  source: string; gmrtVersion: string; license: string; licenseUrl: string; citation: string; doi: string; dataDoi: string; dataDoiUrl: string; downloadDate: string;
  raw: { columns: number; rows: number; cellSizeMeters: { lon: number; lat: number } };
  bounds: { north: number; south: number; east: number; west: number };
  minElevation: number; maxElevation: number; verticalExaggeration: number;
  projection: { lat0: number; lon0: number; metersPerDegreeLat: number; metersPerDegreeLon: number };
  meshes: { desktop: GridMeta; mobile: GridMeta };
  relief: { file: string; width: number; height: number };
  stopTiles: { file: string; count: number; size: number; widthKm: number };
  thalweg: { points: [number, number, number][] };
  stops: StopSite[];
}

/** One world unit is 100 m horizontally. */
export const UNIT = 100;

export class Dem {
  readonly yScale: number;
  readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number;
  readonly thalweg: { x: number; y: number; z: number }[];
  constructor(
    readonly meta: DemMeta, readonly grid: Float32Array, readonly w: number, readonly h: number,
    readonly relief: Int16Array, readonly tiles: Float32Array,
  ) {
    this.yScale = meta.verticalExaggeration / UNIT;
    const b = meta.bounds;
    [this.x0, this.z0] = this.toXZ(b.north, b.west);
    [this.x1, this.z1] = this.toXZ(b.south, b.east);
    this.thalweg = meta.thalweg.points.map(([la, lo, e]) => {
      const [x, z] = this.toXZ(la, lo);
      return { x, y: e * this.yScale, z };
    });
  }

  static async load(mobile: boolean): Promise<Dem> {
    const base = import.meta.env.BASE_URL + 'data/';
    const get = async (f: string) => {
      const r = await fetch(base + f);
      if (!r.ok) throw new Error(`Could not load ${f} (${r.status})`);
      return r;
    };
    const meta = (await (await get('monterey-dem.json')).json()) as DemMeta;
    const m = mobile ? meta.meshes.mobile : meta.meshes.desktop;
    const [g, r, t] = await Promise.all([m.file, meta.relief.file, meta.stopTiles.file].map(async (f) => (await get(f)).arrayBuffer()));
    return new Dem(meta, new Float32Array(g), m.width, m.height, new Int16Array(r), new Float32Array(t));
  }

  toXZ(lat: number, lon: number): [number, number] {
    const p = this.meta.projection;
    return [((lon - p.lon0) * p.metersPerDegreeLon) / UNIT, (-(lat - p.lat0) * p.metersPerDegreeLat) / UNIT];
  }

  /** Elevation (m) on the base mesh, matching its triangulation exactly. */
  baseElev(x: number, z: number): number {
    const u = Math.min(this.w - 1.0001, Math.max(0, ((x - this.x0) / (this.x1 - this.x0)) * (this.w - 1)));
    const v = Math.min(this.h - 1.0001, Math.max(0, ((z - this.z0) / (this.z1 - this.z0)) * (this.h - 1)));
    const c = u | 0, r = v | 0, fx = u - c, fy = v - r, i = r * this.w + c;
    const a = this.grid[i], b = this.grid[i + 1], d = this.grid[i + this.w], e = this.grid[i + this.w + 1];
    return fx + fy <= 1 ? a + (b - a) * fx + (d - a) * fy : e + (d - e) * (1 - fx) + (b - e) * (1 - fy);
  }

  get tileHalf() { return (this.meta.stopTiles.widthKm * 1000) / UNIT / 2; }
  tileCenter(k: number): [number, number] {
    const s = this.meta.stops[k].subject;
    return this.toXZ(s.lat, s.lon);
  }
  /** 1 inside a tile, easing to 0 at its rim so it meets the base mesh. */
  tileBlend(k: number, x: number, z: number): number {
    const [cx, cz] = this.tileCenter(k), H = this.tileHalf;
    const d = Math.max(Math.abs(x - cx), Math.abs(z - cz)) / H;
    const t = Math.min(1, Math.max(0, (0.98 - d) / 0.22));
    return t * t * (3 - 2 * t);
  }
  tileElev(k: number, x: number, z: number): number {
    const n = this.meta.stopTiles.size, [cx, cz] = this.tileCenter(k), H = this.tileHalf;
    const u = Math.min(n - 1.0001, Math.max(0, ((x - cx) / (2 * H) + 0.5) * (n - 1)));
    const v = Math.min(n - 1.0001, Math.max(0, ((z - cz) / (2 * H) + 0.5) * (n - 1)));
    const c = u | 0, r = v | 0, fx = u - c, fy = v - r, i = (k * n + r) * n + c, g = this.tiles;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + n] * (1 - fx) + g[i + n + 1] * fx) * fy;
  }
  /** World-space ground height; k = stop tile index or -1 for the base mesh. */
  groundY(x: number, z: number, k = -1): number {
    const b = this.baseElev(x, z);
    if (k < 0) return b * this.yScale;
    const f = this.tileBlend(k, x, z);
    return (f > 0 ? b + (this.tileElev(k, x, z) - b) * f : b) * this.yScale;
  }
}
