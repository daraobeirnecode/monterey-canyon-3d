/** Playwright checks for the production build. Run `npm run build` first. */
import fs from 'node:fs';
import path from 'node:path';
import { launch, ready, ROOT, serve } from './lib.mjs';

const EXPECT = [
  ['Above Monterey Bay', -420, 'Surface / Coastline', 'Above Bay', ['know-your-ocean/monterey-canyon']],
  ['The Plunge: Canyon Head off Moss Landing', 80, 'Sunlit / Epipelagic', 'Sunlit', ['know-your-ocean/monterey-canyon']],
  ['Upper Canyon & Mucus Palaces', 280, 'Upper Twilight', 'Twilight', ['rediscovery-of-a-prevalent-deep-sea-animal']],
  ['Twilight Canyon Walls', 580, 'Twilight / Mesopelagic', 'Twilight', ['animal/barreleye-fish']],
  ['The Oxygen Minimum Zone', 750, 'Oxygen Minimum Zone', 'Twilight', ['animal/vampire-squid', 'animal/bloody-belly-comb-jelly']],
  ['Cold-Seep Clam Fields', 880, 'Canyon Wall Bench', 'Twilight', ['doi.org/10.1016/S0967-0637(96)00075-1']],
  ['Old-Growth Coral Slopes', 1080, 'Upper Midnight', 'Midnight', ['animal/bubblegum-coral', 'animal/red-siphonophore']],
  ['The 53-Month Brood Ledge', 1400, 'Midnight / Bathypelagic', 'Midnight', ['animal/warty-deep-sea-octopus', 'deep-sea-octopus-broods-eggs']],
  ['Abyssal Ambush Midwater', 2100, 'Midnight / Bathypelagic', 'Midnight', ['animal/giant-phantom-jelly', 'animal/dragonfish']],
  ['Whale Fall on the Deep Floor', 2950, 'Lower Midnight', 'Midnight', ['fleshing-out-the-life-histories', 'animal/deep-sea-anglerfish']],
];
const MODES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};
const report = { date: new Date().toISOString(), passed: false, renderer: null, checks: [], stops: {}, performance: {}, consoleErrors: [], pageErrors: [] };
const check = (name, ok, detail) => { report.checks.push({ name, ok: !!ok, ...(detail === undefined ? {} : { detail }) }); if (!ok) console.log('FAIL', name, JSON.stringify(detail)); };
const D = '__MONTEREY_DEBUG__';

const server = await serve(4319);
const browser = await launch();
async function open(mode, query = '', extra = {}) {
  const ctx = await browser.newContext({ ...MODES[mode], ...extra }), page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(`${mode}${query}: ${m.text()}`));
  page.on('pageerror', (e) => report.pageErrors.push(`${mode}${query}: ${e.message}`));
  page.on('requestfailed', (r) => report.consoleErrors.push(`${mode}${query}: request failed ${r.url()}`));
  await page.goto(server.url + query); await ready(page);
  return page;
}
const state = (p) => p.evaluate((d) => { const s = window[d]; return { depth: s.cameraDepth, stop: s.stopIndex, focal: s.focalPoint, subjects: s.subjects, clearance: s.clearance, settled: s.settled, reduced: s.reduced, playing: s.playing }; }, D);
/** Brightness mean and spread of a screenshot, to catch blank frames. */
async function pixels(page) {
  const b64 = (await page.screenshot({ type: 'jpeg', quality: 70 })).toString('base64');
  return page.evaluate(async (b) => {
    const im = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b)).blob()), c = new OffscreenCanvas(160, 160), x = c.getContext('2d');
    x.drawImage(im, im.width * 0.35, im.height * 0.1, im.width * 0.5, im.height * 0.45, 0, 0, 160, 160);
    const d = x.getImageData(0, 0, 160, 160).data; let s = 0, q = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const l = 0.21 * d[i] + 0.72 * d[i + 1] + 0.07 * d[i + 2]; s += l; q += l * l; }
    return { mean: +(s / n).toFixed(1), sd: +Math.sqrt(q / n - (s / n) ** 2).toFixed(1) };
  }, b64);
}

