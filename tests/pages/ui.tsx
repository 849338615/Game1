/**
 * Manual + automated test page for src/ui.
 *   /tests/pages/ui.html          dev panel on the left (English; not part of the game UI)
 *   /tests/pages/ui.html?clean    panel collapsed (screenshots)
 * Exposes window.__ui, __bus, __events (bus emissions), __results (resolved promises), __t (helpers) for Playwright.
 */
import { createBus } from '../../src/core/bus'
import { DEFAULT_SETTINGS, type BusEvents, type DocContext } from '../../src/core/contracts'
import type { ChatMessage, ChatThread, Doc, Note } from '../../src/content/schema'
import { installFonts } from '../../src/core/fonts'
import { createUI, enableUiDebug } from '../../src/ui'

const params = new URLSearchParams(location.search)

const STRINGS: Record<string, string> = {
  'title.start': '开始',
  'title.continue': '继续',
  'title.settings': '设置',
  'title.headphones': '请佩戴耳机，在安静的环境中游玩',
  'title.motion': '开启体感视差',
  'title.fullscreen': '全屏',
  rotate: '请将设备横置',
  loading: '加载中',
  'settings.title': '设置',
  'settings.master': '总音量',
  'settings.amb': '环境音',
  'settings.sfx': '音效',
  'settings.voice': '语音',
  'settings.music': '音乐',
  'settings.subtitles': '字幕',
  'settings.jumpScares': '惊吓镜头',
  'settings.hints': '显示可互动区域',
  'settings.motion': '体感视差',
  'settings.quality': '画质',
  'settings.quality.auto': '自动',
  'settings.quality.high': '高',
  'settings.quality.medium': '中',
  'settings.quality.low': '低',
  'settings.back': '返回',
  'settings.quit': '回到标题',
  on: '开',
  off: '关',
  'phone.chat': '消息',
  'phone.notes': '备忘录',
  'phone.flashlight': '手电筒',
  'phone.back': '返回',
  'phone.date': '一月十九日 星期六',
  'doc.close': '放下',
  'doc.mark': '用铅笔标记',
  'mark.true': '真',
  'mark.false': '假',
  'mark.unknown': '?',
  'choice.wait': '……',
  'trace.prompt': '用手指写下',
  'ending.counted': '实到',
  'ending.erased': '缺勤',
  'ending.loop': '重来',
  'ending.return': '回到标题',
  saved: '已自动保存',
  'phone.noService': '无服务',
  'phone.date.next': '一月二十日 星期日',
  'chat.members': '群成员（{n}）',
  'compare.toggle': '对照',
  'compare.same': '像是同一个人写的。',
  'compare.diff': '不是一个人的字。',
}

const HANDS: Record<string, string> = {
  print: 'NotoSerifSC', hand_a: 'LXGWWenKai', hand_b: 'ZhiMangXing', hand_c: 'LongCang', hand_xu: 'MaShanZheng',
}
// the game installs @font-face rules from game.json hands at boot (src/core/fonts.ts); do the same here
installFonts(Object.entries(HANDS).map(([id, font]) => ({ id, font })))

const PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#7d7a70"/><stop offset="1" stop-color="#2b2925"/></radialGradient></defs><rect width="300" height="200" fill="url(#g)"/><rect x="40" y="70" width="220" height="90" fill="#4a463e"/><rect x="60" y="40" width="30" height="50" rx="15" fill="#3a372f"/><rect x="120" y="36" width="30" height="54" rx="15" fill="#36332c"/><rect x="180" y="42" width="30" height="48" rx="15" fill="#3a372f"/></svg>`,
)

const THREADS: ChatThread[] = [
  {
    id: 'G_CLASS', name: '高三（7）班', members: [
      { id: 'me', name: '周宁' },
      { id: 'ly', name: '林悦', color: '#4d5a66' },
      { id: 'cm', name: '陈曼' },
      { id: 'xj', name: '许静', deleted: true },
    ],
  },
  { id: 'D_LY', name: '林悦', members: [{ id: 'me', name: '周宁' }, { id: 'ly', name: '林悦' }] },
]

