import { describe, expect, it } from 'vitest'
import { createBus } from '../../src/core/bus'
import { Game } from '../../src/core/game'
import { memoryStore, SAVE_KEY, META_KEY, type KeyValueStore } from '../../src/core/save'
import type { ContentBundle, Trigger } from '../../src/content/schema'
import { StubAudio, StubRenderer, StubUI, SCREEN, flush } from './stubs'
import { makeContent } from './fixture'

function setup(o: { triggers?: Trigger[]; content?: ContentBundle; store?: KeyValueStore } = {}) {
  const content = o.content ?? makeContent({ triggers: o.triggers })
  const bus = createBus()
  const renderer = new StubRenderer()
  const audio = new StubAudio()
  const ui = new StubUI()
  const store = o.store ?? memoryStore()
  let titles = 0
  const game = new Game({ content, bus, renderer, audio, ui, store, sleep: async () => {}, onTitle: () => { titles++ } })
  game.boot()
  const tapFrame = async (fx: number, fy: number) => {
    bus.emit('input:tap', { x: fx * SCREEN.w, y: fy * SCREEN.h })
    await settle()
  }
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await flush(3)
      await game.story.idle()
    }
  }
  return { game, bus, renderer, audio, ui, store, tapFrame, settle, titles: () => titles }
}