async function checkStop(mode, i) {
  const page = await open(mode, `?tour=1&stop=${i}`), [title, depth, zone, gauge, links] = EXPECT[i], n = `${mode} stop ${i}`;
  await page.waitForTimeout(700);
  const s = await state(page), ui = await page.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
    return { title: document.querySelector('#card h2').textContent, zone: document.querySelector('#card .zone').textContent, depth: document.querySelector('#card .depth').textContent, note: document.querySelector('#note').textContent, gauge: document.querySelector('#g-zone').textContent, card: r('#card'), bar: r('#bar'), panel: r('#gauge') };
  });
  check(`${n}: title, depth and zone`, s.stop === i && ui.title === title && ui.zone.includes(zone) && ui.depth.replace(/,/g, '').includes(String(Math.abs(depth))) && ui.gauge === gauge, ui);
  check(`${n}: camera within 65 m of the stated depth`, Math.abs(s.depth - depth) <= 65, Math.round(s.depth));
  check(`${n}: camera above the seafloor`, s.clearance > 5, Math.round(s.clearance));
  // The full framing circle of each animal must miss the card; its centre must miss every panel.
  const gap = (p, r) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h));
  const boxes = [ui.card, ui.bar, ui.panel].filter(Boolean), W = MODES[mode].viewport;
  check(`${n}: focal point clear of all panels`, boxes.every((b) => gap(s.focal, b) > 20) && s.focal.x > 0 && s.focal.x < W.width && s.focal.y > 0, s.focal);
  if (i > 1) {
    check(`${n}: creatures clear of the card`, s.subjects.every((q) => gap(q, ui.card) >= q.r * 0.85 && boxes.every((b) => gap(q, b) > 10)), s.subjects.map((q) => ({ id: q.id, gap: Math.round(gap(q, ui.card)), r: Math.round(q.r) })));
    check(`${n}: creatures on screen and not hidden by terrain`, s.subjects.length && s.subjects.every((q) => q.lineOfSight && q.x > 0 && q.x < W.width && q.y > 40 && q.y < W.height), s.subjects.map((q) => [q.id, q.lineOfSight]));
    check(`${n}: illustration note`, ui.note.includes('Stylized 3D illustration') && ui.note.includes('Representative habitat'), ui.note);
  }
  const px = await pixels(page); check(`${n}: frame is not blank`, px.sd > 4 && px.mean > 3, px);
  if (mode === 'phone') {
    check(`${n}: sheet is at most 38% of the screen`, ui.card.h / W.height <= 0.38, +(ui.card.h / W.height).toFixed(3));
    await page.click('#more');
  }
  const seen = await page.$$eval('#card a', (a) => a.filter((e) => e.getClientRects().length).map((e) => e.href));
  check(`${n}: source links shown`, links.every((l) => seen.some((h) => h.includes(l))), seen);
  report.stops[n] = { depth: Math.round(s.depth), focal: { x: Math.round(s.focal.x), y: Math.round(s.focal.y) }, card: ui.card && Object.fromEntries(Object.entries(ui.card).map(([k, v]) => [k, Math.round(v)])), subjects: s.subjects.map((q) => ({ id: q.id, x: Math.round(q.x), y: Math.round(q.y), r: Math.round(q.r) })) };
  await page.context().close();
}

