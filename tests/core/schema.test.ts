/** C0: every schema addition validates (zod round trip) and the sample content is unchanged-valid. */
import { describe, expect, it } from 'vitest'
import { Action, Clip, ContentBundle, Game, Location, Sound, Trigger, VoiceLine, ChatMessage, ChatThread, Doc, Note, Condition } from '../../src/content/schema'
import { loadContentFromDisk } from './runner'
import { makeContent } from './fixture'

/** parse and expect the data back unchanged (no field stripped, no default added) */
function roundTrip<T>(schema: { safeParse(v: unknown): { success: boolean; data?: T; error?: unknown } }, value: unknown): void {
  const r = schema.safeParse(value)
  if (!r.success) throw new Error(JSON.stringify(r.error, null, 1).slice(0, 2000))
  expect(r.data).toEqual(value)
}

describe('schema additions (C0)', () => {
  it('conditions: at, timer, remembered, signal', () => {
    for (const c of [{ at: 'V_302_DOOR' }, { timer: 'stuck', gte: 240, lt: 480 }, { timer: 'chapter' }, { remembered: 'D_DUTYLOG' }, { signal: { gte: 1, lt: 3 } }, { all: [{ at: '302' }, { not: { signal: { lt: 1 } } }] }]) {
      roundTrip(Condition, c)
    }
    expect(Condition.safeParse({ signal: { eq: 1 } }).success).toBe(false)
  })

  it('actions: changed members and the new hold / timer / card / cancel', () => {
    const actions = [
      { do: 'sound', sound: 'fs', at: { az: 270, el: 70, dist: 4 }, to: { az: 90, el: 70, dist: 4 }, move: 14, occlusion: 0.95, reverb: 0, fadeIn: 8 },
      { do: 'chat', message: 'PL_CONF', force: true },
      { do: 'time', add: 1, cap: true },
      { do: 'choice', options: [{ label: '答到', actions: [{ do: 'stopSound', sound: 'V09' }] }], reprompt: { every: 8, actions: [{ do: 'say', line: 'V09' }] } },
      { do: 'trace', text: '许静', actions: [], fade: true },
      { do: 'phone', open: true, app: 'chat', thread: 'P_ST', ring: true, caller: '孙婷' },
      { do: 'ending', id: 'erased', variant: 'b' },
      { do: 'hold', minute: 28 }, { do: 'hold' },
      { do: 'timer', id: 'stuck' }, { do: 'timer', id: 'stuck', set: 30 }, { do: 'timer', id: 'stuck', stop: true },
      { do: 'card', text: '一点', sub: '查寝', hand: 'print', dur: 4 },
      { do: 'cancel', trigger: 'knock_run' },
    ]
    for (const a of actions) roundTrip(Action, a)
    expect(Action.safeParse({ do: 'hold', minute: 28.5 }).success).toBe(false)
    expect(Action.safeParse({ do: 'choice', options: [{ label: 'x', actions: [] }], reprompt: { every: 0, actions: [] } }).success).toBe(false)
    expect(Action.safeParse({ do: 'sound', sound: 's', reverb: 2 }).success).toBe(false)
  })

  it('triggers: condition / compare events and background', () => {
    roundTrip(Trigger, { id: 'g', on: 'condition', when: { timer: 'chapter', gte: 480 }, background: true, once: false, actions: [{ do: 'run', seq: 'x' }] })
    roundTrip(Trigger, { id: 'c', on: 'compare', target: 'r_xu1|D_ESSAY', actions: [] })
  })

  it('clips: derive grade / gradeOf / trim, footsteps, endFade', () => {
    roundTrip(Clip, {
      id: 'T_DOOR_IN_G', kind: 'transition', file: 'assets/video/t_door_in_g.mp4', duration: 2.4,
      derive: { gradeOf: 'T_DOOR_IN', grade: { exposure: -2.4, saturation: 0.35, tint: [0.85, 0.95, 1.15], fadeIn: 0.2, fadeOut: 0.6 }, trim: [0, 1.6] },
      endFade: 0.6, footsteps: false,
    })
    expect(Clip.safeParse({ id: 'x', kind: 'loop', file: 'a.mp4', duration: 1, derive: { grade: { saturation: -1 } } }).success).toBe(false)
  })

  it('sounds and voice: reverb, caption, new fx, occlusion, glides, label', () => {
    roundTrip(Sound, { id: 'GS_TALLY_CLICK', files: ['assets/audio/a.m4a'], bus: 'sfx', reverb: 0, caption: '〔咔哒〕' })
    for (const fx of ['glass', 'curtain', 'speaker'] as const) {
      roundTrip(VoiceLine, { id: 'X03', file: 'assets/audio/vo/x03.m4a', speaker: '韩姨', text: '……', fx, reverb: 0.08, occlusion: 0.5, at: { az: 100, dist: 0.4 }, to: { az: 0, dist: 1 }, move: 3, label: '' })
    }
  })

  it('locations, views, variants, layers, feeds', () => {
    const loc = {
      id: 'c3', name: '三楼走廊', floor: 3, space: 'corridor', surface: 'dust', signal: 1,
      ambience: [{ sound: 'gs_shiver_sync', at: { az: 225, el: 25, dist: 3 }, tension: [0.7, 1], sync: 'breath' }],
      views: [{
        id: 'C_CCTV', kind: 'cctv', still: 'assets/img/c_cctv.webp', signal: 0, cctvLayout: 'split4',
        preload: ['assets/img/c_glass_palms.webp', 'gs_palm_slam'],
        dark: { mode: 'shader', ambientMask: 'assets/depth/m.png', level: 0.9, glow: 0.6 },
        exits: [{ id: 'x', to: 'V_X', area: [0, 0, 1, 1], minutes: 0 }],
        text: [{ id: 'fog', quad: [[0, 0], [1, 0], [1, 1], [0, 1]], text: '你还在', reveal: 2.5, effect: 'fog', bg: '#a3201c' }],
        layers: [
          { id: 'x2', kind: 'light', rect: [0.47, 0.17, 0.53, 0.22], color: '#3cff8c', glow: 0.35 },
          { id: 'beam', kind: 'light', shape: 'ellipse', rect: [0.05, 0.25, 0.3, 0.7], to: [0.62, 0.18, 0.9, 0.62], dur: 6, when: { flag: 'check2330', eq: 'sweep' }, in: 0, out: 0.4, strength: 1.4, pattern: 'strobe', rate: 10 },
          { id: 'snow', kind: 'snow', rect: [0.3, 0.12, 0.72, 0.55], wind: 0.7 },
          { id: 'frost', kind: 'frost', from: 'top', in: 8 },
        ],
        feeds: [
          { id: 'ch1', name: '通道1', view: 'V_X', channel: 1, stamp: { date: '1999-01-20' } },
          { id: 'ch2_replay', name: '通道2　回放', view: 'V_X', channel: 2, stamp: { date: '2019-01-20', minute: 180, alt: '1999-01-20', altEvery: 0.7 } },
          { id: 'ch4', name: '通道4', view: 'V_X', channel: 4, noSignal: true },
        ],
        variants: [{
          id: 'lap2', when: { flag: 'lap', eq: 2 }, overlayClip: null, fade: 6, signal: 2,
          addLayers: [{ id: 'x2', kind: 'light', pattern: 'flicker', rate: 7 }], addPreload: ['S_TURN'],
        }],
      }],
    }
    roundTrip(Location, loc)
    expect(Location.safeParse({ ...loc, signal: 5 }).success).toBe(false)
  })

  it('docs, chat and notes', () => {
    roundTrip(Doc, {
      id: 'D_FORUM', title: '帖子', paper: 'screen', section: 'files', sample: 'cheng',
      pages: [{ blocks: [{ id: 'r_hanA', text: '宿管凌晨两点不会查寝。', hand: 'han', at: [0.56, 0.33], width: 0.4, rotate: -2, markable: true, fx: ['tape', 'pencil'] }] }],
    })
    roundTrip(ChatThread, {
      id: 'G_CLASS', name: '高三（3）班', count: 48,
      variants: [{ when: { flag: 'del_joined' }, count: 49 }, { when: { flag: 'del_left' }, count: 48, name: '班群' }],
      members: [{ id: 'del', name: '该用户已注销', deleted: true, minSignal: 2, card: ['加入时间'], variants: [{ when: { flag: 'erasure', gte: 1 }, name: '周□', deleted: false, avatar: 'assets/img/chat/a.webp', card: ['注销'] }] }],
    })
    roundTrip(ChatMessage, {
      id: 'PS_0444', thread: 'P_ST', from: 'st', text: '老周 你回我一句', minSignal: 1, doc: 'D_FORUM',
      recalledWhen: { flag: 'erasure', gte: 2 },
      replies: [{ label: '我在', message: 'PS_ME_0444', actions: [{ do: 'inc', flag: 'erasure', by: -1 }] }],
    })
    expect(ChatMessage.safeParse({ id: 'x', thread: 't', from: 'a', replies: [] }).success).toBe(false)
    roundTrip(Note, { id: 'N_BR_1', title: '李佳怡', section: 'breath', hand: 'zn', text: '慢' })
  })

  it('game: start.minute, clock, carryOver, battery, noteSections, endings', () => {
    const g = makeContent().game
    roundTrip(Game, {
      ...g,
      start: { view: 'V_A1', hour: '23:00', minute: -10 },
      clock: { exit: 2, pushStep: 1, closeup: 1, idleSec: 45, holdBefore: 2 },
      carryOver: ['notes', 'marks'],
      battery: [64, 41],
      noteSections: [{ id: 'rules', title: '守则' }],
      endings: {
        counted: { heading: '应到六人', lines: [{ text: '应到六人　实到六人', hand: 'han', color: '#27408b', write: true }, '现在记下了。'] },
        'erased.b': { heading: '查无此人', lines: ['她被点到了。'], voice: 'X11', voiceAt: 5, credits: false },
      },
    })
    expect(Game.safeParse({ ...g, start: { ...g.start, minute: -121 } }).success).toBe(false)
    expect(Game.safeParse({ ...g, clock: { holdBefore: 11 } }).success).toBe(false)
  })

  it('the sample content validates unchanged', () => {
    const { bundle, errors } = loadContentFromDisk()
    expect(errors).toEqual([])
    expect(ContentBundle.safeParse(bundle).success).toBe(true)
  })
})
