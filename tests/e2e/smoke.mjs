// End-to-end smoke test: the game as an iPad player meets it, against the dev server and the production build.
//
//   node tests/e2e/smoke.mjs              build (vite build), start `vite` on 5310 and `vite preview` on 5311, run both
//   node tests/e2e/smoke.mjs --dev        dev server only          (--prod: production build only)
//   node tests/e2e/smoke.mjs --no-build   reuse the existing dist/ (production run)
//   node tests/e2e/smoke.mjs --query=render=dom   the same route on the DOM fallback renderer
//   SMOKE_DEV_URL=… SMOKE_PROD_URL=…      drive servers that are already running instead of starting them
//
// Playwright Chromium emulating an iPad in landscape (1180×820, touch, isMobile, deviceScaleFactor 2). Every step is a
// real touch (tap, or a CDP touch drag for the flashlight beam). The route is derived from content/ (start view → a
// hotspot that opens a close-up holding a document → back → an exit with a transition clip → turns → phone →
// flashlight → settings → reload and continue → portrait), so it keeps working when the sample content is replaced.
// Views are tracked through the autosave (works in production, where the dev hooks don't exist); in the dev run the
// window.__dorm7 hooks add renderer / audio checks. Screenshots: docs/screenshots/smoke-prod-NN-<step>.png (the dev
// run's go to $TMPDIR/dorm7-smoke unless SMOKE_SHOTS=all).
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const { chromium } = require('playwright')
const sharp = require('sharp')

const args = new Set(process.argv.slice(2))
/** extra URL query, e.g. --query=render=dom runs the whole route on the DOM fallback renderer */
const QUERY = (() => {
  const q = process.argv.slice(2).find(a => a.startsWith('--query='))?.slice('--query='.length)
  return q ? '?' + q.replace(/^\?/, '') : ''
})()
const MODES = args.has('--dev') ? ['dev'] : args.has('--prod') ? ['prod'] : ['dev', 'prod']
// the production run's screenshots are kept in docs/; the dev run's (near-identical) go to a temp folder unless
// SMOKE_SHOTS=all (film grain makes each PNG ~0.6 MB)
const DOC_SHOTS = join(ROOT, 'docs', 'screenshots')
const TMP_SHOTS = join(tmpdir(), 'dorm7-smoke')
const shotDir = m => (m === 'prod' || process.env.SMOKE_SHOTS === 'all' ? DOC_SHOTS : TMP_SHOTS)
mkdirSync(DOC_SHOTS, { recursive: true })
mkdirSync(TMP_SHOTS, { recursive: true })

const W = 1180
const H = 820
/** a frame whose central region has 99th-percentile luminance below this (0..255) shows nothing: "fully black" */
const BLACK_P99 = 8
/** a rendered view must have some visible detail: 99th-percentile luminance above this */
const VISIBLE_P99 = 14

// ================================================================ content (read straight from content/**.json)

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (name.endsWith('.json')) out.push(p)
  }
  return out
}

function loadContent() {
  const dir = join(ROOT, 'content')
  const files = walk(dir).map(p => ({ rel: '/' + relative(dir, p).split('\\').join('/'), data: JSON.parse(readFileSync(p, 'utf8')) }))
  const one = name => files.find(f => f.rel === '/' + name)?.data
  const under = seg => files.filter(f => f.rel.includes(`/${seg}/`)).map(f => f.data)
  const game = one('game.json') ?? {}
  const locations = under('locations')
  const docs = under('docs').flatMap(d => (Array.isArray(d) ? d : [d]))
  const triggers = under('story').flatMap(s => s.triggers ?? [])
  const chat = one('chat.json') ?? { threads: [], messages: [] }
  const voice = one('voice.json') ?? []
  const clips = one('clips.json') ?? []
  const views = new Map()
  for (const loc of locations) for (const v of loc.views ?? []) views.set(v.id, { view: v, location: loc })
  return { game, locations, docs, triggers, chat, voice, clips, views }
}

const C = loadContent()

const isRect = a => Array.isArray(a) && a.length === 4 && typeof a[0] === 'number'
function centre(area) {
  if (isRect(area)) return [(area[0] + area[2]) / 2, (area[1] + area[3]) / 2]
  const xs = area.map(p => p[0])
  const ys = area.map(p => p[1])
  return [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length]
}
function inArea(area, x, y) {
  if (isRect(area)) return x >= area[0] && x <= area[2] && y >= area[1] && y <= area[3]
  let inside = false
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const [xi, yi] = area[i]
    const [xj, yj] = area[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside
  }
  return inside
}

/** the 4:3 frame is cover-fitted to the viewport (same maths as the renderer, minus the small parallax offset) */
function frameToScreen(fx, fy, w = W, h = H) {
  const s = Math.max(w / 4, h / 3)
  const fw = 4 * s
  const fh = 3 * s
  return [(w - fw) / 2 + fx * fw, (h - fh) / 2 + fy * fh]
}
function screenToFrame(x, y, w = W, h = H) {
  const s = Math.max(w / 4, h / 3)
  const fw = 4 * s
  const fh = 3 * s
  return [(x - (w - fw) / 2) / fw, (y - (h - fh) / 2) / fh]
}

