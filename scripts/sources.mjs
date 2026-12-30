/** Downloads and caches the two elevation sources used by fetch-bathymetry.mjs. */
import fs from 'node:fs';
import path from 'node:path';
import { readF32Tiff } from './geotiff.mjs';

export const NOAA = 'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer';
const NODATA = -99999;
/**
 * DEM_all fills gaps in its high-resolution coverage with 15 arc-second ETOPO (~450 m),
 * which is coarser than GMRT. This rule keeps only the 1/9 arc-second CUDEM rasters, so
 * everything else comes back as NoData and is filled from GMRT.
 */
const RULE = { mosaicMethod: 'esriMosaicAttribute', where: "Name LIKE 'ncei19%'", sortField: 'ZOrder', ascending: true, mosaicOperation: 'MT_FIRST' };

export async function noaa(raw, name, b, w, h, refresh) {
  const f = path.join(raw, `noaa-${name}-${[b.west, b.south, b.east, b.north].map((v) => v.toFixed(5)).join('_')}-${w}x${h}.tif`);
  if (refresh || !fs.existsSync(f)) {
    const q = new URLSearchParams({ bbox: `${b.west},${b.south},${b.east},${b.north}`, bboxSR: '4326', imageSR: '4326', size: `${w},${h}`, format: 'tiff', pixelType: 'F32', interpolation: 'RSP_BilinearInterpolation', noData: String(NODATA), noDataInterpretation: 'esriNoDataMatchAny', mosaicRule: JSON.stringify(RULE), f: 'image' });
    for (let a = 1; ; a++) try {
      const r = await fetch(`${NOAA}/exportImage?${q}`, { signal: AbortSignal.timeout(240000) }), buf = Buffer.from(await r.arrayBuffer());
      if (!r.ok || !/tiff/.test(r.headers.get('content-type') ?? '')) throw new Error(`HTTP ${r.status}: ${buf.subarray(0, 160)}`);
      fs.writeFileSync(f, buf); break;
    } catch (e) { if (a === 3) throw e; console.warn('retry', name, e.message); }
  }
  const b2 = fs.readFileSync(f), t = readF32Tiff(b2.buffer.slice(b2.byteOffset, b2.byteOffset + b2.length));
  let miss = 0; for (let i = 0; i < t.z.length; i++) if (!(t.z[i] > -9000 && t.z[i] < 9000)) { t.z[i] = NaN; miss++; }
  // Pixel centres; row 0 = north.
  return { ...t, file: path.basename(f), date: fs.statSync(f).mtime.toLocaleDateString('en-CA'), missing: miss / t.z.length,
    at(lat, lon) {
      const x = (lon - t.west) / t.px - 0.5, y = (t.north - lat) / t.py - 0.5;
      if (x < -0.5 || y < -0.5 || x > t.w - 0.5 || y > t.h - 0.5) return NaN;
      const cx = Math.min(t.w - 1.001, Math.max(0, x)), cy = Math.min(t.h - 1.001, Math.max(0, y)), c = cx | 0, r = cy | 0, fx = cx - c, fy = cy - r, i = r * t.w + c;
      return (t.z[i] * (1 - fx) + t.z[i + 1] * fx) * (1 - fy) + (t.z[i + t.w] * (1 - fx) + t.z[i + t.w + 1] * fx) * fy;
    } };
}
