/**
 * Manual + automated test page for src/render.
 *   /tests/pages/render.html              synthetic media from tests/pages/media/
 *   /tests/pages/render.html?src=content  the first two views (and clips) of the bundled content
 *   ...&render=dom                         force the DOM fallback
 * Exposes window.__r (renderer), __bus, __views, __clips, __env for Playwright.
 */
import { createBus } from '../../src/core/bus'
import type { EffectKind, ResolvedClipRef, ResolvedView, TurnDir } from '../../src/core/contracts'
import type { ContentBundle, View } from '../../src/content/schema'
import { createRendererWithDebug } from '../../src/render'

const params = new URLSearchParams(location.search)
const useContent = params.get('src') === 'content'
const M = 'tests/pages/media/'

const bus = createBus()
const r = createRendererWithDebug(bus, {
  hands: { print: 'NotoSerifSC', hand_a: 'LXGWWenKai' },
  testMode: params.has('rendertest') || params.has('test'),
})

function baseView(id: string, still: string, extra: Partial<ResolvedView> = {}): ResolvedView {
  return {
    id, locationId: 'L_TEST', kind: 'scene', yaw: 0, still, dark: { mode: 'shader', level: 0.9 }, lightOnly: [], parallax: 1,
    turns: {}, exits: [], hotspots: [], text: [], feeds: [], ...extra,
  }
}

function mediaViews(): { views: ResolvedView[]; clips: Record<string, ResolvedClipRef> } {
  const room = baseView('V_ROOM', M + 'room.webp', {
    depth: M + 'room.depth.png',
    lightOnly: [M + 'room.light.png'],
    loop: { id: 'L_WINDOW', file: M + 'loop_window.mp4', duration: 3, region: [0.6, 0.19, 0.79, 0.48] },
    turns: { left: 'V_COR', right: 'V_COR', back: 'V_COR' },
    exits: [{ id: 'x_door', to: 'V_COR', area: [0.42, 0.28, 0.58, 0.73], clip: 'T_ROOM_COR', arrow: 'door' }],
    hotspots: [{ id: 'h_note', area: [0.25, 0.36, 0.37, 0.47] }, { id: 'h_bunk', area: [[0.03, 0.25], [0.18, 0.25], [0.18, 0.88], [0.03, 0.88]] }],
    text: [
      { id: 't_note', quad: [[0.258, 0.372], [0.363, 0.369], [0.364, 0.457], [0.259, 0.461]], text: '熄灯后\n不要说话', hand: 'hand_a', color: '#2a2622' },
      { id: 't_wall', quad: [[0.62, 0.52], [0.78, 0.52], [0.78, 0.6], [0.62, 0.6]], text: '她还在', hand: 'hand_a', color: '#6b1013', lightOnly: true, size: 0.8 },
    ],
  })
  const cor = baseView('V_COR', M + 'corridor.webp', {
    depth: M + 'corridor.depth.png',
    dark: { mode: 'shader', level: 0.85, ambientMask: M + 'corridor.amb.png' },
    overlay: { id: 'O_FIGURE', file: M + 'overlay_figure.mp4', duration: 2.5, region: [0.36, 0.36, 0.64, 0.62] },
    turns: { left: 'V_ROOM', right: 'V_ROOM', back: 'V_ROOM' },
    exits: [{ id: 'x_back', to: 'V_ROOM', area: [0.08, 0.2, 0.2, 0.84], arrow: 'door' }],
  })
  const clips: Record<string, ResolvedClipRef> = {
    T_ROOM_COR: { id: 'T_ROOM_COR', file: M + 'trans_room_corridor.mp4', duration: 2 },
    O_FIGURE: { id: 'O_FIGURE', file: M + 'overlay_figure.mp4', duration: 2.5, region: [0.36, 0.36, 0.64, 0.62] },
    MISSING: { id: 'MISSING', file: M + 'does_not_exist.mp4', duration: 2 },
  }
  return { views: [room, cor], clips }
}

