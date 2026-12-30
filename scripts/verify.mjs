/**
 * Playwright checks for the production build. Run `npm run build` first.
 *   node scripts/verify.mjs [stops|drained|functions|photos|v5|perf]   (default: all, with frame timing last and alone)
 * A single group writes verify-<group>.json into frames-tmp/. `node scripts/verify.mjs merge` joins the six into verify-report.json.
 * All groups except perf may run side by side. Run perf on its own, or its timings mean nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, ready, ROOT, serve } from './lib.mjs';

const EXPECT = [
  ['Monterey Canyon, Drained', 3283, 'Above Monterey Bay, water removed', 'Above Bay', ['know-your-ocean/monterey-canyon', 'nps.gov/grca/learn/management/statistics']],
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

/** Optional second argument: desktop or phone only. For quick runs; the merge needs both. */
const RUN = Object.keys(MODES).filter((m) => !process.argv[3] || m === process.argv[3]);
const GROUPS = ['stops', 'drained', 'functions', 'photos', 'v5', 'perf'], only = process.argv[2], want = (g) => !only || only === g, PART = (g) => path.join(ROOT, 'frames-tmp', `verify-${g}.json`);
if (only && only !== 'merge' && !GROUPS.includes(only)) throw new Error('Unknown group ' + only);
fs.mkdirSync(path.join(ROOT, 'frames-tmp'), { recursive: true });
function finish(file) {
  report.passed = report.checks.every((c) => c.ok); fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: `${report.checks.filter((c) => c.ok).length}/${report.checks.length}`, failed: report.checks.filter((c) => !c.ok).map((c) => c.name), renderer: report.renderer, performance: report.performance, consoleErrors: report.consoleErrors.length, pageErrors: report.pageErrors.length }, null, 1)); process.exit(report.passed ? 0 : 1);
}
if (only === 'merge') {
  const built = fs.statSync(path.join(ROOT, 'dist/index.html')).mtimeMs;
  for (const g of GROUPS) { if (fs.statSync(PART(g)).mtimeMs < built) throw new Error(`Group ${g} is older than the build. Run it again.`); const r = JSON.parse(fs.readFileSync(PART(g), 'utf8')); report.checks.push(...r.checks); Object.assign(report.stops, r.stops); Object.assign(report.performance, r.performance); report.renderer ??= r.renderer; report.consoleErrors.push(...r.consoleErrors); report.pageErrors.push(...r.pageErrors); }
  finish(path.join(ROOT, 'verify-report.json'));
}
const server = await serve(); 
const browser = await launch();
async function open(mode, query = '', extra = {}) {
  const ctx = await browser.newContext({ ...MODES[mode], ...extra }), page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels/.test(m.text()) && report.consoleErrors.push(`${mode}${query}: ${m.text()}`));
  page.on('pageerror', (e) => report.pageErrors.push(`${mode}${query}: ${e.message}`));
  page.on('requestfailed', (r) => report.consoleErrors.push(`${mode}${query}: request failed ${r.url()}`));
  await page.goto(server.url + query); await ready(page);
  return page;
}
const state = (p) => p.evaluate((d) => { const s = window[d]; return { depth: s.cameraDepth, stop: s.stopIndex, focal: s.focalPoint, subjects: s.subjects, clearance: s.clearance, pitch: s.pitch, wall: s.wallAngle, ve: s.exaggeration, contours: s.contours, labels: s.labels, tier: s.tier, settled: s.settled, reduced: s.reduced, playing: s.playing, drain: s.drain, waterOn: s.waterOn, above: s.above, sea: s.seaLevel, bar: s.scaleBar, pole: s.scalePole, coast: s.coast, axis: s.axis }; }, D);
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

/** Stop 0: coast, canyon and depth scale must all be readable, at both vertical scales. */
async function openingShot(page, mode, n, s, ui, boxes, W) {
  const clear = (p) => p.x > 0 && p.x < W.width && p.y > 0 && p.y < W.height && !boxes.some((b) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h), out = (b) => b.x >= 0 && b.x + b.w <= W.width && !boxes.some((q) => b.x < q.x + q.w && q.x < b.x + b.w && b.y < q.y + q.h && q.y < b.y + b.h);
  // On a phone at 2.5x the captions may reach over the channel. The scale itself never does.
  const within = (p, b, m) => p.x > b.x - m && p.x < b.x + b.w + m && p.y > b.y - m && p.y < b.y + b.h + m;
  for (const ve of [1, 2.5]) {
    if (ve > 1) { if (mode === 'phone') await page.tap('#layers'); await page.click('#ve-25'); if (mode === 'phone') await page.tap('#layers'); await page.waitForTimeout(500); s = await state(page); }
    check(`${n} at ${ve}x: Santa Cruz, Moss Landing and Monterey on screen and labeled`, s.coast.every(clear) && ['Santa Cruz', 'Moss Landing', 'Monterey'].every((t) => s.labels.some((l) => l.text === t && out(l))), { coast: s.coast.map((p) => [Math.round(p.x), Math.round(p.y)]), labels: s.labels.map((l) => l.text) });
    check(`${n} at ${ve}x: canyon axis visible from the head to the deep fan`, s.axis.filter(clear).length >= s.axis.length * 0.65 && clear(s.axis[0]), `${s.axis.filter(clear).length}/${s.axis.length}`);
    check(`${n} at ${ve}x: depth scale clear of panels and of the canyon axis`, s.bar && out(s.bar) && !s.axis.some((p) => within(p, s.pole, 12) || (ve === 1 && within(p, s.bar, 0))), { bar: s.bar, pole: s.pole });
  }
  check(`${n}: note says the water is removed`, ui.note.includes('Water visually removed to reveal the seafloor'), ui.note);
  if (mode === 'phone') await page.tap('#layers'); await page.click('#ve-1'); if (mode === 'phone') await page.tap('#layers');
}

