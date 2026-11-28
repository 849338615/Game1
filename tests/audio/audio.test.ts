import { describe, expect, it } from 'vitest'
import type { OneShotPool } from '../../src/content/schema'
import {
  ambienceThinning, breathParams, droneGain, estimateLineDuration, heartbeatParams, inverseDistanceGain, lerpAngle,
  occlusionParams, polarOf, polarToCartesian, randomInAzRange, relativeAzimuth, resolveOcclusion, tensionWindowGain,
  volumeCurve, wrapDeg, easeToward,
} from '../../src/audio/math'
import {
  FilePicker, PoolScheduler, firstGap, mulberry32, pickAvoiding, pickPlacement, pickPoolSound, poolGap, pushHistory,
} from '../../src/audio/scheduler'
import { SPACES, estimateRt60, generateImpulse, generatePaImpulse, irLength, splitBands, spaceParams } from '../../src/audio/impulse'
import { breathEnvelope, findLoopBounds, heartbeatSamples, silentWavDataUri, softClipCurve } from '../../src/audio/procedural'
import { ByteLru } from '../../src/audio/lru'

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps

describe('angles and positions', () => {
  it('wraps angles into (-180, 180]', () => {
    expect(wrapDeg(0)).toBe(0)
    expect(wrapDeg(180)).toBe(180)
    expect(wrapDeg(-180)).toBe(180)
    expect(wrapDeg(190)).toBe(-170)
    expect(wrapDeg(-190)).toBe(170)
    expect(wrapDeg(720 + 45)).toBe(45)
    expect(wrapDeg(NaN)).toBe(0)
  })

  it('interpolates along the shortest path', () => {
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(360, 9)
    expect(lerpAngle(10, 350, 0.5)).toBeCloseTo(0, 9)
    expect(lerpAngle(0, 90, 0.25)).toBeCloseTo(22.5, 9)
    expect(wrapDeg(lerpAngle(170, -170, 0.5))).toBeCloseTo(180, 9)
  })

  it('maps location azimuths to listener-relative cartesian positions', () => {
    // straight ahead is -Z
    let v = polarToCartesian(0, 0, 2, 0)
    expect(close(v.x, 0) && close(v.y, 0) && close(v.z, -2)).toBe(true)
    // az 90 is to the right (+X)
    v = polarToCartesian(90, 0, 1, 0)
    expect(v.x).toBeCloseTo(1, 9)
    expect(v.z).toBeCloseTo(0, 9)
    // facing east (yaw 90), a source at az 90 is straight ahead
    v = polarToCartesian(90, 0, 3, 90)
    expect(v.x).toBeCloseTo(0, 9)
    expect(v.z).toBeCloseTo(-3, 9)
    // facing east, a source at az 0 (north) is on the left
    v = polarToCartesian(0, 0, 1, 90)
    expect(v.x).toBeCloseTo(-1, 9)
    // elevation
    v = polarToCartesian(0, 90, 2, 0)
    expect(v.y).toBeCloseTo(2, 9)
    expect(Math.hypot(v.x, v.z)).toBeCloseTo(0, 9)
    // distance is preserved
    v = polarToCartesian(37, 25, 4.2, 211)
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(4.2, 9)
  })

  it('computes relative azimuth and placement defaults', () => {
    expect(relativeAzimuth(0, 90)).toBe(-90)
    expect(relativeAzimuth(270, 0)).toBe(-90)
    expect(relativeAzimuth(180, 180)).toBe(0)
    expect(polarOf({ az: 10 })).toEqual({ az: 10, el: 0, dist: 2 })
    expect(polarOf({ az: 10, el: 120, dist: 0 })).toEqual({ az: 10, el: 90, dist: 0.1 })
    expect(polarOf(undefined, 4)).toEqual({ az: 0, el: 0, dist: 4 })
  })

  it('matches the inverse distance model', () => {
    expect(inverseDistanceGain(1, 1, 0.9)).toBe(1)
    expect(inverseDistanceGain(0.3, 1, 0.9)).toBe(1)
    expect(inverseDistanceGain(2, 1, 1)).toBeCloseTo(0.5, 9)
    expect(inverseDistanceGain(5, 1, 0.9)).toBeCloseTo(1 / (1 + 0.9 * 4), 9)
  })

  it('draws azimuths inside wrapping ranges', () => {
    const rnd = mulberry32(3)
    for (let i = 0; i < 500; i++) {
      const a = randomInAzRange([300, 60], rnd)
      expect(a >= -60 - 1e-9 && a <= 60 + 1e-9).toBe(true)
      const b = randomInAzRange([-120, 120], rnd)
      expect(b >= -120 && b <= 120).toBe(true)
      const c = randomInAzRange([150, 210], rnd)
      expect(Math.abs(wrapDeg(c - 180)) <= 30 + 1e-9).toBe(true)
    }
  })
})

