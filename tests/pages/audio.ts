/**
 * Manual + automated test page for src/audio.
 *   /tests/pages/audio.html          uses the bundled content (whatever locations/sounds/voice exist)
 * Adds a few synthetic test entries on top (a missing file, voice-fx variants of the first voice line, a
 * flag-linked occluded source). Exposes window.__audio, __bus, __bundle, __flags, __page and __ready for Playwright.
 */
import { createBus } from '../../src/core/bus'
import { evaluateCondition } from '../../src/core/conditions'
import { loadBundledContent } from '../../src/content/loader'
import type { Condition, ContentBundle, Location, Primitive, Sound, SoundPlacement, VoiceLine } from '../../src/content/schema'
import { createAudioEngine } from '../../src/audio'
import { generateImpulse, spaceParams } from '../../src/audio/impulse'

const bus = createBus()
const audio = createAudioEngine(bus)
const bundle: ContentBundle = loadBundledContent()
const flags: Record<string, Primitive> = { ...(bundle.game?.start?.flags ?? {}) }
const OCC_FLAG = '__test_door_open'

const getFlag = (f: string) => flags[f]
const evaluate = (c?: Condition) => evaluateCondition(c, { getFlag, hour: bundle.game?.start?.hour ?? '23:00', minute: 0, visited: [], seen: [], loop: 0 })

// ------------------------------------------------------------------ synthetic test content
const firstVoice = bundle.voice[0]
const testSounds: Sound[] = [
  { id: '__missing', files: ['assets/audio/__does_not_exist.m4a'], bus: 'sfx' },
  { id: '__missing_stream', files: ['assets/audio/__does_not_exist_bed.m4a'], bus: 'amb', loop: true, stream: true },
]
const testVoice: VoiceLine[] = []
if (firstVoice) {
  testVoice.push(
    { ...firstVoice, id: '__vo_whisper', at: undefined, fx: 'whisper', speaker: '？' },
    { ...firstVoice, id: '__vo_phone', at: 'inner', fx: 'phone' },
    { ...firstVoice, id: '__vo_muffled', at: { az: 120, dist: 3 }, fx: 'muffled' },
    { ...firstVoice, id: '__vo_left', at: { az: -90, el: 0, dist: 1.5 }, fx: 'none' },
  )
}
testVoice.push({ id: '__vo_subonly', file: 'assets/audio/vo/__missing_line.m4a', speaker: '测试', text: '这句没有音频文件，只显示字幕。', subs: [{ t: 0, text: '这句没有音频文件，' }, { t: 1.2, text: '只显示字幕。' }], duration: 2.4 })

let withTensionSamples = true
function loadAll(): void {
  const sounds = [...bundle.sounds, ...testSounds].filter(s => withTensionSamples || (s.id !== 'heartbeat' && s.id !== 'player_breath'))
  audio.loadContent(sounds, [...bundle.voice, ...testVoice])
}
loadAll()

/** a loop sound to place behind a flag-linked "door" */
const occSound = bundle.sounds.find(s => s.loop && !s.stream && s.bus !== 'ui' && s.id !== 'heartbeat' && s.id !== 'player_breath')

let currentLoc: Location | null = null
let viewIndex = 0
let yaw = 0

function viewSounds(loc: Location, i: number): SoundPlacement[] {
  const v = loc.views[i]
  const list = [...(v?.sounds ?? [])]
  if (occSound) list.push({ sound: occSound.id, at: { az: 90, el: 0, dist: 2.5 }, gain: 0.8, occlusion: { flag: OCC_FLAG, closed: 0.85, open: 0 } })
  return list
}

function enter(loc: Location, i = 0): void {
  currentLoc = loc
  viewIndex = i
  const v = loc.views[i]
  yaw = v?.yaw ?? 0
  audio.setLocation(loc, evaluate, getFlag)
  audio.setYaw(yaw)
  audio.setViewSounds(viewSounds(loc, i))
  render()
}

function turn(delta: number): void {
  yaw = ((yaw + delta) % 360 + 360) % 360
  audio.setYaw(yaw, 450)
}

function setFlag(f: string, v: Primitive): void {
  flags[f] = v
  bus.emit('state:flag', { flag: f, value: v })
  audio.refresh()
}

// ------------------------------------------------------------------ UI
const $controls = document.getElementById('controls')!
const $sub = document.getElementById('sub')!
const $info = document.getElementById('info')!
const $log = document.getElementById('log')!
const radar = document.getElementById('radar') as HTMLCanvasElement