/** Water toggle, its memory rule and the ?water= links. */
async function water(mode) {
  const page = await open(mode), hit = (s) => (mode === 'phone' ? page.tap(s) : page.click(s)), until = (k) => page.waitForFunction(([d, v]) => window[d].drain === v && window[d].settled, [D, k], { timeout: 16000 }), wet = async () => (await page.getAttribute('#water', 'aria-checked')) === 'true', title = () => page.textContent('#card h2');
  await hit('#water'); await until(0); check(`${mode} water: toggle refills stop 0 and retitles the card`, (await wet()) && (await title()) === 'Above Monterey Bay' && (await page.textContent('#note')).includes('Water shown clear') && page.url().includes('water=1'), page.url());
  await hit('#water'); await until(1); check(`${mode} water: second press drains it and restores the automatic rule`, !(await wet()) && (await title()) === 'Monterey Canyon, Drained' && !page.url().includes('water='), page.url());
  await hit('#next'); await page.waitForFunction((d) => window[d].stopIndex === 1 && window[d].settled, D, { timeout: 16000 }); let s = await state(page); check(`${mode} water: stop 0 to stop 1 refills the bay`, s.drain === 0 && s.waterOn && !s.above && s.sea > -0.01 && (await wet()), { drain: s.drain });
  await hit('#water'); await until(1); s = await state(page); const px = await pixels(page); check(`${mode} water: draining stop 1 brings daylight`, s.above && px.mean > 60 && (await page.textContent('#note')).includes('Water visually removed'), px);
  await hit('#next'); await page.waitForFunction((d) => window[d].stopIndex === 2 && window[d].settled, D, { timeout: 16000 }); s = await state(page); check(`${mode} water: the choice carries to the next stop`, s.drain === 1 && page.url().includes('water=0'), page.url());
  await hit('#free'); await hit('#water'); await until(0); check(`${mode} water: refills in Free Explore`, !(await state(page)).above); await hit('#water'); await until(1); check(`${mode} water: drains in Free Explore`, (await state(page)).above);
  await hit('#overview'); await page.waitForFunction((d) => window[d].cameraDepth < -15000, D, { timeout: 9000 }); check(`${mode} water: Whole canyon flies to the coastline view, still drained`, (await state(page)).drain === 1); await page.context().close();
}
/** Every underwater stop with the water removed: daylight, animals in view, card clear. */
async function drainedStop(mode, i) {
  const page = await open(mode, `?tour=1&stop=${i}&water=0`), n = `${mode} stop ${i} drained`; await page.waitForTimeout(500); const s = await state(page), px = await pixels(page), W = MODES[mode].viewport, card = await page.evaluate(() => { const b = document.querySelector('#card').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  check(`${n}: daylight view of the walls`, s.drain === 1 && s.above && px.mean > 45 && px.sd > 6, px); check(`${n}: camera above the seafloor`, s.clearance > 0.15, +s.clearance.toFixed(2));
  if (i > 1) check(`${n}: animals visible and clear of the card`, s.subjects.every((q) => q.lineOfSight && q.x > 0 && q.x < W.width && q.y > 40 && q.y < W.height && !(q.x > card.x && q.x < card.x + card.w && q.y > card.y && q.y < card.y + card.h)), s.subjects.map((q) => ({ id: q.id, x: Math.round(q.x), y: Math.round(q.y), los: q.lineOfSight })));
  await page.context().close();
}

/** Photos per stop, in card order: [file, license]. Vampire squid and phantom jelly have none. */
const PHOTOS = { 2: [['larvacean', 'Public domain']], 3: [['barreleye', 'Public domain']], 4: [['comb', 'CC0 1.0']], 5: [['clams', 'Public domain']], 6: [['coral', 'Public domain'], ['siphonophore', 'Public domain']], 7: [['octopus', 'Public domain']], 8: [['dragonfish', 'CC0 1.0']], 9: [['whalefall', 'CC BY 2.0'], ['osedax', 'CC BY 4.0'], ['angler', 'Public domain']] };
/** Card photos load as real JPEGs and carry their own label, credit and license. Then every view control is pressed at this stop. */
async function photosAndToggles(mode, i) {
  const page = await open(mode, `?tour=1&stop=${i}`), n = `${mode} stop ${i}`, want = PHOTOS[i] ?? [], hit = (s) => (mode === 'phone' ? page.tap(s) : page.click(s));
  if (want.length) {
    if (mode === 'phone') { check(`${n}: photos stay hidden in the collapsed sheet`, !(await page.isVisible('.photo'))); await hit('#more'); }
    const figs = [];
    for (const f of await page.$$('#card .photo')) {
      await f.scrollIntoViewIfNeeded(); await f.$eval('img', (e) => e.decode());
      figs.push(await f.evaluate((e) => { const im = e.querySelector('img'), b = e.getBoundingClientRect(), c = document.querySelector('#body').getBoundingClientRect(), s = e.querySelector('small'); return { src: im.src, w: im.naturalWidth, h: im.naturalHeight, alt: im.alt, inside: b.left >= c.left && b.right <= c.right, credit: s.textContent, links: [...s.querySelectorAll('a')].map((a) => [a.firstChild.textContent, a.href]) }; }));
    }
    const got = await Promise.all(figs.map(async (f) => { const r = await page.request.get(f.src); return [r.status(), r.headers()['content-type']]; }));
    check(`${n}: every card photo loads (HTTP 200, image/jpeg)`, figs.length === want.length && figs.every((f, k) => f.src.endsWith(`/media/${want[k][0]}.jpg`) && f.w === 480 && f.h === 300 && f.inside && f.alt.length > 20 && got[k][0] === 200 && got[k][1] === 'image/jpeg'), { figs, got });
    check(`${n}: every photo is labeled as a photo with credit and license`, figs.length === want.length && figs.every((f, k) => f.credit.startsWith('Photo: ') && f.links.length === 2 && f.links[0][0].length > 3 && f.links.every((l) => l[1].startsWith('https://')) && f.links[1][0] === want[k][1]), figs.map((f) => f.credit));
    if (mode === 'phone') {
      await page.waitForTimeout(700); const top = await page.evaluate(() => document.querySelector('#card').getBoundingClientRect().top), under = (await state(page)).labels.filter((l) => l.y + l.h > top + 1);
      check(`${n}: no name slides under the open sheet`, !under.length, under); await hit('#more');
    }
  } else check(`${n}: no photo expected`, !(await page.$('#card .photo')));
  const until = (k) => page.waitForFunction(([d, v]) => window[d].drain === v && window[d].settled, [D, k], { timeout: 16000 }), home = i ? 0 : 1;
  await hit('#water'); await until(1 - home); const a = await state(page), px = await pixels(page); await hit('#water'); await until(home); const b = await state(page);
  check(`${n}: Water toggle works both ways`, a.waterOn !== b.waterOn && a.above === (!i || a.drain === 1) && px.sd > 4, { a: a.drain, b: b.drain, px });
  if (mode === 'phone') await hit('#layers');
  await hit('#ve-25'); await page.waitForFunction((d) => window[d].exaggeration === 2.5 && window[d].settled, D); await hit('#contours'); await page.waitForFunction((d) => window[d].contours > 0.95, D); const c = await state(page), pc = await pixels(page);
  await hit('#ve-1'); await hit('#contours'); await page.waitForFunction((d) => window[d].exaggeration === 1 && window[d].settled && window[d].contours < 0.05, D); const e = await state(page);
  check(`${n}: 2.5x and contours switch on and off`, c.ve === 2.5 && pc.sd > 4 && e.ve === 1 && Math.abs(e.depth - b.depth) < 3 && c.clearance > 0.1, { ve: c.ve, depth: [b.depth, e.depth], clearance: c.clearance, pc });
  await page.context().close();
}

async function checkStop(mode, i) {
  const page = await open(mode, `?tour=1&stop=${i}`), [title, depth, zone, gauge, links] = EXPECT[i], n = `${mode} stop ${i}`;
  await page.waitForTimeout(700);
  const s = await state(page), ui = await page.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
    return { title: document.querySelector('#card h2').textContent, zone: document.querySelector('#card .zone').textContent, depth: document.querySelector('#card .depth').textContent, note: document.querySelector('#note').textContent, gauge: document.querySelector('#g-zone').textContent, card: r('#card'), bar: r('#bar'), panel: r('#gauge'), inset: r('#map .frame') };
  });
  check(`${n}: title, depth and zone`, s.stop === i && ui.title === title && ui.zone.includes(zone) && ui.depth.replace(/,/g, '').includes(String(Math.abs(depth))) && ui.gauge === gauge, ui);
  check(`${n}: water ${i ? 'on' : 'removed'} by default`, i ? s.waterOn && s.drain === 0 && !s.above : !s.waterOn && s.drain === 1 && s.above, { drain: s.drain, waterOn: s.waterOn });
  check(`${n}: camera ${i ? 'within 65 m of the stated depth' : 'high above the bay'}`, i ? Math.abs(s.depth - depth) <= 65 : s.depth < -10000, Math.round(s.depth));
  check(`${n}: camera above the seafloor`, s.clearance > 0.15, +s.clearance.toFixed(2));
  // The full framing circle of each animal must miss the card; its centre must miss every panel.
  const gap = (p, r) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h));
  const boxes = [ui.card, ui.bar, ui.panel, ui.inset].filter(Boolean), W = MODES[mode].viewport;
  check(`${n}: focal point clear of all panels`, boxes.every((b) => gap(s.focal, b) > 20) && s.focal.x > 0 && s.focal.x < W.width && s.focal.y > 0, s.focal);
  if (!i) await openingShot(page, mode, n, s, ui, boxes, W);
  if (i > 1) {
    check(`${n}: creatures clear of the card`, s.subjects.every((q) => gap(q, ui.card) >= Math.min(q.r * 0.7, 40) && boxes.every((b) => gap(q, b) > 10)), s.subjects.map((q) => ({ id: q.id, gap: Math.round(gap(q, ui.card)), r: Math.round(q.r) })));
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
  // Depth cues: upward views along steep walls, and labels that never collide.
  check(`${n}: starts at true scale with contours off`, s.ve === 1 && s.contours === 0);
  check(`${n}: profile inset visible`, await page.isVisible('#profile'));
  if ([1, 2, 3, 6, 7].includes(i)) check(`${n}: camera looks up at a wall skyline`, s.pitch > 3 && s.wall > s.pitch - 8 && s.wall > 10, { pitch: +s.pitch.toFixed(1), skyline: +s.wall.toFixed(1) });
  const cross = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m, L = s.labels;
  check(`${n}: labels clear of panels and each other`, L.every((l, k) => boxes.every((b) => !cross(l, b)) && L.every((o, j) => j <= k || !cross(l, o)) && (!s.bar || !cross(l, s.bar))) && (i < 2 || L.length === s.subjects.length), L);
  if (mode === 'phone' && i === 6) {
    const [c, p] = ['coral', 'siphonophore'].map((id) => s.subjects.find((q) => q.id === id)), lc = L.find((l) => l.text.includes('coral'));
    check('phone stop 6: coral base, its label and the siphonophore are all separate', c.y + c.r + 12 < ui.card.y && lc.y + lc.h < ui.card.y && p.y + p.r < c.y - c.r && lc.y > p.y + p.r * 0.35, { coral: c, siphonophore: p, label: lc, sheetTop: ui.card.y });
  }
  if (i === 0) { const t = await page.textContent('#labels'); check(`${n}: vertical scale bar and Grand Canyon marker`, ['Sea level 0 m', '1,600 m', '3,200 m', ...(mode === 'phone' ? [] : ['800 m', '2,400 m']), 'Grand Canyon', 'average depth'].every((k) => t.includes(k)), t); }
  await page.context().close();
}

