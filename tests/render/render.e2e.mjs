// Browser checks for src/render (Playwright Chromium, iPad landscape emulation).
// Start Vite first:  npx vite --port 5302 --strictPort
// Run:               node tests/render/render.e2e.mjs [baseUrl] [screenshotDir]
// (needs `playwright` resolvable, e.g. NODE_PATH=$(npm root -g))
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5302'
const SHOTS = process.argv[3] || join(tmpdir(), 'render-shots')
mkdirSync(SHOTS, { recursive: true })

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

/** mean RGB below this (0..255, after grain) counts as a black frame */
const BLACK = 6

async function open(browser, query) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => {
    if (m.type() !== 'error') return
    const t = m.text()
    // the missing-clip test requests a file that doesn't exist on purpose
    if (/404|does_not_exist|nope\./.test(t)) return
    errors.push(t)
  })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await page.goto(`${BASE}/tests/pages/render.html?test${query ? '&' + query : ''}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })
  return { ctx, page, errors }
}

/** run an async renderer call in the page while sampling the presented frame; returns samples + duration */
async function sampled(page, expr, ms = 40) {
  return page.evaluate(async ({ expr, ms }) => {
    const r = window.__r
    const samples = []
    let done = false
    const t0 = performance.now()
    const fn = new Function('r', 'views', 'clips', `return (${expr})`)
    const p = Promise.resolve(fn(r, window.__views, window.__clips)).then(() => { done = true })
    while (!done) {
      const d = r.debug()
      if (d.probe) samples.push({ t: Math.round(performance.now() - t0), mean: d.probe.mean, max: d.probe.max, a: d.display.a, b: d.display.b, mix: d.display.mix })
      await new Promise(res => setTimeout(res, ms))
    }
    await p
    const d = r.debug()
    if (d.probe) samples.push({ t: Math.round(performance.now() - t0), mean: d.probe.mean, max: d.probe.max, a: d.display.a, b: d.display.b, mix: d.display.mix })
    return { samples, ms: performance.now() - t0, current: d.current }
  }, { expr, ms })
}

const minMean = s => Math.min(...s.map(x => x.mean))

async function webglSuite(browser) {
  console.log('webgl2 / synthetic media')
  const { ctx, page, errors } = await open(browser, '')
  await page.evaluate(() => window.__r.setQuality('high'))
  await page.waitForTimeout(400)
  let st = await page.evaluate(() => ({ s: window.__r.stats(), d: window.__r.debug() }))
  check(st.s.backend === 'webgl2', `backend webgl2 (${st.s.backend})`)
  check(st.d.backing[0] === 2360 && st.d.backing[1] === 1640, `backing store 2360x1640 at dpr 2 / high (${st.d.backing})`)
  await page.evaluate(() => window.__r.setQuality('medium'))
  await page.waitForTimeout(300)
  st = await page.evaluate(() => window.__r.debug())
  check(st.backing[0] === 1770, `medium quality scales backing to 0.75 (${st.backing})`)
  await page.evaluate(() => window.__r.setQuality('auto'))
  await page.screenshot({ path: `${SHOTS}/01-view-dark.png` })

  // geometry: cover fit + parallax round trip
  const geo = await page.evaluate(() => {
    const r = window.__r
    const pts = [[0.5, 0.5], [0.1, 0.2], [0.9, 0.8], [0.3, 0.42]]
    return pts.map(([x, y]) => {
      const s = r.frameToScreen(x, y)
      const f = r.screenToFrame(s[0], s[1])
      return { x, y, s, f }
    })
  })
  const maxErr = Math.max(...geo.map(g => (g.f ? Math.hypot(g.f[0] - g.x, g.f[1] - g.y) : 1)))
  check(maxErr < 0.003, `screenToFrame ∘ frameToScreen round trip (max err ${maxErr.toFixed(5)})`)
  const top = await page.evaluate(() => window.__r.screenToFrame(590, 0))
  check(top && top[1] > 0.02 && top[1] < 0.08, `cover fit crops the top on a 1.44:1 screen (y at top edge = ${top && top[1].toFixed(3)})`)

  // flashlight: drag over the bus, isLit, lightOnly reveal
  await page.evaluate(() => window.__r.setFlashlight({ on: true }))
  const [sx, sy] = await page.evaluate(() => window.__r.frameToScreen(0.3, 0.42))
  await page.evaluate(([x, y]) => {
    window.__bus.emit('input:drag', { x: x - 200, y, phase: 'start' })
    window.__bus.emit('input:drag', { x, y, phase: 'move' })
  }, [sx, sy])
  await page.waitForTimeout(700)
  const fl = await page.evaluate(() => ({ g: window.__r.getFlashlight(), litIn: window.__r.isLit(0.3, 0.42), litOut: window.__r.isLit(0.9, 0.9) }))
  check(fl.g.on && Math.abs(fl.g.x - 0.3) < 0.02 && Math.abs(fl.g.y - 0.42) < 0.02, `input:drag moves the beam (${fl.g.x.toFixed(3)}, ${fl.g.y.toFixed(3)})`)
  check(fl.g.radius > 0.15 && fl.g.radius < 0.25, `beam radius ≈ 0.2 (${fl.g.radius})`)
  check(fl.litIn && !fl.litOut, `isLit inside the beam only (${fl.litIn}/${fl.litOut})`)
  await page.screenshot({ path: `${SHOTS}/02-flashlight.png` })
  // in-scene text is part of the WebGL picture (gltext.ts), not DOM elements over it
  const tx = await page.evaluate(() => ({ dom: document.querySelectorAll('.r7-text').length, gl: window.__r.debug().text.gl }))
  check(tx.dom === 0 && !!tx.gl && tx.gl.overlays.includes('t_note') && tx.gl.overlays.includes('t_wall') && tx.gl.boxes === 0,
    `in-scene text drawn inside the compositor (dom ${tx.dom}, gl ${JSON.stringify(tx.gl)})`)

  // transition: never a black frame
  const tr = await sampled(page, `r.transition(clips.T_ROOM_COR, views.B, { onStart: t => (window.__onStart = t) })`)
  const onStart = await page.evaluate(() => window.__onStart)
  check(tr.current === 'V_COR', `transition lands on the target (${tr.current})`)
  check(tr.samples.length > 5, `sampled ${tr.samples.length} frames during the transition`)
  check(minMean(tr.samples) > BLACK, `no black frame during transition (min mean ${minMean(tr.samples).toFixed(1)})`)
  check(tr.samples.some(s => (s.a || '').startsWith('clip:') || (s.b || '').startsWith('clip:')), 'the clip was composited')
  check(typeof onStart === 'number' && onStart > 0, `onStart called (${onStart && Math.round(onStart)})`)
  check(tr.ms > 1500 && tr.ms < 6000, `transition took ${Math.round(tr.ms)} ms`)
  await page.screenshot({ path: `${SHOTS}/03-after-transition.png` })

  // turns
  const tl = await sampled(page, `r.turn(views.A, 'left')`)
  check(minMean(tl.samples) > BLACK && tl.current === 'V_ROOM', `turn left (${Math.round(tl.ms)} ms, min mean ${minMean(tl.samples).toFixed(1)})`)
  const midTurn = page.evaluate(() => window.__r.turn(window.__views.B, 'back'))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SHOTS}/04-turn-back-mid.png` })
  await midTurn
  const tr2 = await sampled(page, `r.turn(views.A, 'right', 450)`)
  check(tr2.current === 'V_ROOM' && minMean(tr2.samples) > BLACK, 'turn right lands')

  // walk / fade / black moves
  const wk = await sampled(page, `r.move(views.B, 'walk')`)
  check(wk.current === 'V_COR' && minMean(wk.samples) > BLACK, `walk move (${Math.round(wk.ms)} ms)`)
  const fd = await sampled(page, `r.showView(views.A, 'fade')`)
  check(fd.current === 'V_ROOM' && minMean(fd.samples) > BLACK, 'fade showView')
  const bk = await sampled(page, `r.move(views.B, 'black')`)
  check(bk.current === 'V_COR' && minMean(bk.samples) <= BLACK + 4, `'black' move goes through black (min ${minMean(bk.samples).toFixed(1)})`)

  // missing clip → walk fallback, still never black
  const t0 = Date.now()
  const ms = await sampled(page, `r.transition(clips.MISSING, views.A)`)
  check(ms.current === 'V_ROOM', 'missing clip falls back and lands')
  check(Date.now() - t0 < 5000, `fallback is quick (${Date.now() - t0} ms)`)
  check(minMean(ms.samples) > BLACK, `no black frame on fallback (min ${minMean(ms.samples).toFixed(1)})`)

  // back whip: a dark dip, never black
  const bw = await sampled(page, `r.turn(views.B, 'back')`)
  check(bw.current === 'V_COR' && minMean(bw.samples) > BLACK, `back whip dips without going black (min ${minMean(bw.samples).toFixed(1)}, ${Math.round(bw.ms)} ms)`)
  await page.evaluate(() => window.__r.showView(window.__views.A, 'cut'))

  // same view again: no re-render, resolves at once
  const same = await sampled(page, `r.showView(views.A, 'fade')`)
  check(same.ms < 400 && same.current === 'V_ROOM', `same-view showView is a no-op (${Math.round(same.ms)} ms)`)

  // missing still / depth: neutral texture, no stall
  const miss = await sampled(page, `r.showView({ ...views.A, id: 'V_MISSING', still: 'tests/pages/media/nope.webp', depth: 'tests/pages/media/nope.depth.png', lightOnly: [], loop: undefined }, 'fade')`)
  check(miss.current === 'V_MISSING' && miss.ms < 5000, `missing still degrades without stalling (${Math.round(miss.ms)} ms)`)
  check(minMean(miss.samples) > 1, 'missing still is not a black hole')
  await page.evaluate(() => window.__r.showView(window.__views.B, 'cut'))

  // overlay + base clip
  await page.evaluate(() => window.__r.showView(window.__views.B, 'cut'))
  const ov = await sampled(page, `r.playClip(clips.O_FIGURE, { layer: 'overlay' })`)
  check(ov.ms > 1500 && ov.ms < 7000, `overlay clip plays to its end (${Math.round(ov.ms)} ms)`)
  const bc = await sampled(page, `r.playClip(clips.T_ROOM_COR, { layer: 'base' })`)
  check(minMean(bc.samples) > BLACK && bc.ms > 1500, `base clip plays without black (${Math.round(bc.ms)} ms)`)
  await page.evaluate(() => window.__r.showView(window.__views.A, 'fade'))

  // hints
  await page.click('text=Hints')
  await page.waitForTimeout(300)
  const hintCount = await page.evaluate(() => document.querySelectorAll('.r7-hints polygon, .r7-hints path').length)
  check(hintCount >= 6, `hint outlines + arrows drawn (${hintCount})`)
  await page.screenshot({ path: `${SHOTS}/05-hints.png` })
  await page.click('text=Hints')

  // effects
  const fx = await page.evaluate(async () => {
    const r = window.__r
    const t0 = performance.now()
    await Promise.all(['flash', 'shake', 'glitch', 'heartbeat'].map(k => r.effect(k, { dur: 400 })))
    return performance.now() - t0
  })
  check(fx > 350 && fx < 1500, `effects resolve on time (${Math.round(fx)} ms)`)
  const breath = page.evaluate(() => window.__r.effect('breath'))
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${SHOTS}/06-breath.png` })
  await breath
  const gl = page.evaluate(() => window.__r.effect('glitch', { dur: 1200, strength: 1 }))
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${SHOTS}/07-glitch.png` })
  await gl
  const fo = await sampled(page, `r.effect('fadeOut', { dur: 300 })`)
  const held = await page.evaluate(() => new Promise(r => setTimeout(() => r(window.__r.debug().probe), 300)))
  check(held && held.mean <= BLACK, `fadeOut holds black (${held && held.mean.toFixed(1)})`)
  await page.evaluate(() => window.__r.effect('fadeIn', { dur: 300 }))
  await page.waitForTimeout(150)
  const back = await page.evaluate(() => window.__r.debug().probe)
  check(back && back.mean > BLACK, `fadeIn restores (${back && back.mean.toFixed(1)})`)
  void fo

  // CCTV
  await page.evaluate(() => window.__r.setCctv({ view: window.__views.B, name: '监控 03  三楼走廊', time: '2019-01-19 02:13:44', overlay: window.__clips.O_FIGURE }))
  await page.waitForTimeout(1300)
  const label = await page.evaluate(() => ({ name: document.querySelector('.r7-cctv-name')?.textContent, time: document.querySelector('.r7-cctv-time')?.textContent }))
  check(label.name && label.name.includes('监控 03'), `CCTV name label (${label.name})`)
  check(label.time && /^2019-01-19 02:13:4[4-9]$/.test(label.time), `CCTV timestamp ticks (${label.time})`)
  check(!/[A-Za-z]/.test((label.name || '') + (label.time || '')), 'CCTV label has no Latin letters')
  await page.screenshot({ path: `${SHOTS}/08-cctv.png` })
  const off = await sampled(page, `r.setCctv(null)`)
  check(off.current === 'V_ROOM', 'CCTV off returns to the view')

  // flash image
  const fi = page.evaluate(() => window.__r.flashImage(window.__views.B.still, 500))
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${SHOTS}/09-flash-image.png` })
  await fi

  // soak: repeated navigation must not leak scenes, video slots or textures
  const soak = await page.evaluate(async () => {
    const r = window.__r
    const { A, B } = window.__views
    const c = window.__clips
    let maxVideos = 0
    let maxScenes = 0
    for (let i = 0; i < 6; i++) {
      await r.transition(c.T_ROOM_COR, B)
      await r.turn(A, i % 2 ? 'left' : 'right')
      void r.playClip(c.O_FIGURE, { layer: 'overlay' })
      await r.move(B, 'walk')
      await r.showView(A, 'fade')
      const s = r.stats()
      maxVideos = Math.max(maxVideos, s.videos)
      maxScenes = Math.max(maxScenes, r.debug().scenes)
    }
    return { maxVideos, maxScenes, s: r.stats(), d: r.debug() }
  })
  check(soak.maxVideos <= 6, `soak: video slots stay ≤ 6 (${soak.maxVideos})`)
  check(soak.maxScenes <= 3 && soak.d.scenes <= 2, `soak: scenes released (max ${soak.maxScenes}, now ${soak.d.scenes})`)
  check(soak.s.textureMB < 160, `soak: textures ${soak.s.textureMB} MB`)
  check(soak.d.current === 'V_ROOM', 'soak: ends on the expected view')

  // memory / stats
  st = await page.evaluate(() => ({ s: window.__r.stats(), d: window.__r.debug() }))
  check(st.s.textureMB > 1 && st.s.textureMB < 160, `texture memory within budget (${st.s.textureMB} MB, ${st.s.textures} textures)`)
  check(st.s.videos <= 6, `≤ 6 video elements hold a src (${st.s.videos})`)
  check(st.d.scenes <= 3, `scenes are released (${st.d.scenes} alive)`)
  const vids = await page.evaluate(() => [...document.querySelectorAll('video')].map(v => ({ inDom: document.contains(v), muted: v.muted, inline: v.playsInline, preload: v.preload })))
  check(vids.every(v => v.inDom && v.muted && v.inline && v.preload === 'auto'), `video elements are muted playsinline preload=auto and in the DOM (${vids.length})`)

  check(errors.length === 0, `no console errors (${errors.join(' | ')})`)
  await ctx.close()
}

async function domSuite(browser) {
  console.log('dom fallback')
  const { ctx, page, errors } = await open(browser, 'render=dom')
  const s = await page.evaluate(() => window.__r.stats())
  check(s.backend === 'dom', `backend dom (${s.backend})`)
  await page.waitForTimeout(600)
  await page.evaluate(() => window.__r.setFlashlight({ on: true, x: 0.3, y: 0.42 }))
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${SHOTS}/10-dom-flashlight.png` })
  const domText = await page.evaluate(() => ({
    els: [...document.querySelectorAll('.r7-text')].map(e => e.textContent),
    masks: [...document.querySelectorAll('.r7-text-group:not(.r7-text-glow)')].map(g => getComputedStyle(g).webkitMaskImage || getComputedStyle(g).maskImage),
    gl: window.__r.debug().text.gl,
  }))
  check(domText.els.includes('她还在') && domText.gl === null, `the DOM fallback keeps the DOM text layer (${domText.els.length} elements)`)
  check(domText.masks.every(m => m && m.includes('radial-gradient')), 'DOM text groups are masked to the beam')
  const tr = page.evaluate(() => window.__r.transition(window.__clips.T_ROOM_COR, window.__views.B))
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${SHOTS}/11-dom-transition-mid.png` })
  await tr
  const cur = await page.evaluate(() => window.__r.debug().current)
  check(cur === 'V_COR', `dom transition lands (${cur})`)
  await page.evaluate(() => window.__r.turn(window.__views.A, 'left'))
  await page.evaluate(() => window.__r.setCctv({ view: window.__views.B, name: '监控 01  一楼大厅', time: '2019-01-19 03:01:02' }))
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/12-dom-cctv.png` })
  await page.evaluate(() => window.__r.setCctv(null))
  check(errors.length === 0, `no console errors (${errors.join(' | ')})`)
  await ctx.close()
}

async function contentSuite(browser) {
  console.log('bundled content')
  const { ctx, page, errors } = await open(browser, 'src=content')
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${SHOTS}/13-content-view.png` })
  const hasT = await page.evaluate(() => !!window.__clips.T_AB)
  if (hasT) {
    const tr = await sampled(page, `r.transition(clips.T_AB, views.B)`)
    check(minMean(tr.samples) > BLACK, `content transition without black frames (min ${minMean(tr.samples).toFixed(1)})`)
    await page.screenshot({ path: `${SHOTS}/14-content-after-transition.png` })
  }
  check(errors.length === 0, `no console errors (${errors.join(' | ')})`)
  await ctx.close()
}

const browser = await chromium.launch()
try {
  await webglSuite(browser)
  await domSuite(browser)
  await contentSuite(browser)
} catch (err) {
  failures.push('exception: ' + (err && err.message))
  console.error(err)
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall render checks passed')
process.exit(failures.length ? 1 : 0)