bus.on('dev:log', ({ msg }) => {
  $log.textContent = (msg + '\n' + ($log.textContent ?? '')).slice(0, 4000)
})

function section(title: string): HTMLElement {
  const s = document.createElement('section')
  const h = document.createElement('h2')
  h.textContent = title
  const row = document.createElement('div')
  row.className = 'row'
  s.append(h, row)
  $controls.append(s)
  return row
}

function button(row: HTMLElement, label: string, fn: () => void, id?: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.textContent = label
  if (id) b.id = id
  b.addEventListener('click', fn)
  row.append(b)
  return b
}

function slider(row: HTMLElement, label: string, min: number, max: number, step: number, value: number, fn: (v: number) => void, id?: string): HTMLInputElement {
  const l = document.createElement('label')
  l.textContent = label
  const r = document.createElement('input')
  r.type = 'range'
  r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(value)
  if (id) r.id = id
  r.addEventListener('input', () => fn(Number(r.value)))
  l.append(r)
  row.append(l)
  return r
}

let locRow: HTMLElement
function render(): void {
  locRow.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.loc === currentLoc?.id))
}

function build(): void {
  const r0 = section('context')
  button(r0, 'Unlock audio', () => { void audio.unlock() }, 'unlock')
  button(r0, 'Stop all', () => audio.stopAll(1))

  locRow = section('locations')
  for (const loc of bundle.locations) {
    const b = button(locRow, `${loc.id} (${loc.space})`, () => enter(loc))
    b.dataset.loc = loc.id
  }

  const rv = section('views / yaw')
  button(rv, '◀ turn left', () => turn(-90))
  button(rv, 'turn right ▶', () => turn(90))
  button(rv, 'turn back', () => turn(180))
  button(rv, 'next view', () => { if (currentLoc) enter(currentLoc, (viewIndex + 1) % currentLoc.views.length) })

  const r1 = section('one-shots')
  for (const s of bundle.sounds.filter(s => !s.loop && s.bus !== 'amb')) {
    button(r1, s.id, () => {
      const az = Math.round(Math.random() * 360 - 180)
      audio.play(s.id, { at: { az, el: 0, dist: 1.5 + Math.random() * 2 } })
    })
  }
  button(r1, 'missing file', () => { audio.play('__missing') })
  button(r1, 'unknown id', () => { audio.play('__nope') })
  const surface = () => currentLoc?.surface ?? 'tile'
  button(r1, 'footsteps ×4', () => audio.footsteps(surface(), 4, 1.8))

  const r2 = section('voice')
  for (const v of [...bundle.voice, ...testVoice]) {
    button(r2, v.id.replace(/^__vo_/, 'fx:'), () => { void audio.say(v.id, (t, sp) => { $sub.textContent = t ? (sp ? sp + '：' : '') + t : '' }) })
  }

  const r3 = section('tension / silence / occlusion')
  slider(r3, 'tension', 0, 1, 0.01, 0, v => audio.setTension(v), 'tension')
  button(r3, 'silence 3 s', () => { void audio.silence(3) })
  const occ = button(r3, 'door closed', () => {
    const open = !flags[OCC_FLAG]
    setFlag(OCC_FLAG, open)
    occ.textContent = open ? 'door open' : 'door closed'
    occ.classList.toggle('on', open)
  }, 'occ')
  const proc = button(r3, 'tension: samples', () => {
    withTensionSamples = !withTensionSamples
    loadAll()
    proc.textContent = withTensionSamples ? 'tension: samples' : 'tension: procedural'
  })

  const r4 = section('volumes')
  for (const k of ['master', 'amb', 'sfx', 'voice', 'music'] as const) {
    slider(r4, k, 0, 1, 0.01, 0.9, () => {
      const vals = Object.fromEntries(['master', 'amb', 'sfx', 'voice', 'music'].map(n => [n, Number((document.getElementById('vol_' + n) as HTMLInputElement).value)]))
      audio.setVolumes(vals as { master: number; amb: number; sfx: number; voice: number; music: number })
    }, 'vol_' + k)
  }
}

const BUS_COLORS: Record<string, string> = { amb: '#4f8fd6', sfx: '#e0a33b', voice: '#e05858', music: '#9a6ee0', ui: '#7fbf7f' }