async function depthTools(mode) {
  const page = await open(mode, '?tour=1&stop=3'), hit = (s) => (mode === 'phone' ? page.tap(s) : page.click(s)), a = await state(page);
  if (mode === 'phone') await hit('#layers');
  check(`${mode}: 1x is the pressed default`, (await page.getAttribute('#ve-1', 'aria-pressed')) === 'true' && (await page.getAttribute('#contours', 'aria-checked')) === 'false');
  await hit('#ve-25'); await page.waitForFunction((d) => window[d].exaggeration === 2.5 && window[d].settled && window[d].subjects.length, D); await page.waitForTimeout(300); const b = await state(page);
  check(`${mode}: 2.5x steepens the wall, keeps true depth and the creature`, b.wall > a.wall + 8 && Math.abs(b.depth - a.depth) < 5 && b.subjects[0].lineOfSight && b.clearance > 0.15, { before: a.wall, after: b.wall, depth: b.depth });
  await hit('#contours'); await page.waitForFunction((d) => window[d].contours > 0.98, D); await hit('#contours'); await page.waitForFunction((d) => window[d].contours < 0.02, D); check(`${mode}: contours toggle on and off`, true);
  await hit('#ve-1'); await page.waitForFunction((d) => window[d].exaggeration === 1 && window[d].settled, D); const c = await state(page); check(`${mode}: returns to true scale`, Math.abs(c.wall - a.wall) < 2, { before: a.wall, after: c.wall });
  if (mode === 'phone') await hit('#layers');
  // The profile marker is canvas-drawn, so compare the drawing before and after a move.
  const snap = () => page.evaluate(() => document.querySelector('#profile').toDataURL()); const p1 = await snap(); await hit('#next'); await page.waitForFunction((d) => window[d].stopIndex === 4 && window[d].settled, D); await page.waitForTimeout(200);
  check(`${mode}: profile marker follows the camera`, p1 !== (await snap())); await hit('#tab-map'); check(`${mode}: inset switches to the plan map`, (await page.isVisible('#mini')) && !(await page.isVisible('#profile')));
  const t = c.tier; check(`${mode}: detail tier`, mode === 'phone' ? t.regional === 256 && t.tile === 256 && t.pixelRatio <= 1.5 && t.shadow === 512 : t.regional === 512 && t.tile === 512, t);
  await page.context().close();
}

