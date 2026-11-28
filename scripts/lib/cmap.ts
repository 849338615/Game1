/** Minimal SFNT (TTF/OTF) cmap reader: which code points a font covers (formats 4 and 12). */

export function isSfnt(buf: Uint8Array): boolean {
  if (buf.length < 12) return false
  const tag = String.fromCharCode(buf[0]!, buf[1]!, buf[2]!, buf[3]!)
  return tag === '\x00\x01\x00\x00' || tag === 'OTTO' || tag === 'true'
}

/** Recognized font container magic (sfnt, collection, woff, woff2). */
export function isFontFile(buf: Uint8Array): boolean {
  if (buf.length < 12) return false
  const tag = String.fromCharCode(buf[0]!, buf[1]!, buf[2]!, buf[3]!)
  return isSfnt(buf) || tag === 'ttcf' || tag === 'wOFF' || tag === 'wOF2'
}

/** Set of Unicode code points mapped by the font's best Unicode cmap subtable (empty if unreadable). */
export function cmapCodepoints(buf: Uint8Array): Set<number> {
  const out = new Set<number>()
  if (!isSfnt(buf)) return out
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const numTables = dv.getUint16(4)
  let cmap = -1
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16
    if (rec + 16 > buf.length) return out
    const tag = String.fromCharCode(buf[rec]!, buf[rec + 1]!, buf[rec + 2]!, buf[rec + 3]!)
    if (tag === 'cmap') { cmap = dv.getUint32(rec + 8); break }
  }
  if (cmap < 0 || cmap + 4 > buf.length) return out
  const n = dv.getUint16(cmap + 2)
  let best = -1
  let bestScore = -1
  for (let i = 0; i < n; i++) {
    const r = cmap + 4 + i * 8
    const platform = dv.getUint16(r)
    const encoding = dv.getUint16(r + 2)
    const offset = cmap + dv.getUint32(r + 4)
    if (offset + 2 > buf.length) continue
    const format = dv.getUint16(offset)
    let score = -1
    if (format === 12 && ((platform === 3 && encoding === 10) || platform === 0)) score = 3
    else if (format === 4 && ((platform === 3 && encoding === 1) || platform === 0)) score = 2
    if (score > bestScore) { bestScore = score; best = offset }
  }
  if (best < 0) return out
  const format = dv.getUint16(best)
  try {
    if (format === 4) {
      const segX2 = dv.getUint16(best + 6)
      const ends = best + 14
      const starts = ends + segX2 + 2
      const deltas = starts + segX2
      const ranges = deltas + segX2
      for (let s = 0; s < segX2 / 2; s++) {
        const end = dv.getUint16(ends + s * 2)
        const start = dv.getUint16(starts + s * 2)
        const delta = dv.getInt16(deltas + s * 2)
        const ro = dv.getUint16(ranges + s * 2)
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g: number
          if (ro === 0) g = (c + delta) & 0xffff
          else {
            const gi = ranges + s * 2 + ro + (c - start) * 2
            g = gi + 2 <= buf.length ? dv.getUint16(gi) : 0
            if (g) g = (g + delta) & 0xffff
          }
          if (g) out.add(c)
        }
      }
    } else if (format === 12) {
      const groups = dv.getUint32(best + 12)
      for (let i = 0; i < groups; i++) {
        const g = best + 16 + i * 12
        const start = dv.getUint32(g)
        const end = dv.getUint32(g + 4)
        const startGlyph = dv.getUint32(g + 8)
        for (let c = start; c <= end && c - start < 0x110000; c++) if (startGlyph + (c - start)) out.add(c)
      }
    }
  } catch {
    // truncated table: return what was read
  }
  return out
}
