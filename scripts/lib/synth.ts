/**
 * Deterministic audio synthesis for placeholder sounds (pure functions → Float32Array channels).
 * Loops are made seamless (periodic content, or a tail-into-head crossfade for noise).
 */
import { hash32, hashUnit } from './proc'

export const SR = 48000

export interface Synth {
  channels: Float32Array[]
  sampleRate: number
}

/** mulberry32 PRNG */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** RBJ biquad, processed in place. */
export function biquad(x: Float32Array, type: 'lowpass' | 'highpass' | 'bandpass', freq: number, q = 0.707, sr = SR): Float32Array {
  const w = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr
  const cos = Math.cos(w)
  const alpha = Math.sin(w) / (2 * q)
  let b0: number, b1: number, b2: number
  if (type === 'lowpass') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2 }
  else if (type === 'highpass') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2 }
  else { b0 = alpha; b1 = 0; b2 = -alpha }
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i]!
    const y0 = (b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
    x2 = x1; x1 = x0; y2 = y1; y1 = y0
    x[i] = y0
  }
  return x
}

/** White or pink (Paul Kellet) noise. */
export function noise(n: number, seed: number, color: 'white' | 'pink' | 'brown' = 'white'): Float32Array {
  const r = rng(seed)
  const out = new Float32Array(n)
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1
    if (color === 'white') out[i] = w
    else if (color === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    } else {
      last = (last + 0.02 * w) / 1.02
      out[i] = last * 3.5
    }
  }
  return out
}

/**
 * Make `buf` (length n + fade) loop seamlessly as length n: the first `fade` samples become an equal-power
 * crossfade from the tail (samples n..n+fade) into the head, so sample n-1 flows into sample 0.
 */
export function seamless(buf: Float32Array, n: number, fade: number): Float32Array {
  const out = new Float32Array(n)
  out.set(buf.subarray(0, n))
  const f = Math.min(fade, buf.length - n, n)
  for (let i = 0; i < f; i++) {
    const p = i / f
    out[i] = buf[i]! * Math.sin((p * Math.PI) / 2) + buf[n + i]! * Math.cos((p * Math.PI) / 2)
  }
  return out
}

export function normalize(ch: Float32Array[], peakDb = -6): Float32Array[] {
  let peak = 0
  for (const c of ch) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]!))
  if (peak > 0) {
    const g = Math.pow(10, peakDb / 20) / peak
    for (const c of ch) for (let i = 0; i < c.length; i++) c[i]! *= g
  }
  return ch
}

/** Short fade in/out to avoid clicks on one-shots. */
export function edgeFades(c: Float32Array, inSec = 0.004, outSec = 0.03): Float32Array {
  const a = Math.min(c.length, Math.round(inSec * SR))
  const b = Math.min(c.length, Math.round(outSec * SR))
  for (let i = 0; i < a; i++) c[i]! *= i / a
  for (let i = 0; i < b; i++) c[c.length - 1 - i]! *= i / b
  return c
}

export type BedKind = 'noise' | 'hum' | 'radiator' | 'heartbeat' | 'breath' | 'wind' | 'drip' | 'music'

/** Pick a looping bed flavour from the sound id and bus. */
export function bedKindFor(id: string, bus: string): BedKind {
  const s = id.toLowerCase()
  if (bus === 'music' || /music|song|melody|exercise|broadcast/.test(s)) return 'music'
  if (/heart/.test(s)) return 'heartbeat'
  if (/breath|sleep|snore/.test(s)) return 'breath'
  if (/tube|buzz|fluor|lamp|light|hum|neon|transformer|fridge/.test(s)) return 'hum'
  if (/radiator|pipe|heat|boiler/.test(s)) return 'radiator'
  if (/drip|tap|water/.test(s)) return 'drip'
  if (/wind|gust|storm|snow|draft/.test(s)) return 'wind'
  return 'noise'
}