const free = c => !c.when && !c.needsLight

/** the route through the content */
function planRoute() {
  const start = C.game.start?.view
  const startView = C.views.get(start)?.view
  if (!startView) throw new Error(`content: start view "${start}" not found`)
  let hotspot = null
  let docSpot = null
  for (const h of startView.hotspots ?? []) {
    if (!h.closeup || !free(h)) continue
    const cu = C.views.get(h.closeup)?.view
    const d = cu?.hotspots?.find(x => x.doc && free(x) && C.docs.some(doc => doc.id === x.doc))
    if (d) { hotspot = h; docSpot = d; break }
  }
  const doc = docSpot ? C.docs.find(d => d.id === docSpot.doc) : null
  const docTrigger = doc ? C.triggers.find(t => t.on === 'docClosed' && t.target === doc.id) : null
  const sayAction = docTrigger?.actions?.find(a => a.do === 'say')
  const subAction = docTrigger?.actions?.find(a => a.do === 'subtitle')
  const voiceLine = sayAction ? C.voice.find(v => v.id === sayAction.line) : null
  const exits = (startView.exits ?? []).filter(e => C.views.has(e.to) && !e.when)
  const exit = exits.find(e => e.clip && C.clips.some(c => c.id === e.clip)) ?? exits[0] ?? null
  const clip = exit?.clip ? C.clips.find(c => c.id === exit.clip) : null
  const startChats = C.triggers.filter(t => t.on === 'start').flatMap(t => t.actions ?? []).filter(a => a.do === 'chat').map(a => C.chat.messages.find(m => m.id === a.message)).filter(Boolean)
  const startSubtitle = C.triggers.filter(t => t.on === 'start').flatMap(t => t.actions ?? []).some(a => a.do === 'subtitle' || a.do === 'say')
  let loopTurn = null
  for (const dir of ['left', 'right']) {
    const to = startView.turns?.[dir]
    const v = to ? C.views.get(to)?.view : null
    const lc = v?.loop?.clip ? C.clips.find(c => c.id === v.loop.clip) : null
    if (lc?.file) { loopTurn = { dir, to, file: lc.file }; break }
  }
  return { start, startView, hotspot, docSpot, doc, docTrigger, expectedSub: voiceLine?.text ?? subAction?.text ?? null, exit, clip, startChats, startSubtitle, loopTurn }
}

const R = planRoute()

// ================================================================ servers

const children = []
function killAll() {
  for (const c of children) {
    try { process.kill(-c.pid, 'SIGTERM') } catch { try { c.kill('SIGTERM') } catch { /* gone */ } }
  }
}
process.on('exit', killAll)
process.on('SIGINT', () => { killAll(); process.exit(130) })

async function waitHttp(url, ms = 40000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url)
      if (r.ok) return true
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 250))
  }
  return false
}

async function startServer(label, viteArgs, port) {
  const bin = join(ROOT, 'node_modules', '.bin', 'vite')
  const child = spawn(bin, [...viteArgs, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' },
  })
  children.push(child)
  let log = ''
  child.stdout.on('data', d => { log += d })
  child.stderr.on('data', d => { log += d })
  const url = `http://127.0.0.1:${port}`
  if (!(await waitHttp(url + '/'))) {
    console.error(`${label} server did not start on ${port}:\n${log}`)
    throw new Error(`${label} server failed`)
  }
  return url
}

// ================================================================ checks

const failures = []
let mode = ''
function check(cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(`[${mode}] ${msg}`) }
  return !!cond
}
const note = msg => console.log('  ..   ' + msg)
const sleep = ms => new Promise(r => setTimeout(r, ms))

/** luminance statistics of a screenshot region (CSS px); region defaults to the central 80 %. `warm` is mean(R − B) */
async function lum(buf, region) {
  const img = sharp(buf).removeAlpha()
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true })
  const sx = info.width / W
  const sy = info.height / H
  const r = region ?? { x: W * 0.1, y: H * 0.1, w: W * 0.8, h: H * 0.8 }
  const x0 = Math.max(0, Math.round(r.x * sx))
  const y0 = Math.max(0, Math.round(r.y * sy))
  const x1 = Math.min(info.width, Math.round((r.x + r.w) * sx))
  const y1 = Math.min(info.height, Math.round((r.y + r.h) * sy))
  const hist = new Uint32Array(256)
  let sum = 0
  let warm = 0
  let n = 0
  const step = Math.max(1, Math.round(2 * sx))
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * info.width + x) * info.channels
      const v = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
      hist[v]++
      sum += v
      warm += data[i] - data[i + 2]
      n++
    }
  }
  let acc = 0
  let p99 = 0
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.99) { p99 = v; break } }
  return { mean: n ? sum / n : 0, warm: n ? warm / n : 0, p99 }
}

const fast = page => page.screenshot({ type: 'jpeg', quality: 70, scale: 'css' })
let shotNo = 0
/** CSS-pixel screenshot, palette-quantised (film grain makes full-colour PNGs ~1.3 MB each) */
async function shot(page, name) {
  shotNo++
  const file = join(shotDir(mode), `smoke-${mode}-${String(shotNo).padStart(2, '0')}-${name}.png`)
  const buf = await page.screenshot({ scale: 'css' })
  await sharp(buf).png({ palette: true, colours: 96, effort: 6, dither: 0.6 }).toFile(file)
  return file
}

