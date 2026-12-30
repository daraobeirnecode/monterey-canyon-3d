/** Vertical depth scale for the opening view, standing on the deep seafloor and drawn at its real projected size. */
const NS = 'http://www.w3.org/2000/svg';
const GC = 1600;
export class ScaleBar {
  private svg = document.createElementNS(NS, 'svg'); private on = false;
  /** Screen bounds of the drawing, or null while hidden. */
  pole: { x: number; y: number; w: number; h: number } | null = null; box: { x: number; y: number; w: number; h: number } | null = null;
  constructor(root: HTMLElement) { this.svg.id = 'scalebar'; this.svg.setAttribute('role', 'img'); this.svg.setAttribute('aria-label', 'Vertical depth scale from 0 to 3,200 m, with the average depth of the Grand Canyon, about 1,600 m, for comparison'); root.append(this.svg); }
  /** project(depth) gives the screen point at a true depth. floor = seafloor depth where the scale stands. */
  draw(show: boolean, w: number, h: number, floor: number, project: (d: number) => { x: number; y: number }) {
    if (show !== this.on) { this.on = show; this.svg.style.opacity = show ? '1' : '0'; } if (!show) { this.box = null; return; }
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`); const phone = w <= 640, f = phone ? 12 : h < 800 ? 13 : 15, P = project, n = (v: number) => v.toFixed(1); let o = '';
    const top = P(0), bot = P(3200), bw = phone ? 7 : 10;
    for (let d = 0; d < 3200; d += 400) { const a = P(d), b = P(d + 400), k = (d / 400) % 2; o += `<path d="M${n(a.x - bw / 2)} ${n(a.y)}H${n(a.x + bw / 2)}L${n(b.x + bw / 2)} ${n(b.y)}H${n(b.x - bw / 2)}Z" fill="${k ? '#04121d' : '#f4f8f7'}"/>`; }
    o += `<path d="M${n(top.x - bw / 2)} ${n(top.y)}H${n(top.x + bw / 2)}L${n(bot.x + bw / 2)} ${n(bot.y)}H${n(bot.x - bw / 2)}Z" fill="none" stroke="#f4f8f7" stroke-width="1.3"/>`;
    let ly = -99; for (const d of [0, 800, 1600, 2400, 3200]) { const a = P(d); if (a.y - ly < f * 1.05) continue; ly = a.y; o += `<path d="M${n(a.x + bw / 2)} ${n(a.y)}h7" stroke="#f4f8f7" stroke-width="1.4"/><text x="${n(a.x + bw / 2 + 11)}" y="${n(a.y + f * 0.34)}">${d ? d.toLocaleString('en-US') + ' m' : 'Sea level 0 m'}</text>`; }
    // Grand Canyon bracket.
    const gx = -(phone ? 17 : 26), a = { x: top.x + gx, y: top.y }, b = P(GC), bx = b.x + gx, my = (a.y + b.y) / 2;
    o += `<path d="M${n(a.x + 9)} ${n(a.y)}H${n(a.x)}L${n(bx)} ${n(b.y)}h9" fill="none" stroke="#ffb65c" stroke-width="2.4"/>`;
    o += `<g class="gc" text-anchor="end"><text x="${n(a.x - 9)}" y="${n(my - f * 0.75)}">Grand Canyon</text><text x="${n(a.x - 9)}" y="${n(my + f * 0.45)}">average depth</text><text x="${n(a.x - 9)}" y="${n(my + f * 1.65)}">~1,600 m${phone ? '' : ' (1 mile)'}</text></g>`;
    const fl = P(floor), fy = Math.max(fl.y, my + f * 2.75); o += `<path d="M${n(fl.x - bw / 2 - 5)} ${n(fl.y)}h${bw + 10}" stroke="#8fe3e6" stroke-width="2.4"/><text class="fl" text-anchor="end" x="${n(fl.x - bw / 2 - 10)}" y="${n(fy + f * 0.34)}">Floor here ${(Math.round(floor / 10) * 10).toLocaleString('en-US')} m</text>`;
    this.svg.innerHTML = `<g font-size="${f}">${o}</g>`; this.pole = { x: Math.min(top.x, bot.x) - bw / 2, y: top.y, w: Math.abs(top.x - bot.x) + bw, h: bot.y - top.y }; const r = (this.svg.firstElementChild as SVGGElement).getBoundingClientRect(); this.box = { x: r.x, y: r.y, w: r.width, h: r.height };
  }
}