describe('occlusion', () => {
  it('maps 0 to open and 1 to a wall, interpolating', () => {
    const open = occlusionParams(0)
    expect(open.cutoff).toBeCloseTo(20000, 6)
    expect(open.gainDb).toBeCloseTo(0, 9)
    const wall = occlusionParams(1)
    expect(wall.cutoff).toBeCloseTo(350, 6)
    expect(wall.gainDb).toBeCloseTo(-16, 9)
    const half = occlusionParams(0.5)
    expect(half.cutoff).toBeGreaterThan(350)
    expect(half.cutoff).toBeLessThan(20000)
    expect(half.cutoff).toBeCloseTo(Math.sqrt(20000 * 350), 6) // log interpolation
    expect(half.gainDb).toBeCloseTo(-8, 9)
    expect(occlusionParams(5).cutoff).toBeCloseTo(350, 6)
    expect(occlusionParams(-1).cutoff).toBeCloseTo(20000, 6)
  })

  it('resolves numeric and flag-linked occlusion', () => {
    const flags: Record<string, boolean | number> = { door_open: true, zero: 0 }
    const get = (f: string) => flags[f]
    expect(resolveOcclusion(undefined, get)).toBe(0)
    expect(resolveOcclusion(0.4, get)).toBe(0.4)
    expect(resolveOcclusion(3, get)).toBe(1)
    expect(resolveOcclusion({ flag: 'door_open', closed: 0.7, open: 0.1 }, get)).toBe(0.1)
    expect(resolveOcclusion({ flag: 'missing', closed: 0.7, open: 0.1 }, get)).toBe(0.7)
    expect(resolveOcclusion({ flag: 'zero', closed: 0.7, open: 0 }, get)).toBe(0.7)
    expect(resolveOcclusion({ flag: 'x', closed: 0.5, open: 0 }, () => { throw new Error('boom') })).toBe(0.5)
  })
})

describe('tension curves', () => {
  it('fades layers outside their tension window', () => {
    expect(tensionWindowGain(0.5)).toBe(1)
    expect(tensionWindowGain(0.5, [0, 0.7])).toBe(1)
    expect(tensionWindowGain(0.7, [0, 0.7])).toBe(1)
    expect(tensionWindowGain(0.775, [0, 0.7])).toBeCloseTo(0.5, 9)
    expect(tensionWindowGain(0.9, [0, 0.7])).toBe(0)
    expect(tensionWindowGain(0.3, [0.4, 1])).toBeCloseTo(1 - 0.1 / 0.15, 9)
    expect(tensionWindowGain(0.1, [0.4, 1])).toBe(0)
    expect(tensionWindowGain(0.5, [0.7, 0.2])).toBe(1) // reversed range tolerated
  })

  it('raises heartbeat, breathing and drone with tension', () => {
    expect(heartbeatParams(0).gain).toBe(0)
    expect(breathParams(0).gain).toBe(0)
    expect(droneGain(0)).toBe(0)
    let prev = { hb: -1, br: -1, dr: -1, bpm: 0, per: 99 }
    for (let t = 0.3; t <= 1.0001; t += 0.1) {
      const hb = heartbeatParams(t)
      const br = breathParams(t)
      const dr = droneGain(t)
      expect(hb.gain).toBeGreaterThan(prev.hb)
      expect(br.gain).toBeGreaterThanOrEqual(prev.br)
      expect(dr).toBeGreaterThan(prev.dr)
      expect(hb.bpm).toBeGreaterThan(prev.bpm)
      expect(br.period).toBeLessThan(prev.per)
      prev = { hb: hb.gain, br: br.gain, dr, bpm: hb.bpm, per: br.period }
    }
    expect(heartbeatParams(1).bpm).toBeCloseTo(108, 6)
    expect(ambienceThinning(0)).toBe(1)
    expect(ambienceThinning(1)).toBeCloseTo(0.6, 9)
  })

  it('eases toward a target', () => {
    let v = 0
    for (let i = 0; i < 20; i++) v = easeToward(v, 1, 0.1, 0.65)
    expect(v).toBeGreaterThan(0.94) // ~2 s to 95 %
    expect(v).toBeLessThan(1)
    expect(easeToward(0.3, 1, 0, 0.65)).toBe(0.3)
  })

  it('tapers volume and estimates subtitle-only durations', () => {
    expect(volumeCurve(1)).toBe(1)
    expect(volumeCurve(0.5)).toBeCloseTo(0.25, 9)
    expect(volumeCurve(2)).toBe(1)
    expect(estimateLineDuration('三零二，点名。')).toBeGreaterThan(1.5)
    expect(estimateLineDuration('长'.repeat(500))).toBe(20)
  })
})