const save = page => page.evaluate(() => {
  try { return JSON.parse(localStorage.getItem('dorm7.save.v1') || 'null') } catch { return null }
})

/** wait until the autosave says the player stands in `id` (written ~1.2 s after a navigation finished) */
/** the new-game prologue: black title cards that hold the input; a returning player taps through them */
async function skipPrologue(page, ms = 30000) {
  const t0 = Date.now()
  let seen = false
  while (Date.now() - t0 < ms) {
    const up = await page.evaluate(() => !!document.querySelector('[data-ui="hour-card"]'))
    if (up) { seen = true; await sleep(1150); await page.touchscreen.tap(W / 2, H / 2).catch(() => {}) }
    else if (seen || Date.now() - t0 > 4000) break
    await sleep(200)
  }
  await sleep(600)
  return seen && !(await page.evaluate(() => !!document.querySelector('[data-ui="hour-card"]')))
}

async function waitForView(page, id, ms = 20000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const s = await save(page)
    if (s?.state?.view === id) return true
    await sleep(150)
  }
  return false
}

async function visible(page, sel) {
  return page.evaluate(s => {
    const el = document.querySelector(s)
    if (!el) return false
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05 && !el.classList.contains('gone')
  }, sel)
}
async function waitVisible(page, sel, ms = 10000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (await visible(page, sel)) return true
    await sleep(100)
  }
  return false
}
async function waitGone(page, sel, ms = 10000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (!(await visible(page, sel))) return true
    await sleep(100)
  }
  return false
}

/** visible UI text must not contain Latin letters (dev tools excluded) */
async function latinInUi(page) {
  return page.evaluate(() => {
    const root = document.getElementById('ui')
    if (!root) return ''
    const txt = root.innerText || ''
    const m = txt.match(/[A-Za-z]+/g)
    return m ? m.slice(0, 5).join(' ') : ''
  })
}

async function noScroll(page) {
  return page.evaluate(() => {
    const d = document.documentElement
    return d.scrollWidth <= innerWidth + 1 && d.scrollHeight <= innerHeight + 1 && scrollX === 0 && scrollY === 0
  })
}

/** a tap point inside a turn zone that is not covered by an exit or hotspot of `view` */
function zonePoint(view, dir) {
  const areas = [...(view.exits ?? []), ...(view.hotspots ?? [])].map(a => a.area)
  const sx = dir === 'left' ? W * 0.05 : W * 0.95
  for (const fy of [0.5, 0.35, 0.65, 0.2, 0.75, 0.12]) {
    const sy = H * fy
    const [fx, ffy] = screenToFrame(sx, sy)
    if (!areas.some(a => inArea(a, fx, ffy))) return [sx, sy]
  }
  return null
}

/** finger drag through CDP touch events (pointerType 'touch', like an iPad) */
async function touchDrag(cdp, from, to, steps = 12) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1], id: 1 }] })
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps
    const y = from[1] + ((to[1] - from[1]) * i) / steps
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] })
    await sleep(25)
  }
  await sleep(120)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

// ================================================================ the run