async function descent(mode) {
  const page = await open(mode); await page.waitForTimeout(400);
  report.renderer ??= await page.evaluate((d) => window[d].renderer, D);
  const a = await state(page); check(`${mode}: opens above the bay`, a.stop === 0 && a.depth < -10000, Math.round(a.depth));
  await page.evaluate((d) => { window.__same = 1; const o = (window.__trace = []), w = (window.__sea = []); const f = () => { o.push(window[d].cameraDepth); w.push([window[d].seaLevel, window[d].drain]); if (!window[d].settled || o.length < 20) requestAnimationFrame(f); }; requestAnimationFrame(f); }, D);
  await (mode === 'phone' ? page.tap('#next') : page.click('#next'));
  await page.waitForFunction((d) => window[d].stopIndex === 1 && window[d].settled, D, { timeout: 16000 });
  const w = await page.evaluate(() => window.__sea), t = await page.evaluate(() => window.__trace); let step = 0; for (let i = 1; i < t.length; i++) step = Math.max(step, Math.abs(t[i] - t[i - 1]));
  check(`${mode}: descent crosses the surface smoothly`, t[0] < 0 && t.at(-1) > 60 && step < Math.abs(t[0]) * 0.04 && t.every((d, k) => !k || d >= t[k - 1] - 1) && t.length > 60, { from: Math.round(t[0]), to: Math.round(t.at(-1)), frames: t.length, largestStepMeters: +step.toFixed(1) });
  check(`${mode}: sea rises steadily during the dive`, w[0][1] > 0.9 && w.at(-1)[1] === 0 && w.every((v, k) => !k || v[1] <= w[k - 1][1] + 1e-6) && w.filter((v) => v[1] > 0.02 && v[1] < 0.98).length > 30, { frames: w.length });
  check(`${mode}: URL updates without reload`, page.url().includes('stop=1') && (await page.evaluate(() => window.__same === 1)), page.url());
  await page.context().close();
}