/** A seamless looping bed of `sec` seconds. Frequencies are chosen to complete whole cycles in `sec`. */
export function bed(id: string, bus: string, sec: number, stereo: boolean): Synth {
  const kind = bedKindFor(id, bus)
  if (kind === 'music') return music(id, sec, stereo)
  const n = Math.round(sec * SR)
  const fade = Math.round(Math.min(1.5, sec / 6) * SR)
  const warm = Math.round(0.25 * SR)
  const seed = hash32(id)
  const cyc = (f: number) => Math.max(1, Math.round(f * sec)) / sec // snap to a whole number of cycles per loop
  const chans = stereo ? 2 : 1
  const out: Float32Array[] = []
  for (let c = 0; c < chans; c++) {
    const total = n + fade + warm
    let x: Float32Array
    switch (kind) {
      case 'hum':
      case 'radiator': {
        const base = cyc(kind === 'hum' ? 100 : 55 + hashUnit(id) * 20)
        const nz = biquad(noise(total, seed + c * 7919, 'pink'), 'lowpass', kind === 'hum' ? 3000 : 400)
        x = new Float32Array(total)
        for (let i = 0; i < total; i++) {
          const tt = (i - warm) / SR
          x[i] = 0.5 * Math.sin(2 * Math.PI * base * tt) + 0.25 * Math.sin(2 * Math.PI * base * 2 * tt + 0.3)
            + 0.12 * Math.sin(2 * Math.PI * base * 3 * tt + 1.1) + (kind === 'hum' ? 0.08 * Math.sign(Math.sin(2 * Math.PI * base * tt)) : 0)
            + 0.06 * nz[i]!
        }
        if (kind === 'radiator') {
          // periodic knocks/ticks: interval divides the loop length
          const knocks = Math.max(2, Math.round(sec / 2.5))
          for (let k = 0; k < knocks; k++) {
            const at = warm + Math.round(((k + 0.3 + hashUnit(`${id}:k${k}`) * 0.4) * n) / knocks)
            for (let j = 0; j < 0.12 * SR && at + j < total; j++) x[at + j]! += 0.9 * Math.exp(-j / (0.012 * SR)) * Math.sin(2 * Math.PI * 900 * j / SR)
          }
        }
        break
      }
      case 'heartbeat': {
        x = new Float32Array(total)
        const period = sec / Math.max(1, Math.round(sec / 0.95))
        for (let i = 0; i < total; i++) {
          const tt = (i - warm) / SR
          const ph = ((tt % period) + period) % period
          const thump = (t0: number, a: number) => (ph >= t0 ? a * Math.exp(-(ph - t0) / 0.045) * Math.sin(2 * Math.PI * 48 * (ph - t0)) : 0)
          x[i] = thump(0, 1) + thump(0.28, 0.7)
        }
        break
      }
      case 'breath': {
        const nz = biquad(biquad(noise(total, seed + c * 31, 'white'), 'bandpass', 700 + hashUnit(id) * 500, 0.7), 'lowpass', 2500)
        const period = sec / Math.max(1, Math.round(sec / (3.6 + hashUnit(id + 'rate') * 1.2)))
        x = new Float32Array(total)
        for (let i = 0; i < total; i++) {
          const ph = ((((i - warm) / SR) % period) + period) % period / period
          const env = ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI) * 0.8 : ph < 0.85 ? Math.sin(((ph - 0.4) / 0.45) * Math.PI) : 0
          x[i] = nz[i]! * env * env
        }
        break
      }
      case 'wind': {
        const nz = biquad(noise(total, seed + c * 101, 'pink'), 'bandpass', 380, 0.6)
        const lfo = cyc(0.11)
        x = new Float32Array(total)
        for (let i = 0; i < total; i++) {
          const tt = (i - warm) / SR
          x[i] = nz[i]! * (0.55 + 0.45 * Math.sin(2 * Math.PI * lfo * tt + c) * Math.sin(2 * Math.PI * cyc(0.27) * tt))
        }
        break
      }
      case 'drip': {
        x = biquad(noise(total, seed + c, 'pink'), 'lowpass', 600)
        for (let i = 0; i < total; i++) x[i]! *= 0.15
        const drops = Math.max(2, Math.round(sec / 1.7))
        for (let k = 0; k < drops; k++) {
          const at = warm + Math.round(((k + hashUnit(`${id}:d${k}`) * 0.5) * n) / drops)
          const f0 = 1200 + hashUnit(`${id}:f${k}`) * 900
          for (let j = 0; j < 0.08 * SR && at + j < total; j++) x[at + j]! += Math.exp(-j / (0.01 * SR)) * Math.sin(2 * Math.PI * (f0 + 4000 * j / SR) * j / SR)
        }
        break
      }
      default: {
        const cutoff = 300 + hashUnit(id) * 1500
        x = biquad(biquad(noise(total, seed + c * 977, 'pink'), 'lowpass', cutoff), 'highpass', 40)
        const lfo = cyc(0.07 + hashUnit(id + 'l') * 0.1)
        for (let i = 0; i < total; i++) x[i]! *= 0.8 + 0.2 * Math.sin(2 * Math.PI * lfo * ((i - warm) / SR) + c * 0.7)
      }
    }
    out.push(seamless(x.subarray(warm), n, fade))
  }
  return { channels: normalize(out, kind === 'heartbeat' ? -3 : -9), sampleRate: SR }
}