describe('one-shot scheduling', () => {
  const pool: OneShotPool = { id: 'p', sounds: ['a', 'b', 'c', 'd'], minGap: 5, maxGap: 9, az: [-90, 90], el: [10, 30], dist: [1, 3], noRepeat: 2 }

  it('draws gaps inside [minGap, maxGap] and shorter first gaps', () => {
    const rnd = mulberry32(11)
    for (let i = 0; i < 1000; i++) {
      const g = poolGap(pool, rnd)
      expect(g).toBeGreaterThanOrEqual(5)
      expect(g).toBeLessThanOrEqual(9)
      const f = firstGap(pool, rnd)
      expect(f).toBeGreaterThanOrEqual(0.5)
      expect(f).toBeLessThanOrEqual(9 * 0.7)
    }
    expect(poolGap({ minGap: -3, maxGap: -1 }, () => 0.5)).toBeCloseTo(0.25, 9)
    expect(poolGap({ minGap: 6, maxGap: 2 }, () => 0.9)).toBe(6)
  })

  it('never repeats any of the last N picks', () => {
    const rnd = mulberry32(5)
    const hist: string[] = []
    const seq: string[] = []
    for (let i = 0; i < 400; i++) {
      const s = pickPoolSound(pool, hist, rnd)
      expect(hist.slice(-2)).not.toContain(s)
      pushHistory(hist, s, 2)
      seq.push(s)
    }
    for (const s of pool.sounds) expect(seq).toContain(s)
  })

  it('caps noRepeat so a pick is always possible', () => {
    const p = { sounds: ['x', 'y'], noRepeat: 5 }
    const rnd = mulberry32(9)
    let last = ''
    const hist: string[] = []
    for (let i = 0; i < 50; i++) {
      const s = pickPoolSound(p, hist, rnd)
      expect(s).not.toBe(last)
      last = s
      pushHistory(hist, s, 5)
    }
    expect(pickPoolSound({ sounds: ['only'], noRepeat: 3 }, ['only'], rnd)).toBe('only')
  })

  it('picks files without immediate repeats', () => {
    const fp = new FilePicker(mulberry32(1))
    let prev = -1
    const seen = new Set<number>()
    for (let i = 0; i < 300; i++) {
      const k = fp.pick('creak', 3)
      expect(k).not.toBe(prev)
      seen.add(k)
      prev = k
    }
    expect(seen.size).toBe(3)
    expect(fp.pick('single', 1)).toBe(0)
    expect(pickAvoiding(3, [0, 1, 2], () => 0.99)).toBe(2) // all excluded: falls back to any
  })

  it('places sounds inside the pool ranges', () => {
    const rnd = mulberry32(2)
    for (let i = 0; i < 300; i++) {
      const p = pickPlacement(pool, rnd)
      expect(p.az).toBeGreaterThanOrEqual(-90)
      expect(p.az).toBeLessThanOrEqual(90)
      expect(p.el).toBeGreaterThanOrEqual(10)
      expect(p.el).toBeLessThanOrEqual(30)
      expect(p.dist).toBeGreaterThanOrEqual(1)
      expect(p.dist).toBeLessThanOrEqual(3)
    }
  })

  it('fires on the audio clock with the configured gaps and re-checks `when` at fire time', () => {
    const sched = new PoolScheduler(mulberry32(4))
    sched.setPools([pool], 100)
    const first = sched.nextTime('p')!
    expect(first).toBeGreaterThan(100)
    // nothing before it is due
    expect(sched.due(first - 1, 0.3, () => true)).toHaveLength(0)
    let t = first - 0.2
    const times: number[] = []
    const picks: string[] = []
    let active = true
    let skipped = 0
    let inactiveStart = 0
    let inactiveEnd = 0
    for (let step = 0; step < 4000; step++) {
      const fires = sched.due(t, 0.3, () => active)
      for (const f of fires) { times.push(f.time); picks.push(f.sound) }
      t += 0.1
      if (step === 2000) { active = false; inactiveStart = t }
      if (step === 2500) { skipped = times.length; active = true; inactiveEnd = t }
    }
    expect(times.length).toBeGreaterThan(20)
    // gaps between consecutive fires (while active throughout) are in [5, 9]
    for (let i = 1; i < skipped; i++) {
      const gap = times[i]! - times[i - 1]!
      expect(gap).toBeGreaterThanOrEqual(5 - 1e-9)
      expect(gap).toBeLessThanOrEqual(9 + 1e-9)
    }
    // the inactive stretch produced no fires (allowing for the 0.3 s lookahead at its edges)
    expect(times.filter(x => x > inactiveStart + 0.5 && x < inactiveEnd)).toHaveLength(0)
    expect(times.filter(x => x > inactiveEnd).length).toBeGreaterThan(0)
    // fires happen slightly ahead of time (lookahead), never in the past
    for (let i = 2; i < picks.length; i++) expect([picks[i - 1], picks[i - 2]]).not.toContain(picks[i])
  })

  it('does not burst after a clock jump and can postpone', () => {
    const sched = new PoolScheduler(mulberry32(8))
    sched.setPools([pool], 0)
    const fires = sched.due(10000, 0.3, () => true)
    expect(fires).toHaveLength(1)
    expect(fires[0]!.time).toBeCloseTo(10000.02, 6)
    expect(sched.due(10000.1, 0.3, () => true)).toHaveLength(0)
    const n = sched.nextTime('p')!
    sched.postpone('p', n + 50)
    expect(sched.nextTime('p')).toBe(n + 50)
    expect(sched.due(n + 1, 0.3, () => true)).toHaveLength(0)
  })

  it('ignores malformed pools', () => {
    const sched = new PoolScheduler()
    sched.setPools([{ ...pool, id: 'empty', sounds: [] }, pool], 0)
    expect(sched.size).toBe(1)
  })
})

