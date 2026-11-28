/** Placeholder audio: synthesized in JS (scripts/lib/synth.ts), encoded by ffmpeg (AAC .m4a, 48 kHz). */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ContentBundle, Sound } from '../../src/content/schema'
import { audioEncodeArgs } from './ffmpeg'
import { extOf } from './paths'
import { runOk } from './proc'
import type { AssetRef } from './refs'
import { SR, bed, bedKindFor, oneShot, toF32le, voice, voiceDuration, type Synth } from './synth'
import { allActions } from './walk'

const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])

/** Sound ids that are ever placed at a position (placements with `at`, one-shot pools, cues, actions). */
export function positionalSoundIds(bundle: ContentBundle): Set<string> {
  const s = new Set<string>()
  const place = (p: { sound: string; at?: unknown } | undefined) => { if (p?.at) s.add(p.sound) }
  for (const loc of arr(bundle.locations)) {
    arr(loc.ambience).forEach(place)
    for (const pool of arr(loc.oneShots)) arr(pool.sounds).forEach(id => s.add(id))
    for (const v of arr(loc.views)) {
      arr(v.sounds).forEach(place)
      for (const vr of arr(v.variants)) arr(vr.addSounds).forEach(place)
    }
  }
  for (const c of arr(bundle.clips)) for (const cue of arr(c.cues)) if (cue.at) s.add(cue.sound)
  for (const { action } of allActions(bundle)) if (action.do === 'sound' && action.at) s.add(action.sound)
  return s
}

/** Mono when the sound is positional (explicitly, by bus default, or because content places it). */
export function isMono(sound: Sound, positional: Set<string>): boolean {
  if (sound.positional === true) return true
  if (sound.positional === false) return false
  if (sound.bus === 'sfx' || sound.bus === 'voice' || sound.bus === 'ui') return true
  return positional.has(sound.id)
}

export interface AudioPlan { kind: string; seconds: number; channels: number; synth: () => Synth }

/** Decide what to synthesize for an audio reference (also used for the placeholder signature). */
export function audioPlanFor(ref: AssetRef, positional: Set<string>): AudioPlan | null {
  if (ref.role === 'voice' && ref.voice) {
    const v = ref.voice
    const fx = v.fx ?? (v.at === 'pa' ? 'pa' : undefined)
    return { kind: `voice:${fx ?? 'none'}`, seconds: voiceDuration(v.text, v.duration), channels: 1, synth: () => voice(v.id, v.speaker, v.text, fx, v.duration) }
  }
  if (ref.role === 'sound' && ref.sound) {
    const s = ref.sound
    const mono = isMono(s, positional)
    const key = `${s.id}:${ref.soundFileIndex ?? 0}`
    if (s.loop || s.bus === 'music') {
      const kind = bedKindFor(s.id, s.bus)
      const seconds = kind === 'music' ? 30 : 20
      return { kind: `bed:${kind}`, seconds, channels: mono ? 1 : 2, synth: () => bed(key, s.bus, seconds, !mono) }
    }
    return { kind: 'oneshot', seconds: 0, channels: 1, synth: () => oneShot(s.id, key + ':' + ref.path, s.bus) }
  }
  return null
}

export async function renderAudioPlaceholder(plan: AudioPlan, out: string): Promise<void> {
  const s = plan.synth()
  const ch = s.channels.length
  mkdirSync(dirname(out), { recursive: true })
  await runOk('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(s.sampleRate || SR), '-ac', String(ch), '-i', 'pipe:0',
    '-ar', '48000', ...audioEncodeArgs(extOf(out), ch), out,
  ], { input: toF32le(s), timeoutMs: 300000 })
}
