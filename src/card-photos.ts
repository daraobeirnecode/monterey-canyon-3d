import type { CreatureId } from './creatures';
import { type Photo, photosOf } from './media';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const link = (url: string, text: string) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}<span class="sr"> (opens in a new tab)</span></a>`;

const figure = (p: Photo) => `<figure class="photo"><img src="./${p.file}" width="${p.width}" height="${p.height}" alt="${esc(p.alt)}" loading="lazy" decoding="async"><figcaption><span>${esc(p.caption)}</span><small>Photo: ${link(p.sourceUrl, p.credit)}, ${link(p.licenseUrl, p.license)}. ${esc(p.changes)}.</small></figcaption></figure>`;

/** Photo block for one animal's card section, or an empty string when no verified photo exists. */
export const photoHtml = (id: CreatureId): string => photosOf(id).map(figure).join('');

/** Styles for photoHtml. Append to style.css, or inject once. */
export const PHOTO_CSS = `
.photo{margin:9px 0 10px}.photo img{display:block;width:100%;height:auto;aspect-ratio:8/5;object-fit:cover;border-radius:8px;background:#04121d}
.photo figcaption{margin-top:5px;font-size:14.5px;line-height:1.32}.photo small{display:block;margin-top:2px;font-size:13px;color:var(--dim);overflow-wrap:anywhere}`;
