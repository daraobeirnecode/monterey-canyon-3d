import type { DemMeta } from './data';
import { photoHtml } from './card-photos';
import { TERRAIN_DETAIL_NOTE } from './terrain';
import { allSources, depthText, ILLUSTRATION_NOTE, STOPS, WET_OPENING, zoneOf } from './stops';

export interface Actions { go(i: number): void; next(): void; prev(): void; play(): void; explore(on: boolean): void; water(): void; overview(): void; along(): void; rim(): void; reset(): void; scale(ve: number): void; contours(on: boolean): void }
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  prev: icon('<path d="M15 5l-7 7 7 7"/>'), next: icon('<path d="M9 5l7 7-7 7"/>'),
  play: icon('<path d="M8 5l11 7-11 7z" fill="currentColor"/>'), pause: icon('<path d="M8 5v14M16 5v14" stroke-width="3.4"/>'),
  map: icon('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'), close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  drop: icon('<path class="d" d="M12 3.5c3.6 4.3 5.6 7.3 5.6 10.2a5.6 5.6 0 0 1-11.2 0C6.400 10.800 8.400 7.800 12 3.500z"/><path class="x" d="M4.500 4.500l15 15"/>'),
  up: icon('<path d="M6 15l6-6 6 6"/>'), layers: icon('<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"/>'), along: icon('<path d="M3 6c5 0 5 6 9 6s4 6 9 6M17 14.500l4 3.500-4 3"/>'), rim: icon('<path d="M3 6h5l3 12h2l3-12h5"/>'), reset: icon('<path d="M5 12a7 7 0 1 0 2.200-5.100M5 4v4h4"/>'), view: icon('<path d="M3 18l5-8 4 5 3-4 6 7zM16 6.500h.01"/>'), info: icon('<circle cx="12" cy="12" r="8.500"/><path d="M12 11.500v4.500M12 8v.01"/>'),
};
const ext = (s: { label: string; url: string }) => `<a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.label}<span class="sr"> (opens in a new tab)</span></a>`;
/** Navigation bar button. Phones show the short name. */
const nb = (id: string, svg: string, name: string, short = name) => `<button id="${id}" class="btn nb" aria-label="${name.replace(/<[^>]+>/g, '')}">${svg}<span class="wide">${name}</span><span class="slim">${short}</span></button>`;
export const GAUGE_MAX = 3500;
/** Bottom-sheet layout: phones and portrait tablets. Keep in step with the last layout block in style.css. */
const SHEET = matchMedia('(max-width:640px),(max-width:940px) and (orientation:portrait)');
type Sheet = 'peek' | 'mid' | 'open';

