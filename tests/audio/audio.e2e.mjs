// Browser checks for src/audio (Playwright Chromium, iPad landscape emulation).
// Start Vite first:  npx vite --config tests/audio/vite.e2e.config.mjs --port 5304 --strictPort
//                    (no HMR/watch: edits elsewhere in the tree can't reload the page mid-run)
// Run:               node tests/audio/audio.e2e.mjs [baseUrl]
// Audio output can't be heard here; this checks graph creation, signal flow (bus meters), timing,
// state transitions and that nothing throws.
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5304'
const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}
const wait = ms => new Promise(r => setTimeout(r, ms))

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
const warnings = []
page.on('console', m => {
  const t = m.text()
  if (m.type() === 'error') {
    // the missing-file tests request files that don't exist on purpose
    if (/404|does_not_exist|__missing/.test(t)) return
    errors.push(t)
  } else if (m.type() === 'warning' && t.includes('[audio]')) warnings.push(t)
})
page.on('pageerror', e => errors.push('pageerror: ' + e.message))

await page.goto(`${BASE}/tests/pages/audio.html`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })

const ev = (fn, arg) => page.evaluate(fn, arg)
const info = () => ev(() => window.__audio.debugInfo())
const buses = async () => { await ev(() => window.__audio.debugBuses()); await wait(120); return ev(() => window.__audio.debugBuses()) }
const sources = () => ev(() => window.__audio.debugSources())
/** average a bus level over a short window */
const busAvg = async (bus, ms = 600) => {
  let s = 0, n = 0
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { s += (await ev(() => window.__audio.debugBuses()))[bus]; n++; await wait(40) }
  return s / n
}

console.log('init / unlock')
let i = await info()
check(i.state === 'suspended' || i.state === 'running', `context created at init (${i.state})`)
check(i.sampleRate > 0, `sample rate ${i.sampleRate}`)
await page.tap('#unlock')
await page.waitForFunction(() => window.__audio.unlocked, null, { timeout: 5000 }).catch(() => {})
i = await info()
check(i.state === 'running' && i.unlocked, `running after unlock tap (${i.state})`)

console.log('location + ambience')
const locs = await ev(() => window.__bundle.locations.map(l => ({ id: l.id, space: l.space, views: l.views.length })))
check(locs.length >= 1, `content has locations (${locs.map(l => l.id).join(', ')})`)
await ev(id => window.__page.enter(window.__bundle.locations.find(l => l.id === id)), locs[0].id)
await wait(1800)
i = await info()
check(i.location === locs[0].id, `location set (${i.location})`)
check(i.space === locs[0].space, `reverb space = ${locs[0].space} (${i.space})`)
check(i.reverb && i.reverb.slots.some(s => s.space === locs[0].space && s.gain > 0.05), `convolver crossfaded in (${JSON.stringify(i.reverb)})`)
let src = await sources()
check(src.length >= 2, `active sources after enter (${src.map(s => s.sound).join(', ')})`)
check(i.layers.filter(l => l.playing).length >= 2, `layers playing (${i.layers.filter(l => l.playing).length})`)
let b = await buses()
const ambLevel = await busAvg('amb')
check(ambLevel > 0.0005, `signal on amb bus (${ambLevel.toFixed(4)})`)
check(b.master > 0.0005 || (await busAvg('master')) > 0.0005, `signal at master`)
check(i.streams >= 1, `streamed bed(s) via media elements (${i.streams})`)

console.log('yaw rotation')
const occId = await ev(() => window.__page.occSound)
const findOcc = list => list.find(s => s.sound === occId && s.dist > 2)
let before = findOcc(await sources())
check(!!before, `test source placed (${occId} at az ${before && before.az.toFixed(1)})`)
const y0 = (await info()).yaw
await ev(() => window.__page.turn(90))
await wait(200)
const mid = await info()
check(mid.yaw !== y0 && Math.abs(((mid.yaw - y0) % 360 + 360) % 360 - 90) > 1, `yaw animating mid-turn (${y0} -> ${mid.yaw.toFixed(1)})`)
await wait(450)
const after = findOcc(await sources())
const expectAz = ((before.az - 90 + 540) % 360) - 180
check(after && Math.abs(after.az - expectAz) < 0.5, `source azimuth swung by -90 (${before.az.toFixed(1)} -> ${after && after.az.toFixed(1)})`)