async function descent(mode) {
  const page = await open(mode); await page.waitForTimeout(400);
  report.renderer ??= await page.evaluate((d) => window[d].renderer, D);
  const a = await state(page); check(`${mode}: opens above the bay`, a.stop === 0 && a.depth < -380, Math.round(a.depth));
  await page.evaluate((d) => { window.__same = 1; const o = (window.__trace = []); const f = () => { o.push(window[d].cameraDepth); if (!window[d].settled || o.length < 20) requestAnimationFrame(f); }; requestAnimationFrame(f); }, D);
  await (mode === 'phone' ? page.tap('#next') : page.click('#next'));
  await page.waitForFunction((d) => window[d].stopIndex === 1 && window[d].settled, D, { timeout: 15000 });
  const t = await page.evaluate(() => window.__trace); let step = 0; for (let i = 1; i < t.length; i++) step = Math.max(step, Math.abs(t[i] - t[i - 1]));
  check(`${mode}: descent crosses the surface smoothly`, t[0] < 0 && t.at(-1) > 60 && step < 60 && t.length > 60, { from: Math.round(t[0]), to: Math.round(t.at(-1)), frames: t.length, largestStepMeters: +step.toFixed(1) });
  check(`${mode}: URL updates without reload`, page.url().includes('stop=1') && (await page.evaluate(() => window.__same === 1)), page.url());
  await page.context().close();
}

async function interactions(mode) {
  const page = await open(mode, '?tour=1&stop=3'), hit = (s) => (mode === 'phone' ? page.tap(s) : page.click(s));
  await page.waitForTimeout(800);
  if (mode === 'phone') {
    const small = await page.$$eval('button', (b) => b.map((e) => [e.id || e.getAttribute('aria-label'), e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height < 44).map(([n]) => n));
    check('phone: every visible button is at least 44 px tall', !small.length, small);
    await hit('#map-btn'); check('phone: map opens', await page.isVisible('#mini')); await hit('#map-btn');
  } else {
    await page.keyboard.press('ArrowRight'); await page.waitForFunction((d) => window[d].stopIndex === 4 && window[d].settled, D); check('desktop: arrow key advances', true);
    await hit('#prev'); await page.waitForFunction((d) => window[d].stopIndex === 3 && window[d].settled, D); check('desktop: Back returns', true);
  }
  await page.evaluate((d) => { window[d].pace.dwell = 0.8; window[d].pace.hop = 1.2; }, D);
  await hit('#play'); await page.waitForFunction((d) => window[d].stopIndex === 4 && window[d].settled, D, { timeout: 9000 }); await hit('#play');
  check(`${mode}: auto-tour plays and pauses`, !(await state(page)).playing);
  await hit('#about-btn'); const about = await page.textContent('#about');
  check(`${mode}: About panel`, (await page.isVisible('#about')) && ['GMRT v4.5.1', 'CC BY 4.0', '10.1029/2008GC002332', '10.1594/IEDA.100001', '2.5\u00d7', 'Not for navigation', '1695'].every((k) => about.includes(k))); await hit('#ab-x');
  await hit('#free'); const before = await page.evaluate((d) => window[d].subjects[0].x, D);
  if (mode === 'phone') {
    const c = await page.context().newCDPSession(page), P = (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 400 }] });
    await P('touchStart', 120); for (let x = 140; x <= 280; x += 20) { await P('touchMove', x); await page.waitForTimeout(30); }
    await page.waitForTimeout(350); await P('touchEnd'); // an instant swipe would trigger Chromium's fling, which swallows the next tap
  } else { await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(800, 330, { steps: 6 }); await page.mouse.up(); }
  await page.waitForTimeout(400); const s2 = await state(page);
  check(`${mode}: Free Explore orbits and hides the card`, !(await page.isVisible('#card')) && Math.abs(s2.subjects[0].x - before) > 2, { before, after: s2.subjects[0].x });
  await hit('#drain'); await page.waitForFunction((d) => window[d].drain === 1, D, { timeout: 9000 }); await page.waitForTimeout(1500);
  const px = await pixels(page); check(`${mode}: drained view renders`, px.sd > 6, px);
  await hit('#back'); await page.waitForFunction((d) => window[d].settled && window[d].drain === 0 && window[d].stopIndex === 4 && window[d].cameraDepth > 600, D, { timeout: 12000 }); check(`${mode}: returns to the tour`, await page.isVisible('#card'));
  await page.context().close();
}

