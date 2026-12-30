import type { CreatureId } from './creatures';
import { type Photo, photosOf } from './media';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const link = (url: string, text: string) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}<span class="sr"> (opens in a new tab)</span></a>`;

const figure = (p: Photo) => `<figure class="photo"><img src="./${p.file}" width="${p.width}" height="${p.height}" alt="${esc(p.alt)}" loading="lazy" decoding="async"><figcaption><span>${esc(p.caption)}</span><small>Photo: ${link(p.sourceUrl, p.credit)}, ${link(p.licenseUrl, p.license)}. ${esc(p.changes)}.</small></figcaption></figure>`;

/** Photo block for one animal's card section, or an empty string when no verified photo exists. */
export const photoHtml = (id: CreatureId): string => photosOf(id).map(figure).join('');