console.log('occlusion')
check(before.occlusion > 0.8, `flag-linked occlusion closed (${before.occlusion})`)
await ev(() => window.__page.setFlag(window.__page.OCC_FLAG, true))
await wait(100)
check(findOcc(await sources()).occlusion === 0, `door open -> occlusion 0`)
await ev(() => window.__page.setFlag(window.__page.OCC_FLAG, false))
await wait(100)
check(findOcc(await sources()).occlusion > 0.8, `door closed again`)

console.log('one-shots')
const oneShots = await ev(() => window.__bundle.sounds.filter(s => !s.loop && s.bus === 'sfx').map(s => s.id))
if (oneShots.length) {
  const r = await ev(async id => {
    const h = window.__audio.play(id, { at: { az: 45, dist: 1.5 } })
    if (!h) return { ok: false }
    const t0 = performance.now()
    const seen = window.__audio.debugSources().some(s => s.sound === id)
    await h.ended
    return { ok: true, seen, ms: performance.now() - t0 }
  }, oneShots[0])
  check(r.ok && r.seen, `play(${oneShots[0]}) returns a handle and shows on the radar`)
  check(r.ms > 50 && r.ms < 10000, `one-shot ended after ${Math.round(r.ms)} ms`)
  const delayed = await ev(async id => {
    const h = window.__audio.play(id, { delay: 0.5 })
    const t0 = performance.now()
    await h.ended
    return performance.now() - t0
  }, oneShots[0])
  check(delayed > 500, `delay: cue started on the audio clock (${Math.round(delayed)} ms total)`)
}
const miss = await ev(async () => {
  const h = window.__audio.play('__missing')
  if (!h) return 'null'
  await Promise.race([h.ended, new Promise(r => setTimeout(r, 4000))])
  return 'ended'
})
check(miss === 'ended', `missing file: handle ends, no crash (${miss})`)
const missStream = await ev(async () => {
  const h = window.__audio.play('__missing_stream', { loop: true })
  if (!h) return 'null'
  const r = await Promise.race([h.ended.then(() => 'ended'), new Promise(r => setTimeout(() => r('timeout'), 5000))])
  return r
})
check(missStream === 'ended', `missing streamed loop: ends on media error (${missStream})`)
check(await ev(() => window.__audio.play('__nope') === null), `unknown sound id -> null`)
check(warnings.some(w => w.includes('__does_not_exist')), 'missing file warned once')

console.log('footsteps')
const surf = await ev(() => (window.__bundle.locations[0].surface ?? 'tile'))
await ev(s => window.__audio.footsteps(s, 4, 1.6), surf)
await wait(150)
const steps = (await sources()).filter(s => s.sound === 'step_' + surf)
check(steps.length >= 3, `footsteps scheduled (${steps.length})`)

console.log('voice')
const firstLine = await ev(() => window.__bundle.voice[0]?.id ?? null)
if (firstLine) {
  const r = await ev(async id => {
    const subs = []
    const t0 = performance.now()
    await window.__audio.say(id, (t, sp) => subs.push({ t, sp, at: Math.round(performance.now() - t0) }))
    return { subs, ms: performance.now() - t0, speakers: window.__audio.debugInfo().speakers.length }
  }, firstLine)
  check(r.subs.length >= 2 && r.subs[0].t && r.subs[r.subs.length - 1].t === null, `say(${firstLine}) subtitles: ${JSON.stringify(r.subs)}`)
  check(r.ms > 200, `say resolved at line end (${Math.round(r.ms)} ms)`)
  check(r.speakers >= 1, `PA routed through location speakers (${r.speakers})`)
  for (const id of ['__vo_whisper', '__vo_phone', '__vo_muffled', '__vo_left']) {
    const res = await ev(async lid => {
      const p = window.__audio.say(lid)
      await new Promise(r => setTimeout(r, 120))
      const s = window.__audio.debugSources().find(x => x.sound === lid)
      await p
      return s ? { dist: s.dist, az: s.az, occ: s.occlusion } : null
    }, id)
    check(!!res, `voice fx ${id} plays (${JSON.stringify(res)})`)
    if (id === '__vo_whisper') check(res && res.dist <= 0.6, 'whisper is close')
    if (id === '__vo_muffled') check(res && res.occ >= 0.8, 'muffled is occluded')
  }
}
const so = await ev(async () => {
  const subs = []
  const t0 = performance.now()
  await window.__audio.say('__vo_subonly', t => subs.push(t))
  return { subs, ms: performance.now() - t0 }
})
check(so.subs.length === 3 && so.subs[2] === null && so.ms > 2300 && so.ms < 7000, `missing voice file: timed subtitles only (${JSON.stringify(so)})`)
check(await ev(async () => { await window.__audio.say('__no_line'); return true }), 'unknown line resolves')