async function reducedMotion(mode) {
  const page = await open(mode, '?tour=1&stop=0', { reducedMotion: 'reduce' }), a = await state(page);
  await page.click('#next'); const b = await state(page); await page.waitForTimeout(500);
  check(`${mode} reduced motion: instant cut, no autoplay`, a.reduced && !a.playing && b.settled && b.stop === 1 && b.depth > 60, { depth: Math.round(b.depth) });
  await page.click('#next'); await page.waitForTimeout(300); const c1 = await state(page); await page.waitForTimeout(500); const c2 = await state(page);
  check(`${mode} reduced motion: camera holds still`, Math.abs(c1.depth - c2.depth) < 1e-6 && c2.stop === 2); await page.context().close();
}

async function perf(mode) {
  const page = await open(mode, '?tour=1&stop=2'); await page.waitForTimeout(1800);
  const read = async (ms) => { await page.evaluate((d) => window[d].resetStats(), D); await page.waitForTimeout(ms); return page.evaluate((d) => window[d].stats, D); };
  const out = {}; const round = (s) => ({ fps: +s.fps.toFixed(1), avgFrameMs: +s.avgFrameMs.toFixed(2), p95FrameMs: +s.p95FrameMs.toFixed(2), samples: s.samples, pixelRatio: s.pixelRatio });
  out.midwaterStop2 = round(await read(3000)); await page.click('#next'); out.flight2to3 = round(await read(4300));
  await page.evaluate((d) => window[d].go(9, true), D); await page.waitForTimeout(500); out.whaleFallStop9 = round(await read(3000));
  report.performance[mode] = out; const min = mode === 'desktop' ? 50 : 30;
  check(`${mode}: at least ${min} fps everywhere measured`, Object.values(out).every((s) => s.fps >= min), out); await page.context().close();
}

let fatal = null;
try {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/monterey-dem.json'), 'utf8'));
  check('DEM: real elevation range', meta.maxElevation > 500 && meta.minElevation < -3200 && meta.minElevation > -3800, [meta.minElevation, meta.maxElevation]);
  check('DEM: every stop lies on or above the seafloor near the axis', meta.stops.length === 9 && meta.stops.every((s) => s.subject.seafloorDepth >= s.subject.depth - 12 && Math.hypot((s.subject.lat - s.axis.lat) * 110990, (s.subject.lon - s.axis.lon) * 89270) < 1500));
  // Function checks run together. Frame timing runs afterwards, alone.
  const jobs = [...Object.keys(MODES).flatMap((m) => [() => descent(m), () => interactions(m), () => reducedMotion(m)]), ...Object.keys(MODES).flatMap((m) => EXPECT.map((_, i) => () => checkStop(m, i)))];
  const fails = []; await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) { const j = jobs.shift(); try { await j(); } catch (e) { fails.push(e.message.split('\n')[0]); } } }));
  check('all jobs completed', !fails.length, fails);
  await perf('desktop'); await perf('phone');
} catch (e) { fatal = e; }
check('zero console errors', !report.consoleErrors.length, report.consoleErrors); check('zero uncaught page errors', !report.pageErrors.length, report.pageErrors);
await browser.close(); server.stop();
if (fatal) check('run completed', false, String(fatal));
report.passed = report.checks.every((c) => c.ok);
fs.writeFileSync(path.join(ROOT, 'verify-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ passed: report.passed, checks: `${report.checks.filter((c) => c.ok).length}/${report.checks.length}`, failed: report.checks.filter((c) => !c.ok).map((c) => c.name), renderer: report.renderer, performance: report.performance, consoleErrors: report.consoleErrors.length, pageErrors: report.pageErrors.length }, null, 2));
process.exit(report.passed ? 0 : 1);
