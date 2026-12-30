import type { Dem } from './data';
import { Hotspots, type StopName } from './nav';

const DEEP = 3400;
/** Average depth of the Grand Canyon, 1 mile (National Park Service). */
const GC = 1600;
const FONT = '"Barlow Semi Condensed",sans-serif';
/** Long profile of the canyon axis with light zones, stops and the live camera position. Drawn in CSS pixels, so the type stays readable at every inset size. */
export class Profile {
  private bg = document.createElement('canvas'); private ctx: CanvasRenderingContext2D; private w = 330; private h = 155; private k = 1; private km: number; private seen = 0;
  private hots: Hotspots; private L = 46; private readonly R = 8; private readonly T = 17; private readonly B = 19;
  constructor(private canvas: HTMLCanvasElement, private dem: Dem, names: StopName[], onPick: (i: number) => void, onKm: (km: number) => void) {
    this.ctx = canvas.getContext('2d')!; this.km = dem.thalweg[dem.thalweg.length - 1].km;
    // A dot opens its stop. Anywhere else jumps to that distance along the canyon.
    this.hots = new Hotspots(canvas, names, onPick, (p) => onKm(this.kmFrom(p.x)), (p) => { const km = this.kmFrom(p.x); return `${km.toFixed(0)} km along, floor ${this.floorAt(km).toLocaleString('en-US')} m`; });
    this.size(canvas.clientWidth || 330);
  }
  private size(cw: number) {
    this.seen = cw; this.w = cw; this.h = Math.round(cw * 0.469); this.k = Math.min(3, Math.max(2, devicePixelRatio || 1)); this.L = cw < 220 ? 39 : 43;
    this.canvas.width = this.bg.width = Math.round(this.w * this.k); this.canvas.height = this.bg.height = Math.round(this.h * this.k); this.paint();
    this.hots.layout(this.dem.meta.stops.map((s) => ({ x: this.x(s.thalwegKm), y: this.y(s.subject.depth) })));
  }
  private x(km: number) { return this.L + (km / this.km) * (this.w - this.L - this.R); }
  private kmFrom(x: number) { return Math.min(this.km, Math.max(0, ((x - this.L) / (this.w - this.L - this.R)) * this.km)); }
  private floorAt(km: number) { const t = this.dem.thalweg; return Math.round(Math.max(0, -t[Math.min(t.length - 1, Math.round(km / 0.25))].elev) / 10) * 10; }
  private y(d: number) { return this.T + (d / DEEP) * (this.h - this.T - this.B); }
  private axis(c: CanvasRenderingContext2D) { c.beginPath(); this.dem.thalweg.forEach((p, i) => { const y = this.y(Math.max(0, -p.elev)); if (i) c.lineTo(this.x(p.km), y); else c.moveTo(this.x(p.km), y); }); }
  private paint() {
    const c = this.bg.getContext('2d')!, { w, h, L, R, T, B } = this, X = w - R, small = w < 220, f = small ? 10 : 11.5; c.setTransform(this.k, 0, 0, this.k, 0, 0);
    c.fillStyle = '#04121d'; c.fillRect(0, 0, w, h); c.font = `500 ${f}px ${FONT}`; c.lineJoin = 'round';
    for (const [a, b, col] of [[0, 200, '#2a8e98'], [200, 1000, '#13466f'], [1000, DEEP, '#071732']] as const) { c.fillStyle = col; c.fillRect(L, this.y(a), X - L, this.y(b) - this.y(a)); }
    this.axis(c); c.lineTo(X, this.y(DEEP)); c.lineTo(L, this.y(DEEP)); c.closePath(); const g = c.createLinearGradient(0, T, 0, h - B); g.addColorStop(0, '#7d715a'); g.addColorStop(1, '#3a342c'); c.fillStyle = g; c.fill();
    this.axis(c); c.strokeStyle = '#e6d3a6'; c.lineWidth = 1.6; c.stroke();
    const text = (t: string, x: number, y: number, col: string, al: CanvasTextAlign) => { c.textAlign = al; c.strokeStyle = 'rgba(4,18,29,.75)'; c.lineWidth = 2.5; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
    for (const d of [0, 1000, 2000, 3000]) { c.fillStyle = 'rgba(226,241,244,.16)'; c.fillRect(L, this.y(d), X - L, 0.6); text(d ? d.toLocaleString('en-US') + ' m' : '0', L - 4, this.y(d) + f * 0.35, '#c4dadf', 'right'); }
    for (const q of [0, 50, 100]) { text(q === 100 ? '100 km' : String(q), this.x(q), h - 5, '#c4dadf', 'center'); c.fillRect(this.x(q), h - B, 0.8, 4); }
    text('Moss Landing', L, T - 5, '#fff6e2', 'left'); text(small ? 'Sunlit' : 'Sunlit 0\u2013200 m', X, T - 5, '#bfe9ea', 'right');
    text('Twilight', X - 4, this.y(600) + f * 0.35, '#cfe3e7', 'right'); text('Midnight', X - 4, this.y(2080) + f * 0.35, '#cfe3e7', 'right');
    // Grand Canyon comparison line.
    c.strokeStyle = '#ffb65c'; c.lineWidth = 1.2; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(L, this.y(GC)); c.lineTo(X, this.y(GC)); c.stroke(); c.setLineDash([]);
    text(w < 280 ? 'Grand Canyon' : 'Grand Canyon average', L + 4, this.y(GC) + f, '#ffc67f', 'left');
    // A profile this long only fits when heights are stretched. Say by how much.
    const v = ((h - T - B) / DEEP) / ((X - L) / (this.km * 1000)); text(`Heights \u00d7${Math.round(v)}`, L + 4, h - B - 5, '#e8dcc0', 'left');
  }
  /** Distance along the axis nearest the camera. */
  kmAt(x: number, z: number) { let b = 1e18, k = 0; for (const p of this.dem.thalweg) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) { b = d; k = p.km; } } return k; }
  draw(x: number, z: number, depth: number, stop: number) {
    const cw = this.canvas.clientWidth; if (cw && Math.abs(cw - this.seen) > 0.5) this.size(cw);
    const c = this.ctx, small = this.w < 220; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.bg, 0, 0); c.setTransform(this.k, 0, 0, this.k, 0, 0); c.lineJoin = 'round';
    const km = this.kmAt(x, z), far = depth < -3000; this.canvas.dataset.km = km.toFixed(1); this.canvas.dataset.depth = depth.toFixed(0);
    if (far) { this.axis(c); c.strokeStyle = '#ffb65c'; c.lineWidth = 2.6; c.stroke(); } // high above the bay: the whole canyon is in view, so no single position applies
    for (const s of this.dem.meta.stops) { const on = s.stop === stop, hot = s.stop === this.hots.hover; c.beginPath(); c.arc(this.x(s.thalwegKm), this.y(s.subject.depth), hot ? 6 : on ? 4.6 : small ? 2.4 : 3, 0, 7); c.fillStyle = on ? '#ffb65c' : '#eaf7f8'; c.fill(); c.lineWidth = hot ? 2 : 1; c.strokeStyle = hot ? '#ffb65c' : '#04121d'; c.stroke(); }
    this.hots.active(stop); const at = this.hots.point;
    if (at) { const k = this.kmFrom(at.x), hx = this.x(k), hy = this.y(this.floorAt(k)); c.fillStyle = 'rgba(255,182,92,.55)'; c.fillRect(hx - 0.5, this.T, 1, this.h - this.T - this.B); c.beginPath(); c.arc(hx, hy, 4, 0, 7); c.strokeStyle = '#ffb65c'; c.lineWidth = 2; c.stroke(); }
    if (far) return;
    const px = this.x(km), py = depth < 0 ? this.T - 1 : this.y(Math.min(DEEP, depth)) - 4;
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(px, this.T); c.lineTo(px, this.h - this.B); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(px - 5.5, py - 8); c.lineTo(px + 5.5, py - 8); c.lineTo(px, py + 1); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#04121d'; c.lineWidth = 1.3; c.stroke();
  }
}