async function contentViews(): Promise<{ views: ResolvedView[]; clips: Record<string, ResolvedClipRef> }> {
  const { loadBundledContent } = await import('../../src/content/loader')
  const bundle: ContentBundle = loadBundledContent()
  const clips: Record<string, ResolvedClipRef> = {}
  for (const c of bundle.clips) clips[c.id] = { id: c.id, file: c.file, duration: c.duration, region: c.region }
  const resolve = (loc: string, v: View): ResolvedView => ({
    id: v.id, locationId: loc, kind: v.kind ?? 'scene', yaw: v.yaw ?? 0, still: v.still, depth: v.depth,
    dark: v.dark ?? { mode: 'none' }, lightOnly: (v.lightOnly ?? []).map(l => l.image),
    loop: v.loop && clips[v.loop.clip] ? { ...clips[v.loop.clip]!, region: v.loop.region ?? clips[v.loop.clip]!.region } : undefined,
    overlay: v.overlayClip && clips[v.overlayClip.clip] ? { ...clips[v.overlayClip.clip]!, region: v.overlayClip.region ?? clips[v.overlayClip.clip]!.region } : undefined,
    parallax: v.parallax ?? 1, turns: v.turns ?? {}, exits: v.exits ?? [], hotspots: v.hotspots ?? [], text: v.text ?? [],
    back: v.back, backClip: v.backClip, feeds: v.feeds ?? [],
  })
  const all = bundle.locations.flatMap(l => l.views.filter(v => (v.kind ?? 'scene') === 'scene').map(v => resolve(l.id, v)))
  // prefer a pair joined by a transition clip
  let a = all[0]!
  let b = all[1] ?? all[0]!
  for (const v of all) {
    const ex = v.exits.find(e => e.clip && clips[e.clip])
    const to = ex && all.find(w => w.id === ex.to)
    if (ex && to) {
      a = v
      b = to
      clips['T_AB'] = clips[ex.clip!]!
      break
    }
  }
  return { views: [a, b], clips }
}

const panel = document.getElementById('panel')!
const statsEl = document.getElementById('stats')!

function button(label: string, fn: () => unknown, id?: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.textContent = label
  if (id) b.id = id
  b.addEventListener('click', ev => { ev.stopPropagation(); void fn() })
  panel.appendChild(b)
  return b
}