describe('Game controller', () => {
  it('starts a night: shows the start view, sets up audio, phone and story', async () => {
    const t = setup({ triggers: [{ id: 'st', on: 'start', actions: [{ do: 'chat', message: 'M1' }] }, { id: 'ev', on: 'enterView', target: 'V_A1', actions: [{ do: 'set', flag: 'entered', value: true }] }] })
    await t.game.newGame()
    await t.settle()
    expect(t.renderer.calls.find(c => c[0] === 'showView')).toEqual(['showView', 'V_A1', 'black'])
    expect(t.audio.location).toBe('L_A')
    expect(t.audio.calls).toContainEqual(['setYaw', 0, 0])
    expect(t.game.state.flags.entered).toBe(true)
    expect(t.ui.phone.chats.map(m => [m.id, m.time])).toEqual([['M0', '22:10'], ['M1', '23:00']])
    expect(t.ui.notifications).toContain('甲同学：在吗')
    // preloads the current view, exit clip, hotspot clip, reversed back clip and neighbours
    for (const p of ['assets/img/v_a1.webp', 'assets/video/t_out.mp4', 'assets/video/i_box.mp4', 'assets/img/v_a2.webp', 'assets/img/v_b1.webp', 'assets/img/c_box.webp']) {
      expect(t.renderer.preloaded.has(p)).toBe(true)
    }
    expect(t.renderer.preloaded.has('assets/video/i_box_r.mp4')).toBe(false) // only when inside the close-up
    expect(t.game.hasSave()).toBe(true)
  })

  it('takes an exit: actions, transition with cues and footsteps, clock advance, events', async () => {
    const t = setup({ triggers: [{ id: 'loc', on: 'enterLocation', target: 'L_B', actions: [{ do: 'set', flag: 'in_b', value: true }] }, { id: 'ex', on: 'exit', target: 'x_out', actions: [{ do: 'set', flag: 'exited', value: true }] }] })
    await t.game.newGame()
    await t.settle()
    await t.tapFrame(0.5, 0.5)
    expect(t.renderer.calls).toContainEqual(['transition', 'T_OUT', 'V_B1'])
    expect(t.audio.calls.some(c => c[0] === 'play' && c[1] === 'door')).toBe(true)
    expect(t.audio.calls).toContainEqual(['footsteps', 'tile', 3])
    expect(t.game.state.view).toBe('V_B1')
    expect(t.audio.location).toBe('L_B')
    expect(t.game.state.minute).toBeGreaterThanOrEqual(1)
    expect(t.game.state.minute).toBeLessThanOrEqual(2)
    expect(t.game.state.flags).toMatchObject({ in_b: true, exited: true })
    expect(t.game.state.visited).toEqual(expect.arrayContaining(['V_A1', 'L_A', 'V_B1', 'L_B']))
    // back through a clip-less exit: walk
    await t.tapFrame(0.07, 0.5)
    expect(t.renderer.calls).toContainEqual(['move', 'V_A1', 'walk'])
  })

  it('locked exits run their locked actions; hidden exits are not tappable', async () => {
    const t = setup()
    await t.game.newGame()
    await t.settle()
    await t.tapFrame(0.75, 0.5)
    expect(t.audio.calls.some(c => c[0] === 'play' && c[1] === 'rattle')).toBe(true)
    expect(t.game.state.view).toBe('V_A1')
    await t.tapFrame(0.865, 0.5)
    expect(t.game.state.view).toBe('V_A1')
    t.game.setFlag('unlocked', true)
    await t.settle()
    await t.tapFrame(0.75, 0.5)
    expect(t.game.state.view).toBe('V_B1')
  })

  it('needsLight hotspots need the beam; other taps turn', async () => {
    const t = setup()
    await t.game.newGame()
    await t.settle()
    await t.tapFrame(0.27, 0.4)
    expect(t.game.state.flags.found_dark).toBeUndefined()
    t.renderer.lit = true
    await t.tapFrame(0.27, 0.4)
    expect(t.game.state.flags.found_dark).toBe(true)
    expect(t.game.state.seen).toContain('h_dark')
    await t.tapFrame(0.98, 0.5)
    expect(t.renderer.calls).toContainEqual(['turn', 'V_A2', 'right', 450])
    expect(t.audio.calls).toContainEqual(['setYaw', 180, 450])
  })

  it('close-up with clip, doc with marks, and back with the reversed clip', async () => {
    const t = setup({ triggers: [{ id: 'dc', on: 'docClosed', target: 'D_PAPER', actions: [{ do: 'set', flag: 'read', value: true }] }] })
    t.ui.docMarks = { B1: '假' }
    await t.game.newGame()
    await t.settle()
    await t.tapFrame(0.1, 0.5)
    expect(t.renderer.calls).toContainEqual(['playClip', 'I_BOX', 'base'])
    expect(t.audio.calls.some(c => c[0] === 'play' && c[1] === 'box_open')).toBe(true)
    expect(t.game.state.view).toBe('C_BOX')
    expect(t.game.state.returnView).toBe('V_A1')
    expect(t.renderer.preloaded.has('assets/video/i_box_r.mp4')).toBe(true)
    await t.tapFrame(0.5, 0.5)
    expect(t.ui.calls).toContainEqual(['openDoc', 'D_PAPER'])
    expect(t.game.state.marks).toEqual({ B1: '假' })
    expect(t.game.state.flags.read).toBe(true)
    expect(t.ui.phone.notes).toEqual([{ id: 'D_PAPER', title: '纸条', text: '【假】第一条' }])
    expect(t.ui.lastDocCtx?.lit).toBe(true) // close-up has no darkness
    // bottom zone = back
    await t.tapFrame(0.5, 0.97)
    expect(t.renderer.calls).toContainEqual(['transition', 'I_BOX_R', 'V_A1'])
    expect(t.game.state.view).toBe('V_A1')
    expect(t.game.state.returnView).toBeUndefined()
  })

  it('re-resolves on flag change and cross-dissolves only when the picture changed', async () => {
    const content = makeContent()
    content.locations[0]!.views[0]!.variants = [{ id: 'v', when: { flag: 'night2' }, still: 'assets/img/v_a1_b.webp' }]
    const t = setup({ content })
    await t.game.newGame()
    await t.settle()
    const before = t.renderer.count('showView')
    t.game.setFlag('irrelevant', 1)
    await t.settle()
    expect(t.renderer.count('showView')).toBe(before)
    expect(t.audio.count('refresh')).toBeGreaterThan(0)
    const mark = t.renderer.calls.length
    t.game.setFlag('night2', true)
    await t.settle()
    expect(t.renderer.calls.slice(mark).filter(c => c[0] === 'showView')).toEqual([['showView', 'V_A1', 'fade']])
    expect(t.game.current?.still).toBe('assets/img/v_a1_b.webp')
  })

  it('CCTV: cycles feeds filtered by when, back leaves the monitor', async () => {
    const t = setup({ triggers: [{ id: 'f2', on: 'cctvFeed', target: 'F2', actions: [{ do: 'set', flag: 'saw_f2', value: true }] }] })
    await t.game.newGame()
    await t.settle()
    await t.game.jumpToView('V_B2')
    await t.tapFrame(0.5, 0.5)
    expect(t.game.state.view).toBe('C_MON')
    expect(t.game.inCctv).toBe(true)
    expect(t.renderer.cctv?.name).toBe('监控 一')
    await t.tapFrame(0.98, 0.5)
    expect(t.renderer.cctv?.name).toBe('监控 二')
    expect(t.renderer.cctv?.view.still).toBe('assets/img/cctv_b1.webp')
    expect(t.game.state.flags.saw_f2).toBe(true)
    await t.tapFrame(0.98, 0.5)
    expect(t.renderer.cctv?.name).toBe('监控 一') // F3 hidden: wraps
    t.game.setFlag('feed3', true)
    await t.settle()
    await t.tapFrame(0.02, 0.5)
    expect(t.renderer.cctv?.name).toBe('监控 三')
    await t.tapFrame(0.5, 0.97)
    expect(t.renderer.cctv).toBeNull()
    expect(t.game.state.view).toBe('V_B2')
  })

  it('jump scares respect the setting', async () => {
    const t = setup()
    await t.game.newGame()
    expect(await t.game.jumpScare('JS', undefined, 'assets/img/js.webp', 'boom')).toBe(true)
    expect(t.renderer.calls).toContainEqual(['flashImage', 'assets/img/js.webp', 450])
    expect(t.audio.calls.some(c => c[0] === 'play' && c[1] === 'boom')).toBe(true)
    t.bus.emit('ui:settings', { ...t.game.settings, jumpScares: false })
    expect(await t.game.jumpScare('JS2', 'S_GHOST', undefined, 'boom')).toBe(false)
    expect(t.game.jumpScareCount).toBe(1)
    expect(JSON.parse(t.store.getItem('dorm7.settings')!).jumpScares).toBe(false)
  })

  it('saves and continues', async () => {
    const store = memoryStore()
    const a = setup({ store, triggers: [{ id: 'st', on: 'start', actions: [{ do: 'chat', message: 'M1' }, { do: 'set', flag: 'k', value: 7 }] }] })
    await a.game.newGame()
    await a.settle()
    await a.tapFrame(0.1, 0.5) // into the close-up
    expect(a.game.state.view).toBe('C_BOX')
    expect(a.game.saveNow()).toBe(true)
    const raw = JSON.parse(store.getItem(SAVE_KEY)!)
    expect(raw.version).toBe(1)
    expect(raw.extra.returnStack).toEqual(['V_A1'])

    const b = setup({ store, triggers: [{ id: 'st', on: 'start', actions: [{ do: 'set', flag: 'again', value: true }] }] })
    expect(b.game.hasSave()).toBe(true)
    expect(await b.game.continueGame()).toBe(true)
    await b.settle()
    expect(b.game.state.view).toBe('C_BOX')
    expect(b.game.state.flags).toMatchObject({ k: 7 })
    expect(b.game.state.flags.again).toBeUndefined()
    expect(b.ui.phone.chats.map(m => [m.id, m.time])).toEqual([['M0', '22:10'], ['M1', '23:00']])
    await b.tapFrame(0.5, 0.97)
    expect(b.game.state.view).toBe('V_A1')
  })

  it('does not save half-run sequences', async () => {
    const t = setup({ triggers: [{ id: 'long', on: 'hotspot', target: 'h_dark', actions: [{ do: 'set', flag: 'half', value: true }, { do: 'choice', options: [{ label: '甲', actions: [] }] }, { do: 'set', flag: 'whole', value: true }] }] })
    let release!: (n: number) => void
    t.ui.choice = () => new Promise<number>(r => { release = r })
    await t.game.newGame()
    await t.settle()
    t.renderer.lit = true
    t.bus.emit('input:tap', { x: 0.27 * SCREEN.w, y: 0.4 * SCREEN.h })
    await flush(10)
    expect(t.game.state.flags.half).toBe(true)
    t.game.saveNow()
    const saved = JSON.parse(t.store.getItem(SAVE_KEY)!)
    expect(saved.state.flags.half).toBeUndefined()
    expect(saved.state.fired).not.toContain('long')
    release(0)
    await t.settle()
    expect(t.game.state.flags.whole).toBe(true)
    t.game.saveNow()
    expect(JSON.parse(t.store.getItem(SAVE_KEY)!).state.flags.whole).toBe(true)
  })

  it('counted ending: shows lines, clears the save, records meta, returns to title', async () => {
    const t = setup({ triggers: [{ id: 'end', on: 'hotspot', target: 'h_dark', actions: [{ do: 'ending', id: 'counted' }, { do: 'set', flag: 'after', value: true }] }] })
    await t.game.newGame()
    await t.settle()
    t.renderer.lit = true
    await t.tapFrame(0.27, 0.4)
    expect(t.ui.endings).toEqual([{ id: 'counted', lines: ['第一行', '第二行'] }])
    expect(t.store.getItem(SAVE_KEY)).toBeNull()
    expect(JSON.parse(t.store.getItem(META_KEY)!).endingsSeen).toEqual(['counted'])
    expect(t.titles()).toBe(1)
    expect(t.game.isRunning).toBe(false)
    expect(t.game.state.flags.after).toBeUndefined()
  })

  it('loop ending: restarts the night keeping persistent flags', async () => {
    const content = makeContent({
      persistentFlags: ['remembers'],
      triggers: [
        { id: 'end', on: 'hotspot', target: 'h_dark', actions: [{ do: 'set', flag: 'remembers', value: true }, { do: 'set', flag: 'temp', value: true }, { do: 'ending', id: 'loop' }] },
        { id: 'st', on: 'start', once: true, actions: [{ do: 'inc', flag: 'starts' }] },
      ],
    })
    const t = setup({ content })
    await t.game.newGame()
    await t.settle()
    t.renderer.lit = true
    await t.tapFrame(0.27, 0.4)
    await t.settle()
    expect(t.game.state.loop).toBe(1)
    expect(t.game.state.flags).toEqual({ remembers: true, starts: 1 })
    expect(t.game.state.view).toBe('V_A1')
    expect(t.renderer.calls).toContainEqual(['effect', 'glitch'])
    expect(t.game.isRunning).toBe(true)
    expect(t.game.state.endingsSeen).toEqual(['loop'])
  })

  it('cutscenes block taps', async () => {
    const t = setup({ triggers: [{ id: 'cut', on: 'start', cutscene: true, actions: [{ do: 'choice', options: [{ label: '甲', actions: [] }] }] }] })
    let release!: (n: number) => void
    t.ui.choice = () => new Promise<number>(r => { release = r })
    await t.game.newGame()
    await flush(10)
    expect(t.ui.blocked).toBe(true)
    t.bus.emit('input:tap', { x: 0.5 * SCREEN.w, y: 0.5 * SCREEN.h })
    await flush(10)
    expect(t.game.state.view).toBe('V_A1')
    release(0)
    await t.settle()
    expect(t.ui.blocked).toBe(false)
    await t.tapFrame(0.5, 0.5)
    expect(t.game.state.view).toBe('V_B1')
  })

  it('feeds tension (story + dwell) to audio', async () => {
    const t = setup({ triggers: [{ id: 'st', on: 'start', actions: [{ do: 'tension', set: 0.3 }] }] })
    await t.game.newGame()
    await t.settle()
    expect(t.audio.tension).toBeCloseTo(0.3)
    for (let i = 0; i < 400; i++) t.game.step(0.25)
    expect(t.audio.tension).toBeCloseTo(0.425, 2) // 100 s in one place: +0.125
    for (let i = 0; i < 400; i++) t.game.step(0.25)
    expect(t.audio.tension).toBeCloseTo(0.5, 2) // capped dwell contribution
  })

  it('a missing view or clip never stalls', async () => {
    const content = makeContent()
    content.locations[0]!.views[0]!.exits!.push({ id: 'x_void', to: 'NOWHERE', area: [0.3, 0.05, 0.35, 0.1] })
    content.locations[0]!.views[0]!.hotspots!.push({ id: 'h_noclip', area: [0.9, 0.05, 0.95, 0.1], clip: 'NO_CLIP', actions: [{ do: 'set', flag: 'ok', value: true }] })
    const t = setup({ content })
    await t.game.newGame()
    await t.settle()
    await t.tapFrame(0.32, 0.07)
    expect(t.game.state.view).toBe('V_A1')
    await t.tapFrame(0.92, 0.07)
    expect(t.game.state.flags.ok).toBe(true)
    expect(t.game.canAct()).toBe(true)
  })
})
