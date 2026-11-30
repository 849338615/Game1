// Browser checks for src/dev (Playwright Chromium, iPad landscape emulation) against the real game (index.html?dev).
// Start Vite first:  npx vite --config tests/dev/vite.e2e.config.mjs --port 5306 --strictPort --bypass-lock
// Run:               node tests/dev/dev.e2e.mjs [baseUrl] [screenshotDir]
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5306'
const SHOTS = process.argv[3] || join(tmpdir(), 'dorm7-dev-shots')
mkdirSync(SHOTS, { recursive: true })

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {})
const page = await ctx.newPage()
const pageErrors = []
const devErrors = []
page.on('pageerror', e => pageErrors.push(e.message))
let loads = 0
page.on('load', () => { loads++ })
page.on('console', m => {
  const t = m.text()
  if ((m.type() === 'error' || m.type() === 'warning') && /\[dev\]|src\/dev\//.test(t)) devErrors.push(`${m.type()}: ${t}`)
})
const cdp = await ctx.newCDPSession(page)

async function touchDrag(x0, y0, x1, y1, steps = 10) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps, id: 1 }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(80)
}

const frameToScreen = (fx, fy) => page.evaluate(([a, b]) => window.__dorm7.renderer.frameToScreen(a, b), [fx, fy])
const editor = () => page.evaluate(() => {
  const s = window.__dorm7dev.controller.editor.state
  return { tool: s.tool, selected: s.selected, drafts: s.drafts.map(d => ({ key: d.key, type: d.type, area: d.area, fields: d.fields, origin: d.origin })) }
})
const snippetText = () => page.$eval('[data-dev="snippet-text"]', el => el.value)
/** tap a copy button and wait for the snippet box to show the new result (Preact renders asynchronously) */
async function copyVia(sel) {
  const prev = await page.evaluate(() => window.__dorm7dev.controller.lastCopy + '|' + (document.getElementById('dorm7-dev').shadowRoot.querySelector('[data-dev="snippet"]')?.textContent ?? ''))
  await page.tap(sel)
  await page.waitForFunction(p => {
    const box = document.getElementById('dorm7-dev').shadowRoot.querySelector('[data-dev="snippet"]')
    return !!box && window.__dorm7dev.controller.lastCopy + '|' + box.textContent !== p
  }, prev, { timeout: 1500 }).catch(() => {})
  await page.waitForTimeout(50)
  return snippetText()
}
/** independent validation with the content schema served by Vite */
const validate = (kind, text) => page.evaluate(async ([k, t]) => {
  const s = await import('/src/content/schema.ts')
  const v = JSON.parse(t)
  const schema = k === 'hotspot' ? s.Hotspot : k === 'exit' ? s.Exit : s.Location.shape.views.element.pick({ hotspots: true, exits: true }).strict()
  const r = schema.safeParse(v)
  return r.success ? 'ok' : JSON.stringify(r.error.issues.slice(0, 3))
}, [kind, text])
const decimalsOk = text => [...text.matchAll(/-?\d+\.(\d+)/g)].every(m => m[1].length <= 3)