async function interactions(mode) {
  const page = await open(mode, '?tour=1&stop=3'), hit = (s) => (mode === 'phone' ? page.tap(s) : page.click(s));
  await page.waitForTimeout(800);
  if (mode === 'phone') {
    const small = await page.$$eval('button', (b) => b.map((e) => [e.id || e.getAttribute('aria-label'), e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height < 44).map(([n]) => n));
    check('phone: every visible button is at least 44 px tall', !small.length, small);
    await hit('#tab-map'); check('phone: inset shows the map', await page.isVisible('#mini')); await hit('#tab-profile'); check('phone: inset shows the profile', await page.isVisible('#profile'));
  } else {
    await page.keyboard.press('ArrowRight'); await page.waitForFunction((d) => window[d].stopIndex === 4 && window[d].settled, D); check('desktop: arrow key advances', true);
    await hit('#prev'); await page.waitForFunction((d) => window[d].stopIndex === 3 && window[d].settled, D); check('desktop: Back returns', true);
  }
  await page.evaluate((d) => { window[d].pace.dwell = 0.8; window[d].pace.hop = 1.2; }, D);
  await hit('#play'); await page.waitForFunction((d) => window[d].stopIndex === 4 && window[d].settled, D, { timeout: 9000 }); await hit('#play');
  check(`${mode}: auto-tour plays and pauses`, !(await state(page)).playing);
  await hit('#about-btn'); const about = await page.textContent('#about');
  check(`${mode}: About panel`, (await page.isVisible('#about')) && ['GMRT v4.5.1', 'CC BY 4.0', '10.1029/2008GC002332', '10.1594/IEDA.100001', '2.5\u00d7', 'Not for navigation', '1695', '1329', 'NOAA NCEI', 'procedural', 'National Park Service', 'Public domain', 'visually removed', '1732', 'Photos in the cards are real and credited individually', 'not taken from geologic or land-cover maps', 'Detail finer than the survey grid'].every((k) => about.includes(k))); await hit('#ab-x');
  await hit('#free'); // Bearing of the camera around the orbit centre. The animal at the centre stays put on screen, so its position says nothing.
  const bearing = () => page.evaluate((d) => { const s = window[d], p = s.position, t = s.target; return (Math.atan2(p[0] - t[0], p[2] - t[2]) * 180) / Math.PI; }, D), before = await bearing();
  if (mode === 'phone') {
    const c = await page.context().newCDPSession(page), P = (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 400 }] });
    await P('touchStart', 120); for (let x = 140; x <= 280; x += 20) { await P('touchMove', x); await page.waitForTimeout(30); }
    await page.waitForTimeout(350); await P('touchEnd'); // an instant swipe would trigger Chromium's fling, which swallows the next tap
  } else { await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(800, 330, { steps: 6 }); await page.mouse.up(); }
  await page.waitForTimeout(400); const after = await bearing(), turned = Math.abs(((after - before + 540) % 360) - 180);
  check(`${mode}: Free Explore orbits and hides the card`, !(await page.isVisible('#card')) && turned > 20, { before, after, turned });
  await hit('#back'); await page.waitForFunction((d) => window[d].settled && window[d].stopIndex === 4 && window[d].cameraDepth > 600, D, { timeout: 12000 }); check(`${mode}: returns to the tour`, await page.isVisible('#card'));
  await page.context().close();
}

