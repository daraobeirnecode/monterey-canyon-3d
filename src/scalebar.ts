/** Vertical depth scale for the opening view, standing on the deep seafloor and drawn at its real projected size. */
const NS = 'http://www.w3.org/2000/svg';
/** Average depth of the Grand Canyon, 1 mile (National Park Service). */
const GC = 1600, MAX = 3200;
interface Pt { x: number; y: number }
interface Rect { x: number; y: number; w: number; h: number }
export class ScaleBar {
  private svg = document.createElementNS(NS, 'svg'); private on = false; private last = '';
  /** Screen bounds of the drawing, or null while hidden. */
  pole: Rect | null = null; box: Rect | null = null;
  constructor(root: HTMLElement) { this.svg.id = 'scalebar'; this.svg.setAttribute('role', 'img'); this.svg.setAttribute('aria-label', 'Vertical depth scale from 0 to 3,200 m, with the average depth of the Grand Canyon, about 1,600 m, for comparison'); root.append(this.svg); }
  /** project(depth) gives the screen point at a true depth. floor = seafloor depth where the scale stands. */
  draw(show: boolean, w: number, h: number, floor: number, project: (d: number) => Pt) {
    if (show !== this.on) { this.on = show; this.svg.style.opacity = show ? '1' : '0'; } if (!show) { this.box = this.pole = null; return; }
    const phone = w <= 640, f = phone ? 12 : h < 800 ? 13 : 15, bw = phone ? 8 : 11, n = (v: number) => v.toFixed(1);
    // project() may reuse one vector, so copy each point.
    const P = (d: number): Pt => { const p = project(d); return { x: p.x, y: p.y }; }, top = P(0), bot = P(MAX), foot = P(Math.min(floor, MAX));
    const quad = (a: Pt, b: Pt, attr: string) => `<path d="M${n(a.x - bw / 2)} ${n(a.y)}H${n(a.x + bw / 2)}L${n(b.x + bw / 2)} ${n(b.y)}H${n(b.x - bw / 2)}Z" ${attr}/>`;
    let o = '';
    // Solid down to the seafloor. Below it the scale is a faint ghost, because that part would be underground.
    for (let d = 0; d < MAX; d += 400) for (const [a, b, op] of [[d, Math.min(d + 400, floor), 1], [Math.max(d, floor), d + 400, 0.3]] as const) if (b > a) o += quad(P(a), P(b), `fill="${(d / 400) % 2 ? '#04121d' : '#f4f8f7'}" opacity="${op}"`);
    o += quad(top, foot, 'fill="none" stroke="#f4f8f7" stroke-width="1.4"'); if (floor < MAX) o += quad(foot, bot, 'fill="none" stroke="#f4f8f7" stroke-width="1" stroke-dasharray="3 3" opacity=".8"');
    // Depth captions keep their order and a readable gap. Leader lines tie each one to its true height.
    const gap = f * 1.16, ticks = (bot.y - top.y) / 4 < gap * (phone ? 0.95 : 0.8) ? [0, 1600, 3200] : [0, 800, 1600, 2400, 3200], pts = ticks.map(P), mid = (ticks.length - 1) / 2, step = Math.max(gap, (bot.y - top.y) / (ticks.length - 1)), cy = (top.y + bot.y) / 2;
    ticks.forEach((d, i) => { const a = pts[i], x = a.x + bw / 2, y = cy + (i - mid) * step; o += `<path d="M${n(x)} ${n(a.y)}h4L${n(x + 10)} ${n(y)}" fill="none" stroke="#f4f8f7" stroke-width="1.4"/><text x="${n(x + 13)}" y="${n(y + f * 0.34)}">${d ? d.toLocaleString('en-US') + ' m' : 'Sea level 0 m'}</text>`; });
    // Grand Canyon bracket: same place, same scale.
    const gx = -(phone ? 15 : 22), g = P(GC), a = { x: top.x + gx, y: top.y }, b = { x: g.x + gx, y: g.y }, my = (a.y + b.y) / 2;
    o += `<path d="M${n(a.x)} ${n(a.y)}H${n(top.x - bw / 2)}L${n(g.x - bw / 2)} ${n(b.y)}H${n(b.x)}Z" fill="#ffb65c" opacity=".28"/><path d="M${n(a.x + 9)} ${n(a.y)}H${n(a.x)}L${n(b.x)} ${n(b.y)}h9" fill="none" stroke="#ffb65c" stroke-width="2.6"/>`;
    let below = my + f * 1.65;
    if (phone) { // above the scale, so the caption stays off the channel to the left
      const x = Math.min(w - 10, a.x + f * 9.8), y = cy - mid * step - f * 1.15; below = 0;
      o += `<g class="gc" text-anchor="end"><text x="${n(x)}" y="${n(y - f * 1.12)}">Grand Canyon</text><text x="${n(x)}" y="${n(y)}">average depth ~1,600 m</text></g>`;
    } else o += `<g class="gc" text-anchor="end"><text x="${n(a.x - 8)}" y="${n(my - f * 0.75)}">Grand Canyon</text><text x="${n(a.x - 8)}" y="${n(my + f * 0.4)}">average depth</text><text x="${n(a.x - 8)}" y="${n(below)}">~1,600 m (1 mile)</text></g>`;
    const fy = Math.max(foot.y + f * 0.34, below + f * 1.25), ft = (Math.round(floor / 10) * 10).toLocaleString('en-US') + ' m', fx = phone ? b.x - 6 : foot.x - bw / 2 - 11;
    o += `<path d="M${n(foot.x - bw / 2 - 6)} ${n(foot.y)}h${bw + 12}" stroke="#8fe3e6" stroke-width="2.6"/>`;
    o += phone ? `<g text-anchor="end"><text class="fl" x="${n(fx)}" y="${n(fy)}">Seafloor</text><text class="fl" x="${n(fx)}" y="${n(fy + f * 1.05)}">${ft}</text></g>` : `<text class="fl" text-anchor="end" x="${n(fx)}" y="${n(fy)}">Seafloor ${ft}</text>`;
    const key = `${w} ${h} ${o}`; if (key === this.last && this.box) return; this.last = key; // nothing moved: skip the DOM work
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`); this.svg.innerHTML = `<g font-size="${f}">${o}</g>`; this.pole = { x: Math.min(top.x, bot.x) - bw / 2, y: top.y, w: Math.abs(top.x - bot.x) + bw, h: bot.y - top.y };
    const r = (this.svg.firstElementChild as SVGGElement).getBoundingClientRect(); this.box = { x: r.x, y: r.y, w: r.width, h: r.height };
  }
}