async function main(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement
  const overlay = document.getElementById('overlay')!
  await r.init(canvas, overlay)
  const { views, clips } = useContent ? await contentViews() : mediaViews()
  const [A, B] = views as [ResolvedView, ResolvedView]
  const trans = clips['T_ROOM_COR'] ?? clips['T_AB']
  r.preload([A.still, B.still, A.depth, B.depth, trans?.file, A.loop?.file, B.overlay?.file].filter(Boolean) as string[])
  const w = window as unknown as Record<string, unknown>
  w.__r = r
  w.__bus = bus
  w.__views = { A, B }
  w.__clips = clips
  w.__ready = false

  let cur: ResolvedView = A
  const other = () => (cur.id === A.id ? B : A)
  let flashlight = false
  let hints = false
  const busy = { n: 0 }
  const run = async (p: Promise<void>) => { busy.n++; try { await p } finally { busy.n-- } }

  button('Panel', () => panel.classList.toggle('hidden'), 'toggle')
  button('Show A', () => run(r.showView((cur = A), 'cut')))
  button('Fade B', () => run(r.showView((cur = B), 'fade')))
  const turn = (dir: TurnDir) => run(r.turn((cur = other()), dir))
  button('Turn ◀', () => turn('left'))
  button('Turn ▶', () => turn('right'))
  button('Back', () => turn('back'))
  button('Transition', async () => {
    if (!trans) return
    const to = other()
    await run(r.transition(trans, to, { onStart: t0 => console.info('[test] clip onStart', Math.round(performance.now() - t0)) }))
    cur = to
  })
  button('Walk', () => run(r.move((cur = other()), 'walk')))
  button('Black', () => run(r.move((cur = other()), 'black')))
  button('Missing clip', async () => {
    const to = other()
    await run(r.transition(clips['MISSING'] ?? { id: 'MISSING', file: 'nope.mp4', duration: 1 }, to))
    cur = to
  })
  const fl = button('Flashlight', () => {
    flashlight = !flashlight
    fl.classList.toggle('on', flashlight)
    r.setFlashlight({ on: flashlight })
  })
  button('Flicker', () => r.setFlashlight({ on: true, flicker: 0.8 }))
  const kinds: EffectKind[] = ['flash', 'shake', 'breath', 'blackout', 'glitch', 'heartbeat', 'fadeOut', 'fadeIn']
  for (const k of kinds) button(k, () => r.effect(k))
  let cctvOn = false
  button('CCTV', () => {
    cctvOn = !cctvOn
    return run(r.setCctv(cctvOn ? { view: B, name: '监控 03  三楼走廊', time: '2019-01-19 02:13:44', overlay: clips['O_FIGURE'] } : null))
  })
  button('Overlay clip', () => clips['O_FIGURE'] && r.playClip(clips['O_FIGURE'], { layer: 'overlay' }))
  button('Base clip', () => trans && run(r.playClip(trans, { layer: 'base' })))
  button('Flash img', () => r.flashImage(B.still, 400))
  const hb = button('Hints', () => {
    hints = !hints
    hb.classList.toggle('on', hints)
    r.setHints(hints, [
      ...cur.hotspots.map(h => ({ area: h.area, kind: 'hotspot' as const })),
      ...cur.exits.map(e => ({ area: e.area, kind: 'exit' as const })),
      { area: [0, 0, 0.12, 1], kind: 'turn' as const },
      { area: [0.88, 0, 1, 1], kind: 'turn' as const },
      { area: [0.3, 0.9, 0.7, 1], kind: 'turn' as const },
    ])
  })
  const qs = ['auto', 'high', 'medium', 'low'] as const
  let qi = 0
  const qb = button('Q:auto', () => { qi = (qi + 1) % qs.length; r.setQuality(qs[qi]!); qb.textContent = 'Q:' + qs[qi] })

  // flashlight drag (the game routes this through the bus; the renderer listens to input:drag)
  let dragging = false
  canvas.addEventListener('pointerdown', e => { dragging = true; canvas.setPointerCapture(e.pointerId); bus.emit('input:drag', { x: e.clientX, y: e.clientY, phase: 'start' }) })
  canvas.addEventListener('pointermove', e => { if (dragging) bus.emit('input:drag', { x: e.clientX, y: e.clientY, phase: 'move' }) })
  const end = (e: PointerEvent) => { if (!dragging) return; dragging = false; bus.emit('input:drag', { x: e.clientX, y: e.clientY, phase: 'end' }) }
  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', end)
  document.addEventListener('gesturestart', e => e.preventDefault())
  // gyro-free parallax test: tilt with the mouse/touch position when not dragging
  window.addEventListener('pointermove', e => { if (!dragging) r.setParallaxInput((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1) })

  setInterval(() => {
    const s = r.stats()
    const d = r.debug()
    const lit = r.getFlashlight()
    statsEl.textContent = `${s.backend} ${s.quality} ${s.fps}fps  tex ${s.textures}/${s.textureMB}MB  video ${s.videos}\n` +
      `${d.backing[0]}x${d.backing[1]}  view ${d.current}  ${busy.n ? 'busy' : ''}  beam ${lit.on ? 'on' : 'off'}`
  }, 300)

  await r.showView(A, 'fade')
  w.__ready = true
}

main().catch(err => {
  console.error('[test] render page failed', err)
})