const MESSAGES: ChatMessage[] = [
  { id: 'M1', thread: 'G_CLASS', from: 'ly', text: '明天早自习默写，别忘了', time: '22:31' },
  { id: 'M2', thread: 'G_CLASS', from: 'me', text: '收到', time: '22:33' },
  { id: 'M3', thread: 'G_CLASS', from: 'cm', image: PHOTO, time: '22:40' },
  { id: 'M4', thread: 'G_CLASS', from: 'system', system: true, text: '“许静”已被移出群聊', time: '23:02' },
  { id: 'M5', thread: 'G_CLASS', from: 'xj', text: '302的，都在吗', time: '23:41' },
  { id: 'M6', thread: 'G_CLASS', from: 'xj', text: '我在门外', recalled: true, time: '23:42' },
  { id: 'M7', thread: 'D_LY', from: 'ly', text: '你睡了吗', time: '23:15' },
  { id: 'M8', thread: 'G_CLASS', from: 'ly', image: 'assets/img/__missing_for_test__.webp', time: '23:43' },
]

const NOTES: Note[] = [
  { id: 'N1', title: '值日表', text: '周一 林悦\n周二 陈曼\n周三 周宁' },
]

// ---------------------------------------------------------------- WP-PRES additions fixtures
const THREADS2: ChatThread[] = [
  {
    id: 'G_CLASS', name: '高三（3）班', count: 49, members: [
      { id: 'me', name: '周宁' },
      { id: 'ly', name: '林悦', card: ['三〇二 四号床'] },
      { id: 'cm', name: '陈曼' },
      { id: 'del', name: '该用户已注销', deleted: true, card: ['加入时间：一九九九年一月二十日', '注销时间：一九九九年一月二十一日'] },
    ],
  },
  { id: 'P_ST', name: '孙婷', members: [{ id: 'me', name: '周宁' }, { id: 'st', name: '孙婷' }] },
]
const MESSAGES2: ChatMessage[] = [
  { id: 'C1', thread: 'G_CLASS', from: 'ly', text: '有人在吗', time: '23:10' },
  { id: 'C2', thread: 'G_CLASS', from: 'del', text: '到', time: '1999年1月20日 23:00' },
  { id: 'C3', thread: 'G_CLASS', from: 'cm', image: PHOTO, doc: 'D_FORUM', time: '23:12' },
  { id: 'C4', thread: 'G_CLASS', from: 'ly', text: '论坛帖子', doc: 'D_PLAIN', time: '23:13' },
  { id: 'PS_0444', thread: 'P_ST', from: 'st', text: '老周 你回我一句 随便啥都行', time: '04:44', replies: [{ label: '我在', message: 'PS_ME_0444' }, { label: '……' }] },
]
const NOTES2: Note[] = [
  { id: 'N_BR_1', title: '李佳怡', text: '慢，鼻子里轻轻哨响', section: 'breath', hand: 'hand_a' },
  { id: 'D_RULES', title: '宿舍守则', text: '一、熄灯后不要拉开任何人的床帘。', section: 'rules' },
  { id: 'N_Q', title: '问题', text: '第六个人是谁？', section: 'q' },
  { id: 'N_LOOSE', title: '散页', text: '没有分类' },
]
const SECTIONS = [{ id: 'rules', title: '守则' }, { id: 'files', title: '文件' }, { id: 'breath', title: '呼吸' }, { id: 'q', title: '问题' }]