async function reducedMotion(mode) {
  const page = await open(mode, '?tour=1&stop=0', { reducedMotion: 'reduce' }), a = await state(page);
  await page.click('#next'); await page.waitForFunction((d) => window[d].settled, D); const b = await state(page); await page.waitForTimeout(500);
  check(`${mode} reduced motion: instant cut, no autoplay`, a.reduced && !a.playing && a.drain === 1 && b.drain === 0 && b.settled && b.stop === 1 && b.depth > 60, { depth: Math.round(b.depth) });
  await page.click('#next'); await page.waitForFunction((d) => window[d].settled, D); await page.waitForTimeout(300); const c1 = await state(page); await page.waitForTimeout(500); const c2 = await state(page);
  check(`${mode} reduced motion: camera holds still`, Math.abs(c1.depth - c2.depth) < 1e-6 && c2.stop === 2);
  await page.click('#water'); check(`${mode} reduced motion: water switches instantly`, (await state(page)).drain === 1); await page.context().close();
}

/** Sea life: every animal's own transforms or vertices change with time, and nothing changes under reduced motion. */
async function seaLife(mode, i) {
  const take = (page) => page.evaluate(() => { const f = window.__montereyFauna; return { reduced: f.reducedMotion, time: f.time, list: f.signatures() }; });
  const pair = async (extra) => { const page = await open(mode, `?tour=1&stop=${i}`, extra); await page.waitForTimeout(700); const a = await take(page); await page.waitForTimeout(900); const b = await take(page); await page.context().close(); return [a, b]; };
  const [a, b] = await pair({}), ids = a.list.map((q) => q.id), n = `${mode} stop ${i}`;
  // shaderTime alone does not count: it is only a clock. Transforms or vertices must differ.
  const same = a.list.filter((q, k) => q.transforms === b.list[k]?.transforms && q.vertices === b.list[k]?.vertices).map((q) => q.id);
  check(`${n}: every animal moves, and so does the ambient life`, !a.reduced && b.time > a.time && ids.length > 1 && ids.includes('ambient') && !same.length, { ids, still: same });
  const [c, d] = await pair({ reducedMotion: 'reduce' });
  check(`${n}: sea life holds still under reduced motion`, c.reduced && c.time === d.time && c.list.length === ids.length && JSON.stringify(c.list) === JSON.stringify(d.list), { ids: c.list.map((q) => q.id), time: [c.time, d.time] });
}

/** Lowest height above the drawn seafloor, sampled on every frame from now on. */
const watch = (page) => page.evaluate((d) => { const s = window[d], w = (window.__low = { min: Infinity, frames: 0 }); const f = () => { if (window.__low !== w) return; w.min = Math.min(w.min, s.clearance); w.frames++; requestAnimationFrame(f); }; f(); }, D);
const low = (page) => page.evaluate(() => window.__low);
const idle = (page) => page.waitForFunction((d) => window[d].settled && !window[d].navBusy, D, { timeout: 20000 });

/** Canyon Profile and Mini-Map: real clicks on the stop buttons and on the bare drawing. */
async function insets(mode) {
  const page = await open(mode, '?tour=1&stop=2'), hit = (l, o) => (mode === 'phone' ? l.tap(o) : l.click(o)); await watch(page);
  const dot = async (plot, stop, from) => {
    // Crowded dots are cut to the area nearest their own centre, so aim at the centre, as a finger would.
    await hit(page.locator(`[data-plot=${plot}] [data-stop-index="${stop}"]`)); await page.waitForFunction(([d, k]) => window[d].stopIndex === k && window[d].settled, [D, stop], { timeout: 20000 }); const s = await state(page), title = await page.textContent('#card h2');
    check(`${mode}: ${plot} dot opens stop ${stop}${from}`, title === EXPECT[stop][0] && Math.abs(s.depth - EXPECT[stop][1]) <= 65 && page.url().includes(`stop=${stop}`) && !(await page.evaluate((d) => window[d].exploring, D)), { title, depth: Math.round(s.depth) });
  };
  await dot('profile', 8, ' from the tour');
  const cv = page.locator('#profile'), b = await cv.boundingBox(); await hit(cv, { position: { x: b.width * 0.82, y: b.height * 0.30 } }); await page.waitForTimeout(300); await idle(page);
  const km = await page.evaluate(() => new Promise((ok) => setTimeout(() => ok(+document.querySelector('#profile').dataset.km), 250))), exploring = await page.evaluate((d) => window[d].exploring, D);
  check(`${mode}: profile away from a dot flies to that distance in Free Explore`, exploring && km > 78 && km < 92, { km }); // 82% of the width is about 85 km
  await dot('profile', 5, ' from Free Explore');
  await hit(page.locator('#tab-map')); await dot('map', 9, ' from the tour');
  await hit(page.locator('#free')); await page.waitForTimeout(300); await hit(page.locator('#overview')); await page.waitForTimeout(300); await idle(page); await dot('map', 7, ' from the overview');
  const s = await state(page), w = await low(page); check(`${mode}: that dive ends with the sea back`, s.drain === 0 && s.waterOn, s.drain); check(`${mode}: inset flights never go below the seafloor`, w.min > 0.1 && w.frames > 200, w);
  await page.context().close();
}