async function run(browser, base, m) {
  mode = m
  shotNo = 0
  for (const dir of [DOC_SHOTS, TMP_SHOTS]) {
    for (const f of readdirSync(dir)) if (f.startsWith(`smoke-${m}-`) && f.endsWith('.png')) rmSync(join(dir, f))
  }
  const dev = m === 'dev'
  console.log(`\n=== ${m}: ${base}  (screenshots: ${shotDir(m).startsWith(ROOT) ? relative(ROOT, shotDir(m)) : shotDir(m)})`)
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const errors = []
  const warnings = []
  const bad = []
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
    else if (msg.type() === 'warning' && !/GL Driver Message/.test(msg.text())) warnings.push(msg.text())
  })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('response', r => {
    if (r.status() >= 400 && r.url().startsWith(base)) bad.push(`${r.status()} ${r.url().slice(base.length)}`)
  })
  page.on('requestfailed', r => {
    const f = r.failure()?.errorText ?? ''
    // media elements abort range requests when released / re-seeked: not an error
    if (/ERR_ABORTED/.test(f)) return
    if (r.url().startsWith(base)) bad.push(`failed ${r.url().slice(base.length)} ${f}`)
  })

  try {
    // ---------------------------------------------------------------- title
    console.log('title')
    await page.goto(base + '/' + QUERY, { waitUntil: 'load' })
    check(await waitVisible(page, '[data-ui="start"]', 30000), 'title screen shows the start button')
    check(!(await visible(page, '[data-ui="rotate"]')), 'no rotate overlay in landscape')
    check(await noScroll(page), 'page fills the screen without scrolling')
    const latinTitle = await latinInUi(page)
    check(!latinTitle, `no Latin letters on the title screen${latinTitle ? ` (${latinTitle})` : ''}`)
    if (!dev) {
      const pwa = await page.evaluate(async () => ({
        manifest: !!document.querySelector('link[rel="manifest"]'),
        sw: 'serviceWorker' in navigator ? !!(await navigator.serviceWorker.getRegistration()) || !!(await Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(() => r(false), 6000))])) : false,
      }))
      check(pwa.manifest, 'web app manifest linked')
      check(pwa.sw, 'service worker registered')
    }
    await shot(page, 'title')

    // ---------------------------------------------------------------- start
    console.log('start')
    await page.tap('[data-ui="start"]')
    check(await waitGone(page, '.ui-title', 10000), 'title screen leaves after the tap')
    const isFs = () => page.evaluate(() => !!(document.fullscreenElement || document.webkitFullscreenElement))
    check(await isFs(), 'the start tap entered fullscreen')
    if (R.startSubtitle) check(await waitVisible(page, '[data-ui="subtitle"]', 9000), 'opening subtitle appears')
    check(await waitForView(page, R.start), `first view ${R.start} entered (autosave written)`)
    check(await skipPrologue(page), 'the prologue cards show and a tap moves through them')
    if (dev) {
      const st = await page.evaluate(() => ({ unlocked: window.__dorm7?.audio.unlocked, view: window.__dorm7?.view()?.id, stats: window.__dorm7?.rendererStats() }))
      check(st.view === R.start, `game reports view ${st.view}`)
      check(st.unlocked === true, 'audio unlocked inside the start tap')
      note(`renderer ${JSON.stringify(st.stats)}`)
      // the AudioEngine's bus meters attach on the first call; read again after a moment
      const level = await page.evaluate(async () => {
        const a = window.__dorm7.audio
        if (typeof a.debugBuses !== 'function') return null
        a.debugBuses()
        let best = 0
        for (let i = 0; i < 12 && best <= 0; i++) {
          await new Promise(r => setTimeout(r, 250))
          best = Math.max(best, a.debugBuses().master ?? 0)
        }
        return best
      })
      if (level !== null) check(level > 0.001, `audio reaches the master bus (rms ${level.toFixed(4)})`)
      const fx = await page.evaluate(() => window.__dorm7.renderer.frameToScreen(0.5, 0.5))
      check(Math.abs(fx[0] - W / 2) < W * 0.04 && Math.abs(fx[1] - H / 2) < H * 0.04, `frame centre maps to the screen centre (${fx.map(Math.round)})`)
    }
    await sleep(2600) // opening fade-in
    {
      const s = await lum(await fast(page))
      check(s.p99 > VISIBLE_P99, `first view is on screen, canvas not black (mean ${s.mean.toFixed(1)}, p99 ${s.p99})`)
    }
    await shot(page, 'first-view')

    // ---------------------------------------------------------------- close-up + document
    if (R.hotspot && R.docSpot && R.doc) {
      console.log(`close-up ${R.hotspot.id} → ${R.hotspot.closeup}`)
      await page.touchscreen.tap(...frameToScreen(...centre(R.hotspot.area)))
      check(await waitForView(page, R.hotspot.closeup), `hotspot ${R.hotspot.id} opens close-up ${R.hotspot.closeup}`)
      check(await waitVisible(page, '[data-ui="back"]', 4000), 'close-up shows the back button')
      {
        const s = await lum(await fast(page))
        check(s.p99 > VISIBLE_P99, `close-up rendered (p99 ${s.p99})`)
      }
      await shot(page, 'closeup')

      console.log(`document ${R.doc.id}`)
      await page.touchscreen.tap(...frameToScreen(...centre(R.docSpot.area)))
      check(await waitVisible(page, '[data-ui="doc"]', 6000), `document ${R.doc.id} opens`)
      await sleep(700)
      const docText = await page.evaluate(() => document.querySelector('[data-ui="doc"]')?.innerText ?? '')
      const firstBlock = R.doc.pages?.[0]?.blocks?.find(b => !b.when && !b.lightOnly)?.text ?? ''
      check(!firstBlock || docText.replace(/\s/g, '').includes(firstBlock.replace(/\s/g, '').slice(0, 6)), 'document text is shown')
      const hands = [...new Set(R.doc.pages.flatMap(p => p.blocks.map(b => b.hand)).filter(Boolean))]
      const fonts = Object.fromEntries((C.game.hands ?? []).map(h => [h.id, h.font]))
      const loaded = await page.evaluate(async fams => {
        await document.fonts.ready
        const out = {}
        for (const f of fams) {
          try { await document.fonts.load(`20px "${f}"`, '宿舍') } catch { /* reported below */ }
          out[f] = [...document.fonts].some(ff => ff.family.replace(/"/g, '') === f && ff.status === 'loaded')
        }
        return out
      }, hands.map(h => fonts[h]).filter(Boolean))
      const missing = Object.entries(loaded).filter(([, v]) => !v).map(([k]) => k)
      check(!missing.length, `handwriting fonts loaded (${Object.keys(loaded).join(', ')})${missing.length ? ' missing: ' + missing.join(', ') : ''}`)
      const latinDoc = await latinInUi(page)
      check(!latinDoc, `no Latin letters in the document${latinDoc ? ` (${latinDoc})` : ''}`)
      await shot(page, 'document')

      console.log('close document')
      await page.tap('[data-ui="doc-close"]')
      check(await waitGone(page, '[data-ui="doc"]', 5000), 'document closes')
      if (R.expectedSub) {
        let subText = ''
        const t0 = Date.now()
        while (Date.now() - t0 < 9000) {
          subText = await page.evaluate(() => document.querySelector('[data-ui="subtitle"]')?.innerText ?? '')
          if (subText.includes(R.expectedSub.slice(0, 4))) break
          await sleep(100)
        }
        check(subText.includes(R.expectedSub.slice(0, 4)), `PA line subtitle appears after closing (${subText.replace(/\n/g, ' ')})`)
        await shot(page, 'pa-subtitle')
      }
      if (dev && R.docTrigger) {
        const fired = await page.evaluate(() => window.__dorm7.state().fired)
        check(fired.includes(R.docTrigger.id), `trigger ${R.docTrigger.id} fired`)
      }

      console.log('back out')
      await page.tap('[data-ui="back"]')
      check(await waitForView(page, R.start), `back button returns to ${R.start}`)
      check(await waitGone(page, '[data-ui="back"]', 3000), 'back button hidden in a scene')
      await shot(page, 'back')
    } else note('content has no close-up with a document on the start view: close-up steps skipped')

    // ---------------------------------------------------------------- a looping view (masked loop region)
    if (R.loopTurn) {
      const { dir, to, file } = R.loopTurn
      const pt = zonePoint(R.startView, dir)
      if (pt) {
        console.log(`loop view: turn ${dir} → ${to}`)
        await page.touchscreen.tap(pt[0], pt[1])
        check(await waitForView(page, to), `turned ${dir} to ${to}`)
        const base = file.split('/').pop()
        const t = await page.evaluate(async name => {
          const find = () => [...document.querySelectorAll('video')].find(v => (v.currentSrc || v.getAttribute('src') || '').includes(name))
          const a = find()?.currentTime ?? -1
          await new Promise(r => setTimeout(r, 900))
          const v = find()
          return { a, b: v?.currentTime ?? -1, paused: v ? v.paused : true }
        }, base)
        check(!t.paused && t.b >= 0 && t.b !== t.a, `loop ${base} is playing (${t.a.toFixed(2)} → ${t.b.toFixed(2)} s)`)
        const s = await lum(await fast(page))
        check(s.p99 > VISIBLE_P99, `${to} rendered with its loop (p99 ${s.p99})`)
        await shot(page, 'loop-view')
        const back = C.views.get(to)?.view
        const ret = ['left', 'right', 'back'].find(d => back?.turns?.[d] === R.start && (d === 'back' || zonePoint(back, d)))
        if (ret) {
          await page.touchscreen.tap(...(ret === 'back' ? [W / 2, H * 0.96] : zonePoint(back, ret)))
          check(await waitForView(page, R.start), `turned back to ${R.start}`)
        } else note(`${to} has no turn back to ${R.start}`)
      }
    }

    // ---------------------------------------------------------------- exit with transition
    let here = R.start
    if (R.exit) {
      const to = R.exit.to
      console.log(`exit ${R.exit.id} → ${to}${R.clip ? ` (clip ${R.clip.id})` : ''}`)
      const minute0 = (await save(page))?.state?.minute ?? 0
      await page.evaluate(clipFile => {
        const rec = { maxTime: 0, played: false, comp: false }
        window.__smoke = rec
        const id = setInterval(() => {
          for (const v of document.querySelectorAll('video')) {
            const src = v.currentSrc || v.getAttribute('src') || ''
            if (clipFile && src.includes(clipFile.split('/').pop())) {
              rec.maxTime = Math.max(rec.maxTime, v.currentTime)
              if (!v.paused && v.currentTime > 0) rec.played = true
            }
          }
          const d = window.__dorm7?.renderer?.debug?.()
          if (d && [d.display.a, d.display.b].some(k => typeof k === 'string' && k.startsWith('clip:'))) rec.comp = true
        }, 30)
        rec.stop = () => clearInterval(id)
      }, R.clip?.file ?? '')
      await page.touchscreen.tap(...frameToScreen(...centre(R.exit.area)))
      const samples = []
      const t0 = Date.now()
      const span = ((R.clip?.duration ?? 1.5) + 2.2) * 1000
      while (Date.now() - t0 < span) {
        const s = await lum(await fast(page))
        samples.push({ t: Date.now() - t0, ...s })
      }
      const rec = await page.evaluate(() => { window.__smoke.stop(); const { maxTime, played, comp } = window.__smoke; return { maxTime, played, comp } })
      const worst = samples.reduce((a, b) => (b.p99 < a.p99 ? b : a), samples[0])
      note(`sampled ${samples.length} frames: ${samples.map(s => `${s.t}ms:${s.p99}`).join(' ')}`)
      check(samples.length >= 4, `sampled ${samples.length} frames during the transition`)
      check(worst.p99 > BLACK_P99, `no fully black frame during the transition (darkest p99 ${worst.p99} at ${worst.t} ms)`)
      if (R.clip) {
        check(rec.played && rec.maxTime > Math.min(1, R.clip.duration * 0.4), `transition clip ${R.clip.id} played (reached ${rec.maxTime.toFixed(2)} s)`)
        if (dev) check(rec.comp, 'renderer composited the clip')
      }
      check(await waitForView(page, to), `arrived in ${to}`)
      const minute1 = (await save(page))?.state?.minute ?? 0
      check(minute1 > minute0, `clock advanced on the move (${minute0} → ${minute1})`)
      {
        const s = await lum(await fast(page))
        check(s.p99 > VISIBLE_P99, `${to} rendered (p99 ${s.p99})`)
      }
      await shot(page, 'corridor')
      here = to
    } else note('start view has no exit: transition steps skipped')

    // ---------------------------------------------------------------- turns
    for (const dir of ['left', 'right']) {
      const v = C.views.get(here)?.view
      const target = v?.turns?.[dir]
      if (!target || !C.views.has(target)) { note(`${here} has no ${dir} turn`); continue }
      const pt = zonePoint(v, dir)
      if (!pt) { note(`${here}: ${dir} zone fully covered by exits / hotspots`); continue }
      console.log(`turn ${dir}: ${here} → ${target}`)
      await page.touchscreen.tap(pt[0], pt[1])
      const samples = []
      const t0 = Date.now()
      while (Date.now() - t0 < 900) samples.push(await lum(await fast(page)))
      check(Math.min(...samples.map(s => s.p99)) > BLACK_P99, `turn ${dir} never goes black (darkest p99 ${Math.min(...samples.map(s => s.p99))})`)
      check(await waitForView(page, target), `turned ${dir} to ${target}`)
      await shot(page, `turn-${dir}`)
      here = target
    }

    // ---------------------------------------------------------------- phone
    console.log('phone')
    await page.tap('[data-ui="phone"]')
    check(await waitVisible(page, '.ui-phone-layer.open [data-ui="phone-device"]', 4000), 'phone opens')
    await sleep(450)
    await page.tap('[data-ui="app-chat"]')
    if (R.startChats.length) {
      const msg = R.startChats[0]
      const thread = await page.$(`[data-ui="thread"][data-thread="${msg.thread}"]`)
      if (thread) await thread.tap()
      else if (await page.$('[data-ui="thread"]')) await page.tap('[data-ui="thread"]')
      let texts = []
      const t0 = Date.now()
      while (Date.now() - t0 < 4000) {
        texts = await page.$$eval('[data-ui="msg"]', els => els.map(e => e.innerText))
        if (texts.some(t => t.includes(msg.text ?? ''))) break
        await sleep(100)
      }
      check(texts.some(t => t.includes(msg.text ?? '')), `chat message "${msg.text}" present`)
    } else note('no chat message is sent at the start')
    await sleep(300)
    const latinPhone = await latinInUi(page)
    check(!latinPhone, `no Latin letters in the phone${latinPhone ? ` (${latinPhone})` : ''}`)
    await shot(page, 'phone-chat')
    await page.touchscreen.tap(W * 0.18, H * 0.5)
    check(await waitGone(page, '.ui-phone-layer.open [data-ui="phone-device"]', 4000), 'tapping beside the phone closes it')
    await sleep(500)
    check((await save(page))?.state?.view === here || (await waitForView(page, here, 3000)), 'closing the phone did not move the player')

    // ---------------------------------------------------------------- flashlight
    console.log('flashlight')
    await page.tap('[data-ui="flash-quick"]')
    await sleep(400)
    check(await page.getAttribute('[data-ui="flash-quick"]', 'aria-pressed') === 'true', 'flashlight button is on')
    if (dev) check((await page.evaluate(() => window.__dorm7.renderer.getFlashlight().on)) === true, 'renderer beam is on')
    const A = [W * 0.3, H * 0.45]
    const B = [W * 0.7, H * 0.55]
    const box = p => ({ x: p[0] - 70, y: p[1] - 70, w: 140, h: 140 })
    await touchDrag(cdp, [W * 0.5, H * 0.5], A)
    await sleep(500)
    const s1 = await fast(page)
    const a1 = await lum(s1, box(A))
    const b1 = await lum(s1, box(B))
    if (dev) {
      const f = await page.evaluate(() => window.__dorm7.renderer.getFlashlight())
      const [tx, ty] = screenToFrame(...A)
      check(Math.abs(f.x - tx) < 0.06 && Math.abs(f.y - ty) < 0.06, `beam follows the finger (${f.x.toFixed(2)},${f.y.toFixed(2)} vs ${tx.toFixed(2)},${ty.toFixed(2)})`)
    }
    await touchDrag(cdp, A, B)
    await sleep(500)
    const s2 = await fast(page)
    const a2 = await lum(s2, box(A))
    const b2 = await lum(s2, box(B))
    // each box against itself (two boxes of a picture differ by content): in a dark view the beam brightens its spot;
    // in a lit view (the room lights on) it mostly warms the colour (shaders.ts uDark == 0), and the parallax shift
    // between the two drags moves bright edges in and out of a box, so either a brighter or a warmer spot counts
    const lit = (on, off) => on.mean > off.mean + 3 || on.warm > off.warm + 3
    note(`beam at A: A ${a1.mean.toFixed(1)}/${a1.warm.toFixed(1)} B ${b1.mean.toFixed(1)}/${b1.warm.toFixed(1)}; ` +
      `beam at B: A ${a2.mean.toFixed(1)}/${a2.warm.toFixed(1)} B ${b2.mean.toFixed(1)}/${b2.warm.toFixed(1)} (luminance/warmth)`)
    check(lit(a1, a2) && lit(b2, b1), 'the lit spot moves with the drag')
    check(await waitForView(page, here, 2500), 'dragging the beam did not navigate')
    await shot(page, 'flashlight')

    // ---------------------------------------------------------------- fullscreen lost (iPad: swipe down from the top)
    console.log('fullscreen regained')
    await page.evaluate(() => (document.fullscreenElement ? document.exitFullscreen().catch(() => undefined) : undefined))
    await sleep(500)
    check(!(await isFs()), 'left fullscreen (as a swipe down would)')
    {
      const v = C.views.get(here)?.view
      const areas = [...(v?.exits ?? []), ...(v?.hotspots ?? [])].map(a => a.area)
      const spot = [[0.5, 0.45], [0.5, 0.3], [0.35, 0.5], [0.65, 0.5]].find(([fx, fy]) => !areas.some(a => inArea(a, fx, fy))) ?? [0.5, 0.45]
      await page.touchscreen.tap(...frameToScreen(...spot))
    }
    let back = false
    for (let i = 0; i < 20 && !back; i++) { await sleep(100); back = await isFs() }
    check(back, 'the next tap on the game goes back to fullscreen')
    await sleep(600)
    check(await waitForView(page, here, 3000), 'that tap did not move the player')

    // ---------------------------------------------------------------- settings
    console.log('settings')
    await page.tap('[data-ui="menu"]')
    check(await waitVisible(page, '[data-ui="settings"]', 4000), 'settings open from the menu button')
    await sleep(300)
    const before = await page.getAttribute('[data-ui="toggle-jumpScares"]', 'aria-checked')
    await page.tap('[data-ui="toggle-jumpScares"]')
    await sleep(300)
    const after = await page.getAttribute('[data-ui="toggle-jumpScares"]', 'aria-checked')
    check(before === 'true' && after === 'false', `jump-scare toggle switches off (${before} → ${after})`)
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dorm7.settings') || '{}').jumpScares)
    check(stored === false, 'setting persisted')
    if (dev) check((await page.evaluate(() => window.__dorm7.settings().jumpScares)) === false, 'game sees jumpScares off')
    const latinSet = await latinInUi(page)
    check(!latinSet, `no Latin letters in settings${latinSet ? ` (${latinSet})` : ''}`)
    await shot(page, 'settings')
    await page.tap('[data-ui="settings-back"]')
    check(await waitGone(page, '[data-ui="settings"]', 4000), 'settings close')

    // ---------------------------------------------------------------- reload and continue
    console.log('reload + continue')
    let saved = null
    {
      const t0 = Date.now()
      while (Date.now() - t0 < 8000) {
        saved = await save(page)
        if (saved?.state?.view === here && saved?.state?.flashlight === true) break
        await sleep(200)
      }
    }
    check(saved?.state?.view === here && saved?.state?.flashlight === true, `autosave holds ${here} with the flashlight on`)
    await page.reload({ waitUntil: 'load' })
    check(await waitVisible(page, '[data-ui="continue"]', 30000), 'title offers continue')
    await shot(page, 'title-continue')
    await page.tap('[data-ui="continue"]')
    check(await waitGone(page, '.ui-title', 10000), 'title leaves on continue')
    check(await waitForView(page, here), `continued in ${here}`)
    await sleep(1200)
    check(await page.getAttribute('[data-ui="flash-quick"]', 'aria-pressed') === 'true', 'flashlight restored')
    check((await page.evaluate(() => JSON.parse(localStorage.getItem('dorm7.settings') || '{}').jumpScares)) === false, 'settings survive the reload')
    if (dev) {
      const st = await page.evaluate(() => ({ view: window.__dorm7.view()?.id, flags: window.__dorm7.state().flags, jump: window.__dorm7.settings().jumpScares }))
      check(st.view === here && st.jump === false, `game state restored (${st.view}, jumpScares ${st.jump})`)
      if (R.docTrigger) {
        const setFlags = (R.docTrigger.actions ?? []).filter(a => a.do === 'set').map(a => a.flag)
        check(setFlags.every(f => st.flags[f] !== undefined), `story flags restored (${setFlags.join(', ')})`)
      }
    } else {
      const controlled = await page.evaluate(() => !!navigator.serviceWorker?.controller)
      check(controlled, 'page is controlled by the service worker after reload')
    }
    {
      const s = await lum(await fast(page))
      check(s.p99 > VISIBLE_P99, `continued view rendered (p99 ${s.p99})`)
    }
    if (R.startChats.length) check(await visible(page, '[data-ui="phone"]'), 'phone button back after continue')
    await shot(page, 'continued')

    // ---------------------------------------------------------------- quit to title and continue again
    console.log('quit to title')
    await page.tap('[data-ui="menu"]')
    check(await waitVisible(page, '[data-ui="settings-quit"]', 4000), 'settings offer 回到标题')
    await page.tap('[data-ui="settings-quit"]')
    check(await waitVisible(page, '[data-ui="continue"]', 8000), 'back on the title screen with continue')
    if (dev) {
      // stopAll fades over a second
      const left = await page.evaluate(async () => {
        for (let i = 0; i < 30; i++) {
          if (window.__dorm7.audioSources().length === 0) return 0
          await new Promise(r => setTimeout(r, 100))
        }
        return window.__dorm7.audioSources().length
      })
      check(left === 0, `location sound stopped on the title screen (${left} left)`)
    }
    await page.tap('[data-ui="continue"]')
    check(await waitGone(page, '.ui-title', 10000), 'continue from the title again')
    await sleep(1600)
    check((await save(page))?.state?.view === here, `still in ${here}`)
    if (dev) {
      await sleep(600)
      check((await page.evaluate(() => window.__dorm7.audioSources().length)) > 0, 'location sound back after continue')
    }

    // ---------------------------------------------------------------- portrait
    console.log('portrait')
    // the start tap entered fullscreen; Chromium can only resize a normal window (an iPad simply rotates)
    await page.evaluate(() => (document.fullscreenElement ? document.exitFullscreen().catch(() => undefined) : undefined))
    await sleep(300)
    await page.setViewportSize({ width: H, height: W })
    check(await waitVisible(page, '[data-ui="rotate"]', 3000), 'portrait shows the rotate overlay')
    const rotText = await page.evaluate(() => document.querySelector('[data-ui="rotate"]')?.innerText ?? '')
    check(!/[A-Za-z]/.test(rotText) && rotText.trim().length > 0, `rotate prompt text "${rotText.trim()}"`)
    await shot(page, 'portrait')
    await page.setViewportSize({ width: W, height: H })
    check(await waitGone(page, '[data-ui="rotate"]', 3000), 'rotate overlay leaves in landscape')
    check(await noScroll(page), 'still no page scroll after rotating')

    // ---------------------------------------------------------------- errors
    note(`${warnings.length} console warnings${warnings.length ? ': ' + [...new Set(warnings)].slice(0, 6).join(' | ') : ''}`)
    check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)
    check(bad.length === 0, `no failed requests${bad.length ? ': ' + [...new Set(bad)].slice(0, 5).join(' | ') : ''}`)
  } catch (e) {
    check(false, `exception: ${e?.stack ?? e}`)
    try { await shot(page, 'exception') } catch { /* page gone */ }
  } finally {
    await ctx.close()
  }
}