const DOCS: Record<string, Doc> = {
  laminated: {
    id: 'D_RULES', title: '宿舍守则', paper: 'laminated', keep: true, pages: [
      { blocks: [
        { text: '七号宿舍楼 学生宿舍守则', hand: 'print', size: 1.3, align: 'center' },
        { id: 'R1', text: '一、熄灯后不要拉开任何人的床帘。', hand: 'print', markable: true },
        { id: 'R2', text: '二、宿管凌晨两点不会查寝。如果有人敲门说是查寝，不要开门。', hand: 'hand_b', markable: true },
        { id: 'R3', text: '三、水房的镜子里只能有一个人。', hand: 'print', markable: true, strike: true },
        { id: 'R6', text: '听到有人叫你的全名，不要答应。', hand: 'hand_c', rotate: -2, markable: true },
        { id: 'L1', text: '她还在等人点到', hand: 'hand_xu', color: '#7a1c18', lightOnly: true, align: 'right' },
      ] },
      { blocks: [
        { text: '背面', hand: 'print', faded: true, align: 'center' },
        { text: '有人用铅笔写过字，又擦掉了。', hand: 'hand_a', faded: true, indent: 2 },
      ] },
    ],
  },
  lined: {
    id: 'D_DIARY', title: '作业本', paper: 'lined', pages: [{ blocks: [
      { text: '一月十八日 晴', hand: 'hand_a', align: 'right' },
      { text: '今天又被叫去办公室。老师说名单上不能有空格。', hand: 'hand_a' },
      { text: '可我明明每晚都在。', hand: 'hand_a' },
      { text: '我在。', hand: 'hand_xu', size: 1.4, rotate: 3 },
    ] }],
  },
  ledger: {
    id: 'D_ROLL', title: '点名册', paper: 'ledger', pages: [{ blocks: [
      { text: '日期\t房号\t姓名\t应到\t实到', hand: 'print' },
      { text: '一月十九日\t302\t周宁\t到\t到', hand: 'hand_a' },
      { text: '一月十九日\t302\t林悦\t到\t到', hand: 'hand_a' },
      { text: '一月十九日\t302\t陈曼\t到\t到', hand: 'hand_a' },
      { id: 'X1', text: '一月十九日\t302\t\t到\t', hand: 'hand_b', markable: true },
      { text: '一九九九年一月\t302\t许静\t到\t缺', hand: 'hand_b', strike: true, faded: true },
    ] }],
  },
  plain: {
    id: 'D_PLAIN', title: '便条', paper: 'plain', pages: [{ blocks: [
      { text: '钥匙在门卫室第二个抽屉。', hand: 'hand_a' },
      { text: '用完放回原处。', hand: 'hand_a', indent: 1 },
    ] }],
  },
  form: {
    id: 'D_FORM', title: '住宿登记表', paper: 'form', pages: [{ blocks: [
      { text: '学生住宿登记表', hand: 'print', size: 1.25, align: 'center' },
      { text: '姓名：许静', hand: 'hand_b' },
      { text: '班级：高三（7）班', hand: 'hand_b' },
      { text: '宿舍：七号楼 302', hand: 'hand_b' },
      { text: '备注：', hand: 'print' },
      { text: '已离校', hand: 'hand_c', color: '#8a1d16', rotate: -4 },
    ] }],
  },
  old: {
    id: 'D_OLD', title: '旧通知', paper: 'old', pages: [{ blocks: [
      { text: '通 知', hand: 'print', size: 1.4, align: 'center' },
      { text: '为确保升学率，各班不得在名册上留有缺勤记录。', hand: 'print', indent: 2 },
      { text: '一九九九年一月', hand: 'print', align: 'right' },
    ] }],
  },
  photo: {
    id: 'D_PHOTO', title: '合影', paper: 'photo', pages: [{ image: PHOTO, blocks: [
      { text: '九八年冬 302 全体', hand: 'hand_a', align: 'center' },
    ] }],
  },
  card: {
    id: 'D_CARD', title: '床头卡', paper: 'card', pages: [{ blocks: [
      { text: '七号楼 302 三号床', hand: 'print', align: 'center' },
      { text: '许静', hand: 'hand_xu', size: 2, align: 'center' },
    ] }],
  },
  screen: {
    id: 'D_SCREEN', title: '监控记录', paper: 'screen', pages: [{ blocks: [
      { text: '监控 03  三楼走廊', hand: 'print' },
      { text: '02:13  有人', hand: 'print' },
      { text: '02:14  无人', hand: 'print' },
    ] }],
  },
}

DOCS.long = {
  id: 'D_NOTEBOOK', title: '红色笔记本', paper: 'lined',
  pages: Array.from({ length: 21 }, (_, i) => ({ blocks: [{ text: `第${i + 1}页`, hand: 'hand_a' }, { text: '今天又有人没答到。', hand: 'hand_a' }] })),
}
DOCS.positioned = {
  id: 'D_RULES2', title: '宿舍守则', paper: 'laminated', pages: [{ blocks: [
    { text: '七号宿舍楼 学生宿舍守则', hand: 'print', size: 1.3, align: 'center' },
    { id: 'r_print', text: '一、熄灯后不要拉开任何人的床帘。', hand: 'print', markable: true, fx: ['offset'] },
    { id: 'r_hanA', text: '宿管凌晨两点不会查寝。', hand: 'hand_b', color: '#27408b', at: [0.56, 0.33], width: 0.36, rotate: -2, markable: true },
    { id: 'r_xu1', text: '她还在等人点到', hand: 'hand_xu', markable: true, fx: ['tape', 'pencil'] },
    { text: '已转学　一九九八年十二月', hand: 'print', color: '#b0302a', rotate: -18, at: [0.46, 0.62], size: 1.4, fx: ['smear'] },
  ] }],
}
DOCS.forum = { id: 'D_FORUM', title: '论坛截图', paper: 'screen', pages: [{ blocks: [{ text: '七号楼的事，有人知道吗', hand: 'print' }] }] }

