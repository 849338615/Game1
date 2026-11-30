/**
 * WP-PRES audio additions (docs/ENGINE_ADDITIONS.md P7): reverb sends, voice occlusion / fx routing, moving
 * sources, fade-ins, the breath-synced loop, voice preload and the tense breath crossfade. Pure maths plus the
 * engine against a fake Web Audio context (tests/audio/fake-audio.ts).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Sound, VoiceLine } from '../../src/content/schema'
import { breathHabituation, breathParams, breathSyncOffset, glidePolar, soundSendLevel, tenseBreathMix } from '../../src/audio/math'
import { FX_OCCLUSION, voiceRouting } from '../../src/audio/voice'
import { TensionSystem } from '../../src/audio/tension'
import { Chain } from '../../src/audio/chain'
import { FakeAudioContext, FakeBuffer, FakeParam, flush, installFakeAudio, type FakeNode } from './fake-audio'

const line = (l: Partial<VoiceLine>): VoiceLine => ({ id: 'L', file: 'assets/audio/vo/l.m4a', speaker: '甲', text: '你好', ...l })

// ================================================================ pure maths

describe('reverb send level', () => {
  it('PA is dry; explicit > Sound.reverb > default', () => {
    expect(soundSendLevel({ pa: true, reverb: 1, positional: true, bus: 'sfx' })).toBe(0)
    expect(soundSendLevel({ reverb: 0, soundReverb: 0.8, positional: true, bus: 'sfx' })).toBe(0)
    expect(soundSendLevel({ soundReverb: 0, positional: true, bus: 'sfx' })).toBe(0)
    expect(soundSendLevel({ soundReverb: 0.3, positional: false, bus: 'amb' })).toBe(0.3)
    expect(soundSendLevel({ positional: true, bus: 'amb' })).toBe(1)
    expect(soundSendLevel({ positional: false, bus: 'sfx' })).toBe(0.5)
    expect(soundSendLevel({ positional: false, bus: 'amb' })).toBe(0)
    expect(soundSendLevel({ reverb: 7, positional: false, bus: 'amb' })).toBe(1)
  })
})

describe('voice routing', () => {
  it('occlusion per fx (muffled 0.8, glass 0.62, curtain 0.3), overridable', () => {
    expect(FX_OCCLUSION).toEqual({ muffled: 0.8, glass: 0.62, curtain: 0.3 })
    expect(voiceRouting(line({ fx: 'muffled' })).occlusion).toBe(0.8)
    expect(voiceRouting(line({ fx: 'glass', at: { az: 90 } })).occlusion).toBe(0.62)
    expect(voiceRouting(line({ fx: 'curtain', at: { az: 90 } })).occlusion).toBe(0.3)
    expect(voiceRouting(line({ fx: 'none', at: { az: 10 } })).occlusion).toBe(0)
    expect(voiceRouting(line({ fx: 'glass', occlusion: 0.4 })).occlusion).toBe(0.4)
    expect(voiceRouting(line({ fx: 'muffled', occlusion: 0 })).occlusion).toBe(0)
  })
  it('reverb defaults by fx and position; line.reverb overrides', () => {
    expect(voiceRouting(line({ at: { az: 100, dist: 0.4 } })).sendLevel).toBe(1)
    expect(voiceRouting(line({ at: { az: 100, dist: 0.4 }, reverb: 0.08 })).sendLevel).toBe(0.08)
    expect(voiceRouting(line({ at: 'inner' })).sendLevel).toBe(0)
    expect(voiceRouting(line({})).sendLevel).toBe(0.3)
    expect(voiceRouting(line({ fx: 'whisper' })).sendLevel).toBe(0.08)
    expect(voiceRouting(line({ fx: 'phone' })).sendLevel).toBe(0)
    expect(voiceRouting(line({ fx: 'glass', at: { az: 0 } })).sendLevel).toBe(0.6)
    expect(voiceRouting(line({ fx: 'glass' })).sendLevel).toBe(0.3)
    expect(voiceRouting(line({ at: 'pa', reverb: 1 })).sendLevel).toBe(0)
    expect(voiceRouting(line({ at: 'pa' })).pa).toBe(true)
  })
  it('glass adds its filter, speaker is a panned phone band at 0.7 m with send 0.15', () => {
    expect(voiceRouting(line({ fx: 'glass' })).filters).toBe('glass')
    expect(voiceRouting(line({ fx: 'curtain' })).filters).toBeNull()
    const sp = voiceRouting(line({ fx: 'speaker' }))
    expect(sp.filters).toBe('phone')
    expect(sp.polar).toEqual({ az: 0, el: 0, dist: 0.7 })
    expect(sp.sendLevel).toBe(0.15)
    expect(voiceRouting(line({ fx: 'speaker', at: { az: 40, dist: 2 } })).polar).toEqual({ az: 40, el: 0, dist: 2 })
  })
  it('a positioned line with to + move glides; unpositioned ones do not', () => {
    const r = voiceRouting(line({ at: { az: 270, el: 0, dist: 3 }, to: { az: 90 }, move: 6 }))
    expect(r.to).toEqual({ az: 90, el: 0, dist: 3 })
    expect(r.move).toBe(6)
    expect(voiceRouting(line({ to: { az: 90 }, move: 6 })).to).toBeNull()
  })
})

describe('glides, breath sync, tense mix', () => {
  it('glides azimuth on the shortest arc, elevation and distance linearly', () => {
    const a = { az: 300, el: 70, dist: 4 }
    const b = { az: 60, el: 50, dist: 8 }
    const m = glidePolar(a, b, 0.5)
    expect(m.az).toBeCloseTo(0, 9)
    expect(m.el).toBeCloseTo(60, 9)
    expect(m.dist).toBeCloseTo(6, 9)
    expect(glidePolar(a, b, 0)).toEqual({ az: -60, el: 70, dist: 4 })
    expect(glidePolar(a, b, 2).az).toBeCloseTo(60, 9)
  })
  it('breath-synced offset = ((now − t0) · rate) mod duration', () => {
    const c = { t0: 10, rate: 1.2, period: 4 }
    expect(breathSyncOffset(c, 10, 4)).toBe(0)
    expect(breathSyncOffset(c, 12, 4)).toBeCloseTo(2.4, 9)
    expect(breathSyncOffset(c, 15, 4)).toBeCloseTo(2, 9)
    expect(breathSyncOffset(c, 9, 4)).toBeCloseTo(2.8, 9)
    expect(breathSyncOffset(c, 12, 0)).toBe(0)
  })
  it('tense breath weight is smoothstep(0.65, 0.92, t): the panicked take only at peaks', () => {
    expect(tenseBreathMix(0.6)).toBe(0)
    expect(tenseBreathMix(0.785)).toBeCloseTo(0.5, 9)
    expect(tenseBreathMix(0.95)).toBe(1)
  })
  it('breathing fades from attention after 10 s and is back in full after a quiet spell', () => {
    expect(breathHabituation(0)).toBe(1)
    expect(breathHabituation(10)).toBe(1)
    expect(breathHabituation(20)).toBeCloseTo(0.7, 9)
    expect(breathHabituation(30)).toBeCloseTo(0.4, 9)
    expect(breathHabituation(120)).toBeCloseTo(0.4, 9)
  })
  it('the breath is never audibly pitch-shifted and stays under the scene', () => {
    for (let t = 0; t <= 1.0001; t += 0.1) {
      const b = breathParams(t)
      expect(b.rate).toBeGreaterThanOrEqual(0.97)
      expect(b.rate).toBeLessThanOrEqual(1.03 + 1e-9)
      expect(b.gain).toBeLessThanOrEqual(0.34 + 1e-9)
    }
  })
})

// ================================================================ chain (fake context)

describe('chain glide and delayed fade-in', () => {
  it('interpolates at ctx.currentTime and settles on the target', () => {
    const ctx = new FakeAudioContext()
    const strip = { input: ctx.createGain(), send: ctx.createGain() } as never
    const c = new Chain(ctx as unknown as BaseAudioContext, { strip, polar: { az: 300, el: 0, dist: 2 }, sendLevel: 1, hrtf: true, gain: 1 }, 0)
    c.glide({ az: 60, el: 0, dist: 4 }, 4, 1)
    expect(c.gliding).toBe(true)
    ctx.currentTime = 3
    expect(c.currentPolar()!.az).toBeCloseTo(0, 9)
    c.updateYaw(0, true)
    expect(c.polar!.dist).toBeCloseTo(3, 9)
    ctx.currentTime = 6
    c.updateYaw(0, true)
    expect(c.gliding).toBe(false)
    expect(c.polar!.az).toBeCloseTo(60, 9)
  })
  it('a fade-in starts at fadeAt', () => {
    const ctx = new FakeAudioContext()
    ctx.currentTime = 2
    const strip = { input: ctx.createGain(), send: ctx.createGain() } as never
    const c = new Chain(ctx as unknown as BaseAudioContext, { strip, sendLevel: 0, hrtf: false, gain: 0.8, fadeIn: 8, fadeAt: 3 }, 0)
    const ev = (c.input.gain as unknown as FakeParam).events
    expect(ev).toEqual([{ type: 'set', value: 0, time: 2 }, { type: 'set', value: 0, time: 3 }, { type: 'linear', value: 0.8, time: 11 }])
  })
})

// ================================================================ engine (fake context)

const SOUNDS: Sound[] = [
  { id: 's', files: ['assets/audio/s.m4a'], bus: 'sfx' },
  { id: 'dry', files: ['assets/audio/dry.m4a'], bus: 'sfx', reverb: 0 },
  { id: 'loop', files: ['assets/audio/loop.m4a'], bus: 'sfx', loop: true },
  { id: 'player_breath', files: ['assets/audio/breath.m4a'], bus: 'sfx', loop: true },
]
const VOICE: VoiceLine[] = [
  line({ id: 'L_GLASS', file: 'assets/audio/vo/glass.m4a', fx: 'glass', at: { az: 30, dist: 3 } }),
  line({ id: 'L_CURTAIN', file: 'assets/audio/vo/curtain.m4a', fx: 'curtain', at: { az: 200, dist: 1 } }),
  line({ id: 'L_MUFFLED', file: 'assets/audio/vo/muffled.m4a', fx: 'muffled', occlusion: 0.5 }),
  line({ id: 'L_SPEAKER', file: 'assets/audio/vo/speaker.m4a', fx: 'speaker' }),
  line({ id: 'L_DRY', file: 'assets/audio/vo/dry.m4a', at: { az: 100, dist: 0.4 }, reverb: 0 }),
  line({ id: 'L_MOVE', file: 'assets/audio/vo/move.m4a', at: { az: 270, dist: 2 }, to: { az: 30 }, move: 6 }),
]

type AnyEngine = Record<string, unknown> & {
  play: (id: string, o?: Record<string, unknown>) => { chain: Chain } | null
  preload: (ids: string[]) => Promise<void>
  loadContent: (s: Sound[], v: VoiceLine[]) => void
  setLocation: (...a: unknown[]) => void
  setViewSounds: (p: unknown[]) => void
  setTension: (t: number) => void
  debugInfo: () => { tension: { tense: number } | null }
  dispose: () => void
}

describe('engine with a fake audio context', () => {
  let fake: ReturnType<typeof installFakeAudio>
  let engine: AnyEngine
  let ctx: FakeAudioContext

  beforeEach(async () => {
    fake = installFakeAudio()
    FakeAudioContext.decodeSeconds = 2
    const { createBus } = await import('../../src/core/bus')
    const { createAudioEngine } = await import('../../src/audio')
    engine = createAudioEngine(createBus()) as unknown as AnyEngine
    await (engine as unknown as { init(): Promise<void> }).init()
    // drive the engine by hand: its 100 ms housekeeping tick would move the breath clock under the test's feet
    const timer = (engine as unknown as { tickTimer: ReturnType<typeof setInterval> | null }).tickTimer
    if (timer) clearInterval(timer)
    ctx = FakeAudioContext.last!
    engine.loadContent(SOUNDS, VOICE)
  })
  afterEach(() => {
    engine.dispose()
    fake.restore()
  })

  const sendOf = (c: Chain) => (c as unknown as { send: FakeNode | null }).send
  const sendGain = (c: Chain) => { const s = sendOf(c); return s ? (s.gain as FakeParam).value : 0 }

  it('reverb: 0 on the action or the Sound makes a dry source; otherwise the level or the default', () => {
    expect(sendOf(engine.play('s', { at: { az: 10 }, reverb: 0 })!.chain)).toBeNull()
    expect(sendGain(engine.play('s', { at: { az: 10 }, reverb: 0.25 })!.chain)).toBe(0.25)
    expect(sendGain(engine.play('s', { at: { az: 10 } })!.chain)).toBe(1)
    expect(sendOf(engine.play('dry', { at: { az: 10 } })!.chain)).toBeNull()
    expect(sendGain(engine.play('dry', { at: { az: 10 }, reverb: 0.4 })!.chain)).toBe(0.4)
    expect(sendOf(engine.play('s', { pa: true, reverb: 1 })!.chain)).toBeNull()
  })

  it('fadeIn ramps from silence from the (delayed) start', () => {
    ctx.currentTime = 5
    const pb = engine.play('s', { fadeIn: 2, delay: 0.5, gain: 0.5 })!
    const ev = (pb.chain.input.gain as unknown as FakeParam).events
    expect(ev[0]).toEqual({ type: 'set', value: 0, time: 5 })
    expect(ev[1]).toEqual({ type: 'set', value: 0, time: 5.5 })
    expect(ev[2]!.type).toBe('linear')
    expect(ev[2]!.time).toBeCloseTo(7.5, 9)
    expect(ev[2]!.value).toBeCloseTo(0.5, 9)
  })

  it('a moving sound glides from `at` to `to` over `move` seconds (midpoint)', () => {
    ctx.currentTime = 1
    const pb = engine.play('s', { at: { az: 300, el: 70, dist: 4 }, to: { az: 60, el: 70, dist: 4 }, move: 14 })!
    expect(pb.chain.gliding).toBe(true)
    ctx.currentTime = 8
    const mid = pb.chain.currentPolar()!
    expect(mid.az).toBeCloseTo(0, 6)
    expect(mid.el).toBeCloseTo(70, 6)
    // `to` without `at` is ignored (the sound is not positional)
    expect(engine.play('s', { to: { az: 60 }, move: 3 })!.chain.gliding).toBe(false)
  })

  it('voice lines get occlusion, send and filters from voiceRouting, and glide', async () => {
    const buf = new FakeBuffer(1, 800, 8000) as unknown as AudioBuffer
    const spawn = (id: string) => (engine as unknown as { spawnVoice(l: VoiceLine, b: AudioBuffer): { chain: Chain } }).spawnVoice(VOICE.find(v => v.id === id)!, buf)
    const glass = spawn('L_GLASS').chain
    expect(glass.occlusion).toBe(0.62)
    expect(sendGain(glass)).toBe(0.6)
    expect(ctx.nodes.some(n => n.kind === 'biquad' && n.type === 'highpass' && (n.frequency as FakeParam).value === 180)).toBe(true)
    expect(ctx.nodes.some(n => n.kind === 'biquad' && n.type === 'peaking' && (n.frequency as FakeParam).value === 2400 && (n.gain as FakeParam).value === 3)).toBe(true)
    expect(spawn('L_CURTAIN').chain.occlusion).toBe(0.3)
    expect(spawn('L_MUFFLED').chain.occlusion).toBe(0.5)
    const sp = spawn('L_SPEAKER').chain
    expect(sp.positional).toBe(true)
    expect(sp.polar).toEqual({ az: 0, el: 0, dist: 0.7 })
    expect(sendGain(sp)).toBe(0.15)
    expect(sendOf(spawn('L_DRY').chain)).toBeNull()
    const mv = spawn('L_MOVE').chain
    expect(mv.gliding).toBe(true)
    ctx.currentTime += 3.03
    expect(mv.currentPolar()!.az).toBeCloseTo(-30, 4)
  })

  it('preload accepts voice line ids and loads their files', async () => {
    await engine.preload(['L_GLASS', 's', 'L_SPEAKER'])
    expect(fake.urls.some(u => u.endsWith('assets/audio/vo/glass.m4a'))).toBe(true)
    expect(fake.urls.some(u => u.endsWith('assets/audio/vo/speaker.m4a'))).toBe(true)
    expect(fake.urls.some(u => u.endsWith('assets/audio/s.m4a'))).toBe(true)
  })

  it('a sync: breath layer starts in phase with the player breath clock and at its rate', async () => {
    const tension = (engine as unknown as { tension: TensionSystem }).tension
    tension.setTarget(0.9)
    tension.update(0.1)
    await flush()
    for (let i = 0; i < 30; i++) tension.update(0.1)
    await flush()
    const clock = tension.breathClock()
    expect(clock).not.toBeNull()
    expect(clock!.period).toBeCloseTo(2, 6)
    engine.setLocation({ id: 'loc', name: '测试', floor: 3, space: 'room', views: [{ id: 'v', still: 'x.webp' }] }, () => true, () => undefined)
    ctx.currentTime = 20
    const before = ctx.sources().length
    engine.setViewSounds([{ sound: 'loop', at: { az: 225, el: 25, dist: 3 }, sync: 'breath' }])
    await flush()
    const src = ctx.sources().slice(before).find(n => (n.buffer as FakeBuffer | null)?.duration === 2 && n.loop === true)!
    expect(src).toBeTruthy()
    const c = tension.breathClock()!
    const expected = breathSyncOffset(c, src.started!.when, 2)
    expect(src.started!.offset).toBeCloseTo(expected, 6)
    expect((src.playbackRate as FakeParam).value).toBeCloseTo(c.rate, 6)
  })
})

// ================================================================ tense breath crossfade

describe('tense breath crossfade', () => {
  const run = async (withTense: boolean) => {
    const ctx = new FakeAudioContext()
    const out = ctx.createGain()
    const buf = (s: number) => new FakeBuffer(1, s * 8000, 8000) as unknown as AudioBuffer
    const ids = new Set(['heartbeat', 'player_breath', ...(withTense ? ['player_breath_tense'] : [])])
    const t = new TensionSystem(ctx as unknown as AudioContext, out as unknown as AudioNode, {
      loadSound: id => (ids.has(id) ? Promise.resolve(buf(id === 'player_breath_tense' ? 3 : 2)) : null),
      releaseSounds: () => {},
      running: () => true,
    })
    t.setTarget(0.785)
    t.update(0.1)
    await flush()
    for (let i = 0; i < 120; i++) t.update(0.1)
    const gains = (t as unknown as { brNorm: FakeNode; brTense: FakeNode })
    return { t, norm: (gains.brNorm.gain as FakeParam).target, tense: (gains.brTense.gain as FakeParam).target, ctx }
  }
  it('crossfades by smoothstep(0.65, 0.92, t) when player_breath_tense exists', async () => {
    const r = await run(true)
    expect(r.t.debug().tenseMode).toBe('sample')
    expect(r.t.debug().tense).toBeCloseTo(0.5, 2)
    expect(r.norm).toBeCloseTo(0.5, 2)
    expect(r.tense).toBeCloseTo(0.5, 2)
    // both loops run, the tense one into its own crossfade gain
    expect(r.ctx.sources().filter(s => s.loop === true && s.started).length).toBeGreaterThanOrEqual(3)
  })
  it('leaves the normal breath alone without it', async () => {
    const r = await run(false)
    expect(r.t.debug().tense).toBe(0)
    expect(r.norm).toBe(1)
    expect(r.tense).toBe(0)
  })
})
