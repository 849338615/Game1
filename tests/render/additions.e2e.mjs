// Browser checks for the WP-PRES render additions (docs/ENGINE_ADDITIONS.md P1–P6), Playwright Chromium,
// iPad landscape emulation. Start Vite first:  npx vite --port 5302 --strictPort --bypass-lock
// Run:  node tests/render/additions.e2e.mjs [baseUrl] [screenshotDir]   (NODE_PATH=$(npm root -g))
// Synthetic media: tests/pages/media/gen.mjs + gen-additions.mjs.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5302'
const SHOTS = process.argv[3] || join(tmpdir(), 'render-additions-shots')
mkdirSync(SHOTS, { recursive: true })
const M = 'tests/pages/media/'

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

async function open(browser, query = '') {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await page.goto(`${BASE}/tests/pages/render.html?test&clean${query ? '&' + query : ''}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })
  await page.evaluate(() => {
    document.getElementById('panel')?.classList.add('hidden')
    document.getElementById('stats').style.display = 'none'
    window.__r.setQuality('high')
    // mean RGB of a frame rect read back from the (preserved) drawing buffer; blocks: per-block means
    window.__px = (rect, blocks = 1) => {
      const c = document.getElementById('game')
      const o = document.createElement('canvas')
      o.width = c.width
      o.height = c.height
      const g = o.getContext('2d', { willReadFrequently: true })
      g.drawImage(c, 0, 0)
      const k = c.width / c.clientWidth
      const [x0, y0] = window.__r.frameToScreen(rect[0], rect[1])
      const [x1, y1] = window.__r.frameToScreen(rect[2], rect[3])
      const X = Math.max(0, Math.round(x0 * k)), Y = Math.max(0, Math.round(y0 * k))
      const W = Math.max(1, Math.round((x1 - x0) * k)), H = Math.max(1, Math.round((y1 - y0) * k))
      const d = g.getImageData(X, Y, W, H).data
      const out = []
      for (let by = 0; by < blocks; by++) for (let bx = 0; bx < blocks; bx++) {
        let r = 0, gg = 0, b = 0, n = 0
        for (let y = Math.floor(by * H / blocks); y < Math.floor((by + 1) * H / blocks); y++) {
          for (let x = Math.floor(bx * W / blocks); x < Math.floor((bx + 1) * W / blocks); x++) {
            const i = (y * W + x) * 4
            r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++
          }
        }
        out.push([r / n, gg / n, b / n])
      }
      return blocks === 1 ? out[0] : out
    }
    window.__wait = ms => new Promise(res => setTimeout(res, ms))
  })
  await page.waitForTimeout(300)
  return { ctx, page, errors }
}

const lum = c => (c[0] + c[1] + c[2]) / 3

async function suite(browser) {
  const { ctx, page, errors } = await open(browser)

  // ------------------------------------------------------------ P1: variant fade timing
  console.log('P1 fade timing')
  const fade = await page.evaluate(async () => {
    const r = window.__r
    await r.showView(window.__views.A, 'cut')
    const B = window.__views.B
    const samples = []
    const t0 = performance.now()
    let done = false
    const p = r.showView(B, 'fade', { fadeMs: 3000 }).then(() => { done = true })
    while (!done) {
      const d = r.debug().display
      samples.push({ t: performance.now() - t0, mix: d.mix, b: d.b })
      await window.__wait(50)
    }
    await p
    return { samples, ms: performance.now() - t0 }
  })
  // the dissolve starts once B's still has decoded: time it from the first frame that shows B
  const first = fade.samples.find(s => s.b)
  const near = first ? fade.samples.filter(s => s.b && s.t - first.t > 1400 && s.t - first.t < 1650) : []
  const mixAt = near.length ? near[Math.floor(near.length / 2)].mix : -1
  const span = first ? fade.ms - first.t : 0
  check(span > 2850 && span < 3500, `fadeMs 3000 dissolve took ${Math.round(span)} ms`)
  check(mixAt > 0.35 && mixAt < 0.65, `display mix ≈ 0.5 at 1.5 s (${mixAt.toFixed(2)})`)
  const cut = await page.evaluate(async () => {
    const r = window.__r
    const seen = []
    let done = false
    const t0 = performance.now()
    const p = r.showView(window.__views.A, 'cut').then(() => { done = true })
    while (!done) { const d = r.debug().display; seen.push(d.b); await window.__wait(16) }
    await p
    return { bs: seen, ms: performance.now() - t0, cur: r.debug().current }
  })
  check(cut.cur === 'V_ROOM' && cut.bs.every(b => b === null) && cut.ms < 1500, `'cut' makes no dissolve (${Math.round(cut.ms)} ms, ${cut.cur})`)

  // ------------------------------------------------------------ P2: scene layers
  console.log('P2 scene layers')
  const RECT = [0.08, 0.1, 0.36, 0.42]
  const lightTest = await page.evaluate(async RECT => {
    const r = window.__r
    const A = window.__views.A
    await r.showView({ ...A, id: 'V_LAYERS', layers: [] }, 'cut')
    await window.__wait(500)
    const before = window.__px(RECT)
    await r.showView({ ...A, id: 'V_LAYERS', layers: [{ id: 'sign', kind: 'light', rect: RECT, color: '#ffffff', glow: 0.4, active: true, in: 0.2 }] }, 'fade')
    await window.__wait(700)
    const after = window.__px(RECT)
    const litIn = r.isLit((RECT[0] + RECT[2]) / 2, (RECT[1] + RECT[3]) / 2)
    const litOut = r.isLit(0.9, 0.9)
    return { before, after, litIn, litOut, layers: r.debug().layers }
  }, RECT)
  check(lum(lightTest.after) > lum(lightTest.before) * 1.6, `a light rect is brighter in a dark scene (${lum(lightTest.before).toFixed(1)} → ${lum(lightTest.after).toFixed(1)})`)
  check(lightTest.litIn && !lightTest.litOut, `isLit inside an active light layer only (${lightTest.litIn}/${lightTest.litOut})`)
  await page.screenshot({ path: `${SHOTS}/p2-light.png` })

  const inPlace = await page.evaluate(async RECT => {
    const r = window.__r
    const A = window.__views.A
    const bs = []
    let done = false
    const t0 = performance.now()
    const p = r.showView({ ...A, id: 'V_LAYERS', layers: [{ id: 'sign', kind: 'light', rect: RECT, color: '#ffffff', glow: 0.4, active: false, out: 0.5 }] }, 'fade').then(() => { done = true })
    while (!done) { bs.push(r.debug().display.b); await window.__wait(10) }
    await p
    const ms = performance.now() - t0
    // follow the fade: debug() computes alpha from the clock, so slow frames don't skew it
    const seen = []
    const f0 = performance.now()
    for (let i = 0; i < 40; i++) {
      const l = r.debug().layers.find(x => x.id === 'sign')
      seen.push({ t: performance.now() - f0, a: l ? l.alpha : 0 })
      if (!l || l.alpha <= 0.001) break
      await window.__wait(40)
    }
    return { ms, bs, seen }
  }, RECT)
  check(inPlace.ms < 300 && inPlace.bs.every(b => b === null), `a layer-only update does not cross-dissolve (${Math.round(inPlace.ms)} ms)`)
  const mids = inPlace.seen.filter(x => x.a > 0.05 && x.a < 0.95)
  const gone = inPlace.seen.find(x => x.a <= 0.001)
  check(mids.length > 0, `the layer ramps out (alphas ${inPlace.seen.slice(0, 6).map(x => x.a.toFixed(2)).join(' ')})`)
  check(gone && gone.t > 250 && gone.t < 900, `over its \`out\` of 0.5 s (gone after ${gone ? Math.round(gone.t + inPlace.ms) : '–'} ms)`)

  const strobe = await page.evaluate(async RECT => {
    const r = window.__r
    await r.showView({ ...window.__views.A, id: 'V_LAYERS', layers: [{ id: 'js3', kind: 'light', rect: RECT, pattern: 'strobe', rate: 3, strength: 1.4, in: 0, out: 0, active: true }] }, 'fade')
    const vals = []
    for (let i = 0; i < 14; i++) { vals.push(window.__px(RECT)); await window.__wait(55) }
    return vals.map(v => (v[0] + v[1] + v[2]) / 3)
  }, RECT)
  const sMin = Math.min(...strobe)
  const sMax = Math.max(...strobe)
  check(sMax - sMin > 25, `a strobe differs between frames (${sMin.toFixed(1)} … ${sMax.toFixed(1)})`)

  const SNOW = [0.5, 0.12, 0.9, 0.5]
  const OUT = [0.05, 0.55, 0.4, 0.9]
  const snow = await page.evaluate(async ({ SNOW, OUT }) => {
    const r = window.__r
    // a lit view, so flakes read clearly against the wall
    await r.showView({ ...window.__views.A, id: 'V_SNOW', dark: { mode: 'none' }, layers: [{ id: 'snow', kind: 'snow', rect: SNOW, wind: 0.6, strength: 1.5, active: true }] }, 'cut')
    await window.__wait(400)
    const a1 = window.__px(SNOW, 12), b1 = window.__px(OUT, 12)
    await window.__wait(600)
    const a2 = window.__px(SNOW, 12), b2 = window.__px(OUT, 12)
    const diff = (x, y) => x.reduce((s, c, i) => s + Math.abs(c[0] - y[i][0]) + Math.abs(c[1] - y[i][1]) + Math.abs(c[2] - y[i][2]), 0) / x.length
    return { inside: diff(a1, a2), outside: diff(b1, b2) }
  }, { SNOW, OUT })
  check(snow.inside > 1.2 && snow.inside > snow.outside * 3, `snow changes inside its rect over time, not outside (${snow.inside.toFixed(2)} vs ${snow.outside.toFixed(2)})`)
  await page.screenshot({ path: `${SHOTS}/p2-snow.png` })

  const kinds = await page.evaluate(async () => {
    const r = window.__r
    await r.showView({ ...window.__views.A, id: 'V_KINDS', layers: [
      { id: 'steam', kind: 'steam', rect: [0.4, 0.3, 0.6, 0.75], strength: 1, active: true },
      { id: 'dust', kind: 'dust', active: true },
      { id: 'frost', kind: 'frost', rect: [0.62, 0.15, 0.95, 0.5], from: 'top', active: true, in: 0 },
      { id: 'exit', kind: 'light', rect: [0.05, 0.05, 0.2, 0.12], color: '#3cff8c', glow: 1, pattern: 'flicker', rate: 7, active: true },
      { id: 'dead', kind: 'light', rect: [0.2, 0.6, 0.35, 0.8], pattern: 'dead', active: true },
    ] }, 'cut')
    await window.__wait(600)
    return r.debug().layers.length
  })
  check(kinds === 5, `steam, dust, frost, flicker and dead layers draw together (${kinds})`)
  await page.screenshot({ path: `${SHOTS}/p2-kinds.png` })

  // ------------------------------------------------------------ P3: text overlays
  // In-scene text is drawn inside the WebGL compositor (gltext.ts): checked through the frame's pixels and the
  // renderer's text-layer stats (the DOM text layer is the ?render=dom fallback's, checked in render.e2e.mjs).
  console.log('P3 text overlays')
  const FOGQ = [0.4, 0.3, 0.6, 0.4]
  const BANNER = [0.1, 0.1, 0.3, 0.16]
  const SIGNQ = [0.7, 0.1, 0.85, 0.15]
  const text = await page.evaluate(async ({ FOGQ, BANNER, SIGNQ }) => {
    const r = window.__r
    const q = [[0.4, 0.3], [0.6, 0.3], [0.6, 0.4], [0.4, 0.4]]
    const base = { ...window.__views.A, layers: [], lightOnly: [], loop: undefined, overlay: undefined, dark: { mode: 'none' } }
    const plain = await (async () => {
      await r.showView({ ...base, id: 'V_PLAIN', text: [] }, 'cut')
      await window.__wait(500)
      return { fog: window.__px(FOGQ, 4), banner: window.__px(BANNER), sign: window.__px(SIGNQ) }
    })()
    await r.showView({ ...base, id: 'V_TEXT', text: [
      { id: 'fog', quad: q, text: '■■■', reveal: 1.2, color: '#000', size: 0.9 },
      { id: 'banner', quad: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.16], [0.1, 0.16]], text: '欢迎回家', bg: '#a3201c', color: '#f2e0b0' },
      { id: 'sign', quad: [[0.7, 0.1], [0.85, 0.1], [0.85, 0.15], [0.7, 0.15]], text: '安全出口', effect: 'glow', color: '#3cff8c' },
    ] }, 'cut')
    await window.__wait(450)
    const mid = { fog: window.__px(FOGQ, 4), gl: r.debug().text.gl }
    await window.__wait(1500)
    const end = { fog: window.__px(FOGQ, 4), banner: window.__px(BANNER), sign: window.__px(SIGNQ), gl: r.debug().text.gl }
    // turn away and back: no second reveal (the text is there at once, no box kept for a write-on)
    await r.showView({ ...window.__views.B }, 'cut')
    await r.showView({ ...base, id: 'V_TEXT', text: [{ id: 'fog', quad: q, text: '■■■', reveal: 1.2, color: '#000', size: 0.9 }] }, 'cut')
    await window.__wait(250)
    const again = { fog: window.__px(FOGQ, 4), gl: r.debug().text.gl }
    return { plain, mid, end, again, revealed: r.debug().text.revealed, dom: document.querySelectorAll('.r7-text').length }
  }, { FOGQ, BANNER, SIGNQ })
  const lumOf = c => (c[0] + c[1] + c[2]) / 3
  // fog quad split 4×4: columns 0..3 left → right; darkening = plain − now
  const colDark = (now, col) => [0, 1, 2, 3].reduce((s, row) => s + lumOf(text.plain.fog[row * 4 + col]) - lumOf(now[row * 4 + col]), 0) / 4
  const midL = colDark(text.mid.fog, 0), midR = colDark(text.mid.fog, 3)
  const endL = colDark(text.end.fog, 0), endR = colDark(text.end.fog, 3)
  check(text.dom === 0, `no DOM text elements on the WebGL backend (${text.dom})`)
  check(midL > midR + 4 && text.mid.gl?.boxes > 0, `the reveal wipes left to right (0.45 s of 1.2 s: left ${midL.toFixed(1)} / right ${midR.toFixed(1)}, boxes ${text.mid.gl?.boxes})`)
  check(endR > 4 && text.end.gl?.boxes === 0, `and wipes open, then frees its boxes (right ${endR.toFixed(1)}, left ${endL.toFixed(1)}, boxes ${text.end.gl?.boxes})`)
  check(colDark(text.again.fog, 3) > 4 && text.again.gl?.boxes === 0, `no replay when the view is shown again (right ${colDark(text.again.fog, 3).toFixed(1)})`)
  check(text.revealed.includes('V_TEXT|fog'), `reveal recorded (${text.revealed})`)
  const bn = text.end.banner
  check(bn[0] > bn[1] * 1.6 && bn[0] > bn[2] * 1.6, `bg paints the banner cloth red (${bn.map(v => v.toFixed(0))} vs ${text.plain.banner.map(v => v.toFixed(0))})`)
  const sg = text.end.sign
  check(sg[1] > sg[0] && sg[1] > sg[2], `glow text is green (${sg.map(v => v.toFixed(0))})`)
  await page.screenshot({ path: `${SHOTS}/p3-text.png` })

  // dark view: emissive text ignores the dark grade, ordinary text is graded with its wall, light-only text only in the beam
  const dark = await page.evaluate(async ({ SIGNQ, BANNER }) => {
    const r = window.__r
    const LOQ = [0.42, 0.62, 0.58, 0.7]
    const v = (id, text) => ({ ...window.__views.A, id, layers: [], lightOnly: [], loop: undefined, overlay: undefined, dark: { mode: 'shader', level: 0.9 }, text })
    const texts = [
      { id: 'banner', quad: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.16], [0.1, 0.16]], text: '欢迎回家', bg: '#f2f2f2', color: '#111' },
      { id: 'sign', quad: [[0.7, 0.1], [0.85, 0.1], [0.85, 0.15], [0.7, 0.15]], text: '安全出口', effect: 'glow', color: '#3cff8c' },
      { id: 'lo', quad: [[0.42, 0.62], [0.58, 0.62], [0.58, 0.7], [0.42, 0.7]], text: '她还在', bg: '#ffffff', color: '#6b1013', lightOnly: true },
    ]
    r.setFlashlight({ on: false })
    await r.showView(v('V_DK0', []), 'cut')
    await window.__wait(500)
    const p0 = { sign: window.__px(SIGNQ), banner: window.__px(BANNER), lo: window.__px(LOQ) }
    await r.showView(v('V_DK1', texts), 'cut')
    await window.__wait(500)
    const p1 = { sign: window.__px(SIGNQ), banner: window.__px(BANNER), lo: window.__px(LOQ) }
    r.setFlashlight({ on: true, x: 0.5, y: 0.66 })
    await window.__wait(900)
    const p2 = { lo: window.__px(LOQ) }
    await r.showView(v('V_DK0', []), 'cut')
    await window.__wait(500)
    const p3 = { lo: window.__px(LOQ) }
    r.setFlashlight({ on: false })
    return { p0, p1, p2, p3 }
  }, { SIGNQ, BANNER })
  const L = lumOf
  check(L(dark.p1.sign) > L(dark.p0.sign) + 12, `glow text stays bright in the dark (${L(dark.p1.sign).toFixed(0)} vs wall ${L(dark.p0.sign).toFixed(0)})`)
  check(L(dark.p1.banner) < 120, `ordinary text and paper take the dark grade (${L(dark.p1.banner).toFixed(0)})`)
  check(Math.abs(L(dark.p1.lo) - L(dark.p0.lo)) < 4, `light-only text is absent outside the beam (${L(dark.p1.lo).toFixed(1)} vs ${L(dark.p0.lo).toFixed(1)})`)
  check(Math.abs(L(dark.p2.lo) - L(dark.p3.lo)) > 6, `and shows in the beam (${L(dark.p2.lo).toFixed(1)} vs bare wall ${L(dark.p3.lo).toFixed(1)})`)


  // ------------------------------------------------------------ P4: DarkSpec.glow
  console.log('P4 dark glow')
  const SIGN = [0.44, 0.2, 0.56, 0.26]
  const glow = await page.evaluate(async ({ M, SIGN }) => {
    const r = window.__r
    const still = M + 'green_patch.webp'
    const mk = (id, g) => ({ ...window.__views.A, id, still, depth: undefined, loop: undefined, lightOnly: [], text: [], layers: [], dark: { mode: 'shader', level: 0.9, glow: g } })
    const hue = c => c[1] / Math.max(1, (c[0] + c[2]) / 2)
    r.preload([still, M + 'green_clip.mp4'])
    await r.showView(mk('V_G0', 0), 'cut')
    await window.__wait(500)
    const still0 = window.__px(SIGN)
    await r.showView(mk('V_G6', 0.6), 'cut')
    await window.__wait(500)
    const still6 = window.__px(SIGN)
    const clip = { id: 'T_GREEN', file: M + 'green_clip.mp4', duration: 2 }
    const during = async g => {
      const samples = []
      let done = false
      const p = r.transition(clip, mk('V_G' + g + 'b', g)).then(() => { done = true })
      while (!done) {
        const d = r.debug().display
        if ((d.a || '').startsWith('clip:') && !d.b) samples.push(window.__px(SIGN))
        await window.__wait(120)
      }
      await p
      return samples.length ? samples[Math.floor(samples.length / 2)] : null
    }
    await r.showView(mk('V_G0', 0), 'cut')
    const clip0 = await during(0)
    await r.showView(mk('V_G6', 0.6), 'cut')
    const clip6 = await during(0.6)
    return { still0: hue(still0), still6: hue(still6), clip0: clip0 && hue(clip0), clip6: clip6 && hue(clip6), raw6: clip6, raw0: clip0 }
  }, { M, SIGN })
  check(glow.still6 > 1.6 && glow.still6 > glow.still0 * 1.25, `a bright green sign keeps its hue in the dark with glow 0.6 (${glow.still0.toFixed(2)} → ${glow.still6.toFixed(2)})`)
  check(glow.clip6 != null && glow.clip0 != null && glow.clip6 > 1.6 && glow.clip6 > glow.clip0 * 1.25, `… also during a dark transition clip (${glow.clip0?.toFixed(2)} → ${glow.clip6?.toFixed(2)})`)

  // ------------------------------------------------------------ P6: clip end fade, walk focus
  console.log('P6 end fade + focus')
  const endFade = await page.evaluate(async () => {
    const r = window.__r
    await r.showView(window.__views.A, 'cut')
    const clip = { ...window.__clips.T_ROOM_COR, endFade: 0.6 }
    const samples = []
    let done = false
    const t0 = performance.now()
    const p = r.transition(clip, window.__views.B).then(() => { done = true })
    while (!done) { const d = r.debug().display; samples.push({ t: performance.now() - t0, a: d.a, b: d.b, mix: d.mix }); await window.__wait(20) }
    await p
    const end = performance.now() - t0
    const fin = samples.filter(s => (s.a || '').startsWith('clip:') && s.b === 'V_COR')
    return { dur: fin.length ? end - fin[0].t : -1 }
  })
  check(endFade.dur > 450 && endFade.dur < 900, `endFade 0.6 → final crossfade ≈ 600 ms (${Math.round(endFade.dur)} ms)`)

  const walk = await page.evaluate(async () => {
    const r = window.__r
    await r.showView(window.__views.A, 'cut')
    const offs = []
    let done = false
    const p = r.move(window.__views.B, 'walk', { focus: [0.2, 0.25] }).then(() => { done = true })
    while (!done) { const d = r.debug().display; if (d.b) offs.push({ z: d.zoomA, o: d.offA }); await window.__wait(30) }
    await p
    const plain = []
    done = false
    const p2 = r.move(window.__views.A, 'walk').then(() => { done = true })
    while (!done) { const d = r.debug().display; if (d.b) plain.push(d.offA); await window.__wait(30) }
    await p2
    return { offs, plain }
  })
  const deep = walk.offs.filter(x => x.z > 1.1)
  check(deep.length > 0 && deep.every(x => x.o[0] > 0.02 && x.o[1] > 0.01), `the walk zoom heads for the focus (offA ${deep[0] ? deep[0].o.map(v => v.toFixed(3)).join(',') : '–'})`)
  check(walk.plain.every(o => Math.abs(o[0]) < 1e-6 && Math.abs(o[1]) < 1e-6), 'without a focus it zooms on the centre')

  // ------------------------------------------------------------ polish round 1: clip hand-offs
  console.log('R1 clip hand-offs (frame-0 hold, end overlap, layer arrival)')
  const hand = await page.evaluate(async () => {
    const r = window.__r
    const { layerAlpha } = await import('/src/render/layers.ts')
    await r.showView(window.__views.A, 'cut')
    await window.__wait(300)
    const B = { ...window.__views.B, layers: [{ id: 'snow', kind: 'snow', rect: [0.2, 0.1, 0.8, 0.6], active: true }] }
    const clip = window.__clips.T_ROOM_COR
    const el = () => [...document.querySelectorAll('.r7-videos video')].find(v => v.currentSrc.includes(clip.file.split('/').pop()))
    // Sampled inside the engine's own steps, not by polling: in test mode (a pixel probe per frame) a software-GL
    // frame takes ~70 ms, so a polling loop can miss the whole 150 ms dissolve, see the end crossfade a frame late
    // and read the arrival ramp after most of it has run.
    const inSamples = []
    let end = null
    let arrive = -1
    let startAt = null
    const proto = Object.getPrototypeOf(r)
    r.animate = function (ms, fn) {
      return proto.animate.call(this, ms, t => {
        fn(t)
        const d = this.d
        const v = el()
        if (!v) return
        // the view dissolving into the clip (B), then the clip (A) dissolving into the target (B)
        if (d.b?.spec.key.startsWith('clip:')) inSamples.push({ t: v.currentTime, paused: v.paused })
        // (the last step of the end crossfade: the layers are part way up their ramp, not at full strength)
        if (d.a?.spec.key.startsWith('clip:') && d.b?.spec.key === B.id) {
          const st = [...d.b.layers.states.values()].find(x => x.id === 'snow')
          arrive = st ? layerAlpha(st, performance.now() / 1000) : -1
        }
      })
    }
    // the end crossfade starts when the pool reports the overlap time (the target is decoded by then)
    const pool = r.pool
    const whenTime = pool.whenTime
    pool.whenTime = function (entry, at, ms) {
      return whenTime.call(this, entry, at, ms).then(res => {
        end = { res, t: entry.el.currentTime, paused: entry.el.paused, dur: entry.el.duration }
        return res
      })
    }
    try {
      await r.transition(clip, B, { onStart: t => { startAt = t } })
    } finally {
      delete r.animate
      delete pool.whenTime
    }
    await window.__wait(700)
    const later = r.debug().layers.find(l => l.id === 'snow')?.alpha ?? -1
    return { inSamples, end, startAt, arrive, later }
  })
  check(hand.inSamples.length > 0 && hand.inSamples.every(s => s.paused && s.t <= 0.05), `the clip holds on frame 0 while the view dissolves into it (${hand.inSamples.length} samples, max t ${Math.max(0, ...hand.inSamples.map(s => s.t)).toFixed(3)})`)
  check(typeof hand.startAt === 'number' && hand.startAt > 0, 'onStart still reports the clip start')
  check(!!hand.end && hand.end.res === 'time' && !hand.end.paused && hand.end.t < hand.end.dur - 0.02, `the default end crossfade starts while the clip's last frames still play (${hand.end?.res} at t ${hand.end?.t.toFixed(3)} of ${hand.end?.dur.toFixed(2)})`)
  check(hand.arrive >= 0 && hand.arrive < 0.9 && hand.later > 0.99, `the arrival view's layers ramp in instead of popping (${hand.arrive.toFixed(2)} → ${hand.later.toFixed(2)})`)

  // ------------------------------------------------------------ P5: CCTV
  console.log('P5 cctv')
  const cctv = await page.evaluate(async () => {
    const r = window.__r
    await r.showView(window.__views.A, 'cut')
    const B = window.__views.B
    await r.setCctv({ view: B, name: '通道1', time: '2019-01-20 04:44:00', timeAlt: '1999-01-20 04:44:00', altEvery: 0.7 })
    const labels = []
    for (let i = 0; i < 6; i++) { labels.push(r.debug().cctv.label); await window.__wait(350) }
    // a base clip while the monitor is on plays as an overlay; the CCTV look stays
    const during = []
    let done = false
    const p = r.playClip(window.__clips.O_FIGURE, { layer: 'base' }).then(() => { done = true })
    while (!done) { const d = r.debug(); during.push({ on: d.cctv.on, a: d.display.a, ov: d.cctv.overlay }); await window.__wait(100) }
    await p
    const after = r.debug()
    return { split: r.cctvSplit, labels, during, afterOn: after.cctv.on, afterA: after.display.a }
  })
  check(cctv.split === true, 'the WebGL renderer reports cctvSplit')
  const alts = new Set(cctv.labels.map(l => (l || '').slice(0, 4)))
  check(alts.has('2019') && alts.has('1999'), `the label alternates between two stamps (${cctv.labels.join(' | ')})`)
  check(cctv.during.length > 2 && cctv.during.every(s => s.on && (s.a || '').startsWith('cctv:')), 'CCTV stays on during a playClip')
  check(cctv.during.some(s => s.ov), 'the clip plays on the monitor as an overlay')
  check(cctv.afterOn && cctv.afterA.startsWith('cctv:'), 'and after it')

  const split = await page.evaluate(async () => {
    const r = window.__r
    const A = window.__views.A, B = window.__views.B
    const f = (view, name, extra = {}) => ({ view, name, time: '2019-01-20 01:10:00', ...extra })
    await r.setCctv({ ...f(A, '通道1'), split: [f(A, '通道1'), f(B, '通道2', { overlay: window.__clips.O_FIGURE }), f(A, '通道3', { time: '1999-01-20 01:10:00' }), f(B, '通道4', { time: '无信号', noSignal: true })] })
    await window.__wait(700)
    const W = innerWidth, H = innerHeight
    const k = document.getElementById('game').width / W
    const c = document.getElementById('game')
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height
    const g = o.getContext('2d'); g.drawImage(c, 0, 0)
    const quad = (qx, qy) => {
      const w = Math.round(W / 4 * k)
      const d = g.getImageData(Math.round((qx * W / 2 + W / 8) * k), Math.round((qy * H / 2 + H / 8) * k), w, Math.round(H / 4 * k)).data
      let s = 0, n = 0, hf = 0, m = 0
      for (let i = 0; i < d.length; i += 4) {
        const v = (d[i] + d[i + 1] + d[i + 2]) / 3
        s += v; n++
        // high-frequency energy: difference to the pixel 3 to the right (static is noisy at every scale)
        const j = i + 12
        if ((i / 4) % w < w - 3) { hf += Math.abs(v - (d[j] + d[j + 1] + d[j + 2]) / 3); m++ }
      }
      return { mean: s / n, hf: hf / Math.max(1, m) }
    }
    const q = [quad(0, 0), quad(1, 0), quad(0, 1), quad(1, 1)]
    const d = r.debug().cctv
    return { q, d }
  })
  check(split.d.split === 4, `4 split scenes (${split.d.split})`)
  check(split.q.every(x => x.mean > 12), `4 non-black quadrants (${split.q.map(x => x.mean.toFixed(0)).join(', ')})`)
  check(split.d.splitLabels.filter(Boolean).length === 4 && split.d.splitLabels[3] === '无信号', `one label per quadrant (${split.d.splitLabels.join(' | ')})`)
  check(split.q[3].hf > split.q[0].hf * 2, `the dead channel shows static (noise ${split.q[3].hf.toFixed(1)} vs ${split.q[0].hf.toFixed(1)})`)
  await page.screenshot({ path: `${SHOTS}/p5-split.png` })

  // a base clip on the split overview collapses it: the clip shows full frame (the black gaps between the quadrants
  // fill in), the quadrant labels hide, and the split comes back when the clip ends
  const splitClip = await page.evaluate(async () => {
    const r = window.__r
    const c = document.getElementById('game')
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height
    const g = o.getContext('2d')
    // mean luminance of a thin cross along the centre lines (the gaps of the split)
    const gaps = () => {
      g.drawImage(c, 0, 0)
      const W = o.width, H = o.height
      let s = 0, n = 0
      for (const [x, y, w, h] of [[Math.round(W * 0.1), Math.round(H / 2) - 1, Math.round(W * 0.8), 2], [Math.round(W / 2) - 1, Math.round(H * 0.1), 2, Math.round(H * 0.8)]]) {
        const d = g.getImageData(x, y, w, h).data
        for (let i = 0; i < d.length; i += 4) { s += (d[i] + d[i + 1] + d[i + 2]) / 3; n++ }
      }
      return s / n
    }
    const before = gaps()
    const during = []
    let done = false
    const p = r.playClip(window.__clips.T_ROOM_COR, { layer: 'base' }).then(() => { done = true })
    while (!done) {
      const d = r.debug().cctv
      during.push({ drawn: d.splitDrawn, ov: d.overlay, gaps: gaps(), labels: d.splitLabels.filter(Boolean).length })
      await window.__wait(120)
    }
    await p
    await window.__wait(300)
    const after = r.debug().cctv
    return { before, during, afterDrawn: after.splitDrawn, afterGaps: gaps() }
  })
  const up = splitClip.during.filter(x => !x.drawn && x.ov)
  check(splitClip.before < 20, `the split overview has dark gaps (${splitClip.before.toFixed(1)})`)
  check(up.length > 2, `a playClip collapses the split while it plays (${up.length} of ${splitClip.during.length} samples)`)
  check(Math.max(...up.map(x => x.gaps)) > splitClip.before + 20, `and the clip is on screen across the gaps (max ${Math.max(...up.map(x => x.gaps)).toFixed(1)} vs ${splitClip.before.toFixed(1)})`)
  check(splitClip.afterDrawn && splitClip.afterGaps < 20, `the split comes back after the clip (gaps ${splitClip.afterGaps.toFixed(1)})`)

  const nosig = await page.evaluate(async () => {
    const r = window.__r
    await r.setCctv({ view: window.__views.B, name: '通道4', time: '无信号', noSignal: true })
    await window.__wait(400)
    const a = r.debug().cctv
    await window.__wait(1500)
    const b = r.debug().cctv
    await r.setCctv(null)
    const c = r.debug().cctv
    return { a, b, c }
  })
  check(Math.abs(nosig.a.static - 0.9) < 0.02 && Math.abs(nosig.b.static - 0.9) < 0.02, `noSignal holds the static at 0.9 (${nosig.a.static.toFixed(2)})`)
  check(nosig.a.label === '无信号' && nosig.b.label === '无信号', 'and its label does not tick')
  check(!nosig.c.on && nosig.c.static === 0, 'leaving CCTV clears the static')

  // the preload pass keeps the head of an over-long video list and reloads nothing on a repeat pass
  const pass = await page.evaluate(async () => {
    const r = window.__r
    const base = window.__clips.T_ROOM_COR.file
    const plan = Array.from({ length: 10 }, (_, i) => `${base}?p${i}`)
    let loads = 0
    const orig = HTMLMediaElement.prototype.load
    HTMLMediaElement.prototype.load = function () { loads++; return orig.call(this) }
    try {
      r.preload(plan)
      const first = r.debug().videos.map(v => v.path).sort()
      const loads1 = loads
      r.preload(plan)
      r.preload(plan)
      const second = r.debug().videos.map(v => v.path).sort()
      return { first, second, loads1, loads2: loads - loads1, head: plan.slice(0, 3).every(p => first.includes(p)), tail: first.includes(plan[9]) }
    } finally {
      HTMLMediaElement.prototype.load = orig
    }
  })
  check(pass.first.length <= 6 && pass.head && !pass.tail, `an over-long preload keeps the head of the list (${pass.first.length} held)`)
  check(pass.loads2 === 0 && JSON.stringify(pass.first) === JSON.stringify(pass.second), `repeat passes load nothing (${pass.loads2} load() calls)`)

  check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`)
  await ctx.close()
}

async function domSuite(browser) {
  console.log('DOM fallback')
  const { ctx, page, errors } = await open(browser, 'render=dom')
  const r = await page.evaluate(async () => {
    const r = window.__r
    await r.showView(window.__views.A, 'cut')
    const t0 = performance.now()
    const mids = []
    let done = false
    const p = r.showView({ ...window.__views.B, layers: [{ id: 's', kind: 'snow', active: true }] }, 'fade', { fadeMs: 1500 }).then(() => { done = true })
    while (!done) { const d = r.debug().display; if (d.b) mids.push({ t: performance.now() - t0, mix: d.mix }); await window.__wait(40) }
    await p
    return { ms: performance.now() - t0, mids, backend: r.stats().backend, split: r.cctvSplit }
  })
  check(r.backend === 'dom', 'DOM backend')
  check(r.ms > 1400 && r.ms < 2600, `the DOM fallback honours fadeMs (${Math.round(r.ms)} ms)`)
  check(r.split === false, 'the DOM fallback has no split monitor')
  check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`)
  await ctx.close()
}

const browser = await chromium.launch()
try {
  await suite(browser)
  await domSuite(browser)
} catch (e) {
  failures.push(String(e?.stack ?? e))
  console.log('  FAIL ' + (e?.stack ?? e))
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall render addition checks passed')
process.exit(failures.length ? 1 : 0)
