// Cross-package browser checks for ENGINE_ADDITIONS (§9.4): the real renderer, audio and UI on the sample content
// plus injected additions (tests/e2e/pages/additions.ts). iPad landscape emulation, real touches where the player
// would touch; dev hooks (window.__dorm7) inject story beats the sample content does not have.
//
//   npx vite --config tests/dev/vite.e2e.config.mjs --port <port> --strictPort --bypass-lock
//   node tests/e2e/additions.e2e.mjs http://127.0.0.1:<port> [screenshotDir]
//
// Covers: a hold and its release, an hour card, the realtime HUD clock, a reply chip, a ui:doc reread from Notes,
// a layer-only re-resolve, a CCTV stamp flip.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const sharp = require('sharp')

const BASE = (process.argv[2] || 'http://127.0.0.1:5303').replace(/\/$/, '')
const SHOTS = process.argv[3] || join(tmpdir(), 'dorm7-additions-shots')
mkdirSync(SHOTS, { recursive: true })
const W = 1180
const H = 820

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
  return !!cond
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push('pageerror: ' + e.message))

const st = () => page.evaluate(() => { const s = window.__dorm7.state(); return { view: s.view, minute: s.minute, hold: s.hold ?? null, flags: s.flags, replies: s.replies ?? {}, chat: s.chat, notes: s.notes, clock: s.clockMode } })
const idle = () => page.waitForFunction(() => { const h = window.__dorm7; return !!h && h.view() && !h.ui.__blocked }, null, { timeout: 15000 }).then(() => sleep(250))
const visible = sel => page.evaluate(s => {
  const el = document.querySelector(s)
  if (!el) return false
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05 && !el.classList.contains('gone')
}, sel)
const waitFor = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100) } return false }
const tapFrame = async (fx, fy) => {
  const [x, y] = await page.evaluate(([a, b]) => window.__dorm7.renderer.frameToScreen(a, b), [fx, fy])
  await page.touchscreen.tap(x, y)
}
const centre = a => (a.length === 4 && typeof a[0] === 'number' ? [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2] : [a.reduce((s, p) => s + p[0], 0) / a.length, a.reduce((s, p) => s + p[1], 0) / a.length])
const exitTap = async id => {
  const area = await page.evaluate(i => window.__dorm7.exits().find(e => e.id === i)?.area ?? null, id)
  if (!area) return false
  await tapFrame(...centre(area))
  return true
}
const waitView = id => waitFor(async () => (await st()).view === id && (await page.evaluate(() => window.__dorm7.view()?.id)) === id, 15000)
/** wait until the player may act again (the clock moves when the arrival, transition clip included, completes) */
const ready = async (ms = 10000) => {
  await sleep(150)
  return waitFor(() => page.evaluate(() => window.__dorm7.canAct()), ms)
}
const settleMinute = async () => { await ready(); return (await st()).minute }
const waitIdle = () => page.waitForFunction(() => {
  const h = window.__dorm7
  return !!h?.view()
}, null, { timeout: 15000 })
const shot = async name => { try { await page.screenshot({ path: join(SHOTS, `additions-${name}.png`) }) } catch { /* ignore */ } }
async function lum(region) {
  const buf = await page.screenshot({ type: 'png', scale: 'css', clip: region })
  const { data, info } = await sharp(buf).greyscale().raw().toBuffer({ resolveWithObject: true })
  let sum = 0
  for (let i = 0; i < data.length; i += info.channels) sum += data[i]
  return sum / (data.length / info.channels)
}