/** Push the Free Explore camera at the terrain in every way a visitor can. */
async function freeCamera(mode) {
  const jobs = [[3, 1], [7, 1], [9, 2.5]];
  for (const [stop, ve] of jobs) {
    const page = await open(mode, `?tour=1&stop=${stop}`), hit = (q) => (mode === 'phone' ? page.tap(q) : page.click(q)), n = `${mode} Free Explore at stop ${stop}, ${ve}x`;
    if (ve > 1) { if (mode === 'phone') await hit('#layers'); await hit('#ve-25'); if (mode === 'phone') await hit('#layers'); }
    await hit('#free'); await idle(page); await watch(page); const p0 = await page.evaluate((d) => window[d].position, D), cx = mode === 'phone' ? 195 : 640, cy = mode === 'phone' ? 400 : 330;
    if (mode === 'phone') {
      const c = await page.context().newCDPSession(page), T = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
      await T('touchStart', [[cx, 560]]); for (let y = 540; y >= 220; y -= 20) { await T('touchMove', [[cx, y]]); await page.waitForTimeout(16); } await T('touchEnd', []); // orbit under the subject
      for (let k = 0; k < 2; k++) { await T('touchStart', [[cx - 20, cy], [cx + 20, cy]]); for (let r = 25; r <= 150; r += 10) { await T('touchMove', [[cx - r, cy], [cx + r, cy]]); await page.waitForTimeout(16); } await T('touchEnd', []); } // pinch in
    } else {
      await page.mouse.move(cx, 450); await page.mouse.down(); await page.mouse.move(cx, 80, { steps: 20 }); await page.mouse.up(); // orbit under the subject
      for (let k = 0; k < 25; k++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(16); }
    }
    await page.waitForTimeout(500);
    for (const keys of [['KeyQ'], ['KeyW', 'KeyQ'], ['KeyD', 'KeyQ']]) { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(1300); for (const k of keys) await page.keyboard.up(k); } // sink, then drive into the ground and the wall
    await hit('#rim'); await page.waitForTimeout(300); await idle(page); await hit('#fly'); await page.waitForTimeout(3500); await hit('#fly'); await hit('#reset'); await page.waitForTimeout(300); await idle(page);
    const w = await low(page), p1 = await page.evaluate((d) => window[d].position, D); check(`${n}: camera never clips below the terrain`, w.min >= 0.29 && w.frames > 200, w);
    check(`${n}: Reset View returns to the stop`, Math.hypot(...p1.map((v, k) => v - p0[k])) < 1, p1.map((v, k) => +(v - p0[k]).toFixed(2))); await page.context().close();
  }
}

/** No two pieces of interface may overlap, in the tour, in flight, drained, and in Free Explore. */
async function layout(mode) {
  const page = await open(mode), hit = (q) => (mode === 'phone' ? page.tap(q) : page.click(q)), W = MODES[mode].viewport;
  const look = async (where, hud) => {
    await page.waitForTimeout(700); const r = await page.evaluate(() => {
      const seen = (e) => { for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.visibility === 'hidden' || c.display === 'none' || +c.opacity < 0.05) return false; } return true; };
      const get = (name, q) => [...document.querySelectorAll(q)].filter(seen).map((e) => { const b = e.getBoundingClientRect(); return { name, x: b.x, y: b.y, w: b.width, h: b.height, t: e.textContent.slice(0, 24) }; }).filter((b) => b.w && b.h);
      return { ui: [...get('title', 'header h1'), ...get('tools', '.tools'), ...get('gauge', innerWidth > 640 ? '#gauge' : '.read'), ...get('inset', '#map .frame'), ...get('map button', '#map-btn').filter(() => innerWidth > 640), ...get('card', '#card'), ...get('bar', innerWidth > 640 ? '#bar' : '#none'), ...get('hint', '#hint'), ...get('dry note', '#dry'), ...get('nav row', '#xbar .row'), ...get('readout', '#rov .tm'), ...get('corner', '#rov .cn'), ...get('depth scale', '#scalebar .scrim')], names: get('name', '.lb span') };
    });
    const all = [...r.ui, ...r.names], bad = [], x = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    all.forEach((a, i) => { all.slice(i + 1).forEach((b) => { if (x(a, b) && !(a.name === 'corner' && b.name === 'name')) bad.push(`${a.name} "${a.t}" / ${b.name} "${b.t}"`); }); if (a.x < -1 || a.y < -1 || a.x + a.w > W.width + 1 || a.y + a.h > W.height + 1) bad.push(`${a.name} "${a.t}" off screen`); });
    check(`${mode} layout, ${where}: nothing overlaps`, !bad.length && r.ui.length > 3, bad); if (hud !== undefined) check(`${mode} layout, ${where}: ROV readout ${hud ? 'shown' : 'hidden'}`, r.ui.some((q) => q.name === 'readout') === hud, r.ui.map((q) => q.name));
  };
  const desk = mode === 'desktop'; await look('opening view', false); await hit('#next'); await page.waitForTimeout(6800); await look('dive'); await idle(page); await look('stop 1', desk);
  for (const i of [4, 6, 8, 9]) { await page.evaluate(([d, k]) => window[d].go(k), [D, i]); await page.waitForTimeout(1800); await look(`flight to stop ${i}`, true); await idle(page); await look(`stop ${i}`, desk); }
  await hit('#free'); await idle(page); await look('Free Explore', true); await hit('#rim'); await page.waitForTimeout(300); await idle(page); await look('rim or floor', true);
  await hit('#overview'); await page.waitForTimeout(300); await idle(page); await page.waitForTimeout(500); await look('Canyon Overview', false);
  await hit('#reset'); await page.waitForTimeout(300); await idle(page); await page.waitForTimeout(2500); await hit('#water'); await page.waitForFunction((d) => window[d].drain === 1, D); await look('Free Explore drained', true); await hit('#hint-x'); await look('Free Explore, hints closed', true); await hit('#map-btn'); await look('Free Explore, inset closed', true);
  await page.context().close();
}

