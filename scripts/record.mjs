/**
 * Capture stills and tour videos from the production build.
 *   node scripts/record.mjs [stills|mobile|desktop]   (default: all)
 * Video uses fixed 1/30 s simulation steps, so motion plays at real speed.
 * Only the tour's dwell and flight times are shortened. Each video is split
 * across several pages that replay the same timeline and capture one slice.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, ready, ROOT, serve } from './lib.mjs';

const OUT = process.env.OUT_DIR ?? os.homedir(), TMP = path.join(ROOT, 'frames-tmp'), D = '__MONTEREY_DEBUG__', FPS = 30;
const T = { open: 5.5, dive: 7.5, hop: 2.2, hold: 2.5, end: 1.4 };
/** Longest flight to stops 2 to 9 in seconds at this hop pace. Longer legs take longer (src/camera-paths.ts). */
const LEGS = [3.7, 3.3, 3.4, 3.2, 3.6, 3.2, 4.7, 5.2];
const only = process.argv[2];
fs.mkdirSync(TMP, { recursive: true });

// Seconds at which each stop's flight starts.
const cues = [{ t: T.open, stop: 1 }]; let t = T.open + T.dive + T.hold;
for (let s = 2; s <= 9; s++) { cues.push({ t, stop: s }); t += LEGS[s - 2] + T.hold; }
const TOTAL = Math.round((t + T.end) * FPS);

const server = await serve(), browser = await launch();
async function open(o, q) {
  const page = await (await browser.newContext(o)).newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(server.url + q); await ready(page); await page.waitForTimeout(900);
  await page.addStyleTag({ content: '*{transition:none!important}' });
  // Every stop is loaded first, so flights start on the same frame in every worker.
  await page.evaluate(async ([d, r]) => { const s = window[d]; s.manual(true); await s.preload(); s.setRatio(r); }, [D, o.deviceScaleFactor ?? 1]);
  return page;
}
const DESK = { viewport: { width: 1920, height: 1080 } }, PHONE = { viewport: { width: 450, height: 800 }, deviceScaleFactor: 2.4, hasTouch: true, isMobile: true };
/** Phone stills use the size the checks run at. */
const SHOT = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
async function still(stop, file, seconds, { ve, water, more, ctx = DESK } = {}) {
  const page = await open(ctx, `?tour=1&stop=${stop}${water === undefined ? '' : '&water=' + water}`);
  if (ve) await page.evaluate(() => document.querySelector('#ve-25').click());
  if (more) await page.evaluate(() => { document.querySelector('#more').click(); document.querySelector('#card .photo').scrollIntoView({ block: 'end' }); });
  await page.evaluate(([d, n]) => { const s = window[d]; for (let i = 0; i < n; i++) s.step(1 / 30); }, [D, Math.round(seconds * 30)]);
  await page.screenshot({ path: path.join(OUT, file) }); await page.context().close(); console.log('wrote', file);
}
async function video(name, ctx, file, workers) {
  const dir = path.join(TMP, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const size = Math.ceil(TOTAL / workers);
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const a = w * size, b = Math.min(TOTAL, a + size), page = await open(ctx, '?tour=1&stop=0');
    await page.evaluate(([d, T, cues, FPS]) => {
      const s = window[d]; Object.assign(s.pace, { dive: T.dive, hop: T.hop, dwell: 1e9 }); let f = 0;
      window.__adv = () => { const now = f / FPS; for (const c of cues) if (Math.round(c.t * FPS) === f) s.go(c.stop); void now; s.step(1 / FPS); f++; };
    }, [D, T, cues, FPS]);
    for (let f = 0; f < a; f += 60) await page.evaluate((n) => { for (let i = 0; i < n; i++) window.__adv(); }, Math.min(60, a - f));
    for (let f = a; f < b; f++) { await page.evaluate(() => window.__adv()); await page.screenshot({ path: path.join(dir, `${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 }); }
    await page.context().close();
  }));
  const out = path.join(OUT, file);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-color_range', 'tv', '-movflags', '+faststart', out], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  const v = spawnSync('ffmpeg', ['-hide_banner', '-i', out, '-vf', 'blackdetect=d=0.1:pix_th=0.06:pic_th=0.98', '-an', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const black = v.match(/black_start[^\n]*/g) ?? [];
  console.log(`wrote ${file}: ${(TOTAL / FPS).toFixed(1)} s, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB, black segments: ${black.length}`);
  if (black.length) throw new Error('Blank video segment: ' + black[0]);
}
try {
  const jobs = [];
  if (!only || only === 'stills') jobs.push(still(0, 'monterey-canyon-frame-1.png', 1), still(7, 'monterey-canyon-frame-2.png', 2, { water: 0 }), still(6, 'monterey-canyon-frame-3.png', 2),
    still(0, 'monterey-canyon-phone-drained.png', 1, { ctx: SHOT }), still(4, 'monterey-canyon-phone-stop4-drained.png', 2, { water: 0, ctx: SHOT }), still(9, 'monterey-canyon-phone-stop9-photo.png', 2, { more: true, ctx: SHOT }));
  if (!only || only === 'mobile') jobs.push(video('mobile', PHONE, 'monterey-canyon-tour.mp4', 4));
  if (!only || only === 'desktop') jobs.push(video('desktop', DESK, 'monterey-canyon-desktop.mp4', 4));
  await Promise.all(jobs);
} finally { await browser.close(); server.stop(); }