/** Square-wave melody on a minor pentatonic; every note starts and ends at zero, so it loops cleanly. */
export function music(id: string, sec: number, stereo: boolean): Synth {
  const n = Math.round(sec * SR)
  const r = rng(hash32(id + ':melody'))
  const scale = [0, 3, 5, 7, 10, 12, 15]
  const root = 220 * Math.pow(2, Math.floor(r() * 5) / 12)
  const step = sec / Math.max(8, Math.round(sec / 0.375))
  const notes = Math.round(sec / step)
  const x = new Float32Array(n)
  let degree = 2
  for (let k = 0; k < notes; k++) {
    degree = Math.max(0, Math.min(scale.length - 1, degree + Math.floor(r() * 5) - 2))
    const rest = r() < 0.12
    const f = root * Math.pow(2, scale[degree]! / 12)
    const start = Math.round(k * step * SR)
    const len = Math.round(step * SR)
    if (rest) continue
    for (let j = 0; j < len && start + j < n; j++) {
      const tt = j / SR
      const env = Math.min(1, j / (0.01 * SR)) * Math.max(0, 1 - j / len) ** 1.5
      const sq = Math.sign(Math.sin(2 * Math.PI * f * tt)) * 0.6 + Math.sin(2 * Math.PI * f * 0.5 * tt) * 0.4
      x[start + j] = sq * env
    }
  }
  biquad(x, 'lowpass', 2400)
  const chans = stereo ? [x, Float32Array.from(x)] : [x]
  return { channels: normalize(chans, -6), sampleRate: SR }
}

export type ShotKind = 'thud' | 'creak' | 'click' | 'knock' | 'crackle' | 'blip' | 'whoosh' | 'tone'

export function shotKindFor(id: string, bus: string): ShotKind {
  const s = id.toLowerCase()
  if (bus === 'ui' || /^ui_|notify|message|phone|ring/.test(s)) return 'blip'
  if (/step|foot|thud|drop|fall|stomp|ball|bounce/.test(s)) return 'thud'
  if (/creak|hinge|squeak|ladder|bunk|bed/.test(s)) return 'creak'
  if (/knock|bang|slam|hit/.test(s)) return 'knock'
  if (/crackle|static|feedback|pa_|radio|tv/.test(s)) return 'crackle'
  if (/click|switch|lock|key|handle|latch|cap|flash/.test(s)) return 'click'
  if (/whoosh|swish|curtain|cloth|paper|page|rustle|wind/.test(s)) return 'whoosh'
  return 'tone'
}

