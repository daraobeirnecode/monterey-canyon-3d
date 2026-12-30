/** Vertical depth scale for the opening view, standing on the deep seafloor and drawn at its real projected size. */
const NS = 'http://www.w3.org/2000/svg';
/** Average depth of the Grand Canyon, 1 mile (National Park Service). */
const GC = 1600, MAX = 3200;
/** Styles for the instruments in this file. Kept here because they belong to nothing else. */
const CSS = `
#labels #scalebar text{fill:#fff;stroke:rgba(3,14,23,.9);stroke-width:2px}#labels #scalebar .gc text{fill:#ffd08e}#labels #scalebar text.fl{fill:#aef3f4}
#scalebar .scrim{fill:rgba(4,17,27,.74);stroke:rgba(190,226,234,.30);stroke-width:1}
body[data-water=drained] #gauge{background:rgba(5,20,31,.80)}
#rov{position:absolute;inset:0;opacity:0;transition:opacity .6s;color:#eaf6f6;font:500 14px/1 var(--sans);font-variant-numeric:tabular-nums}#rov.on{opacity:1}
#rov .tm{position:absolute;left:0;top:0;display:flex;gap:16px;padding:6px 11px 7px;border-radius:6px;background:rgba(4,17,27,.46);white-space:nowrap;transition:background .4s}#rov .tm span{display:flex;gap:6px}#rov .tm i{font-style:normal;color:#a9c5cd}#rov .tm b{font-weight:600;text-align:left}
#rov .h b{min-width:58px}#rov .p b{min-width:31px}#rov .a b{min-width:48px}
body[data-water=drained] #rov .tm{background:rgba(4,17,27,.72)}
#rov .cn{position:absolute;width:15px;height:15px;border:solid rgba(234,246,246,.46);border-width:1px 0 0 1px;box-shadow:-1px -1px 1px rgba(3,14,23,.35)}
#rov svg{position:absolute;left:0;top:0;width:120px;height:120px;margin:-60px;overflow:visible;opacity:0;transition:opacity .7s;fill:none;stroke:#eaf6f6;stroke-width:1.2;filter:drop-shadow(0 0 1.5px rgba(3,14,23,.9))}#rov.fly svg{opacity:.5}
#rov.sheet .tm{gap:12px;font-size:13px;padding:5px 9px 6px}#rov.sheet .cn,#rov.sheet .a{display:none}#rov.sheet .tm{opacity:0;transition:opacity .4s}#rov.sheet.fly .tm,.explore #rov.sheet .tm{opacity:1}
@media (prefers-reduced-motion:reduce){#rov,#rov *{transition:none!important}}`;
interface Pt { x: number; y: number }
interface Rect { x: number; y: number; w: number; h: number }
export class ScaleBar {
  private svg = document.createElementNS(NS, 'svg'); private on = false; private last = '';
  /** Screen bounds of the drawing, or null while hidden. */
  pole: Rect | null = null; box: Rect | null = null;
  constructor(root: HTMLElement) { this.svg.id = 'scalebar'; this.svg.setAttribute('role', 'img'); this.svg.setAttribute('aria-label', 'Vertical depth scale from 0 to 3,200 m, with the average depth of the Grand Canyon, about 1,600 m, for comparison'); root.append(this.svg); const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); }
  /** Hide the scale while a panel is in front of it. */
  cover(on: boolean) { const v = on ? 'hidden' : ''; if (this.svg.style.visibility !== v) this.svg.style.visibility = v; }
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
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`); this.svg.innerHTML = `<g font-size="${f}"><rect class="scrim" rx="7"/><g>${o}</g></g>`;
    { // dark backing behind the whole scale, so it reads against sunlit ground and pale sky
      const b = (this.svg.querySelector('g g') as SVGGElement).getBBox(), px = phone ? 5 : 9, py = phone ? 3 : 4, x = Math.max(3, b.x - px), y = b.y - py, q = this.svg.querySelector('rect')!;
      for (const [k, v] of [['x', x], ['y', y], ['width', Math.max(0, Math.min(w - 3, b.x + b.width + px) - x)], ['height', b.height + py + 2]] as const) q.setAttribute(k, n(v)); }
    this.pole = { x: Math.min(top.x, bot.x) - bw / 2, y: top.y, w: Math.abs(top.x - bot.x) + bw, h: bot.y - top.y };
    const r = (this.svg.firstElementChild as SVGGElement).getBoundingClientRect(); this.box = { x: r.x, y: r.y, w: r.width, h: r.height };
  }
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/**
 * Quiet vehicle readout: heading, pitch and height above the seafloor, corner ticks around the open part of the view,
 * and a small attitude mark that shows only in flight. On phones the numbers also show only in flight and in Free Explore, clear of the animals. Depth stays in the main gauge.
 */
export class RovHud {
  private el = document.createElement('div'); private tm: HTMLElement; private v: HTMLElement[]; private cn: HTMLElement[]; private ret: SVGElement; private horizon: SVGElement;
  private x = 0; private y = 1; private p = 0; private a = 0; private fresh = true; private last = ''; private sheet = false;
  constructor(root: HTMLElement) {
    this.el.id = 'rov'; this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = `${'<div class="cn"></div>'.repeat(4)}<svg viewBox="-60 -60 120 120"><path d="M-7 0h14M0-7v14" opacity=".8"/><g><path d="M-46 0h26l4 5M46 0h-26l-4 5"/></g></svg><div class="tm"><span class="h"><i>Heading</i><b></b></span><span class="p"><i>Pitch</i><b></b></span><span class="a"><i>Off bottom</i><b></b></span></div>`;
    root.append(this.el); const all = <T extends Element>(q: string) => [...this.el.querySelectorAll<T & HTMLElement>(q)]; this.tm = all('.tm')[0]; this.v = all('b'); this.cn = all('.cn'); this.ret = this.el.querySelector('svg')!; this.horizon = this.el.querySelector('svg g')!;
    this.cn.forEach((c, i) => { c.style.rotate = `${[0, 90, 180, 270][i]}deg`; });
  }
  /** Fit around the panels. sheet: the bottom-sheet layout. Call a few times a second. */
  layout(sheet: boolean) {
    const box = (q: string) => { const b = document.querySelector(q)?.getBoundingClientRect(); return b?.width ? b : null; }, W = innerWidth, H = innerHeight; if (sheet !== this.sheet) { this.sheet = sheet; this.el.classList.toggle('sheet', sheet); }
    const put = (e: HTMLElement, k: 'transform' | 'visibility' | 'left' | 'top', v: string) => { if (e.style[k] !== v) e.style[k] = v; }; // no style work while nothing moves
    const left = box('#bar') ?? box('#xbar'), tw = this.tm.offsetWidth, th = this.tm.offsetHeight;
    if (sheet) { const top = Math.min(box('#card')?.top ?? H, left?.top ?? H); put(this.tm, 'transform', `translate(14px,${Math.round(top - th - 8)}px)`); put(this.tm, 'visibility', top > H * 0.45 ? 'visible' : 'hidden'); return; }
    const map = box('#map'), frame = box('#map .frame'), row = box('#xbar .row'); let x0 = (left?.right ?? 0) + 14, x1 = (map?.left ?? W) - 14, y = H - th - 24;
    if (row && x1 - x0 <= tw) { x0 = Math.max(row.left, (box('#hint')?.right ?? 0) + 14, (box('#dry')?.right ?? 0) + 14); x1 = (frame?.left ?? W) - 14; y = row.top - th - 12; } // the Free Explore bar fills the bottom row, so the readout sits above it, beside the hints
    put(this.tm, 'visibility', x1 - x0 > tw ? 'visible' : 'hidden'); put(this.tm, 'transform', `translate(${Math.round((x0 + x1 - tw) / 2)}px,${Math.round(y)}px)`);
    const l = (box('#card')?.right ?? 0) + 22, r = (box('#gauge')?.left ?? W) - 22, t = (box('.tools')?.bottom ?? 60) + 22, b = Math.min(frame ? frame.top - 22 : H, y - 22, (box('#xbar')?.top ?? H) - 14), s = 15, ok = r - l > 260 && b - t > 200;
    this.cn.forEach((c, i) => { put(c, 'visibility', ok ? 'visible' : 'hidden'); put(c, 'left', `${Math.round(i === 0 || i === 3 ? l : r - s)}px`); put(c, 'top', `${Math.round(i < 2 ? t : b - s)}px`); });
  }
  /** heading vector (x east, y north), pitch and roll in degrees, height above ground in true metres, centre of view in pixels. */
  draw(show: boolean, fly: boolean, hx: number, hy: number, pitch: number, roll: number, alt: number, cx: number, cy: number, dt: number) {
    this.el.classList.toggle('on', show); this.el.classList.toggle('fly', fly); if (!show) { this.fresh = true; return; }
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 7); this.fresh = false; this.x += (hx - this.x) * k; this.y += (hy - this.y) * k; this.p += (pitch - this.p) * k; this.a += (alt - this.a) * k;
    const deg = Math.round((Math.atan2(this.x, this.y) * 180) / Math.PI + 360) % 360, p = Math.round(this.p), a = this.a < 10 ? this.a.toFixed(1) : Math.round(this.a).toLocaleString('en-US');
    const t = [`${String(deg).padStart(3, '0')}\u00b0 ${COMPASS[Math.round(deg / 45) % 8]}`, `${p > 0 ? '+' : p < 0 ? '\u2212' : ''}${Math.abs(p)}\u00b0`, `${a} m`], key = t.join();
    if (key !== this.last) { this.last = key; t.forEach((s, i) => { this.v[i].textContent = s; }); }
    if (fly) { this.ret.style.transform = `translate(${cx.toFixed(1)}px,${cy.toFixed(1)}px)`; this.horizon.setAttribute('transform', `rotate(${roll.toFixed(1)}) translate(0 ${Math.max(-22, Math.min(22, pitch * 0.9)).toFixed(1)})`); }
  }
}