try {
  console.log('boot')
  await page.goto(`${BASE}/?dev`, { waitUntil: 'load' })
  await page.waitForFunction(() => !!window.__dorm7dev && !!window.__dorm7, null, { timeout: 30000 })
  check(true, 'dev tools installed (window.__dorm7dev)')
  check(await page.$('[data-dev="toggle"]') !== null, 'DEV button rendered')
  check(await page.evaluate(() => !document.getElementById('dorm7-dev')?.shadowRoot?.querySelector('.dv-panel')), 'no panel open before toggling')
  await page.tap('[data-ui="start"]')
  await page.waitForFunction(() => !!window.__dorm7.view(), null, { timeout: 30000 })
  await page.waitForTimeout(800)
  // start from a clean editor / layout (state persists in localStorage between runs)
  await page.evaluate(() => {
    const c = window.__dorm7dev.controller
    c.resetLayout()
    for (const id of ['hotspots', 'radar', 'jump', 'flags', 'assets']) c.closePanel(id)
    c.editor.clearView()
  })

  console.log('toggle')
  await page.tap('[data-dev="toggle"]')
  check(await page.evaluate(() => window.__dorm7dev.visible), 'DEV button shows the dock')
  check(await page.$('[data-dev="dock"]') !== null, 'dock rendered')
  await page.keyboard.press('Backquote')
  check(await page.evaluate(() => !window.__dorm7dev.visible), 'backtick hides')
  await page.keyboard.press('Backquote')
  check(await page.evaluate(() => window.__dorm7dev.visible), 'backtick shows again')
  const tri = async () => {
    // over the start view's door exit: a leaked tap would walk through it
    const pts = [{ x: 560, y: 400, id: 1 }, { x: 600, y: 410, id: 2 }, { x: 640, y: 420, id: 3 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(100)
  }
  const viewTri = await page.evaluate(() => window.__dorm7.view().id)
  await tri()
  check(await page.evaluate(() => !window.__dorm7dev.visible), 'three-finger tap hides')
  await tri()
  check(await page.evaluate(() => window.__dorm7dev.visible), 'three-finger tap shows again')
  await page.waitForTimeout(400)
  check(await page.evaluate(() => window.__dorm7.view().id) === viewTri, 'three-finger tap never reaches the game (no navigation)')

  console.log('hotspot editor: rectangle')
  await page.tap('[data-open="hotspots"]')
  await page.waitForSelector('[data-panel="hotspots"]')
  check(await page.$('[data-dev="overlay"]') !== null, 'editor overlay canvas mounted')
  const viewBefore = await page.evaluate(() => window.__dorm7.view().id)
  await page.tap('[data-tool="rect"]')
  await touchDrag(560, 300, 760, 470)
  let ed = await editor()
  check(ed.drafts.length === 1 && ed.drafts[0].type === 'hotspot' && ed.drafts[0].area.length === 4, `rectangle drawn by touch drag (${JSON.stringify(ed.drafts[0]?.area)})`)
  check(ed.tool === 'select' && ed.selected === ed.drafts[0]?.key, 'new shape selected, back to the select tool')
  check(await page.evaluate(() => window.__dorm7.view().id) === viewBefore, 'edit mode swallowed the taps (no navigation)')
  const f0 = await page.evaluate(() => window.__dorm7.renderer.screenToFrame(560, 300))
  const a0 = ed.drafts[0]?.area ?? []
  check(Math.abs(a0[0] - f0[0]) < 0.01 && Math.abs(a0[1] - f0[1]) < 0.01, 'rectangle corner = renderer.screenToFrame of the touch point')
  await page.fill('[data-field="id"]', 'h_test_rect')
  let text = await copyVia('[data-act="copy"]')
  let parsed = null
  try { parsed = JSON.parse(text) } catch { /* reported below */ }
  check(!!parsed && parsed.id === 'h_test_rect' && Array.isArray(parsed.area), `Copy JSON yields valid JSON: ${text.replace(/\s+/g, ' ')}`)
  check(await validate('hotspot', text) === 'ok', 'snippet validates against the Hotspot schema')
  check(decimalsOk(text), 'coordinates rounded to 3 decimals')
  check(await page.evaluate(() => window.__dorm7dev.lastCopy) === text, 'copied text recorded')
  const clip = await page.evaluate(() => navigator.clipboard?.readText?.().catch(() => null) ?? null)
  const copyState = await page.$eval('[data-dev="copy-state"]', el => el.textContent).catch(() => '')
  check(clip === text || /copied/i.test(copyState), `clipboard holds the snippet (${clip === text ? 'readText matches' : copyState})`)

  console.log('hotspot editor: edit handles')
  const before = (await editor()).drafts[0].area
  const [hx, hy] = await frameToScreen(before[2], before[3])
  await touchDrag(hx, hy, hx + 60, hy + 40)
  const after = (await editor()).drafts[0].area
  check(after[2] > before[2] + 0.02 && after[3] > before[3] + 0.02 && Math.abs(after[0] - before[0]) < 1e-9, `corner handle drag resizes (${before.map(v => v.toFixed(3))} → ${after.map(v => v.toFixed(3))})`)
  const [cx, cy] = await frameToScreen((after[0] + after[2]) / 2, (after[1] + after[3]) / 2)
  await touchDrag(cx, cy, cx - 50, cy)
  const moved = (await editor()).drafts[0].area
  check(moved[0] < after[0] - 0.02 && Math.abs((moved[2] - moved[0]) - (after[2] - after[0])) < 1e-6, 'drag inside moves the shape')

  console.log('hotspot editor: polygon')
  await page.tap('[data-tool="poly"]')
  await page.tap('[data-type="new-exit"]')
  for (const [x, y] of [[820, 250], [960, 280], [940, 430]]) { await page.touchscreen.tap(x, y); await page.waitForTimeout(420) }
  await page.touchscreen.tap(840, 420)
  await page.waitForTimeout(60)
  await page.touchscreen.tap(840, 420)
  await page.waitForTimeout(100)
  ed = await editor()
  const poly = ed.drafts.find(d => d.type === 'exit')
  check(!!poly && poly.area.length === 4 && Array.isArray(poly.area[0]), `double-tap closes a 4-point polygon (${poly ? poly.area.length : 0} pts)`)
  check(poly?.fields.id === 'x_new_1', `auto id for a new exit (${poly?.fields.id})`)
  text = await copyVia('[data-act="copy"]')
  check(/target view/.test(await page.$eval('[data-dev="snippet"]', el => el.textContent)), 'exit without a target is reported, not copied')
  await page.fill('[data-field="to"]', viewBefore)
  text = await copyVia('[data-act="copy"]')
  check(await validate('exit', text) === 'ok', `polygon exit snippet validates against the Exit schema: ${text.replace(/\s+/g, ' ')}`)
  check(decimalsOk(text), 'polygon coordinates rounded to 3 decimals')

  console.log('hotspot editor: existing areas and copy all')
  const existing = await page.evaluate(() => window.__dorm7.hotspots()[0] ?? null)
  if (existing) {
    await page.tap('[data-tool="select"]')
    const a = existing.area
    // a fifth in from the left edge: the centre of the first hotspot (the 302 locker) lies under the h_test_rect draft
    const c = a.length === 4 && typeof a[0] === 'number' ? [a[0] + (a[2] - a[0]) * 0.2, (a[1] + a[3]) / 2] : a[0]
    const [ex, ey] = await frameToScreen(c[0], c[1])
    // the hotspot panel covers the left side: tap through the overlay only where it is visible
    const covered = await page.evaluate(([x, y]) => {
      const el = document.getElementById('dorm7-dev').shadowRoot.elementFromPoint(x, y)
      return !el || !el.classList.contains('dv-overlay')
    }, [ex, ey])
    if (covered) await page.tap(`[data-existing="${existing.id}"]`)
    else await page.touchscreen.tap(ex, ey)
    ed = await editor()
    const copy = ed.drafts.find(d => d.origin === 'existing')
    check(!!copy && copy.fields.id === existing.id && ed.selected === copy.key, `existing hotspot ${existing.id} opened for editing (${covered ? 'list' : 'tap on the view'})`)
    text = await copyVia('[data-act="copy"]')
    const obj = JSON.parse(text)
    check(obj.id === existing.id && JSON.stringify(Object.keys(obj).sort()) === JSON.stringify(Object.keys(existing).sort()), 'existing snippet keeps every original field')
    check(await validate('hotspot', text) === 'ok', 'existing hotspot snippet validates')
    await page.evaluate(() => window.__dorm7dev.controller.editor.select(null))
  }
  await page.evaluate(() => new Promise(r => setTimeout(r, 50)))
  text = await copyVia('[data-act="copy-all"]')
  const group = JSON.parse(text)
  check(Array.isArray(group.hotspots) && Array.isArray(group.exits), `copy all groups hotspots and exits (${group.hotspots?.length}/${group.exits?.length})`)
  check(await validate('group', text) === 'ok', 'grouped snippet validates against the view schema')
  await page.screenshot({ path: `${SHOTS}/01-hotspot-editor.png` })
  await page.tap('[data-act="capture"] input')
  check(await page.evaluate(() => !window.__dorm7dev.controller.editor.state.capture), 'pass-through mode')
  await page.tap('[data-panel="hotspots"] [data-act="close"]')

  console.log('radar')
  await page.tap('[data-open="radar"]')
  await page.waitForSelector('[data-dev="radar"] canvas')
  await page.waitForTimeout(700)
  const radar = await page.evaluate(() => ({
    rows: document.getElementById('dorm7-dev').shadowRoot.querySelectorAll('[data-dev="sources"] tbody tr').length,
    sources: window.__dorm7.audioSources().length,
  }))
  check(radar.rows === radar.sources, `radar lists every active source (${radar.rows}/${radar.sources})`)
  const canSolo = await page.evaluate(() => window.__dorm7dev.controller.audio.canSolo)
  if (canSolo && radar.rows) {
    await page.tap('[data-dev="sources"] tbody tr:first-child button')
    check(await page.evaluate(() => window.__dorm7dev.controller.solo !== null), 'solo a source')
    await page.tap('[data-dev="sources"] tbody tr:first-child button')
    check(await page.evaluate(() => window.__dorm7dev.controller.solo === null), 'unsolo')
  }
  const head = await page.$('[data-panel="radar"] .dv-head')
  const hb = await head.boundingBox()
  await touchDrag(hb.x + 60, hb.y + hb.height / 2, hb.x - 200, hb.y + 120)
  const moved2 = await page.evaluate(() => window.__dorm7dev.controller.layout.panels.radar)
  check(moved2.x !== null && Math.abs(moved2.x - (hb.x - 260)) < 4 && Math.abs(moved2.y - (hb.y + 120 - hb.height / 2 + 0)) < 30, `panel dragged by its title bar (${moved2.x}, ${moved2.y})`)
  await page.tap('[data-panel="radar"] [data-act="collapse"]')
  check(await page.evaluate(() => window.__dorm7dev.controller.layout.panels.radar.collapsed), 'panel collapses')
  await page.tap('[data-panel="radar"] [data-act="collapse"]')

  console.log('jump')
  await page.tap('[data-open="jump"]')
  await page.waitForSelector('[data-dev="jump"]')
  await page.tap('[data-hour="01:00"]')
  await page.waitForFunction(() => window.__dorm7.state().hour === '01:00', null, { timeout: 5000 }).catch(() => {})
  const st1 = await page.evaluate(() => ({ hour: window.__dorm7.state().hour, minute: window.__dorm7.state().minute }))
  check(st1.hour === '01:00' && st1.minute >= 120 && st1.minute < 180, `jump to hour sets chapter and minute (${st1.hour}, ${st1.minute})`)
  const target = await page.evaluate(() => window.__dorm7.views().find(v => v.id !== window.__dorm7.view()?.id && v.kind === 'scene')?.id)
  if (target) {
    await page.fill('[data-dev="view-search"]', target.toLowerCase())
    await page.tap(`[data-view="${target}"]`)
    await page.waitForFunction(t => window.__dorm7.view()?.id === t, target, { timeout: 8000 }).catch(() => {})
    check(await page.evaluate(() => window.__dorm7.view().id) === target, `jump to view via search (${target})`)
  }
  await page.tap('[data-act="freeroam"] input')
  check(await page.evaluate(() => window.__dorm7.freeRoam === true), 'free roam on')
  await page.tap('[data-act="freeroam"] input')
  check(await page.evaluate(() => window.__dorm7.freeRoam === false), 'free roam off')
  await page.tap('[data-panel="jump"] [data-act="close"]')

  console.log('flags')
  await page.tap('[data-open="flags"]')
  await page.waitForSelector('[data-dev="flag-table"]')
  await page.fill('[data-dev="new-flag-name"]', 'dev_e2e_flag')
  await page.tap('[data-act="add-flag"]')
  check(await page.evaluate(() => window.__dorm7.state().flags.dev_e2e_flag === true), 'add a flag')
  await page.waitForSelector('[data-flag-input="dev_e2e_flag"]')
  await page.tap('[data-flag-input="dev_e2e_flag"]')
  check(await page.evaluate(() => window.__dorm7.state().flags.dev_e2e_flag === false), 'toggle a bool flag inline')
  await page.evaluate(() => window.__dorm7.setFlag('dev_e2e_num', 3))
  await page.waitForSelector('[data-flag-input="dev_e2e_num"]')
  await page.fill('[data-flag-input="dev_e2e_num"]', '7.5')
  await page.press('[data-flag-input="dev_e2e_num"]', 'Enter')
  check(await page.evaluate(() => window.__dorm7.state().flags.dev_e2e_num === 7.5), 'edit a number flag inline')
  await page.tap('[data-tab="state"]')
  check(await page.$('[data-dev="state-lists"]') !== null, 'state lists tab')
  await page.tap('[data-tab="log"]')
  await page.waitForSelector('[data-dev="log"]')
  const logLines = await page.evaluate(() => window.__dorm7dev.controller.log.lines.length)
  check(logLines > 0, `dev log captured ${logLines} entries`)
  await page.tap('[data-panel="flags"] [data-act="close"]')

  console.log('assets')
  await page.tap('[data-open="assets"]')
  await page.waitForSelector('[data-dev="asset-table"]')
  await page.waitForFunction(() => !document.getElementById('dorm7-dev').shadowRoot.querySelector('[data-status="checking"]'), null, { timeout: 10000 }).catch(() => {})
  const st = await page.evaluate(() => [...document.getElementById('dorm7-dev').shadowRoot.querySelectorAll('[data-asset]')].map(r => r.getAttribute('data-status')))
  check(st.length > 0 && st.every(s => s !== 'checking'), `asset statuses resolved (${st.length} files: ${[...new Set(st)].join(', ')})`)
  check(await page.$('[data-dev="render-stats"]') !== null, 'renderer stats shown')

  console.log('everything open')
  for (const id of ['hotspots', 'radar', 'jump', 'flags']) await page.tap(`[data-open="${id}"]`)
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOTS}/02-all-panels.png` })

  check(pageErrors.length === 0, `no page errors${pageErrors.length ? ': ' + pageErrors.join(' | ') : ''}`)
  check(devErrors.length === 0, `no dev-tool console errors${devErrors.length ? ': ' + devErrors.join(' | ') : ''}`)
} catch (e) {
  if (loads > 1) console.log('  note: the page reloaded during the run (Vite full reload after another edit); rerun if this failure is unexpected')
  failures.push(String(e?.stack ?? e))
  console.log('  FAIL ' + String(e?.stack ?? e))
  await page.screenshot({ path: `${SHOTS}/error.png` }).catch(() => {})
} finally {
  await page.evaluate(() => {
    try {
      const c = window.__dorm7dev?.controller
      c?.editor.clearView()
      c?.editor.flush()
      window.__dorm7?.setFlag('dev_e2e_flag', false)
    } catch { /* ignore */ }
  }).catch(() => {})
  await browser.close()
}

console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall dev checks passed')
console.log(`screenshots: ${SHOTS}`)
process.exit(failures.length ? 1 : 0)