/** a cold start on a slow connection: the loading indicator covers the wait, then the first view appears */
async function runSlow(browser, base, m) {
  mode = m
  console.log(`\n=== ${m}: slow network`)
  // service workers would fetch the media themselves, out of reach of page.route
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  try {
    await page.route(/\/assets\/.+\.(?:webp|png|jpe?g|mp4)(?:\?.*)?$/, async route => {
      await sleep(3000)
      await route.continue().catch(() => undefined)
    })
    await page.goto(base + '/' + QUERY, { waitUntil: 'load' })
    check(await waitVisible(page, '[data-ui="start"]', 30000), 'title screen shows')
    await page.tap('[data-ui="start"]')
    if (check(await waitVisible(page, '[data-ui="loading"]', 2500), 'loading indicator covers the slow first picture')) await shot(page, 'slow-loading')
    check(await waitGone(page, '[data-ui="loading"]', 20000), 'loading indicator leaves')
    check(await waitForView(page, R.start), `first view ${R.start} entered`)
    await skipPrologue(page)
    await sleep(2600)
    const s = await lum(await fast(page))
    check(s.p99 > VISIBLE_P99, `first view rendered after the slow load (p99 ${s.p99})`)
    check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)
  } catch (e) {
    check(false, `exception: ${e?.stack ?? e}`)
  } finally {
    await ctx.close()
  }
}