async function perf(mode) {
  const page = await open(mode); await page.waitForTimeout(1800);
  const read = async (ms) => { await page.evaluate((d) => window[d].resetStats(), D); await page.waitForTimeout(ms); return page.evaluate((d) => window[d].stats, D); };
  const out = {}; const round = (s) => ({ fps: +s.fps.toFixed(1), avgFrameMs: +s.avgFrameMs.toFixed(2), p95FrameMs: +s.p95FrameMs.toFixed(2), samples: s.samples, pixelRatio: s.pixelRatio });
  out.drainedStop0 = round(await read(3000)); await page.click('#next'); out.diveAndRefill = round(await read(9000)); await page.click('#water'); await page.waitForTimeout(3000); out.drainedStop1 = round(await read(2500));
  await page.click('#water'); await page.evaluate((d) => window[d].go(2, true), D); await page.waitForTimeout(3500); out.midwaterStop2 = round(await read(3000)); await page.click('#next'); out.flight2to3 = round(await read(4300));
  await page.evaluate((d) => window[d].go(9, true), D); await page.waitForTimeout(500); out.whaleFallStop9 = round(await read(3000));
  report.performance[mode] = out; const min = mode === 'desktop' ? 50 : 30;
  check(`${mode}: at least ${min} fps everywhere measured`, Object.values(out).every((s) => s.fps >= min), out); await page.context().close();
}

function demChecks() {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/monterey-dem.json'), 'utf8'));
  check('DEM: real elevation range', meta.maxElevation > 500 && meta.minElevation < -3200 && meta.minElevation > -3800, [meta.minElevation, meta.maxElevation]);
  check('DEM: sources, resolution and license recorded', meta.sources.length === 2 && meta.sources.every((s) => s.license && s.url && s.downloadDate) && meta.tiles.list.length === 9 && meta.tiles.list.every((t) => t.desktop.width === 512 && t.mobile.width === 256));
  check('DEM: every stop lies on or above the seafloor near the axis', meta.stops.length === 9 && meta.stops.every((s) => s.subject.seafloorDepth >= s.subject.depth - 12 && Math.hypot((s.subject.lat - s.axis.lat) * 110990, (s.subject.lon - s.axis.lon) * 89270) < 1500));
}

let fatal = null;
try {
  if (want('stops')) demChecks();
  // Function checks run together. Frame timing runs afterwards, alone.
  const jobs = [...!want('v5') ? [] : RUN.flatMap((m) => [...EXPECT.slice(2).map((_, i) => () => seaLife(m, i + 2)), () => insets(m), () => freeCamera(m), () => layout(m)]), ...!want('functions') ? [] : RUN.flatMap((m) => [() => descent(m), () => interactions(m), () => reducedMotion(m), () => depthTools(m), () => water(m)]), ...!want('photos') ? [] : RUN.flatMap((m) => EXPECT.map((_, i) => () => photosAndToggles(m, i))), ...!want('drained') ? [] : RUN.flatMap((m) => EXPECT.slice(1).map((_, i) => () => drainedStop(m, i + 1))), ...!want('stops') ? [] : RUN.flatMap((m) => EXPECT.map((_, i) => () => checkStop(m, i)))];
  const fails = []; await Promise.all(Array.from({ length: only ? 4 : 6 }, async () => { while (jobs.length) { const j = jobs.shift(); try { await j(); } catch (e) { fails.push(e.stack.split('\n').filter((l) => /Error|Timeout|verify\.mjs/.test(l)).slice(0, 3).join(' ')); } } }));
  check('all jobs completed', !fails.length, fails);
  if (want('perf')) { for (const m of RUN) await perf(m); }
} catch (e) { fatal = e; }
check('zero console errors', !report.consoleErrors.length, report.consoleErrors); check('zero uncaught page errors', !report.pageErrors.length, report.pageErrors);
await browser.close(); server.stop();
if (fatal) check('run completed', false, String(fatal));
finish(only ? PART(only + (process.argv[3] ? `-${process.argv[3]}` : '')) : path.join(ROOT, 'verify-report.json'));
