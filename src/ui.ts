import type { DemMeta } from './data';
import { allSources, depthText, ILLUSTRATION_NOTE, STOPS, zoneOf } from './stops';

export interface Actions { go(i: number): void; next(): void; prev(): void; play(): void; explore(on: boolean): void; drain(): void }
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  prev: icon('<path d="M15 5l-7 7 7 7"/>'), next: icon('<path d="M9 5l7 7-7 7"/>'),
  play: icon('<path d="M8 5l11 7-11 7z" fill="currentColor"/>'), pause: icon('<path d="M8 5v14M16 5v14" stroke-width="3.4"/>'),
  map: icon('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'), close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  up: icon('<path d="M6 15l6-6 6 6"/>'),
};
const ext = (s: { label: string; url: string }) => `<a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.label}<span class="sr"> (opens in a new tab)</span></a>`;
export const GAUGE_MAX = 3500;

export class UI {
  private last = ''; private zone = '';
  constructor(meta: DemMeta, act: Actions) {
    const tick = (m: number) => `<i style="top:${(m / GAUGE_MAX) * 100}%"><b>${m.toLocaleString('en-US')}</b></i>`;
    $('#ui').innerHTML = `
    <header><h1>Monterey Canyon</h1><button id="about-btn" class="btn">About / Data</button></header>
    <section id="gauge" aria-label="Depth gauge">
      <div class="read"><strong id="g-m"></strong><span id="g-ft"></span><em id="g-zone"></em></div>
      <div class="col"><div class="band sun" style="height:${(200 / GAUGE_MAX) * 100}%"></div><div class="band twi" style="height:${(800 / GAUGE_MAX) * 100}%"></div><div class="band mid"></div>
        ${[0, 1000, 2000, 3000].map(tick).join('')}${STOPS.slice(1).map((s) => `<u style="top:${(s.depth / GAUGE_MAX) * 100}%"></u>`).join('')}<div id="g-mark"></div></div>
    </section>
    <aside id="map"><button id="map-btn" class="btn sq" aria-label="Toggle overview map" aria-expanded="true">${I.map}</button><div class="frame"><canvas id="mini" aria-label="Overview map. Select a dot to visit a stop."></canvas></div></aside>
    <main id="card" aria-live="polite"><div id="body"></div><p class="note" id="note"></p></main>
    <nav id="bar" aria-label="Tour controls">
      <div id="dots">${STOPS.map((s, i) => `<button data-i="${i}" aria-label="Stop ${i}: ${s.title}"><span></span></button>`).join('')}</div>
      <div class="row"><button id="prev" class="btn sq" aria-label="Back">${I.prev}</button><button id="play" class="btn sq" aria-label="Play tour">${I.play}</button><button id="next" class="btn sq main" aria-label="Next stop">${I.next}</button><button id="free" class="btn">Free Explore</button></div>
    </nav>
    <nav id="xbar" aria-label="Free Explore controls" hidden>
      <p id="hint"></p><div class="row"><button id="back" class="btn main">Back to tour</button><button id="drain" class="btn" aria-pressed="false">Drain the bay</button></div>
    </nav>
    <dialog id="about" aria-labelledby="ab-t"><button id="ab-x" class="btn sq" aria-label="Close">${I.close}</button>
      <h2 id="ab-t">About this dive</h2>
      <p>The canyon is real survey data. The animals are stylized models, enlarged so you can see them, and placed at a depth and habitat that fit each species.</p>
      <h3>Bathymetry and land elevation</h3>
      <dl><dt>Source</dt><dd>GMRT v${meta.gmrtVersion}, GridServer, downloaded ${meta.downloadDate}</dd>
      <dt>License</dt><dd><a href="${meta.licenseUrl}" target="_blank" rel="noopener noreferrer">${meta.license}</a>. Resampled for this app.</dd>
      <dt>Citation</dt><dd>${meta.citation.replace(/,? doi:.*/, '.')} <a href="https://doi.org/${meta.doi}" target="_blank" rel="noopener noreferrer">doi:${meta.doi}</a>. Data: <a href="${meta.dataDoiUrl}" target="_blank" rel="noopener noreferrer">doi:${meta.dataDoi}</a></dd>
      <dt>Source grid</dt><dd>${meta.raw.columns} \u00d7 ${meta.raw.rows} cells, about ${Math.round(meta.raw.cellSizeMeters.lon)} \u00d7 ${Math.round(meta.raw.cellSizeMeters.lat)} m each</dd>
      <dt>Elevation range</dt><dd>${meta.minElevation.toLocaleString('en-US')} m to +${meta.maxElevation.toLocaleString('en-US')} m</dd>
      <dt>Web mesh</dt><dd>${meta.meshes.desktop.width} \u00d7 ${meta.meshes.desktop.height} (desktop) or ${meta.meshes.mobile.width} \u00d7 ${meta.meshes.mobile.height} (phone), with ${meta.stopTiles.widthKm} km detail tiles near source resolution around each stop</dd>
      <dt>Vertical exaggeration</dt><dd>${meta.verticalExaggeration}\u00d7. Slopes look steeper than they are.</dd>
      <dt>Canyon axis</dt><dd>Traced from the grid with a least-cost path that favors the lowest ground.</dd></dl>
      <h3>Science sources</h3><ul>${[...new Map(STOPS.flatMap(allSources).map((s) => [s.url, s])).values()].map((s) => `<li>${ext(s)}</li>`).join('')}</ul>
      <h3>Illustrations</h3><p>${ILLUSTRATION_NOTE}. The animals, rocks, whale skeleton and sediment flow are procedural 3D art, not photographs or scans. They are not to scale with the terrain, and their locations are not sighting coordinates.</p>
      <h3>Limits</h3><ul><li>Not for navigation.</li><li>The mesh is simplified for the web, so small ledges and channels are missing.</li><li>GMRT blends surveys of different ages and resolutions. The canyon floor changes often.</li><li>Fine sediment grain, water color and visibility are artistic. Real visibility is far shorter.</li></ul>
    </dialog>`;
    const on = (id: string, f: () => void) => $(id).addEventListener('click', f);
    on('#prev', act.prev); on('#next', act.next); on('#play', act.play); on('#free', () => act.explore(true)); on('#back', () => act.explore(false)); on('#drain', act.drain);
    $('#dots').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) act.go(+b.dataset.i!); });
    const dlg = $<HTMLDialogElement>('#about'); on('#about-btn', () => { dlg.showModal(); dlg.scrollTop = 0; }); on('#ab-x', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    const map = $('#map'), mb = $('#map-btn'); const setMap = (o: boolean) => { map.classList.toggle('shut', !o); mb.setAttribute('aria-expanded', String(o)); };
    setMap(innerWidth > 640 && innerHeight > 560); mb.addEventListener('click', () => setMap(map.classList.contains('shut')));
    addEventListener('keydown', (e) => {
      if (dlg.open || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') act.next(); else if (e.key === 'ArrowLeft') act.prev();
      else if (e.key === 'Escape') act.explore(false);
      else if (e.key === ' ' && !(e.target as HTMLElement).closest('button,a')) { e.preventDefault(); act.play(); }
    });
  }
  showStop(i: number) {
    const s = STOPS[i], card = $('#card'); card.classList.remove('open');
    $('#body').innerHTML = `
      <p class="meta"><span>Stop ${i} of 9</span><span class="depth">${depthText(s)}</span></p>
      <h2>${s.title}</h2><p class="zone">${s.zone}</p>
      <p class="ctx">${s.text}</p>
      ${s.creatures.length ? `<ul class="brief">${s.creatures.map((c) => `<li>${c.name}</li>`).join('')}</ul>` : ''}
      <button id="more" class="more" aria-expanded="false"><span>${s.creatures.length ? 'Creature details & sources' : 'Read more & sources'}</span>${I.up}</button>
      <div class="full">${s.creatures.map((c) => `<article><h3>${c.name}</h3><p class="latin">${c.latin}</p><dl>${c.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p>${c.note}</p></article>`).join('')}
      <p class="src">${allSources(s).map(ext).join('')}</p></div>`;
    $('#note').textContent = s.creatures.length ? ILLUSTRATION_NOTE : i ? 'Sediment flow is a stylized 3D illustration' : 'Real GMRT terrain \u2022 2.5\u00d7 vertical exaggeration';
    $('#more').addEventListener('click', () => { const o = card.classList.toggle('open'); $('#more').setAttribute('aria-expanded', String(o)); });
    $('#body').scrollTop = 0;
    document.querySelectorAll('#dots button').forEach((b, k) => { b.classList.toggle('on', k === i); b.classList.toggle('done', k < i); if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $<HTMLButtonElement>('#prev').disabled = i === 0; $<HTMLButtonElement>('#next').disabled = i === STOPS.length - 1;
  }
  playing(on: boolean) { const b = $('#play'); b.innerHTML = on ? I.pause : I.play; b.setAttribute('aria-label', on ? 'Pause tour' : 'Play tour'); }
  progress(p: number) { $('#dots').style.setProperty('--p', String(p)); }
  explore(on: boolean) { document.body.classList.toggle('explore', on); $('#bar').hidden = on; $('#card').hidden = on; $('#xbar').hidden = !on; }
  drained(on: boolean) { const b = $('#drain'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Refill the bay' : 'Drain the bay';
    $('#hint').textContent = on ? 'The whole canyon, water removed. Contours every 200 m and 500 m.' : matchMedia('(pointer:coarse)').matches ? 'One finger to orbit. Two fingers to zoom and pan.' : 'Drag to orbit, scroll to zoom, right-drag to pan.'; }
  depth(m: number) {
    const v = Math.round(m), above = v < 0, t = `${above ? '+' : ''}${Math.abs(v).toLocaleString('en-US')} m`;
    if (t === this.last) return; this.last = t;
    $('#g-m').textContent = t; $('#g-ft').textContent = `${Math.round(Math.abs(m) * 3.28084).toLocaleString('en-US')} ft`;
    const z = zoneOf(v); if (z !== this.zone) { this.zone = z; $('#g-zone').textContent = z; $('#gauge').dataset.zone = z; }
    $('#g-mark').style.top = `${Math.min(1, Math.max(0, m / GAUGE_MAX)) * 100}%`;
  }
}
