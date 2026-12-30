import type { Dem } from './data';

const DEEP = 3400;
/** Long profile of the canyon axis with light zones, stops and the live camera position. */
export class Profile {
  private bg = document.createElement('canvas'); private ctx: CanvasRenderingContext2D; readonly w = 640; readonly h = 300; private km: number;
  private readonly L = 92; private readonly R = 14; private readonly T = 30; private readonly B = 42;
  constructor(private canvas: HTMLCanvasElement, private dem: Dem, onPick: (i: number) => void) {
    canvas.width = this.bg.width = this.w; canvas.height = this.bg.height = this.h; this.ctx = canvas.getContext('2d')!; this.km = dem.thalweg[dem.thalweg.length - 1].km; this.paint();
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * this.w, y = ((e.clientY - r.top) / r.height) * this.h; let b = 0, bd = 30;
      dem.meta.stops.forEach((s) => { const d = Math.hypot(this.x(s.thalwegKm) - x, this.y(s.subject.depth) - y); if (d < bd) { bd = d; b = s.stop; } }); if (b) onPick(b);
    });
  }
  private x(km: number) { return this.L + (km / this.km) * (this.w - this.L - this.R); }
  private y(d: number) { return this.T + (d / DEEP) * (this.h - this.T - this.B); }
  private paint() {
    const c = this.bg.getContext('2d')!, { w, h, L, R } = this, tw = this.dem.thalweg, X = w - R;
    c.fillStyle = '#04121d'; c.fillRect(0, 0, w, h); const small = '500 21px "Barlow Semi Condensed",sans-serif';
    for (const [a, b, f, n] of [[0, 200, '#2a8e98', ''], [200, 1000, '#13466f', 'Twilight'], [1000, DEEP, '#071732', 'Midnight']] as const) { c.fillStyle = f; c.fillRect(L, this.y(a), X - L, this.y(b) - this.y(a)); c.fillStyle = 'rgba(226,241,244,.8)'; c.font = small; c.textAlign = 'right'; if (n) c.fillText(n, X - 8, this.y(a) + 23); }
    c.fillStyle = '#d7eef0'; c.font = small; c.textAlign = 'right'; c.fillText('Sunlit 0\u2013200 m', X - 8, this.T - 8); c.textAlign = 'left'; c.fillStyle = '#fff6e2'; c.fillText('Moss Landing', L, this.T - 8);
    c.beginPath(); c.moveTo(L, this.y(DEEP)); tw.forEach((p) => c.lineTo(this.x(p.km), this.y(Math.max(0, -p.elev)))); c.lineTo(X, this.y(DEEP)); c.closePath(); const g = c.createLinearGradient(0, this.T, 0, h - this.B); g.addColorStop(0, '#7d715a'); g.addColorStop(1, '#3a342c'); c.fillStyle = g; c.fill();
    c.beginPath(); tw.forEach((p, i) => (i ? c.lineTo(this.x(p.km), this.y(Math.max(0, -p.elev))) : c.moveTo(this.x(0), this.y(Math.max(0, -p.elev))))); c.strokeStyle = '#e6d3a6'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#c4dadf'; c.font = small; c.textAlign = 'right'; for (const d of [0, 1000, 2000, 3000]) { c.fillText(d ? d.toLocaleString('en-US') + ' m' : '0', L - 7, this.y(d) + 7); c.fillStyle = 'rgba(226,241,244,.16)'; c.fillRect(L, this.y(d), X - L, 1); c.fillStyle = '#c4dadf'; }
    for (const k of [0, 25, 50, 75, 100]) { c.textAlign = 'center'; c.fillText(k === 100 ? '100 km' : String(k), this.x(k), h - 14); c.fillRect(this.x(k), h - this.B, 1.5, 7); }
  }
  /** Distance along the axis nearest the camera. */
  kmAt(x: number, z: number) { let b = 1e18, k = 0; for (const p of this.dem.thalweg) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) { b = d; k = p.km; } } return k; }
  draw(x: number, z: number, depth: number, stop: number) {
    const c = this.ctx; c.drawImage(this.bg, 0, 0);
    for (const s of this.dem.meta.stops) { const on = s.stop === stop; c.beginPath(); c.arc(this.x(s.thalwegKm), this.y(s.subject.depth), on ? 8 : 5.5, 0, 7); c.fillStyle = on ? '#ffb65c' : '#eaf7f8'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#04121d'; c.stroke(); }
    const km = this.kmAt(x, z), px = this.x(km), py = depth < 0 ? this.T - 4 : this.y(Math.min(DEEP, depth)); this.canvas.dataset.km = km.toFixed(1); this.canvas.dataset.depth = depth.toFixed(0);
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.5; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(px, this.T); c.lineTo(px, this.h - this.B); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(px - 11, py - 13); c.lineTo(px + 11, py - 13); c.lineTo(px, py + 4); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#04121d'; c.lineWidth = 2.5; c.stroke();
  }
}
