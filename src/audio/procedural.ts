/**
 * Procedural sample data (pure). Used when a content sound is missing (heartbeat, breathing) and for
 * engine internals (PA distortion curve, the silent unlock clip).
 */
import { mulberry32 } from './scheduler'

/**
 * One soft "lub-dub" heartbeat (mono): two low sine thumps with a falling pitch, the second one softer.
 * Duration ~0.62 s; play one per beat.
 */
export function heartbeatSamples(sampleRate: number): Float32Array<ArrayBuffer> {
  const sr = sampleRate
  const n = Math.round(0.62 * sr)
  const out = new Float32Array(n)
  const thump = (start: number, amp: number, f0: number, f1: number, dur: number) => {
    const s = Math.round(start * sr)
    const len = Math.round(dur * sr)
    let phase = 0
    for (let i = 0; i < len && s + i < n; i++) {
      const t = i / sr
      const p = i / len
      const f = f0 + (f1 - f0) * p
      phase += (2 * Math.PI * f) / sr
      const env = Math.min(1, t / 0.006) * Math.exp(-t / (dur * 0.28))
      // fundamental + a little second harmonic so it reads on small drivers
      out[s + i] = out[s + i]! + amp * env * (Math.sin(phase) + 0.18 * Math.sin(phase * 2.03))
    }
  }
  thump(0, 0.9, 62, 38, 0.16)
  thump(0.255, 0.62, 56, 36, 0.13)
  // tiny low-passed tick at each onset (valve snap), very quiet
  const rnd = mulberry32(99)
  for (const [start, amp] of [[0, 0.05], [0.255, 0.035]] as const) {
    const s = Math.round(start * sr)
    let y = 0
    for (let i = 0; i < Math.round(0.012 * sr) && s + i < n; i++) {
      y = 0.85 * y + 0.15 * (rnd() * 2 - 1)
      out[s + i] = out[s + i]! + amp * y * Math.exp(-i / (0.003 * sr))
    }
  }
  return out
}

/** white noise (mono), deterministic */
export function noiseSamples(sampleRate: number, seconds: number, seed = 5): Float32Array<ArrayBuffer> {
  const n = Math.max(1, Math.round(sampleRate * seconds))
  const rnd = mulberry32(seed)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = rnd() * 2 - 1
  return out
}

/** soft-clip (tanh) waveshaper curve; drive ~1 (clean) .. 6 (crunchy) */
export function softClipCurve(drive: number, size = 2048): Float32Array<ArrayBuffer> {
  const c = new Float32Array(size)
  const d = Math.max(0.01, drive)
  const norm = Math.tanh(d)
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1
    c[i] = Math.tanh(d * x) / norm
  }
  return c
}

/**
 * One breath (inhale or exhale) envelope as a value curve for setValueCurveAtTime: a quick-ish swell and
 * a long tail, never exactly 0 inside (setValueCurveAtTime interpolates linearly).
 */
export function breathEnvelope(points = 32, attack = 0.35): Float32Array<ArrayBuffer> {
  const c = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const p = i / (points - 1)
    const v = p < attack ? Math.sin((p / attack) * Math.PI * 0.5) : Math.pow(Math.cos(((p - attack) / (1 - attack)) * Math.PI * 0.5), 1.6)
    c[i] = Math.max(0, v)
  }
  c[0] = 0
  c[points - 1] = 0
  return c
}

/** a tiny silent 8-bit mono WAV as a data: URI (used to unlock media elements inside a gesture) */
export function silentWavDataUri(samples = 441, sampleRate = 44100): string {
  const dataLen = samples
  const buf = new Uint8Array(44 + dataLen)
  const dv = new DataView(buf.buffer)
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i) }
  str(0, 'RIFF'); dv.setUint32(4, 36 + dataLen, true); str(8, 'WAVE')
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true)
  str(36, 'data'); dv.setUint32(40, dataLen, true)
  buf.fill(128, 44)
  let bin = ''
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]!)
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64')
  return 'data:audio/wav;base64,' + b64
}

/**
 * Loop bounds that skip encoder priming / padding (runs of exact digital silence at either end of a
 * decoded AAC file), so decoded loops are gapless. Trims at most `maxTrim` samples per end.
 */
export function findLoopBounds(channels: readonly Float32Array[], maxTrim = 4096, eps = 1e-6): { start: number; end: number } {
  const n = channels[0]?.length ?? 0
  if (n === 0) return { start: 0, end: 0 }
  const silentAt = (i: number) => channels.every(ch => Math.abs(ch[i] ?? 0) <= eps)
  let start = 0
  while (start < Math.min(maxTrim, n - 1) && silentAt(start)) start++
  let end = n
  while (end > Math.max(start + 1, n - maxTrim) && silentAt(end - 1)) end--
  if (end - start < Math.min(n, 64)) return { start: 0, end: n }
  return { start, end }
}
