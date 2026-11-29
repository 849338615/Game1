/**
 * Full-stack browser page for the ENGINE_ADDITIONS cross-package checks (tests/e2e/additions.e2e.mjs): the real
 * renderer, audio and UI on the bundled sample content plus a few injected additions (a hold and its release, a
 * reply chip, a kept-doc reread counter, a light layer, a CCTV feed whose stamp flips between two dates, beats clock
 * costs). The sample content itself is not changed.
 */
import { createAudioEngine } from '../../../src/audio'
import { startApp } from '../../../src/core/bootstrap'
import { loadBundledContent } from '../../../src/content/loader'
import type { ContentBundle } from '../../../src/content/schema'
import { createRenderer } from '../../../src/render'
import { createUI } from '../../../src/ui'

const content = structuredClone(loadBundledContent()) as ContentBundle
const g = content.game
g.clock = { exit: 2, pushStep: 1, closeup: 0, holdBefore: 2 }
g.strings = { ...g.strings, 'cctv.date': '2019-01-20' }
content.triggers.push(
  { id: 'e2e_start', on: 'start', actions: [{ do: 'hold', minute: 3 }, { do: 'chat', message: 'E2E_Q' }] },
  { id: 'e2e_release', on: 'condition', when: { at: 'V_C3_WEST' }, actions: [{ do: 'hold' }, { do: 'set', flag: 'e2e_released', value: true }] },
  { id: 'e2e_reread', on: 'docClosed', target: 'D_RULES', once: false, actions: [{ do: 'inc', flag: 'e2e_doc_closed' }] },
)
const thread = content.chat.threads.find(t => t.id === 'G_CLASS')!
thread.members.push({ id: 'wxy', name: '王晓雨' })
content.chat.messages.push(
  { id: 'E2E_Q', thread: 'G_CLASS', from: 'wxy', text: '周宁你还醒着吗', replies: [{ label: '醒着', message: 'E2E_ME', actions: [{ do: 'set', flag: 'e2e_replied', value: true }] }] },
  { id: 'E2E_ME', thread: 'G_CLASS', from: 'me', text: '醒着' },
)
const loc302 = content.locations.find(l => l.id === 'L_302')!
const bed = loc302.views.find(v => v.id === 'V_302_BED')!
bed.layers = [{ id: 'e2e_lamp', kind: 'light', rect: [0.4, 0.3, 0.6, 0.5], color: '#ffffff', strength: 2, glow: 2, when: { flag: 'e2e_lamp' }, in: 0, out: 0 }]
const c3 = content.locations.find(l => l.id === 'L_C3')!
const west = c3.views.find(v => v.id === 'V_C3_WEST')!
c3.views.push({
  id: 'C_E2E_CCTV', kind: 'cctv', still: west.still, back: 'V_C3_WEST',
  feeds: [{ id: 'E2E_F1', name: '通道1', view: 'V_C3_302', stamp: { date: '2019-01-20', alt: '1999-01-20', altEvery: 0.7 } }],
})

declare global { interface Window { __e2e?: { ready: boolean } } }
window.__e2e = { ready: false }
void startApp({
  createRenderer: (bus, o) => createRenderer(bus, o),
  createAudioEngine: bus => createAudioEngine(bus),
  createUI: () => createUI(),
  platform: { requestFullscreen: () => undefined, acquireWakeLock: () => undefined, requestMotionPermission: () => Promise.resolve('granted'), isStandalone: () => true },
}, { content, dev: true }).then(game => { window.__e2e!.ready = !!game })
