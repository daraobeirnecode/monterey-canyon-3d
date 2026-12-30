import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Serve dist/ with vite preview; resolves once it answers. */
export async function serve(port) {
  const bin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [bin, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error(`vite preview exited (is port ${port} in use? has "npm run build" been run?)`);
    try { if ((await fetch(url)).ok) return { url, stop: () => child.kill() }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill(); throw new Error('vite preview did not start');
}

/** Hardware GPU first. Set SOFTWARE_GL=1 on machines without one. */
export const launch = () => chromium.launch({
  channel: 'chromium', headless: true,
  args: process.env.SOFTWARE_GL ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--force_high_performance_gpu'],
});
export const ready = (page) => page.waitForSelector('body[data-ready="1"]', { timeout: 45000, state: 'attached' });