describe('procedural impulse responses', () => {
  const SR = 16000

  it('has a parameter row for every space (dry = none)', () => {
    for (const id of Object.keys(SPACES)) {
      const p = spaceParams(id)
      if (id === 'dry') expect(p).toBeNull()
      else expect(p && p.rt60 > 0 && p.wet > 0).toBe(true)
    }
    expect(spaceParams('nope')).toBeNull()
    expect(SPACES.stairwell!.rt60).toBeGreaterThan(SPACES.washroom!.rt60)
    expect(SPACES.washroom!.rt60).toBeGreaterThan(SPACES.corridor!.rt60)
    expect(SPACES.corridor!.flutter).toBeDefined()
    expect(SPACES.rooftop!.slapback).toBeDefined()
  })

  it('generates stereo IRs of the expected length, finite and normalised', () => {
    for (const [id, p] of Object.entries(SPACES)) {
      if (!p) continue
      const ir = generateImpulse(p, SR, id)
      expect(ir).toHaveLength(2)
      expect(ir[0]!.length).toBe(irLength(p, SR))
      expect(ir[1]!.length).toBe(ir[0]!.length)
      const longest = p.rt60 * Math.max(1, p.lowMul, p.highMul)
      expect(ir[0]!.length / SR).toBeGreaterThanOrEqual(Math.min(4.5, p.preDelay + longest))
      expect(ir[0]!.length / SR).toBeLessThanOrEqual(4.6)
      let peak = 0
      for (const ch of ir) for (const v of ch) { expect(Number.isFinite(v)).toBe(true); peak = Math.max(peak, Math.abs(v)) }
      expect(peak).toBeCloseTo(0.95, 3)
      // silent pre-delay
      const pre = Math.floor(p.preDelay * SR) - 2
      for (let i = 0; i < pre; i++) expect(Math.abs(ir[0]![i]!)).toBeLessThan(1e-6)
    }
  })

  it('is deterministic per seed and decorrelated between channels', () => {
    const p = SPACES.corridor!
    const a = generateImpulse(p, SR, 'corridor')
    const b = generateImpulse(p, SR, 'corridor')
    expect(a[0]!.slice(0, 2000)).toEqual(b[0]!.slice(0, 2000))
    let dot = 0, ea = 0, eb = 0
    for (let i = 0; i < a[0]!.length; i++) { dot += a[0]![i]! * a[1]![i]!; ea += a[0]![i]! ** 2; eb += a[1]![i]! ** 2 }
    expect(Math.abs(dot / Math.sqrt(ea * eb))).toBeLessThan(0.5)
  })

  it('decays with the tabled mid-band RT60 and darker spaces lose highs faster', () => {
    for (const id of ['room', 'corridor', 'washroom', 'stairwell', 'basement'] as const) {
      const p = SPACES[id]!
      const ir = generateImpulse(p, SR, id)
      const { mid, high, low } = splitBands(ir[0]!, SR)
      const rtMid = estimateRt60(mid, SR)
      expect(rtMid).toBeGreaterThan(p.rt60 * 0.7)
      expect(rtMid).toBeLessThan(p.rt60 * 1.35)
      const rtHigh = estimateRt60(high, SR)
      const rtLow = estimateRt60(low, SR)
      expect(rtHigh).toBeLessThan(rtLow)
    }
  })

  it('energy in the last tenth is far below the first tenth', () => {
    const ir = generateImpulse(SPACES.room!, SR, 'room')[0]!
    const n = ir.length
    const e = (a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += ir[i]! ** 2; return s }
    expect(e(Math.floor(n * 0.9), n) / e(0, Math.floor(n * 0.1))).toBeLessThan(1e-3)
  })

  it('splits bands that sum back to the input', () => {
    const x = new Float32Array(512).map((_, i) => Math.sin(i * 0.3) + (i % 7) / 7)
    const { low, mid, high } = splitBands(x, SR)
    for (let i = 0; i < x.length; i++) expect(low[i]! + mid[i]! + high[i]!).toBeCloseTo(x[i]!, 5)
  })

  it('makes a short metallic PA IR', () => {
    const ir = generatePaImpulse(48000)
    expect(ir).toHaveLength(2)
    expect(ir[0]!.length).toBe(Math.round(0.32 * 48000))
    expect(estimateRt60(ir[0]!, 48000)).toBeLessThan(0.5)
  })

  it('estimateRt60 recovers a synthetic exponential decay', () => {
    const sr = 8000
    const rt = 1.2
    const rnd = mulberry32(1)
    const h = new Float32Array(sr * 2).map((_, i) => (rnd() * 2 - 1) * Math.exp(-Math.log(1000) * (i / sr) / rt))
    expect(estimateRt60(h, sr)).toBeCloseTo(rt, 1)
    expect(Number.isNaN(estimateRt60(new Float32Array(10), sr))).toBe(true)
  })
})