// ================================================================ main

console.log(`route: start ${R.start}; loop turn ${R.loopTurn ? R.loopTurn.dir + " → " + R.loopTurn.to : "-"}; close-up ${R.hotspot?.closeup ?? "-"}; doc ${R.doc?.id ?? "-"}; exit ${R.exit?.id ?? "-"} → ${R.exit?.to ?? "-"}`)
const browser = await chromium.launch()
try {
  for (const m of MODES) {
    let base
    if (m === 'dev') {
      base = process.env.SMOKE_DEV_URL || (await startServer('dev', ['--bypass-lock'], 5310))
    } else {
      if (!process.env.SMOKE_PROD_URL) {
        if (!args.has('--no-build') || !existsSync(join(ROOT, 'dist', 'index.html'))) {
          console.log('\nbuilding (vite build)…')
          const r = spawnSync(join(ROOT, 'node_modules', '.bin', 'vite'), ['build', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' })
          if (r.status !== 0) { failures.push('[prod] vite build failed'); continue }
        }
      }
      base = process.env.SMOKE_PROD_URL || (await startServer('preview', ['preview'], 5311))
    }
    await run(browser, base.replace(/\/$/, ''), m)
    await runSlow(browser, base.replace(/\/$/, ''), m)
  }
} finally {
  await browser.close()
  killAll()
}

console.log(failures.length ? `\n${failures.length} FAILED:\n  ${failures.join('\n  ')}` : '\nsmoke test passed')
process.exit(failures.length ? 1 : 0)