function drawRadar(): void {
  const ctx = radar.getContext('2d')
  if (!ctx) return
  const W = radar.width
  const c = W / 2
  const scale = (W / 2 - 20) / 8 // 8 m radius
  ctx.clearRect(0, 0, W, W)
  ctx.strokeStyle = 'rgba(255,255,255,.08)'
  ctx.lineWidth = 2
  for (let r = 2; r <= 8; r += 2) { ctx.beginPath(); ctx.arc(c, c, r * scale, 0, Math.PI * 2); ctx.stroke() }
  // listener cone (always up = facing)
  ctx.fillStyle = 'rgba(255,255,255,.06)'
  ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, 8 * scale, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.beginPath(); ctx.arc(c, c, 6, 0, Math.PI * 2); ctx.fill()
  for (const s of audio.debugSources()) {
    const d = s.dist || 0.6
    const a = (s.az * Math.PI) / 180
    const x = c + Math.sin(a) * d * scale
    const y = c - Math.cos(a) * d * scale
    const lvl = Math.min(1, s.level * 6)
    ctx.fillStyle = BUS_COLORS[s.bus] ?? '#ccc'
    ctx.globalAlpha = 0.35 + 0.65 * lvl
    ctx.beginPath(); ctx.arc(x, y, 7 + 12 * lvl, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 1
    if (s.occlusion > 0.05) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 9 + 12 * lvl, 0, Math.PI * 2); ctx.stroke() }
    ctx.fillStyle = '#cfd8e3'
    ctx.font = '18px ui-monospace, Menlo, monospace'
    ctx.fillText(s.sound, x + 12, y - 8)
  }
}

let lastInfo = 0
function frame(t: number): void {
  drawRadar()
  if (t - lastInfo > 250) {
    lastInfo = t
    const i = audio.debugInfo()
    const b = audio.debugBuses()
    const lv = Object.entries(b).map(([k, v]) => `${k.padEnd(6)} ${'█'.repeat(Math.min(30, Math.round(v * 120))).padEnd(30)} ${v.toFixed(3)}`).join('\n')
    $info.textContent = [
      `state ${i.state}  unlocked ${i.unlocked}  sr ${i.sampleRate}`,
      `loc ${i.location}  space ${i.space}  yaw ${i.yaw.toFixed(1)}`,
      `tension ${JSON.stringify(i.tension)}`,
      `buffers ${JSON.stringify(i.buffers)}`,
      `sources ${i.sources}  streams ${i.streams}  pools ${i.pools}`,
      `reverb ${JSON.stringify(i.reverb)}`,
      '', lv, '',
      ...i.layers.map(l => `${l.on ? '●' : '○'} ${l.playing ? '▶' : ' '} ${l.key}`),
    ].join('\n')
  }
  requestAnimationFrame(frame)
}

/** render an impulse through a procedural IR offline and report envelope stats (Playwright) */
async function offlineIrTest(space: string): Promise<{ ok: boolean; length: number; peak: number; early: number; late: number }> {
  const p = spaceParams(space)
  if (!p) return { ok: false, length: 0, peak: 0, early: 0, late: 0 }
  const sr = 48000
  const ch = generateImpulse(p, sr, space)
  const len = ch[0]!.length + sr / 2
  const ctx = new OfflineAudioContext(2, len, sr)
  const ir = ctx.createBuffer(2, ch[0]!.length, sr)
  ch.forEach((c, i) => ir.getChannelData(i).set(c))
  const conv = ctx.createConvolver()
  conv.normalize = true
  conv.buffer = ir
  const imp = ctx.createBuffer(1, 1, sr)
  imp.getChannelData(0)[0] = 1
  const src = ctx.createBufferSource()
  src.buffer = imp
  src.connect(conv).connect(ctx.destination)
  src.start(0)
  const out = await ctx.startRendering()
  const d = out.getChannelData(0)
  let peak = 0
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]!))
  const rms = (a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += d[i]! * d[i]!; return Math.sqrt(s / Math.max(1, b - a)) }
  const n = ch[0]!.length
  const early = rms(0, Math.floor(n * 0.15))
  const late = rms(Math.floor(n * 0.85), n)
  return { ok: peak > 0 && early > late * 10, length: n, peak, early, late }
}

build()
void audio.init().then(() => {
  requestAnimationFrame(frame)
  const w = window as unknown as Record<string, unknown>
  w.__audio = audio
  w.__bus = bus
  w.__bundle = bundle
  w.__flags = flags
  w.__page = { enter, turn, setFlag, OCC_FLAG, occSound: occSound?.id ?? null, offlineIrTest, loadAll, setTensionSamples: (on: boolean) => { withTensionSamples = on; loadAll() } }
  w.__ready = true
})