console.log('tension')
await ev(() => window.__audio.setTension(1))
await wait(2600)
let t = (await info()).tension
check(t.value > 0.9, `tension eased to ${t.value.toFixed(3)} in ~2.5 s`)
check(t.heartbeat === 'sample' && t.breath === 'sample' && t.drone, `heartbeat/breath samples + drone (${JSON.stringify(t)})`)
const sfxLevel = await busAvg('sfx', 800)
check(sfxLevel > 0.0005, `tension layer audible on sfx bus (${sfxLevel.toFixed(4)})`)
const ambHigh = await busAvg('amb', 600)
await ev(() => { window.__page.setTensionSamples(false); window.__audio.setTension(0.95) })
await wait(1500)
t = (await info()).tension
check(t.heartbeat === 'procedural' && t.breath === 'procedural', `procedural heartbeat/breath without samples (${t.heartbeat}/${t.breath})`)
const sfxProc = await busAvg('sfx', 1200)
check(sfxProc > 0.0005, `procedural tension audible (${sfxProc.toFixed(4)})`)
await ev(() => { window.__page.setTensionSamples(true); window.__audio.setTension(0) })
await wait(2500)
const ambLow = await busAvg('amb', 600)
check(ambLow > ambHigh, `ambience thinned at high tension (${ambHigh.toFixed(4)} < ${ambLow.toFixed(4)})`)

console.log('silence')
const ambBefore = await busAvg('amb', 500)
const sil = ev(async () => { const t0 = performance.now(); await window.__audio.silence(2.5); return performance.now() - t0 })
await wait(1700)
const ambDuring = await busAvg('amb', 500)
const silMs = await sil
check(ambDuring < ambBefore * 0.45, `silence ducks ambience (${ambBefore.toFixed(4)} -> ${ambDuring.toFixed(4)})`)
check(silMs >= 2450 && silMs < 3500, `silence resolves after its duration (${Math.round(silMs)} ms)`)
await wait(2500)
const ambAfter = await busAvg('amb', 500)
check(ambAfter > ambDuring * 1.5, `recovers after silence (${ambAfter.toFixed(4)})`)

console.log('location change')
if (locs.length > 1) {
  await ev(id => window.__page.enter(window.__bundle.locations.find(l => l.id === id)), locs[1].id)
  await wait(300)
  i = await info()
  check(i.space === locs[1].space, `space -> ${locs[1].space} (${i.space})`)
  const both = i.reverb.slots.filter(s => s.space).length
  check(both === 2, `two convolvers during the crossfade (${JSON.stringify(i.reverb.slots)})`)
  await wait(1700)
  i = await info()
  check(i.reverb.slots.filter(s => s.space).length === 1, `old convolver released after the crossfade`)
  src = await sources()
  check(src.length >= 1 && i.location === locs[1].id, `new location layers (${src.map(s => s.sound).join(', ')})`)
  // same location again = no restart
  const layerKeys = list => list.filter(s => s.key.includes('~')).map(s => s.key).sort()
  const keysBefore = layerKeys(await sources())
  await ev(id => window.__audio.setLocation(window.__bundle.locations.find(l => l.id === id), () => true, () => undefined), locs[1].id)
  await wait(200)
  const keysAfter = layerKeys(await sources())
  check(keysBefore.length > 0 && keysBefore.every(k => keysAfter.includes(k)), `same location id keeps layers running (${keysBefore.length} kept: ${keysBefore.every(k => keysAfter.includes(k))})`)
}

