import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
/** Serve dist/ from this process on any free port. (Vite allows one preview server per project, which would block parallel runs.) */
export async function serve() {
  const dist = path.join(ROOT, 'dist'); if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/ is missing. Run "npm run build" first.');
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(dist, name === '/' ? 'index.html' : name);
    if (!f.startsWith(dist + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok, no) => server.once('error', no).listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/`, stop: () => { server.closeAllConnections(); server.close(); } };
}

/** Hardware GPU first. Set SOFTWARE_GL=1 on machines without one. */
export const launch = () => chromium.launch({
  channel: 'chromium', headless: true,
  args: process.env.SOFTWARE_GL ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--force_high_performance_gpu'],
});
export const ready = (page) => page.waitForSelector('body[data-ready="1"]', { timeout: 45000, state: 'attached' });