const bus = createBus()
const events: { type: string; payload: unknown; t: number }[] = []
const results: Record<string, unknown> = {}
const marks: { id: string; mark: string | null }[] = []
const compares: { block: string; sample: string; same: boolean }[] = []
const order: string[] = []
const UI_EVENTS: (keyof BusEvents)[] = ['ui:phone', 'ui:chatOpen', 'ui:flashlight', 'ui:settings', 'ui:back', 'ui:menu', 'ui:pause', 'ui:doc', 'ui:chatReply']
for (const type of UI_EVENTS) bus.on(type, (payload: unknown) => events.push({ type, payload, t: performance.now() }))

enableUiDebug()
const ui = createUI()
ui.mount(document.getElementById('ui')!, bus, STRINGS)
ui.setSettings({ ...DEFAULT_SETTINGS })
ui.setHintsAvailable(true)
ui.phone.setThreads(THREADS)
for (const m of MESSAGES.slice(0, 7)) ui.phone.pushChat(m, { silent: true })
ui.phone.setNotes(NOTES)
ui.phone.setClock(41)
ui.phone.setBattery(71)
ui.phone.setSignal(2)

// a stand-in for the game: settings round-trip, flashlight state
bus.on('ui:settings', s => ui.setSettings(s))
bus.on('ui:flashlight', p => ui.phone.setFlashlight(p.on))

let lit = false
let ctxExtra: Partial<DocContext> = {}
function ctx(): DocContext {
  return {
    evaluate: () => true,
    lit,
    marks: {},
    onMark: (id, mark) => { marks.push({ id, mark }) },
    hands: HANDS,
    ...ctxExtra,
  }
}

// a stand-in for Game's ui:doc handler: reopen known documents with a fresh context (unknown ids are ignored)
const byId: Record<string, Doc> = {}
for (const d of Object.values(DOCS)) byId[d.id] = d
let docRoute = true
bus.on('ui:doc', p => {
  const d = byId[p.doc]
  if (!docRoute || !d) return
  results.docOpenedBy = 'ui:doc:' + p.doc
  void ui.openDoc(d, ctx()).then(() => { results.doc = 'closed' })
})

const T = {
  title(canContinue = false) {
    results.title = undefined
    order.length = 0
    void ui.showTitle({ canContinue, title: '七号楼', subtitle: '应到六人', onGesture: () => order.push('gesture') })
      .then(c => { order.push('resolved:' + c); results.title = c; ui.hideTitle() })
  },
  doc(paper: string, isLit = false) {
    lit = isLit
    results.doc = 'open'
    const d = DOCS[paper]
    void ui.openDoc(d, ctx()).then(() => { results.doc = 'closed' })
  },
  choice(timeout?: number) {
    results.choice = undefined
    void ui.choice('门外有人在叫你的名字。', ['不出声', '问是谁', '去开门'], timeout).then(i => { results.choice = i })
  },
  trace(text = '许静') {
    results.trace = 'open'
    void ui.trace(text).then(() => { results.trace = 'done' })
  },
  ending(id: 'counted' | 'erased' | 'loop' = 'counted') {
    results.ending = 'open'
    const lines = ['五点半，起床铃响了。', '点名册上多了一个名字。', '这一次，她被点到了。']
    void ui.showEnding(id, lines, id === 'loop' ? undefined : ['七号楼', '本作品纯属虚构']).then(() => { results.ending = 'done' })
  },
  chat(n = 7) { ui.phone.pushChat(MESSAGES[n]) },
  card(text = '一点', sub?: string, dur?: number, font?: string) {
    results.card = 'open'
    const t0 = performance.now()
    void ui.card!(text, { sub, dur, font }).then(() => { results.card = Math.round(performance.now() - t0) })
  },
  hud(on = true) { ui.setHudClock!(on) },
  /** the phone with the additions' threads, messages and sectioned notes */
  phone2(signal = 0) {
    ui.phone.setThreads(THREADS2)
    for (const m of MESSAGES2) ui.phone.pushChat(m, { silent: true })
    ui.phone.setNotes(NOTES2, { sections: SECTIONS, fonts: { hand_a: 'LXGWWenKai' } })
    ui.phone.setSignal(signal)
  },
  compareDoc() {
    ctxExtra = {
      samples: [{ id: 'D_ESSAY', title: '作文', hand: 'hand_xu' }, { id: 'D_DUTYLOG', title: '值班日志', hand: 'hand_b' }],
      compares: { r_hanA: ['D_DUTYLOG'] },
      onCompare: (block, sample, same) => { compares.push({ block, sample, same }) },
    }
    T.doc('positioned')
    ctxExtra = {}
  },
  endingStyled() {
    results.ending = 'open'
    const t0 = performance.now()
    void ui.showEnding('counted', ['x'], undefined, {
      heading: '应到六人',
      styled: [{ text: '一九九九年一月二十日　三〇二', font: 'LongCang', color: '#27408b', write: true }, { text: '现在记下了。' }],
    }).then(() => { results.ending = 'done'; results.endingMs = Math.round(performance.now() - t0) })
  },
  traceFade(text = '许静', fade = true) {
    results.trace = 'open'
    const t0 = performance.now()
    void ui.trace(text, undefined, { fade }).then(() => { results.trace = 'done'; results.traceMs = Math.round(performance.now() - t0) })
  },
  setDocRoute(on: boolean) { docRoute = on },
  incoming() {
    ui.phone.pushChat({ id: 'M_IN_' + Date.now(), thread: 'G_CLASS', from: 'xj', text: '你听见了吗', time: '23:50' })
  },
  sub(text = '熄灯了。', speaker?: string) { ui.subtitle(text, speaker) },
  notify(text = '已自动保存', icon?: 'chat' | 'battery' | 'signal' | 'clock') { ui.notify(text, icon) },
}