console.log('streamed loop crossfade')
{
  // a fresh streamed bed, watched across its loop point (beds here are ~20 s long)
  const bed = await ev(() => (window.__bundle.sounds.find(s => s.stream && s.loop) || {}).id || null)
  if (bed) {
    await ev(() => window.__audio.stopAll(0.05))
    await wait(400)
    const dur = await ev(async id => {
      const s = window.__bundle.sounds.find(x => x.id === id)
      const a = new Audio()
      a.src = s.files[0].startsWith('/') ? s.files[0] : '/' + s.files[0]
      await new Promise(r => { a.onloadedmetadata = r; a.onerror = r; setTimeout(r, 4000) })
      return a.duration
    }, bed)
    await ev(id => { window.__bedHandle = window.__audio.play(id, { loop: true }) }, bed)
    const t0 = Date.now()
    let maxPlaying = 0, sawTwo = 0, minLevel = 1, sum = 0, n = 0
    while (Date.now() - t0 < Math.min(40, dur + 4) * 1000) {
      const d = await info()
      maxPlaying = Math.max(maxPlaying, d.media.playing)
      if (d.media.busy >= 2) sawTwo++
      const lv = (await ev(() => window.__audio.debugBuses())).amb
      if (Date.now() - t0 > 1500) { minLevel = Math.min(minLevel, lv); sum += lv; n++ }
      await wait(150)
    }
    const avg = sum / Math.max(1, n)
    const d = await info()
    check(dur > 6 && sawTwo > 0 && maxPlaying === 2, `two elements overlap at the loop point (duration ${dur.toFixed(1)} s, samples with 2 busy: ${sawTwo})`)
    check(d.media.busy === 1, `back to one element after the crossfade (${d.media.busy})`)
    check(minLevel > avg * 0.25, `no dropout across the loop (min ${minLevel.toFixed(4)} vs avg ${avg.toFixed(4)})`)
    await ev(() => window.__bedHandle && window.__bedHandle.stop(0.1))
  }
}

console.log('real IR override (ir_<space> content sound)')
{
  const r = await ev(async () => {
    const b = window.__bundle
    const fake = b.sounds.find(s => !s.stream && !s.loop && s.bus === 'sfx')
    if (!fake) return null
    window.__audio.loadContent([...b.sounds, { id: 'ir_office', files: [fake.files[0]], bus: 'sfx' }], b.voice)
    await new Promise(r => setTimeout(r, 300))
    window.__audio.setLocation({ ...b.locations[0], id: '__office', space: 'office' }, () => true, () => undefined)
    await new Promise(r => setTimeout(r, 1600))
    const i = window.__audio.debugInfo()
    window.__page.loadAll()
    return i.reverb
  })
  check(!r || r.slots.some(s => s.space === 'office' || s.space === 'office:file'), `office reverb active (${JSON.stringify(r)})`)
  await wait(1300)
  const r2 = await info()
  check(!r || r2.reverb.slots.some(s => s.space === 'office:file' && s.gain > 0.05), `real IR file crossfaded in (${JSON.stringify(r2.reverb)})`)
}

console.log('offline IR render')
for (const sp of ['room', 'corridor', 'stairwell', 'rooftop']) {
  const r = await ev(s => window.__page.offlineIrTest(s), sp)
  check(r.ok, `OfflineAudioContext convolver ${sp}: len ${r.length}, early ${r.early.toExponential(2)} late ${r.late.toExponential(2)}`)
}

console.log('visibility / interruption')
await ev(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
})
await wait(400)
i = await info()
check(i.state === 'suspended', `suspended while hidden (${i.state})`)
await ev(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
})
await wait(400)
i = await info()
check(i.state === 'running', `resumed on return (${i.state})`)
// suspend behind the engine's back (like an iOS interruption): the next touch resumes
await ev(() => window.__audio.context.suspend())
await wait(800)
await page.tap('#sub')
await wait(400)
i = await info()
check(i.state === 'running', `next touch resumes after an external suspend (${i.state})`)

console.log('stopAll')
await ev(() => window.__audio.stopAll(0.3))
await wait(900)
i = await info()
check(i.sources === 0 && i.layers.length === 0, `stopAll clears sources (${i.sources}) and layers (${i.layers.length})`)
check(i.buffers.bytes > 0 && i.buffers.bytes <= i.buffers.budget, `decoded buffers within budget (${(i.buffers.bytes / 1e6).toFixed(2)} MB)`)
// navigating within the same location after stopAll (no setLocation call) brings the ambience back
await ev(() => { const l = window.__bundle.locations[0]; window.__audio.setLocation(l, () => true, () => undefined); window.__audio.stopAll(0.1) })
await wait(400)
await ev(() => window.__audio.setViewSounds(window.__bundle.locations[0].views[0].sounds ?? []))
await wait(600)
i = await info()
check(i.layers.length > 0 && i.layers.some(l => l.playing) && i.location === locs[0].id, `same-location navigation after stopAll restores ambience (${i.layers.length} layers)`)
await ev(() => window.__audio.stopAll(0.1))
await wait(300)

console.log('errors')
check(errors.length === 0, `no page errors (${errors.length})`)
for (const e of errors) console.log('    ' + e)

await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} FAILED`)
  process.exit(1)
}
console.log('\nall audio checks passed')
