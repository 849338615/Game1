/** a small synthetic content bundle for unit tests (independent of content/) */
import type { Action, ContentBundle, Location, Trigger, View } from '../../src/content/schema'

export function view(id: string, extra: Partial<View> = {}): View {
  return { id, still: `assets/img/${id.toLowerCase()}.webp`, ...extra }
}

export function makeContent(opts: { triggers?: Trigger[]; sequences?: Record<string, Action[]>; locations?: Location[]; persistentFlags?: string[]; startFlags?: Record<string, string | number | boolean> } = {}): ContentBundle {
  const locations: Location[] = opts.locations ?? [
    {
      id: 'L_A', name: '甲', floor: 3, space: 'room', surface: 'tile',
      ambience: [{ sound: 'amb_a' }],
      views: [
        view('V_A1', {
          yaw: 0,
          dark: { mode: 'shader' },
          turns: { left: 'V_A2', right: 'V_A2' },
          exits: [
            { id: 'x_out', to: 'V_B1', area: [0.4, 0.2, 0.6, 0.9], clip: 'T_OUT' },
            { id: 'x_locked', to: 'V_B1', area: [0.7, 0.2, 0.8, 0.9], when: { flag: 'unlocked' }, locked: [{ do: 'sound', sound: 'rattle' }] },
            { id: 'x_hidden', to: 'V_B1', area: [0.85, 0.2, 0.88, 0.9], when: { flag: 'unlocked' } },
          ],
          hotspots: [
            { id: 'h_box', area: [0.05, 0.3, 0.2, 0.8], clip: 'I_BOX', closeup: 'C_BOX' },
            { id: 'h_dark', area: [0.25, 0.3, 0.3, 0.5], needsLight: true, actions: [{ do: 'set', flag: 'found_dark', value: true }] },
          ],
          sounds: [{ sound: 'breath', at: { az: -40, dist: 2 } }],
        }),
        view('V_A2', { yaw: 180, turns: { left: 'V_A1', right: 'V_A1' } }),
        view('C_BOX', { kind: 'closeup', backClip: 'I_BOX', hotspots: [{ id: 'h_paper', area: [0.3, 0.2, 0.7, 0.8], doc: 'D_PAPER' }] }),
      ],
    },
    {
      id: 'L_B', name: '乙', floor: 3, space: 'corridor', surface: 'concrete',
      views: [
        view('V_B1', { yaw: 90, turns: { left: 'V_B2' }, exits: [{ id: 'x_back', to: 'V_A1', area: [0, 0.2, 0.15, 0.9] }] }),
        view('V_B2', { yaw: 270, turns: { right: 'V_B1' }, exits: [{ id: 'x_cctv', to: 'C_MON', area: [0.4, 0.4, 0.6, 0.6] }] }),
        view('C_MON', {
          kind: 'cctv', back: 'V_B2',
          feeds: [
            { id: 'F1', name: '监控 一', view: 'V_A1' },
            { id: 'F2', name: '监控 二', view: 'V_B1', still: 'assets/img/cctv_b1.webp' },
            { id: 'F3', name: '监控 三', view: 'V_A2', when: { flag: 'feed3' } },
          ],
        }),
      ],
    },
  ]
  return {
    game: {
      title: '测试', start: { view: 'V_A1', hour: '23:00', flags: opts.startFlags ?? {} }, hands: [{ id: 'print', font: 'NotoSerifSC' }],
      persistentFlags: opts.persistentFlags ?? [], strings: { 'ending.counted.text': '第一行\n第二行', 'ending.loop.text': '' }, sequences: opts.sequences ?? {},
    },
    locations,
    clips: [
      { id: 'T_OUT', kind: 'transition', file: 'assets/video/t_out.mp4', duration: 2, cues: [{ t: 0.1, sound: 'door' }] },
      { id: 'I_BOX', kind: 'interaction', file: 'assets/video/i_box.mp4', duration: 1.2, cues: [{ t: 0.2, sound: 'box_open' }] },
      { id: 'I_BOX_R', kind: 'interaction', file: 'assets/video/i_box_r.mp4', duration: 1.2, derive: { reverseOf: 'I_BOX' } },
      { id: 'L_LOOP', kind: 'loop', file: 'assets/video/l_loop.mp4', duration: 4, region: [0.1, 0.1, 0.5, 0.5] },
      { id: 'S_GHOST', kind: 'story', file: 'assets/video/s_ghost.mp4', duration: 3 },
    ],
    sounds: [
      { id: 'amb_a', files: ['assets/audio/amb_a.m4a'], bus: 'amb' },
      { id: 'door', files: ['assets/audio/door.m4a'], bus: 'sfx' },
      { id: 'box_open', files: ['assets/audio/box.m4a'], bus: 'sfx' },
      { id: 'rattle', files: ['assets/audio/rattle.m4a'], bus: 'sfx' },
      { id: 'breath', files: ['assets/audio/breath.m4a'], bus: 'amb' },
    ],
    voice: [{ id: 'VO_1', file: 'assets/audio/vo/1.m4a', speaker: '宿管', text: '点名。', duration: 1 }],
    triggers: opts.triggers ?? [],
    docs: [{ id: 'D_PAPER', title: '纸条', paper: 'plain', keep: true, pages: [{ blocks: [{ id: 'B1', text: '第一条', hand: 'print', markable: true }, { text: '只在光下', hand: 'print', lightOnly: true }] }] }],
    chat: {
      threads: [{ id: 'G', name: '群', members: [{ id: 'a', name: '甲同学' }], history: ['M0'] }],
      messages: [{ id: 'M0', thread: 'G', from: 'a', text: '旧消息', time: '22:10' }, { id: 'M1', thread: 'G', from: 'a', text: '在吗' }],
    },
    notes: [{ id: 'N1', title: '笔记', text: '内容' }],
  }
}