describe('procedural samples', () => {
  it('heartbeat has two thumps and is bounded', () => {
    const sr = 8000
    const s = heartbeatSamples(sr)
    expect(s.length).toBe(Math.round(0.62 * sr))
    const rms = (a: number, b: number) => { let e = 0; for (let i = Math.round(a * sr); i < Math.round(b * sr); i++) e += s[i]! ** 2; return Math.sqrt(e / ((b - a) * sr)) }
    expect(rms(0, 0.12)).toBeGreaterThan(0.1)
    expect(rms(0.26, 0.36)).toBeGreaterThan(0.05)
    expect(rms(0.5, 0.62)).toBeLessThan(0.02)
    for (const v of s) expect(Math.abs(v)).toBeLessThan(1.2)
  })

  it('soft clip curve is odd, monotonic and bounded', () => {
    const c = softClipCurve(3, 257)
    expect(c[0]).toBeCloseTo(-1, 6)
    expect(c[256]).toBeCloseTo(1, 6)
    expect(c[128]).toBeCloseTo(0, 6)
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThan(c[i - 1]!)
  })

  it('breath envelope starts and ends silent', () => {
    const e = breathEnvelope(32, 0.35)
    expect(e[0]).toBe(0)
    expect(e[31]).toBe(0)
    expect(Math.max(...e)).toBeGreaterThan(0.95)
  })

  it('silent WAV is a valid data URI', () => {
    const uri = silentWavDataUri(100, 8000)
    expect(uri.startsWith('data:audio/wav;base64,')).toBe(true)
    const bytes = Buffer.from(uri.split(',')[1]!, 'base64')
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF')
    expect(bytes.subarray(8, 12).toString('latin1')).toBe('WAVE')
    expect(bytes.length).toBe(144)
  })

  it('finds loop bounds that skip encoder padding', () => {
    const ch = new Float32Array(10000)
    for (let i = 1024; i < 9000; i++) ch[i] = Math.sin(i * 0.01) * 0.3 + 0.01
    expect(findLoopBounds([ch])).toEqual({ start: 1024, end: 9000 })
    // nothing to trim
    const full = new Float32Array(500).fill(0.2)
    expect(findLoopBounds([full])).toEqual({ start: 0, end: 500 })
    // all silent: keep everything
    expect(findLoopBounds([new Float32Array(300)])).toEqual({ start: 0, end: 300 })
    // trims at most maxTrim
    const late = new Float32Array(20000)
    late.fill(0.1, 8000)
    expect(findLoopBounds([late], 4096).start).toBe(4096)
  })
})

