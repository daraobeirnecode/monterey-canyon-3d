/** Minimal reader for the uncompressed, single-band Float32 GeoTIFFs that ArcGIS ImageServer exports. */
export function readF32Tiff(ab) {
  const v = new DataView(ab), le = v.getUint16(0) === 0x4949;
  if (v.getUint16(2, le) !== 42) throw new Error('Not a TIFF');
  const T = {}, ifd = v.getUint32(4, le), n = v.getUint16(ifd, le), size = { 3: 2, 4: 4, 12: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, tag = v.getUint16(e, le), type = v.getUint16(e + 2, le), count = v.getUint32(e + 4, le), s = size[type];
    if (!s) continue;
    const at = count * s <= 4 ? e + 8 : v.getUint32(e + 8, le);
    T[tag] = Array.from({ length: count }, (_, k) => (type === 3 ? v.getUint16(at + k * 2, le) : type === 4 ? v.getUint32(at + k * 4, le) : v.getFloat64(at + k * 8, le)));
  }
  const [w] = T[256], [h] = T[257];
  if (T[258]?.[0] !== 32 || T[339]?.[0] !== 3 || (T[259]?.[0] ?? 1) !== 1) throw new Error('Expected uncompressed Float32 TIFF');
  const tiled = !!T[322], tw = tiled ? T[322][0] : w, th = tiled ? T[323][0] : T[278][0], off = T[324] ?? T[273], across = Math.ceil(w / tw);
  const z = new Float32Array(w * h);
  const bytes = T[325] ?? T[279];
  off.forEach((o, i) => {
    if (!o || !bytes[i]) { // sparse tile: the server omits blocks that are all NoData
      const r0 = Math.floor(i / across) * th, c0 = (i % across) * tw;
      for (let r = r0; r < Math.min(h, r0 + th); r++) z.fill(NaN, r * w + c0, r * w + Math.min(w, c0 + tw));
      return;
    }
    const r0 = Math.floor(i / across) * th, c0 = (i % across) * tw;
    for (let r = 0; r < th && r0 + r < h; r++) for (let c = 0; c < tw && c0 + c < w; c++) z[(r0 + r) * w + c0 + c] = v.getFloat32(o + (r * tw + c) * 4, le);
  });
  // ModelTiepoint + ModelPixelScale: outer corner of the north-west pixel.
  return { w, h, z, px: T[33550][0], py: T[33550][1], west: T[33922][3], north: T[33922][4] };
}
