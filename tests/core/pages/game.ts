/**
 * Browser harness for the core: the real bootstrap, Game and Renderer with stub audio and UI.
 *   ?continue    → the stub title answers "continue"
 *   ?realaudio   → use the real AudioEngine (src/audio) instead of the stub
 */
import { startApp } from '../../../src/core/bootstrap'
import type { Game } from '../../../src/core/game'
import type { AudioEngine } from '../../../src/core/contracts'
import { createRenderer } from '../../../src/render'
import { StubAudio, StubUI } from '../stubs'

declare global {
  interface Window { __test?: { game: Game | null; ui: StubUI; audio: StubAudio; ready: boolean; gestures: string[] } }
}

const params = new URLSearchParams(location.search)
let realAudio: ((bus: Parameters<typeof createRenderer>[0]) => AudioEngine) | null = null
const ui = new StubUI()
if (params.has('continue')) ui.titleAnswer = 'continue'
const audio = new StubAudio()
let engine: AudioEngine = audio
if (params.has('realaudio')) {
  const mods = import.meta.glob<{ createAudioEngine: (bus: Parameters<typeof createRenderer>[0]) => AudioEngine }>('../../../src/audio/index.ts')
  const load = mods['../../../src/audio/index.ts']
  if (load) {
    realAudio = (await load()).createAudioEngine
  }
}
const gestures: string[] = []
window.__test = { game: null, ui, audio, ready: false, gestures }

const game = await startApp({
  createRenderer: (bus, o) => createRenderer(bus, o),
  createAudioEngine: bus => {
    if (realAudio) {
      engine = realAudio(bus)
      // mirror unlock / location into the stub record the e2e reads
      const unlock = engine.unlock.bind(engine)
      engine.unlock = () => { audio.unlocked = true; return unlock() }
      const setLocation = engine.setLocation.bind(engine)
      engine.setLocation = (loc, e, g) => { audio.location = loc.id; setLocation(loc, e, g) }
    }
    return engine
  },
  createUI: () => ui,
  platform: {
    requestFullscreen: () => { gestures.push('fullscreen') },
    acquireWakeLock: () => { gestures.push('wakelock') },
    requestMotionPermission: () => { gestures.push('motion'); return Promise.resolve('granted') },
    isStandalone: () => false,
  },
}, { dev: true })
window.__test.game = game
// ready once the first view is on screen
const wait = async () => {
  for (let i = 0; i < 400 && !(game?.current && game.canAct()); i++) await new Promise(r => setTimeout(r, 25))
  await game?.story.idle()
  window.__test!.ready = true
}
void wait()
