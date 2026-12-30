import type { Dem } from './data';
import { Hotspots, type StopName } from './nav';

type Name = readonly [text: string, lat: number, lon: number, align: CanvasTextAlign, wide?: boolean];
const TOWNS: Name[] = [['Santa Cruz', 36.99, -122.03, 'center'], ['Moss Landing', 36.85, -121.735, 'right'], ['Monterey', 36.60, -121.735, 'right']];
/** Canyon names. The last entries only appear when the inset is wide enough. */
const CANYONS: Name[] = [['Monterey Canyon', 36.455, -122.40, 'center'], ['Soquel Canyon', 36.90, -122.03, 'center', true], ['Carmel Canyon', 36.50, -121.735, 'right', true]];

/** Small shaded-relief overview: coastline, canyon axis, stops, live camera. */
export class Minimap {
  private bg: HTMLCanvasElement; private ctx: CanvasRenderingContext2D; private w: number; private h: number; private hots: Hotspots; private seen = 0;
  constructor(private canvas: HTMLCanvasElement, private dem: Dem, names: StopName[], onPick: (i: number) => void, onPlace: (x: number, z: number) => void, private snap: (x: number, z: number) => [number, number]) {
    const asp = (dem.x1 - dem.x0) / (dem.z1 - dem.z0);
    this.h = 300; this.w = Math.round(this.h * asp);
    canvas.width = this.w * 2; canvas.height = this.h * 2;
    this.ctx = canvas.getContext('2d')!; this.bg = document.createElement('canvas');
    this.bg.width = this.w; this.bg.height = this.h; this.paint();
    // A dot opens its stop. Anywhere else jumps there: onto the canyon axis when the point is near it.
    this.hots = new Hotspots(canvas, names, onPick, (p) => onPlace(...this.world(p)), (p) => { const [x, z] = this.snap(...this.world(p)); return `Fly here, floor ${(Math.round(Math.max(0, -dem.baseElev(x, z)) / 10) * 10).toLocaleString('en-US')} m`; });
  }
  private world(p: { x: number; y: number }): [number, number] { const d = this.dem, u = this.w / (this.canvas.clientWidth || this.w); return [d.x0 + ((p.x * u) / this.w) * (d.x1 - d.x0), d.z0 + ((p.y * u) / this.h) * (d.z1 - d.z0)]; }
  private px(x: number, z: number): [number, number] {
    const d = this.dem; return [((x - d.x0) / (d.x1 - d.x0)) * this.w, ((z - d.z0) / (d.z1 - d.z0)) * this.h];
  }
  private paint() {
    const { dem, w, h } = this, c = this.bg.getContext('2d')!, im = c.createImageData(w, h), R = { width: dem.rw, height: dem.rh };
    const e = (x: number, y: number) => dem.relief[Math.min(R.height - 1, Math.max(0, Math.round((y / (h - 1)) * (R.height - 1)))) * R.width + Math.min(R.width - 1, Math.max(0, Math.round((x / (w - 1)) * (R.width - 1))))];
    const stops: [number, number[]][] = [[0, [104, 170, 176]], [-110, [62, 134, 152]], [-600, [28, 86, 120]], [-1500, [14, 48, 86]], [-3300, [10, 16, 44]]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const z = e(x, y), sh = Math.min(1.5, Math.max(0.45, 1 + ((e(x + 1, y) - e(x - 1, y)) + (e(x, y + 1) - e(x, y - 1))) / 520));
      let rgb: number[];
      if (z > 0) rgb = [150 + z * 0.03, 134 + z * 0.02, 100];
      else { let i = 0; while (i < stops.length - 2 && z < stops[i + 1][0]) i++; const [a, A] = stops[i], [b, B] = stops[i + 1], t = Math.min(1, (z - a) / (b - a)); rgb = A.map((v, k) => v + (B[k] - v) * t); }
      const coast = z > 0 !== e(x + 1, y) > 0 || z > 0 !== e(x, y + 1) > 0, k = (y * w + x) * 4;
      im.data.set(coast ? [240, 228, 200, 255] : [rgb[0] * sh, rgb[1] * sh, rgb[2] * sh, 255], k);
    }
    c.putImageData(im, 0, 0); c.lineJoin = 'round';
    c.strokeStyle = 'rgba(255,182,92,.85)'; c.lineWidth = 2.2; c.beginPath();
    dem.thalweg.forEach((p, i) => { const [a, b] = this.px(p.x, p.z); if (i) c.lineTo(a, b); else c.moveTo(a, b); }); c.stroke();
  }
  /** Place names and a distance bar, sized in CSS pixels. */
  private names(css: number, u: number) {
    const c = this.ctx, small = css < 180; c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,18,29,.8)'; c.lineWidth = 2.6 * u;
    const put = (t: string, x: number, y: number, al: CanvasTextAlign, col: string) => { c.textAlign = al; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
    c.font = `600 ${(small ? 10.5 : 12) * u}px "Barlow Semi Condensed",sans-serif`; for (const [t, la, lo, al] of TOWNS) { const [x, y] = this.px(...this.dem.toXZ(la, lo)); put(t, x, y, al, '#fff6e2'); }
    c.font = `italic 500 ${(small ? 11 : 12.5) * u}px "Spectral",Georgia,serif`; for (const [t, la, lo, al, wide] of CANYONS) if (!wide || css >= 190) { const [x, y] = this.px(...this.dem.toXZ(la, lo)); put(t, x, y, al, '#c9f1f0'); }
    const kmBar = small ? 10 : 20, len = ((kmBar * 1000) / (this.dem.x1 - this.dem.x0)) * this.w, x = 10 * u, y = 12 * u;
    c.beginPath(); c.moveTo(x, y - 3 * u); c.lineTo(x, y); c.lineTo(x + len, y); c.lineTo(x + len, y - 3 * u); c.stroke(); c.strokeStyle = '#eaf7f8'; c.lineWidth = 1.3 * u; c.stroke();
    c.font = `500 ${10.5 * u}px "Barlow Semi Condensed",sans-serif`; c.strokeStyle = 'rgba(4,18,29,.8)'; c.lineWidth = 2.6 * u; put(`${kmBar} km`, x + len + 5 * u, y + 1 * u, 'left', '#eaf7f8');
  }
  draw(cx: number, cz: number, fx: number, fz: number, stop: number) {
    const c = this.ctx, css = this.canvas.clientWidth || 200, u = this.w / css; // u = map units per CSS pixel, so type and dots keep their size
    if (this.canvas.clientWidth && css !== this.seen) { this.seen = css; this.hots.layout(this.dem.meta.stops.map((s) => { const [x, y] = this.px(...this.dem.toXZ(s.subject.lat, s.subject.lon)); return { x: x / u, y: y / u }; })); }
    c.setTransform(2, 0, 0, 2, 0, 0); c.drawImage(this.bg, 0, 0); this.names(css, u);
    this.dem.meta.stops.forEach((s) => {
      const [a, b] = this.px(...this.dem.toXZ(s.subject.lat, s.subject.lon)), on = s.stop === stop, hot = s.stop === this.hots.hover;
      c.beginPath(); c.arc(a, b, (hot ? 6 : on ? 5 : css < 180 ? 2.4 : 3) * u, 0, 7); c.fillStyle = on ? '#ffb65c' : '#eaf7f8'; c.fill(); c.lineWidth = (hot ? 2 : 1) * u; c.strokeStyle = hot ? '#ffb65c' : '#04121d'; c.stroke();
    });
    this.hots.active(stop); if (this.hots.point) { const [a, b] = this.px(...this.snap(...this.world(this.hots.point))); c.beginPath(); c.arc(a, b, 5 * u, 0, 7); c.strokeStyle = '#ffb65c'; c.lineWidth = 2 * u; c.stroke(); }
    let [x, y] = this.px(cx, cz); x = Math.min(this.w - 6, Math.max(6, x)); y = Math.min(this.h - 6, Math.max(6, y));
    const a = Math.atan2(fz, fx);
    const g = c.createRadialGradient(x, y, 2, x, y, 52); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 52, a - 0.42, a + 0.42); c.fill();
    c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#04121d'; c.lineWidth = 1.4; c.stroke();
  }
}
