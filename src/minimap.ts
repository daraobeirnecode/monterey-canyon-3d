import type { Dem } from './data';

/** Small shaded-relief overview: coastline, canyon axis, stops, live camera. */
export class Minimap {
  private bg: HTMLCanvasElement; private ctx: CanvasRenderingContext2D; private w: number; private h: number;
  constructor(canvas: HTMLCanvasElement, private dem: Dem, private onPick: (i: number) => void) {
    const asp = (dem.x1 - dem.x0) / (dem.z1 - dem.z0);
    this.h = 300; this.w = Math.round(this.h * asp);
    canvas.width = this.w; canvas.height = this.h;
    this.ctx = canvas.getContext('2d')!; this.bg = document.createElement('canvas');
    this.bg.width = this.w; this.bg.height = this.h; this.paint();
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * this.w, y = ((e.clientY - r.top) / r.height) * this.h;
      let best = -1, bd = 26;
      dem.meta.stops.forEach((s) => { const [a, b] = this.px(...dem.toXZ(s.subject.lat, s.subject.lon)); const d = Math.hypot(a - x, b - y); if (d < bd) { bd = d; best = s.stop; } });
      if (best > 0) this.onPick(best);
    });
  }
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
    c.putImageData(im, 0, 0);
    c.strokeStyle = 'rgba(255,182,92,.85)'; c.lineWidth = 2.2; c.beginPath();
    dem.thalweg.forEach((p, i) => { const [a, b] = this.px(p.x, p.z); if (i) c.lineTo(a, b); else c.moveTo(a, b); }); c.stroke();
    c.font = '600 14px "Barlow Semi Condensed",sans-serif'; c.fillStyle = '#fff6e2'; c.shadowColor = '#04121d'; c.shadowBlur = 5;
    for (const [n, la, lo, al] of [['Santa Cruz', 36.985, -122.03, 'center'], ['Moss Landing', 36.828, -121.80, 'right'], ['Monterey', 36.612, -121.905, 'right']] as const) { const [a, b] = this.px(...dem.toXZ(la, lo)); c.textAlign = al; c.fillText(n, a, b); }
  }
  draw(cx: number, cz: number, fx: number, fz: number, stop: number) {
    const c = this.ctx; c.drawImage(this.bg, 0, 0);
    this.dem.meta.stops.forEach((s) => {
      const [a, b] = this.px(...this.dem.toXZ(s.subject.lat, s.subject.lon)), on = s.stop === stop;
      c.beginPath(); c.arc(a, b, on ? 7 : 4.2, 0, 7); c.fillStyle = on ? '#ffb65c' : '#eaf7f8'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = '#04121d'; c.stroke();
    });
    let [x, y] = this.px(cx, cz); x = Math.min(this.w - 6, Math.max(6, x)); y = Math.min(this.h - 6, Math.max(6, y));
    const a = Math.atan2(fz, fx);
    const g = c.createRadialGradient(x, y, 2, x, y, 52); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 52, a - 0.42, a + 0.42); c.fill();
    c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#04121d'; c.lineWidth = 1.4; c.stroke();
  }
}