export class UI {
  private last = ''; private zone = '';
  constructor(meta: DemMeta, act: Actions) {
    const noaa = meta.sources.find((q) => q.id === 'noaa')!, gm = meta.sources.find((q) => q.id === 'gmrt')!, tileM = (n: number) => ((meta.tiles.widthKm * 1000) / (n - 1)).toFixed(0);
    const tick = (m: number) => `<i style="top:${(m / GAUGE_MAX) * 100}%"><b>${m.toLocaleString('en-US')}</b></i>`;
    $('#ui').innerHTML = `
    <header><h1>Monterey Canyon</h1><div class="tools"><button id="water" class="btn" role="switch" aria-checked="false" aria-label="Water">${I.drop}<span><span class="wd">Water </span><b id="w-state"></b></span></button><button id="layers" class="btn sq" aria-label="View options" aria-expanded="false">${I.layers}</button>
      <div id="opts"><div class="seg" role="group" aria-label="Vertical scale"><button id="ve-1" aria-pressed="true">1\u00d7 True scale</button><button id="ve-25" aria-pressed="false">2.5\u00d7 Exaggerated</button></div>
      <button id="contours" class="btn sw" role="switch" aria-checked="false"><i></i>Depth contours</button></div>
      <button id="about-btn" class="btn" aria-label="About / Data">${I.info}<span>About / Data</span></button></div></header>
    <section id="gauge" aria-label="Depth gauge">
      <div class="read"><strong id="g-m"></strong><span id="g-ft"></span><em id="g-zone"></em></div>
      <div class="col"><div class="band sun" style="height:${(200 / GAUGE_MAX) * 100}%"></div><div class="band twi" style="height:${(800 / GAUGE_MAX) * 100}%"></div><div class="band mid"></div>
        ${[0, 1000, 2000, 3000].map(tick).join('')}${STOPS.slice(1).map((s) => `<u style="top:${(s.depth / GAUGE_MAX) * 100}%"></u>`).join('')}<div id="g-mark"></div></div>
    </section>
    <aside id="map"><button id="map-btn" class="btn sq" aria-label="Toggle overview map" aria-expanded="true">${I.map}${I.close}</button><div class="frame" data-tab="profile"><div class="tabs" role="tablist"><button id="tab-profile" role="tab" aria-selected="true"><span class="wide">Canyon profile</span><span class="slim">Profile</span></button><button id="tab-map" role="tab" aria-selected="false">Map</button></div><div class="plot" data-plot="profile"><canvas id="profile" aria-label="Depth profile along the canyon axis from Moss Landing to the deep fan, with the camera position marked. Select a dot to visit a stop, or any other point to fly there."></canvas></div><div class="plot" data-plot="map"><canvas id="mini" aria-label="Overview map. Select a dot to visit a stop, or any other point to fly there."></canvas></div></div></aside>
    <main id="card" aria-live="polite"><button id="grab" aria-label="Show less of this card" aria-expanded="true">${I.up}</button><div id="body"></div><p class="note" id="note"></p></main>
    <nav id="bar" aria-label="Tour controls">
      <div id="dots">${STOPS.map((s, i) => `<button data-i="${i}" aria-label="Stop ${i}: ${s.title}"><span></span></button>`).join('')}</div>
      <div class="row"><button id="prev" class="btn sq" aria-label="Back">${I.prev}</button><button id="play" class="btn sq" aria-label="Play tour">${I.play}</button><button id="next" class="btn sq main" aria-label="Next stop">${I.next}</button><button id="free" class="btn">Free Explore</button></div>
    </nav>
    <nav id="xbar" aria-label="Free Explore controls" hidden>
      <p id="hint"><span id="hint-t"></span><button id="hint-x" aria-label="Hide these hints">${I.close}</button></p><p id="dry">Water visually removed to reveal the seafloor.</p>
      <div class="row"><button id="back" class="btn main">Back to tour</button>${nb('overview', I.view, 'Canyon Overview (Drained)', 'Overview')}${nb('fly', I.along, 'Fly Along Canyon', 'Fly along')}${nb('rim', I.rim, '<b data-l="rim">Rim</b> / <b data-l="floor">Floor</b>')}${nb('reset', I.reset, 'Reset View', 'Reset')}</div>
    </nav>
    <dialog id="about" aria-labelledby="ab-t"><button id="ab-x" class="btn sq" aria-label="Close">${I.close}</button>
      <h2 id="ab-t">About this dive</h2>
      <p>The canyon is real survey data at true scale by default. The animals are stylized models at close to life size, placed at a depth and habitat that fit each species.</p>
      <h3>Bathymetry and land elevation</h3>
      <dl><dt>Main source</dt><dd><a href="${noaa.url}" target="_blank" rel="noopener noreferrer">${noaa.name}</a>, downloaded ${noaa.downloadDate}. ${noaa.license}. Native ${noaa.nativeResolution}. Vertical datum ${noaa.verticalDatum}. Covers ${Math.round(noaa.share! * 100)}% of this area.</dd>
      <dt>Fills the gaps</dt><dd>GMRT v${gm.version}, GridServer at maximum resolution, downloaded ${gm.downloadDate}. ${gm.columns} \u00d7 ${gm.rows} cells, about ${gm.cellSizeMeters!.lon} \u00d7 ${gm.cellSizeMeters!.lat} m each. <a href="${gm.licenseUrl}" target="_blank" rel="noopener noreferrer">${gm.license}</a>. Used west of 122.5\u00b0 W and south of 36.5\u00b0 N. A second, coarser GMRT request (${gm.surroundings!.columns} \u00d7 ${gm.surroundings!.rows} cells, about ${gm.surroundings!.cellSizeMeters.lon} \u00d7 ${gm.surroundings!.cellSizeMeters.lat} m) covers the land and seafloor around this area.</dd>
      <dt>GMRT citation</dt><dd>${gm.citation}. <a href="https://doi.org/${gm.doi}" target="_blank" rel="noopener noreferrer">doi:${gm.doi}</a>. Data: <a href="${gm.dataDoiUrl}" target="_blank" rel="noopener noreferrer">doi:${gm.dataDoi}</a></dd>
      <dt>Changes made</dt><dd>Both sources were merged, resampled and compressed for this app. The join is blended over about 1.2 km.</dd>
      <dt>Elevation range</dt><dd>${meta.minElevation.toLocaleString('en-US')} m to +${meta.maxElevation.toLocaleString('en-US')} m</dd>
      <dt>Web mesh</dt><dd>Bay: ${meta.regional.desktop.width} \u00d7 ${meta.regional.desktop.height} (desktop) or ${meta.regional.mobile.width} \u00d7 ${meta.regional.mobile.height} (phone), shaded from the ${meta.regional.cellMeters} m merged grid. Around each underwater stop: a ${meta.tiles.widthKm} km tile, ${tileM(meta.tiles.list[0].desktop.width)} m per cell on desktop and ${tileM(meta.tiles.list[0].mobile.width)} m on phones.</dd>
      <dt>Vertical scale</dt><dd>1\u00d7 (true scale) by default. The 2.5\u00d7 view stretches heights and depths, so slopes look much steeper than they are. Depth readouts are always true.</dd>
      <dt>Canyon axis</dt><dd>Traced from the grid with a least-cost path that favors the lowest ground.</dd></dl>
      <h3>What is procedural</h3><ul><li>${TERRAIN_DETAIL_NOTE}</li><li>Within about 100 m of each stop the ground itself is reshaped with generated ledges, boulders and silt. All rock, mud and vegetation color is generated too.</li><li>Rock layers and land cover are illustrative everywhere. They are inferred from elevation, slope and distance to the coast, not taken from geologic or land-cover maps.</li><li>Level shelves under the animals at stops 5, 6, 7 and 9 are modeled.</li></ul>
      <h3>Water removed</h3><p>The opening view, and any stop with Water set to “drained”, shows the bay with its water visually removed to reveal the seafloor. The real canyon is always under water and dark below about 1,000 m. The thin pale line marks 0 m, the normal sea surface. The daylight and shadows are computed for a low sun in the west-northwest. While drained, the animals stay where they were as illustrations.</p>
      <h3>Water and light</h3><ul><li>Red light fades first, then green, then blue. Headlights reach tens of meters, as on a real ROV.</li><li>The faint blue glow that outlines the walls below about 300 m is brighter than reality. Without it the canyon would be black.</li><li>Between stops the water turns far clearer and brighter than reality, so you can see the canyon you are flying through.</li><li>Seen from above with Water on, the sea is far clearer than real water, so you can see the canyon.</li></ul>
      <h3>Depth comparison</h3><p>The Grand Canyon averages 1 mile (1.6 km) deep (<a href="https://www.nps.gov/grca/learn/management/statistics.htm" target="_blank" rel="noopener noreferrer">National Park Service</a>). MBARI gives Monterey Canyon\u2019s walls as up to 1,700 m high.</p>
      <h3>Science sources</h3><ul>${[...new Map(STOPS.flatMap(allSources).map((s) => [s.url, s])).values()].map((s) => `<li>${ext(s)}</li>`).join('')}</ul>
      <h3>Illustrations</h3><p>${ILLUSTRATION_NOTE}. The animals, whale skeleton and sediment flow are procedural 3D art, not photographs or scans. Their locations are not sighting coordinates.</p>
      <h3>Photos</h3><p>Photos in the cards are real and credited individually. Some show a related species, as captioned. Animals with no freely licensed photo have none.</p>
      <h3>Limits</h3><ul><li>Not for navigation.</li><li>The sources blend surveys of different ages, resolutions and vertical datums. The canyon floor changes often.</li><li>Survey stripes and small gaps in the source data can show up as faint lines.</li></ul>
    </dialog>`;
    const on = (id: string, f: () => void) => $(id).addEventListener('click', f);
    on('#prev', act.prev); on('#next', act.next); on('#play', act.play); on('#free', () => act.explore(true)); on('#back', () => act.explore(false)); on('#overview', act.overview); on('#fly', act.along); on('#rim', act.rim); on('#reset', act.reset); on('#hint-x', () => { $('#hint').hidden = true; }); on('#water', act.water);
    $('#dots').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) act.go(+b.dataset.i!); });
    const dlg = $<HTMLDialogElement>('#about'); on('#about-btn', () => { dlg.showModal(); dlg.scrollTop = 0; }); on('#ab-x', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    const map = $('#map'), mb = $('#map-btn'), frame = $('.frame'), setMap = (o: boolean) => { map.classList.toggle('shut', !o); mb.setAttribute('aria-expanded', String(o)); };
    setMap(innerHeight > (SHEET.matches ? 700 : 560)); // short screens start with the inset folded away
     mb.addEventListener('click', () => setMap(map.classList.contains('shut')));
    const tab = (t: string) => { frame.dataset.tab = t; for (const k of ['profile', 'map']) $('#tab-' + k).setAttribute('aria-selected', String(k === t)); }; on('#tab-profile', () => tab('profile')); on('#tab-map', () => tab('map'));
    on('#ve-1', () => act.scale(1)); on('#ve-25', () => act.scale(2.5));
    const ct = $('#contours'); ct.addEventListener('click', () => { const o = ct.getAttribute('aria-checked') !== 'true'; ct.setAttribute('aria-checked', String(o)); act.contours(o); });
    const lay = $('#layers'), opts = $('#opts'); lay.addEventListener('click', () => { const o = opts.classList.toggle('open'); lay.setAttribute('aria-expanded', String(o)); });
    document.addEventListener('pointerdown', (e) => { if (opts.classList.contains('open') && !(e.target as HTMLElement).closest('.tools')) { opts.classList.remove('open'); lay.setAttribute('aria-expanded', 'false'); } });
    this.sheetGestures();
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && opts.classList.contains('open')) { opts.classList.remove('open'); lay.setAttribute('aria-expanded', 'false'); lay.focus(); return; }
      if (dlg.open || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') act.next(); else if (e.key === 'ArrowLeft') act.prev();
      else if (e.key === 'Escape') act.explore(false);
      else if (e.key === ' ' && !(e.target as HTMLElement).closest('button,a')) { e.preventDefault(); act.play(); }
    });
  }
  /** peek: title and note only. mid: plus the summary. open: everything. Peek is kept from stop to stop. */
  private sheet: Sheet = SHEET.matches ? 'peek' : 'mid'; private rest: Sheet = this.sheet;
  private setSheet(to: Sheet) {
    const card = $('#card'), c = card.classList, g = $('#grab'), h0 = to !== this.sheet && SHEET.matches && !matchMedia('(prefers-reduced-motion: reduce)').matches ? card.offsetHeight : 0;
    this.sheet = to; if (to !== 'open') this.rest = to; document.body.classList.toggle('sheet-open', to === 'open'); c.toggle('open', to === 'open'); c.toggle('peek', to === 'peek');
    g.setAttribute('aria-expanded', String(to !== 'peek')); g.setAttribute('aria-label', to === 'peek' ? 'Show more of this card' : 'Show less of this card');
    $('#more')?.setAttribute('aria-expanded', String(to === 'open')); if (to !== 'open') $('#body').scrollTop = 0;
    if (h0) { card.getAnimations().forEach((a) => a.cancel()); const h1 = card.offsetHeight; if (h1 !== h0) card.animate([{ height: `${h0}px`, maxHeight: 'none' }, { height: `${h1}px`, maxHeight: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  }
  private sheetGestures() {
    const card = $('#card'); let y0 = 0, x0 = 0, id = -1;
    $('#grab').addEventListener('click', () => this.setSheet(this.sheet === 'mid' ? 'peek' : this.sheet === 'open' ? this.rest : 'mid'));
    // Swipe the sheet between its heights. While it is open, only the header drags, so the text can scroll.
    card.addEventListener('pointerdown', (e) => { id = -1; if (e.pointerType !== 'touch' || !e.isPrimary || !SHEET.matches || (this.sheet === 'open' && !(e.target as HTMLElement).closest('#grab,.head'))) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; });
    addEventListener('pointercancel', () => { id = -1; });
    addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return; id = -1; const dy = e.clientY - y0; if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(e.clientX - x0)) return;
      const order: Sheet[] = ['peek', 'mid', 'open']; this.setSheet(order[Math.min(2, Math.max(0, order.indexOf(this.sheet) + (dy < 0 ? 1 : -1)))]);
    });
    // main.ts re-frames the scene on a card click. Its height also changes with the stop, a swipe or the note, so signal those too.
    new ResizeObserver(() => card.dispatchEvent(new Event('click'))).observe(card);
  }
  showStop(i: number) {
    const s = STOPS[i];
    $('#body').innerHTML = `
      <div class="head"><p class="meta"><span>Stop ${i} of 9</span><span class="depth">${depthText(s)}</span></p>
      <h2 id="ttl">${s.title}</h2></div><p class="zone">${s.zone}</p>
      <p class="ctx">${s.text}</p>
      ${s.creatures.length ? `<ul class="brief">${s.creatures.map((c) => `<li>${c.name}</li>`).join('')}</ul>` : ''}
      <button id="more" class="more" aria-expanded="false"><span class="ml">${s.creatures.length ? 'Creature details & sources' : 'Read more & sources'}</span><span class="ms">Details</span>${I.up}</button>
      <div class="full">${s.creatures.map((c) => `<article><h3>${c.name}</h3><p class="latin">${c.latin}</p><dl>${c.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p>${c.note}</p>${photoHtml(c.id)}</article>`).join('')}
      <p class="src">${allSources(s).map(ext).join('')}</p></div>`;
    this.opening(i); $('#note').textContent = this.note(i);
    $('#more').addEventListener('click', () => this.setSheet(this.sheet === 'open' ? this.rest : 'open'));
    this.setSheet(this.rest);
    document.querySelectorAll('#dots button').forEach((b, k) => { b.classList.toggle('on', k === i); b.classList.toggle('done', k < i); if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $<HTMLButtonElement>('#prev').disabled = i === 0; $<HTMLButtonElement>('#next').disabled = i === STOPS.length - 1;
  }
  private ve = 1; private wet = true;
  private note(i: number) {
    const v = this.ve === 1 ? '1\u00d7 true vertical scale' : '2.5\u00d7 vertical exaggeration', gone = 'Water visually removed to reveal the seafloor';
    if (!i) return `Real NOAA + GMRT seafloor \u2022 ${v} \u2022 ${this.wet ? 'Water shown clear' : gone}`;
    return (STOPS[i].creatures.length ? ILLUSTRATION_NOTE : `Sediment haze is a stylized 3D illustration \u2022 ${v}`) + (this.wet ? '' : ` \u2022 ${gone}`);
  }
  /** The opening card is titled for what is on screen. */
  private opening(i: number) { if (i) return; const t = this.wet ? WET_OPENING : STOPS[0]; $('#ttl').textContent = t.title; $('#card .zone').textContent = t.zone; }
  water(on: boolean, i: number) {
    this.wet = on; const b = $('#water'); b.setAttribute('aria-checked', String(on)); $('#w-state').textContent = on ? 'on' : 'drained'; document.body.dataset.water = on ? 'on' : 'drained';
    this.opening(i); $('#note').textContent = this.note(i); this.hint();
  }
  private hint() { $('#hint-t').textContent = matchMedia('(pointer:coarse)').matches ? 'Drag to orbit. Pinch to zoom. Two-finger drag to pan.' : 'Drag to orbit, scroll to zoom, right-drag to pan. WASD or arrows move, Q and E sink and rise.'; $('#dry').hidden = this.wet; }
  /** Navigation bar state: the flight along the canyon, and whether the camera is at the rim or the floor. */
  nav(s: { cruising: boolean; level: 'rim' | 'floor' | null }) {
    const f = $('#fly'); f.setAttribute('aria-pressed', String(s.cruising)); f.setAttribute('aria-label', s.cruising ? 'Stop flying along the canyon' : 'Fly Along Canyon'); f.querySelector('.wide')!.textContent = s.cruising ? 'Stop Flight' : 'Fly Along Canyon'; f.querySelector('.slim')!.textContent = s.cruising ? 'Stop' : 'Fly along';
    document.querySelectorAll<HTMLElement>('#rim b').forEach((b) => b.classList.toggle('on', b.dataset.l === s.level));
  }
  scale(ve: number, i: number) { this.ve = ve; $('#ve-1').setAttribute('aria-pressed', String(ve === 1)); $('#ve-25').setAttribute('aria-pressed', String(ve !== 1)); $('#note').textContent = this.note(i); document.body.dataset.ve = String(ve); }
  playing(on: boolean) { const b = $('#play'); b.innerHTML = on ? I.pause : I.play; b.setAttribute('aria-label', on ? 'Pause tour' : 'Play tour'); }
  progress(p: number) { $('#dots').style.setProperty('--p', String(p)); }
  explore(on: boolean) { document.body.classList.toggle('explore', on); $('#bar').hidden = on; $('#card').hidden = on; $('#xbar').hidden = !on; }
  depth(m: number) {
    const v = Math.round(m), above = v < 0, t = `${above ? '+' : ''}${Math.abs(v).toLocaleString('en-US')} m`;
    if (t === this.last) return; this.last = t;
    $('#g-m').textContent = t; $('#g-ft').textContent = `${Math.round(Math.abs(m) * 3.28084).toLocaleString('en-US')} ft`;
    const z = zoneOf(v); if (z !== this.zone) { this.zone = z; $('#g-zone').textContent = z; $('#gauge').dataset.zone = z; }
    $('#g-mark').style.top = `${Math.min(1, Math.max(0, m / GAUGE_MAX)) * 100}%`;
  }
}