try {
  console.log('boot')
  await page.goto(`${BASE}/tests/e2e/pages/additions.html?dev`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__e2e?.ready === true, null, { timeout: 30000 })
  check(await waitFor(() => visible('[data-ui="start"]'), 20000), 'title screen')
  await page.tap('[data-ui="start"]')
  check(await waitView('V_302_BED'), 'start view on screen')
  await waitIdle()
  await sleep(2600) // the sample's opening fade and subtitle
  await ready()
  let s = await st()
  check(s.hold === 3 && s.minute === 0, `hold set by the start trigger (hold ${s.hold}, minute ${s.minute})`)

  console.log('hold and release')
  check(await exitTap('x_302_door'), 'tap the door exit')
  check(await waitView('V_C3_302'), 'into the corridor')
  let m = await settleMinute()
  check(m === 2, `clip exit cost 2 minutes (minute ${m})`)
  await exitTap('x_c3_into_302')
  check(await waitView('V_302_BED'), 'back into the room')
  m = await settleMinute()
  check(m === 3, `the hold caps the next exit at 3 (minute ${m})`)
  await exitTap('x_302_door')
  await waitView('V_C3_302')
  m = await settleMinute()
  check(m === 3, `still held at 3 (minute ${m})`)
  await ready()
  await page.touchscreen.tap(W * 0.96, H * 0.5) // turn right → V_C3_WEST releases (the left zone holds the door exit)
  check(await waitView('V_C3_WEST'), 'turned to V_C3_WEST')
  check(await waitFor(async () => (await st()).flags.e2e_released === true), 'the condition trigger released the hold')
  check((await st()).hold === null, 'state.hold cleared')
  await ready()
  await page.touchscreen.tap(W * 0.96, H * 0.5)
  await waitView('V_C3_302')
  await ready()
  await exitTap('x_c3_into_302')
  await waitView('V_302_BED')
  m = await settleMinute()
  check(m === 5, `after the release the exit costs 2 again (minute ${m})`)

  await ready()
  console.log('hour card')
  await page.evaluate(() => { window.__cardDone = false; void window.__dorm7.run([{ do: 'card', text: '一点', sub: '查寝', hand: 'print', dur: 2 }]).then(() => { window.__cardDone = true }) })
  check(await waitFor(() => visible('[data-ui="hour-card"]'), 3000), 'the hour card shows')
  check((await page.evaluate(() => document.querySelector('[data-ui="hour-card-text"]')?.textContent ?? '')).includes('一点'), 'with its text')
  await shot('card')
  check(await waitFor(() => page.evaluate(() => window.__cardDone === true), 8000), 'the card action resolves')
  check(await waitFor(async () => !(await visible('[data-ui="hour-card"]')), 3000), 'and the card is gone')

  console.log('realtime HUD clock')
  check(!(await visible('[data-ui="hud-clock"]')), 'no HUD clock in beats mode')
  await page.evaluate(() => window.__dorm7.run([{ do: 'clock', mode: 'realtime', rate: 60 }]))
  check(await waitFor(() => visible('[data-ui="hud-clock"]'), 3000), 'the HUD clock shows in realtime mode')
  const t1 = await page.evaluate(() => document.querySelector('[data-ui="hud-clock"]')?.textContent?.trim() ?? '')
  await sleep(2300)
  const t2 = await page.evaluate(() => document.querySelector('[data-ui="hud-clock"]')?.textContent?.trim() ?? '')
  check(/^\d\d:\d\d$/.test(t1) && t1 !== t2, `and ticks (${t1} → ${t2})`)
  await shot('hud-clock')
  await page.evaluate(() => window.__dorm7.run([{ do: 'clock', mode: 'beats' }]))
  check(await waitFor(async () => !(await visible('[data-ui="hud-clock"]')), 3000), 'the HUD clock hides again in beats mode')

  console.log('reply chip')
  await page.tap('[data-ui="phone"]')
  check(await waitFor(() => visible('[data-ui="phone-device"]'), 4000), 'phone opens')
  await sleep(450)
  await page.tap('[data-ui="app-chat"]')
  await sleep(300)
  const th = await page.$('[data-ui="thread"][data-thread="G_CLASS"]')
  if (th) await th.tap()
  check(await waitFor(() => visible('[data-ui="reply-chip"]'), 4000), 'the reply chip shows under the message')
  await shot('reply-chip')
  await page.tap('[data-ui="reply-chip"]')
  check(await waitFor(async () => (await st()).replies.E2E_Q === 0, 4000), 'state.replies records the answer')
  check(await waitFor(async () => (await st()).flags.e2e_replied === true), 'the reply actions ran')
  check(await waitFor(() => page.evaluate(() => [...document.querySelectorAll('[data-ui="msg"]')].some(e => e.getAttribute('data-msg') === 'E2E_ME'))), 'the reply message is in the thread')
  check(!(await visible('[data-ui="reply-chips"]')), 'the chips are gone')
  await page.touchscreen.tap(W * 0.18, H * 0.5)
  check(await waitFor(async () => !(await visible('[data-ui="phone-device"]')), 4000), 'phone closes')
  await sleep(500)

  console.log('ui:doc reread from Notes')
  await page.evaluate(() => { void window.__dorm7.run([{ do: 'doc', doc: 'D_RULES' }]) })
  check(await waitFor(() => visible('[data-ui="doc"]'), 5000), 'the rules open')
  await sleep(500)
  await page.tap('[data-ui="doc-close"]')
  check(await waitFor(async () => (await st()).flags.e2e_doc_closed === 1, 5000), 'docClosed once')
  await sleep(400)
  await page.tap('[data-ui="phone"]')
  await waitFor(() => visible('[data-ui="phone-device"]'), 4000)
  await sleep(450)
  await page.tap('[data-ui="app-notes"]')
  check(await waitFor(() => visible('[data-ui="note"][data-note="D_RULES"]'), 4000), 'the rules are in Notes')
  await page.tap('[data-ui="note"][data-note="D_RULES"]')
  check(await waitFor(() => visible('[data-ui="doc"]'), 5000), 'tapping the note reopens the document reader')
  await shot('reread')
  await sleep(400)
  await page.tap('[data-ui="doc-close"]')
  check(await waitFor(async () => (await st()).flags.e2e_doc_closed === 2, 5000), 'the reread went through the game (docClosed again)')
  if (await visible('[data-ui="phone-device"]')) await page.touchscreen.tap(W * 0.18, H * 0.5)
  await sleep(700)

  await ready()
  check((await st()).view === 'V_302_BED', 'back in V_302_BED for the layer check')
  console.log('layer-only re-resolve')
  const [x0, y0] = await page.evaluate(() => window.__dorm7.renderer.frameToScreen(0.45, 0.35))
  const [x1, y1] = await page.evaluate(() => window.__dorm7.renderer.frameToScreen(0.55, 0.45))
  const region = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
  const before = await lum(region)
  const shows = await page.evaluate(() => {
    const h = window.__dorm7
    window.__shows = 0
    const orig = h.renderer.showView.bind(h.renderer)
    h.renderer.showView = (v, style, o) => { window.__shows++; window.__lastShow = [style, o ?? null]; return orig(v, style, o) }
    h.setFlag('e2e_lamp', true)
    return true
  })
  await sleep(700)
  const after = await lum(region)
  const layer = await page.evaluate(() => window.__dorm7.view()?.layers?.find(l => l.id === 'e2e_lamp') ?? null)
  check(shows && layer?.active === true, 'the resolved view carries the active layer')
  check(await page.evaluate(() => window.__shows === 1), 'one in-place showView for the layer change')
  check(after > before + 3, `the light layer brightens its rect (${before.toFixed(1)} → ${after.toFixed(1)})`)
  await shot('layer')
  await page.evaluate(() => window.__dorm7.setFlag('e2e_lamp', false))
  await sleep(500)

  console.log('CCTV stamp flip')
  await page.evaluate(() => window.__dorm7.jumpToView('C_E2E_CCTV'))
  check(await waitFor(() => visible('.r7-cctv-time'), 6000), 'the CCTV label shows')
  const stamps = new Set()
  const t0 = Date.now()
  while (Date.now() - t0 < 2600) {
    const t = await page.evaluate(() => document.querySelector('.r7-cctv-time')?.textContent ?? '')
    stamps.add(t.slice(0, 4))
    await sleep(120)
  }
  check(stamps.has('2019') && stamps.has('1999'), `the stamp alternates between the two dates (${[...stamps].join(', ')})`)
  await shot('cctv')
  await page.touchscreen.tap(W * 0.5, H * 0.97)
  check(await waitFor(async () => !(await page.evaluate(() => !!document.querySelector('.r7-cctv'))) || (await st()).view !== 'C_E2E_CCTV', 5000), 'back leaves the monitor')

  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)
} catch (e) {
  check(false, `exception: ${e?.stack ?? e}`)
  await shot('exception')
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} FAILED:\n  ${failures.join('\n  ')}` : '\nadditions e2e passed')
process.exit(failures.length ? 1 : 0)
