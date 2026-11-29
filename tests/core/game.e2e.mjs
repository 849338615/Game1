// Browser checks for src/core (Playwright Chromium, iPad landscape emulation): real bootstrap + Game + Renderer,
// stub audio / UI (tests/core/pages/game.ts).
// Start Vite first:  npx vite --port 5303 --strictPort
// Run:               node tests/core/game.e2e.mjs [baseUrl] [screenshotDir]
//                    CORE_E2E_REAL_AUDIO=1 … uses the real AudioEngine instead of the stub
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5303'
const SHOTS = process.argv[3] || join(tmpdir(), 'dorm7-core-shots')
mkdirSync(SHOTS, { recursive: true })

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

async function open(browser, ctx, query = '') {
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  const extra = process.env.CORE_E2E_REAL_AUDIO ? 'realaudio' : ''
  const q = extra ? (query ? `${query}&${extra}` : `?${extra}`) : query
  await page.goto(`${BASE}/tests/core/pages/game.html${q}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__test?.ready === true, null, { timeout: 30000 })
  return { page, errors }
}

const idle = page => page.waitForFunction(() => {
  const g = window.__test?.game
  return !!g && g.canAct() && !g.story.busy
}, null, { timeout: 15000 })

const view = page => page.evaluate(() => window.__test.game.current?.id)

async function tapFrame(page, fx, fy) {
  const [x, y] = await page.evaluate(([a, b]) => window.__dorm7.renderer.frameToScreen(a, b), [fx, fy])
  await page.touchscreen.tap(x, y)
}

function centre(area) {
  if (area.length === 4 && typeof area[0] === 'number') return [(area[0] + area[2]) / 2, (area[1] + area[3]) / 2]
  const xs = area.map(p => p[0]); const ys = area.map(p => p[1])
  return [xs.reduce((a, b) => a + b) / xs.length, ys.reduce((a, b) => a + b) / ys.length]
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
try {
  console.log('boot')
  const { page, errors } = await open(browser, ctx, '?dev')
  const start = await page.evaluate(() => window.__dorm7.content.game.start.view)
  check(await view(page) === start, `start view ${start} on screen`)
  const t = await page.evaluate(() => ({ gestures: window.__test.gestures, unlocked: window.__test.audio.unlocked, hooks: typeof window.__dorm7, loc: window.__test.audio.location }))
  check(t.gestures.includes('motion') && t.gestures.includes('fullscreen') && t.gestures.includes('wakelock'), `gesture work done in the title gesture (${t.gestures.join(',')})`)
  check(t.unlocked, 'audio unlocked')
  check(t.hooks === 'object', 'window.__dorm7 dev hooks installed')
  check(!!t.loc, `audio location set (${t.loc})`)
  const fontRules = await page.evaluate(() => [...document.querySelectorAll('style[data-dorm7="fonts"]')].map(s => s.textContent.match(/@font-face/g)?.length ?? 0))
  check(fontRules.length === 1 && fontRules[0] > 0, `@font-face rules installed from game.hands (${fontRules})`)
  await page.screenshot({ path: `${SHOTS}/01-start.png` })

  console.log('exit')
  const exit = await page.evaluate(() => window.__dorm7.exits().find(e => !e.blocked))
  if (exit) {
    const [fx, fy] = centre(exit.area)
    // the content may start before 23:00 (a negative minute): measure the move's beats from where the clock stood
    const m0 = await page.evaluate(() => window.__dorm7.state().minute)
    await tapFrame(page, fx, fy)
    await page.waitForFunction(to => window.__test.game.current?.id === to, exit.to, { timeout: 10000 })
    await idle(page)
    check(await view(page) === exit.to, `tap on exit ${exit.id} → ${exit.to}`)
    const m = await page.evaluate(() => window.__dorm7.state().minute)
    check(m - m0 >= 1 && m - m0 <= 2, `beats clock advanced on the move (${m0} → ${m})`)
    await page.screenshot({ path: `${SHOTS}/02-after-exit.png` })
  } else check(false, 'start view has an exit')

  console.log('turn')
  const before = await view(page)
  // a side zone whose tap point isn't covered by an exit / hotspot (those win over turn zones)
  const side = await page.evaluate(() => {
    const v = window.__dorm7.view()
    const inArea = (a, x, y) => a.length === 4 && typeof a[0] === 'number' ? x >= a[0] && x <= a[2] && y >= a[1] && y <= a[3] : false
    for (const [dir, sx] of [['right', 1150], ['left', 30]]) {
      if (!v.turns[dir]) continue
      const [fx, fy] = window.__dorm7.renderer.screenToFrame(sx, 410)
      if ([...v.exits, ...v.hotspots].some(e => inArea(e.area, fx, fy))) continue
      return { dir, sx, to: v.turns[dir] }
    }
    return null
  })
  if (side) {
    await page.touchscreen.tap(side.sx, 410)
    await page.waitForFunction(to => window.__test.game.current?.id === to, side.to, { timeout: 10000 })
    await idle(page)
    check(await view(page) === side.to, `${side.dir} zone turns ${before} → ${side.to}`)
  } else check(false, `no free turn zone in ${before}`)

  console.log('close-up')
  await page.evaluate(s => window.__dorm7.jumpToView(s), start)
  await idle(page)
  const hs = await page.evaluate(() => window.__dorm7.hotspots().find(h => h.closeup && !h.needsLight))
  if (hs) {
    const [fx, fy] = centre(hs.area)
    await tapFrame(page, fx, fy)
    await page.waitForFunction(to => window.__test.game.current?.id === to, hs.closeup, { timeout: 10000 })
    await idle(page)
    check(await view(page) === hs.closeup, `hotspot ${hs.id} opens close-up ${hs.closeup}`)
    await page.screenshot({ path: `${SHOTS}/03-closeup.png` })
    await page.touchscreen.tap(590, 812)
    await page.waitForFunction(to => window.__test.game.current?.id === to, start, { timeout: 10000 })
    await idle(page)
    check(await view(page) === start, 'bottom zone backs out of the close-up')
  }

  console.log('flashlight drag')
  await page.evaluate(() => window.__dorm7.bus.emit('ui:flashlight', { on: true }))
  const f0 = await page.evaluate(() => window.__dorm7.renderer.getFlashlight())
  check(f0.on === true, 'ui:flashlight turns the beam on')
  await page.mouse.move(300, 300)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(300 + i * 50, 300 + i * 20)
  await page.mouse.up()
  await page.waitForTimeout(400)
  const f1 = await page.evaluate(() => window.__dorm7.renderer.getFlashlight())
  const target = await page.evaluate(() => window.__dorm7.renderer.screenToFrame(800, 500))
  check(Math.abs(f1.x - target[0]) < 0.08 && Math.abs(f1.y - target[1]) < 0.08, `drag moved the beam to the finger (${f1.x.toFixed(2)},${f1.y.toFixed(2)} vs ${target[0].toFixed(2)},${target[1].toFixed(2)})`)
  check(await view(page) === start, 'a drag is not a tap (no navigation)')
  await page.screenshot({ path: `${SHOTS}/04-flashlight.png` })

  console.log('hints')
  await page.evaluate(() => window.__dorm7.bus.emit('ui:settings', { ...window.__dorm7.settings(), hints: true }))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SHOTS}/05-hints.png` })
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dorm7.settings') || '{}').hints)
  check(stored === true, 'settings persisted to dorm7.settings')
  await page.evaluate(() => window.__dorm7.bus.emit('ui:settings', { ...window.__dorm7.settings(), hints: false }))

  console.log('flag → re-resolve, chapter jump')
  await page.evaluate(() => window.__dorm7.jumpToHour('01:00'))
  await page.waitForTimeout(200)
  const st = await page.evaluate(() => ({ hour: window.__dorm7.state().hour, minute: window.__dorm7.state().minute }))
  check(st.hour === '01:00' && st.minute === 120, `jumpToHour → ${st.hour} (${st.minute})`)

  console.log('save + continue')
  await page.evaluate(() => window.__test.game.saveNow())
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dorm7.save.v1') || 'null'))
  check(saved && saved.version === 1 && saved.state.view === start && saved.state.hour === '01:00', 'autosave written (version 1)')
  check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`)
  await page.close()

  const second = await open(browser, ctx, '?continue')
  const restored = await second.page.evaluate(() => ({ view: window.__test.game.current?.id, hour: window.__test.game.state.hour, flash: window.__test.game.state.flashlight }))
  check(restored.view === start && restored.hour === '01:00' && restored.flash === true, `continue restores view / hour / flashlight (${JSON.stringify(restored)})`)
  check(second.errors.length === 0, `no console errors after continue (${second.errors.slice(0, 3).join(' | ')})`)
  await second.page.screenshot({ path: `${SHOTS}/06-continued.png` })
} finally {
  await browser.close()
}

console.log(failures.length ? `\n${failures.length} FAILED` : '\nall browser checks passed')
process.exit(failures.length ? 1 : 0)
