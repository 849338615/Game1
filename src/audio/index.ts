/**
 * Audio module entry.
 *
 *   const audio = createAudioEngine(bus)          // optional 2nd arg: AudioEngineOptions (irFiles, budgets)
 *   await audio.init()                            // graph built, context suspended
 *   button.onclick = () => audio.unlock()         // MUST be inside the gesture handler, synchronously
 *   audio.loadContent(bundle.sounds, bundle.voice)
 *   audio.setLocation(loc, evaluate, getFlag)     // per view enter; same location id = cheap refresh
 *   audio.setYaw(view.yaw)                        // instant; with durationMs during a turn
 *   audio.setViewSounds(placements)               // after setLocation
 *
 * Behaviour notes for callers:
 * - Call order on enterView: setLocation → setYaw → setViewSounds. Changing location crossfades the reverb
 *   space (~1 s) and the ambience (~1.2 s); positional loops started with play({loop:true}) end with it.
 * - Placements are location-relative ({az, el, dist}); sources are re-positioned for the current yaw, and
 *   setYaw(yaw, ms) animates them around the head during a turn.
 * - play() returns null for unknown ids, and for one-shots while the context can't run (before unlock);
 *   loops requested before unlock start silently and become audible on unlock. `delay` is in seconds on the
 *   audio clock (use it for clip cues).
 * - stop(id) also silences ambience/view layers using that sound until the location or view layer is rebuilt.
 * - say() always resolves (missing audio: subtitles on a timer from `duration` or the text length) and
 *   always ends with onSub(null). Lines with at:'pa' / fx:'pa' go through the PA chain from every speaker.
 * - silence(d) resolves after d seconds, when everything starts to recover (~2 s).
 * - stopAll(fade) stops everything except the ui bus and the tension layer (drive that with setTension(0)).
 *   The location stays known but silent until the next setLocation / setViewSounds (navigation).
 * - The engine also listens on the bus: `ui:settings` (volumes), `state:tension`, and `state:flag` /
 *   `state:chapter` / `state:minute` (coalesced refresh). First-time warnings are mirrored to `dev:log`.
 * - Content sounds with special meaning: `heartbeat` and `player_breath` (tension layer; synthesised when
 *   absent), `step_<surface>` (footsteps) and `ir_<space>` (a real impulse response replacing the procedural
 *   one for that space; same as the `irFiles` option).
 *
 * Engine additions (docs/ENGINE_ADDITIONS.md P7):
 * - Reverb send: play(..., { reverb }) > Sound.reverb > the default (positional 1, sfx / voice beds 0.5, other
 *   beds 0); PA routing is always dry. Voice lines: VoiceLine.reverb > the fx default (src/audio/voice.ts).
 * - Voice fx 'glass' (occlusion 0.62, 180 Hz high-pass, +3 dB at 2.4 kHz), 'curtain' (occlusion 0.3), 'speaker'
 *   (phone band panned at `at`, default az 0 / 0.7 m, send 0.15); VoiceLine.occlusion overrides the fx default.
 * - Moving sources: play(..., { at, to, move }) and VoiceLine at / to / move glide (azimuth on the shortest arc);
 *   play(..., { fadeIn }) fades in from the (delayed) start.
 * - SoundPlacement.sync 'breath': the loop starts in phase with the sampled `player_breath` loop and follows its
 *   rate (no sync while the breath is synthesised). It ducks with its bus during silence().
 * - preload() takes voice line ids too. `player_breath_tense`, when defined, crossfades in against
 *   `player_breath` by smoothstep(0.5, 0.8, tension).
 */
import type { EventBus } from '../core/contracts'
import { Engine, type AudioEngineDebug, type AudioEngineOptions } from './engine'

export type { AudioEngineDebug, AudioEngineOptions, AudioDebugInfo } from './engine'

export function createAudioEngine(bus: EventBus, opts?: AudioEngineOptions): AudioEngineDebug {
  return new Engine(bus, opts)
}