/** One-shot: 0.2–1.2 s tone/noise burst; pitch and length hashed from the key (id + file). */
export function oneShot(id: string, key: string, bus: string): Synth {
  const kind = shotKindFor(id, bus)
  const u = hashUnit(key)
  const dur = kind === 'thud' || kind === 'click' ? 0.2 + u * 0.15 : kind === 'blip' ? 0.2 + u * 0.2 : 0.4 + u * 0.8
  const n = Math.round(dur * SR)
  const f = 180 + hashUnit(key + ':pitch') * 1400
  const nz = noise(n, hash32(key), 'white')
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const tt = i / SR
    const p = i / n
    switch (kind) {
      case 'thud': x[i] = Math.exp(-tt / 0.05) * (Math.sin(2 * Math.PI * (60 + f * 0.05) * tt) + 0.3 * nz[i]! * Math.exp(-tt / 0.01)); break
      case 'click': x[i] = Math.exp(-tt / 0.006) * (nz[i]! * 0.8 + Math.sin(2 * Math.PI * (f + 1500) * tt)) + (tt > 0.06 ? 0.5 * Math.exp(-(tt - 0.06) / 0.005) * nz[i]! : 0); break
      case 'blip': x[i] = Math.sin(2 * Math.PI * (f + 400) * tt) * Math.exp(-tt / 0.08) + (tt > 0.09 ? 0.6 * Math.sin(2 * Math.PI * (f + 400) * 1.5 * tt) * Math.exp(-(tt - 0.09) / 0.07) : 0); break
      case 'creak': {
        const fm = f * 0.3 + 120 * Math.sin(2 * Math.PI * 3 * tt) + 80 * p
        x[i] = Math.sin(2 * Math.PI * fm * tt) * Math.sin(Math.PI * p) * (0.6 + 0.4 * Math.sign(Math.sin(2 * Math.PI * 35 * tt)))
        break
      }
      case 'knock': {
        const period = dur / 3
        const ph = tt % period
        x[i] = Math.exp(-ph / 0.03) * (Math.sin(2 * Math.PI * (110 + f * 0.1) * ph) + 0.4 * nz[i]!)
        break
      }
      case 'crackle': x[i] = nz[i]! * (hashUnit(`${key}:${Math.floor(tt * 60)}`) > 0.6 ? 1 : 0.15) * Math.sin(Math.PI * p); break
      case 'whoosh': x[i] = nz[i]! * Math.sin(Math.PI * p) ** 2; break
      default: x[i] = (Math.sin(2 * Math.PI * f * tt) * 0.7 + nz[i]! * 0.3) * Math.exp(-tt / (dur * 0.35))
    }
  }
  if (kind === 'whoosh') biquad(x, 'bandpass', 600 + f, 0.8)
  if (kind === 'crackle') biquad(x, 'bandpass', 1800, 0.8)
  return { channels: normalize([edgeFades(x)], -3), sampleRate: SR }
}

const CJK = /[㐀-䶿一-鿿豈-﫿\u{20000}-\u{2ebef}]/gu

export function countCjk(text: string): number {
  return (String(text ?? '').match(CJK) ?? []).length
}

/** Voice line length: ~0.22 s per Chinese character, at least 1 s (or the line's own duration). */
export function voiceDuration(text: string, explicit?: number): number {
  if (typeof explicit === 'number' && explicit > 0) return explicit
  return Math.max(1, countCjk(text) * 0.22 + 0.25)
}

/** Soft pulsed tone (one pulse per character); whisper = breathy noise pulses. */
export function voice(id: string, speaker: string, text: string, fx?: string, explicitDur?: number): Synth {
  const dur = voiceDuration(text, explicitDur)
  const n = Math.round(dur * SR)
  const f = 200 + hashUnit('spk:' + speaker) * 140
  const chars = Math.max(1, countCjk(text))
  const syl = Math.min(0.22, (dur - 0.2) / chars)
  const nz = biquad(noise(n, hash32(id), 'white'), 'bandpass', 1500, 0.8)
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const tt = i / SR
    const k = Math.floor((tt - 0.1) / syl)
    const ph = ((tt - 0.1) % syl) / syl
    const on = tt >= 0.1 && k < chars
    const env = on ? Math.sin(Math.PI * ph) ** 1.5 : 0
    const pitch = f * (1 + 0.06 * Math.sin(k * 1.7)) * (1 + 0.01 * Math.sin(2 * Math.PI * 5 * tt))
    const tone = Math.sin(2 * Math.PI * pitch * tt) + 0.35 * Math.sin(4 * Math.PI * pitch * tt) + 0.15 * Math.sin(6 * Math.PI * pitch * tt)
    x[i] = env * (fx === 'whisper' ? nz[i]! * 1.5 : tone * 0.8 + nz[i]! * 0.15)
  }
  if (fx === 'pa' || fx === 'phone') { biquad(x, 'highpass', 300); biquad(x, 'lowpass', 3400) }
  if (fx === 'muffled') biquad(x, 'lowpass', 700)
  return { channels: normalize([edgeFades(x, 0.01, 0.05)], -3), sampleRate: SR }
}

/** Interleave channels to float32 little-endian PCM (for piping into ffmpeg). */
export function toF32le(s: Synth): Buffer {
  const ch = s.channels
  const n = ch[0]?.length ?? 0
  const out = Buffer.alloc(n * ch.length * 4)
  let o = 0
  for (let i = 0; i < n; i++) {
    for (const c of ch) { out.writeFloatLE(Math.max(-1, Math.min(1, c[i]!)), o); o += 4 }
  }
  return out
}