declare global {
  interface Window { __ui: unknown; __bus: unknown; __events: unknown; __results: unknown; __marks: unknown; __compares: unknown; __order: unknown; __t: unknown; __ready: boolean }
}
window.__ui = ui
window.__bus = bus
window.__events = events
window.__results = results
window.__marks = marks
window.__compares = compares
window.__order = order
window.__t = T
window.__ready = true

// ---------------------------------------------------------------- dev panel
const panel = document.getElementById('panel')!
const add = (label: string, fn: () => void) => {
  const b = document.createElement('button')
  b.textContent = label
  b.addEventListener('click', e => { e.stopPropagation(); fn() })
  panel.appendChild(b)
  return b
}
const head = (s: string) => { const h = document.createElement('h4'); h.textContent = s; panel.appendChild(h) }
const toggle = add('panel ◂', () => { panel.classList.toggle('hidden') })
toggle.id = 'toggle'
if (params.has('clean')) panel.classList.add('hidden')
head('title')
add('title (new)', () => T.title(false))
add('title (continue)', () => T.title(true))
head('phone')
add('open phone', () => ui.phone.open())
add('open chat app', () => ui.phone.open('chat'))
add('incoming chat', () => T.incoming())
add('recall M5', () => ui.phone.pushChat({ ...MESSAGES[4], recalled: true }))
add('missing image msg', () => T.chat(7))
let ringing = false
add('ring on/off', () => { ringing = !ringing; ui.phone.ring(ringing) })
let flashDisabled = false
add('flashlight disabled', () => { flashDisabled = !flashDisabled; ui.phone.setFlashlight(false, flashDisabled) })
add('battery 12%', () => ui.phone.setBattery(12))
add('signal 0', () => ui.phone.setSignal(0))
head('docs')
for (const p of Object.keys(DOCS)) add(`doc ${p}`, () => T.doc(p))
add('doc laminated (lit)', () => T.doc('laminated', true))
head('overlays')
add('subtitle', () => T.sub('熄灯了。'))
add('subtitle (speaker)', () => T.sub('三零二，周宁。', '宿管'))
add('subtitle off', () => ui.subtitle(null))
add('notify', () => T.notify('已自动保存', 'clock'))
add('notify battery', () => T.notify('电量不足', 'battery'))
add('choice', () => T.choice())
add('choice 6s', () => T.choice(6))
add('trace', () => T.trace())
add('loading 40%', () => ui.showLoading(0.4))
add('loading ∞', () => ui.showLoading(-1))
add('loading off', () => ui.showLoading(null))
add('ending counted', () => T.ending('counted'))
add('ending loop', () => T.ending('loop'))
add('settings', () => ui.openSettings())
let blocked = false
add('input blocked', () => { blocked = !blocked; ui.setInputBlocked(blocked) })
add('view closeup', () => bus.emit('state:view', { view: { kind: 'closeup' } as never }))
head('additions')
add('hour card', () => T.card('一点', '查寝'))
add('hud clock on/off', () => { const s = (ui as unknown as { store: { get(): { hudClock: boolean } } }).store.get(); T.hud(!s.hudClock) })
add('phone 2 (no service)', () => { T.phone2(0); ui.phone.open('chat', 'P_ST') })
add('ring 孙婷', () => ui.phone.ring(true, '孙婷'))
add('doc 21 pages', () => T.doc('long'))
add('doc positioned + compare', () => T.compareDoc())
add('ending styled', () => T.endingStyled())
add('trace fade', () => T.traceFade())
add('view scene', () => bus.emit('state:view', { view: { kind: 'scene' } as never }))