describe('byte LRU', () => {
  it('evicts least recently used unpinned entries over budget', () => {
    const evicted: string[] = []
    const lru = new ByteLru<number>(100, k => evicted.push(k))
    lru.set('a', 1, 40)
    lru.set('b', 2, 40)
    lru.get('a')
    lru.set('c', 3, 40) // over: evict b (LRU)
    expect(evicted).toEqual(['b'])
    expect(lru.bytes).toBe(80)
    lru.pin('a')
    lru.pin('c')
    lru.set('d', 4, 40) // all others pinned: stays over budget
    expect(lru.has('a') && lru.has('c')).toBe(true)
    expect(evicted).toEqual(['b', 'd'])
    expect(lru.delete('a')).toBe(false)
    lru.unpin('a')
    expect(lru.pins('a')).toBe(0)
    expect(lru.delete('a')).toBe(true)
    expect(lru.bytes).toBe(40)
  })
})

describe('engine without Web Audio (Node)', () => {
  it('degrades to silence: nothing throws, say() still drives subtitles and resolves', async () => {
    const { createBus } = await import('../../src/core/bus')
    const { createAudioEngine } = await import('../../src/audio')
    const { resetWarnings } = await import('../../src/audio/log')
    resetWarnings()
    const bus = createBus()
    const logs: string[] = []
    bus.on('dev:log', ({ msg }) => logs.push(msg))
    const audio = createAudioEngine(bus)
    await audio.init()
    await audio.unlock()
    expect(audio.unlocked).toBe(false)
    audio.loadContent(
      [{ id: 's', files: ['assets/audio/x.m4a'], bus: 'sfx' }],
      [{ id: 'L', file: 'assets/audio/vo/l.m4a', speaker: '甲', text: '你好', subs: [{ t: 0, text: '你' }, { t: 0.2, text: '好' }], duration: 0.4 }],
    )
    audio.setLocation({ id: 'loc', name: '测试', floor: 1, space: 'room', views: [{ id: 'v', still: 'x.webp' }], ambience: [{ sound: 's' }] }, () => true, () => undefined)
    audio.setViewSounds([{ sound: 's', at: { az: 10 } }])
    audio.setYaw(90, 450)
    audio.refresh()
    expect(audio.play('s')).toBeNull()
    audio.stop('s')
    audio.footsteps('tile', 3, 1)
    audio.setTension(0.5)
    audio.setVolumes({ master: 1, amb: 1, sfx: 1, voice: 1, music: 1 })
    await audio.preload(['s', 'L', 'nope'])
    expect(audio.debugSources()).toEqual([])
    expect(audio.space).toBeNull()
    const subs: (string | null)[] = []
    const t0 = Date.now()
    await audio.say('L', t => subs.push(t))
    expect(subs).toEqual(['你', '好', null])
    expect(Date.now() - t0).toBeGreaterThanOrEqual(380)
    await audio.say('missing-line', t => subs.push(t))
    const s0 = Date.now()
    await audio.silence(0.15)
    expect(Date.now() - s0).toBeGreaterThanOrEqual(140)
    audio.stopAll()
    expect(audio.debugInfo().state).toBe('unavailable')
    expect(logs.some(m => m.includes('Web Audio is unavailable'))).toBe(true)
    audio.dispose()
  })
})
