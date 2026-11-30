// Browser checks for src/ui (Playwright Chromium, iPad emulation: 1180x820 landscape, 820x1180 portrait).
// Start Vite first:  npx vite --port 5305 --strictPort
// Run:               node tests/ui/ui.e2e.mjs [baseUrl] [screenshotDir]
// (needs `playwright` resolvable, e.g. NODE_PATH=$(npm root -g))
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5305'
const SHOTS = process.argv[3] || join(process.cwd(), 'docs/screenshots')
mkdirSync(SHOTS, { recursive: true })

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

async function open(browser, viewport = { width: 1180, height: 820 }) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => {
    if (m.type() !== 'error') return
    const t = m.text()
    // the missing-image test requests a file that doesn't exist on purpose
    if (/404|__missing_for_test__/.test(t)) return
    errors.push(t)
  })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await page.goto(`${BASE}/tests/pages/ui.html?clean`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })
  await page.waitForTimeout(300)
  return { ctx, page, errors }
}

const wait = (page, ms) => page.waitForTimeout(ms)
const ev = page => page.evaluate(() => window.__events.map(e => ({ type: e.type, payload: e.payload })))
const clearEv = page => page.evaluate(() => { window.__events.length = 0 })
const has = (page, sel) => page.evaluate(s => !!document.querySelector(s), sel)
const cls = (page, sel) => page.evaluate(s => document.querySelector(s)?.className ?? '', sel)
const uiText = page => page.evaluate(() => document.querySelector('.ui-root')?.innerText ?? '')

async function noLatin(page, label) {
  const text = await uiText(page)
  const m = text.match(/[A-Za-z]+/g)
  check(!m, `${label}: no Latin letters on screen${m ? ' (found: ' + m.slice(0, 5).join(', ') + ')' : ''}`)
}

async function shot(page, name) {
  await page.screenshot({ path: join(SHOTS, `ui-${name}.png`) })
  await noLatin(page, name)
}

// ================================================================ landscape suite

async function landscape(browser) {
  const { ctx, page, errors } = await open(browser)

  console.log('title')
  await page.evaluate(() => window.__t.title(false))
  await wait(page, 3400)
  check(await has(page, '.ui-title [data-ui=start]'), 'title shows a start button')
  check(!(await has(page, '.ui-title [data-ui=continue]')), 'no continue without a save')
  await shot(page, 'title')
  await page.tap('[data-ui=start]')
  await wait(page, 100)
  const order = await page.evaluate(() => window.__order.slice())
  check(order[0] === 'gesture' && order[1] === 'resolved:new', `onGesture runs before the promise resolves (${order.join(' → ')})`)
  await wait(page, 900)
  check(!(await has(page, '.ui-title')), 'title hidden after start')

  await page.evaluate(() => window.__t.title(true))
  await wait(page, 2600)
  check(await has(page, '.ui-title [data-ui=continue]'), 'continue offered with a save')
  await page.tap('[data-ui=start]')
  await wait(page, 150)
  const confirmText = await page.evaluate(() => document.querySelector('[data-ui=start]')?.textContent)
  check(confirmText === '再点一次，从头开始' && (await page.evaluate(() => window.__results.title)) === undefined, 'starting over with a save asks for a second tap')
  await page.tap('[data-ui=continue]')
  await wait(page, 100)
  check((await page.evaluate(() => window.__results.title)) === 'continue', 'continue resolves "continue"')
  await wait(page, 900)

  console.log('hud + settings')
  await shot(page, 'hud')
  await clearEv(page)
  await page.tap('[data-ui=menu]')
  await wait(page, 500)
  check(await has(page, '.ui-settings'), 'menu button opens the settings panel')
  check(!(await ev(page)).some(e => e.type === 'ui:menu'), 'opening settings does not emit ui:menu (that leaves to the title)')
  await shot(page, 'settings')
  const box = await page.evaluate(() => { const r = document.querySelector('[data-ui=slider-master]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })
  await page.tap('[data-ui=slider-master]', { position: { x: box.w * 0.2, y: box.h / 2 } })
  await wait(page, 200)
  let sets = (await ev(page)).filter(e => e.type === 'ui:settings')
  const master = sets.length ? sets[sets.length - 1].payload.master : null
  check(master !== null && Math.abs(master - 0.2) < 0.04, `tapping the slider sets the volume (${master})`)
  await page.tap('[data-ui=toggle-subtitles]')
  await page.tap('[data-ui=quality-low]')
  await wait(page, 150)
  sets = (await ev(page)).filter(e => e.type === 'ui:settings')
  const last = sets[sets.length - 1]?.payload
  check(last && last.subtitles === false && last.quality === 'low' && Math.abs(last.master - 0.2) < 0.04, 'toggles and quality emit full settings')
  await page.tap('[data-ui=settings-quit]')
  await wait(page, 200)
  check((await ev(page)).some(e => e.type === 'ui:menu') && !(await has(page, '.ui-settings')), 'return-to-title emits ui:menu and closes the panel')

  console.log('phone')
  await clearEv(page)
  await page.tap('[data-ui=phone]')
  await wait(page, 700)
  let e = await ev(page)
  check(e.some(x => x.type === 'ui:phone' && x.payload.open && x.payload.app === 'home'), 'phone button opens the phone (ui:phone home)')
  check((await page.evaluate(() => document.querySelector('[data-ui=phone-clock]')?.textContent)) === '23:41', 'lock-screen clock shows game time')
  await shot(page, 'phone-home')
  await page.tap('[data-ui=app-chat]')
  await wait(page, 400)
  check((await ev(page)).some(x => x.type === 'ui:phone' && x.payload.app === 'chat'), 'opening 消息 emits ui:phone chat')
  await shot(page, 'phone-chat')
  await page.tap('[data-thread=G_CLASS]')
  await wait(page, 500)
  check((await ev(page)).some(x => x.type === 'ui:chatOpen' && x.payload.thread === 'G_CLASS'), 'opening a thread emits ui:chatOpen')
  const convo = await page.evaluate(() => document.querySelector('.ui-convo')?.innerText ?? '')
  check(convo.includes('（已注销）'), 'deleted account carries the marker')
  check(await has(page, '.ui-msg.ghost .ui-avatar.deleted'), 'deleted account has the grey placeholder avatar')
  check(convo.includes('“许静”撤回了一条消息'), 'recalled message shown as a system line')
  check(await has(page, '[data-ui=msg-system]'), 'system message line')
  check(await has(page, '.ui-chat-img img'), 'image message')
  await page.evaluate(() => window.__t.chat(7))
  await wait(page, 900)
  check(await has(page, '.ui-chat-img.broken'), 'a missing chat image degrades to a placeholder')
  await shot(page, 'phone-convo')
  await page.tap('[data-ui=chat-image]')
  await wait(page, 300)
  check(await has(page, '[data-ui=lightbox]'), 'tapping an image opens it large')
  await page.tap('[data-ui=lightbox]')
  await wait(page, 200)
  await page.tap('[data-ui=phone-back]')
  await wait(page, 300)
  await page.tap('[data-ui=phone-home]')
  await wait(page, 300)
  await page.tap('[data-ui=app-notes]')
  await wait(page, 400)
  await shot(page, 'phone-notes')
  await page.tap('[data-note=N1]')
  await wait(page, 300)
  check((await page.evaluate(() => document.querySelector('.ui-note-text')?.textContent ?? '')).includes('周三 周宁'), 'note opens with its text')
  await page.tap('[data-ui=phone-home]')
  await wait(page, 300)
  await clearEv(page)
  await page.tap('[data-ui=app-flashlight]')
  await wait(page, 300)
  await page.tap('[data-ui=torch-toggle]')
  await wait(page, 300)
  check((await ev(page)).some(x => x.type === 'ui:flashlight' && x.payload.on === true), 'flashlight toggle emits ui:flashlight')
  await shot(page, 'phone-flashlight')
  await page.tap('[data-ui=torch-toggle]')
  await clearEv(page)
  await page.tap('[data-ui=phone-backdrop]', { position: { x: 200, y: 400 } })
  await wait(page, 600)
  check((await ev(page)).some(x => x.type === 'ui:phone' && x.payload.open === false), 'tapping outside closes the phone')

  console.log('incoming chat + banners')
  await page.evaluate(() => window.__t.incoming())
  await wait(page, 300)
  check((await cls(page, '[data-ui=phone]')).includes('buzz'), 'incoming chat shakes the phone button')
  check(await has(page, '.ui-dot'), 'unread dot on the phone button')
  check(await page.evaluate(() => [...document.querySelectorAll('[data-ui=banner]')].some(b => b.textContent.includes('你听见了吗'))), 'incoming chat shows a banner')
  await shot(page, 'notify')
  await wait(page, 6000)
  await page.evaluate(() => {
    window.__ui.phone.pushChat({ id: 'M_DUP', thread: 'G_CLASS', from: 'ly', text: '在吗', time: '23:55' })
    window.__ui.notify('林悦：在吗', 'chat')
  })
  await wait(page, 400)
  const dup = await page.evaluate(() => [...document.querySelectorAll('[data-ui=banner]')].filter(b => b.textContent.includes('在吗')).length)
  check(dup === 1, `a chat announced by the game is not shown twice (${dup})`)
  await page.evaluate(() => window.__ui.phone.ring(true))
  await wait(page, 200)
  check((await cls(page, '[data-ui=phone]')).includes('ringing'), 'ring(true) animates the phone button')
  await page.evaluate(() => window.__ui.phone.open())
  await wait(page, 700)
  check(await has(page, '[data-ui=phone-call]'), 'ringing phone shows the incoming call')
  await shot(page, 'phone-ring')
  await page.evaluate(() => { window.__ui.phone.ring(false); window.__ui.phone.close() })
  await wait(page, 600)

  console.log('flashlight quick toggle')
  await clearEv(page)
  await page.tap('[data-ui=flash-quick]')
  await wait(page, 200)
  check((await ev(page)).some(x => x.type === 'ui:flashlight' && x.payload.on === true), 'quick toggle emits ui:flashlight')
  await page.evaluate(() => window.__ui.phone.setFlashlight(false, true))
  await clearEv(page)
  await page.tap('[data-ui=flash-quick]')
  await wait(page, 200)
  check(!(await ev(page)).some(x => x.type === 'ui:flashlight'), 'a disabled flashlight does not toggle')
  await page.evaluate(() => window.__ui.phone.setFlashlight(false, false))

  console.log('documents')
  await page.evaluate(() => window.__t.doc('laminated', false))
  await wait(page, 900)
  check(!(await page.evaluate(() => document.querySelector('.ui-doc')?.innerText.includes('她还在等人点到'))), 'light-only block hidden when not lit')
  const tapBlock = async id => {
    const r = await page.evaluate(i => { const el = document.querySelector(`[data-block="${i}"] .ui-block-text`).getBoundingClientRect(); return { x: el.left + 30, y: el.top + el.height / 2 } }, id)
    await page.touchscreen.tap(r.x, r.y)
    await wait(page, 120)
  }
  for (let i = 0; i < 4; i++) await tapBlock('R1')
  const marks = await page.evaluate(() => window.__marks.map(m => m.mark))
  check(JSON.stringify(marks) === JSON.stringify(['真', '假', '?', null]), `marks cycle 真 → 假 → ? → none (${JSON.stringify(marks)})`)
  await tapBlock('R2')
  await tapBlock('R6')
  await tapBlock('R6')
  await wait(page, 600)
  await shot(page, 'doc-laminated')
  // swipe to page 2 (pointer drag)
  await page.mouse.move(800, 400)
  await page.mouse.down()
  for (let x = 780; x >= 420; x -= 40) await page.mouse.move(x, 405)
  await page.mouse.up()
  await wait(page, 500)
  const dot = await page.evaluate(() => [...document.querySelectorAll('.ui-doc-dots i')].findIndex(i => i.classList.contains('on')))
  check(dot === 1, `swipe left turns the page (${dot})`)
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)
  check((await page.evaluate(() => window.__results.doc)) === 'closed' && !(await has(page, '.ui-doc')), 'close button closes and resolves')

  await page.evaluate(() => window.__t.doc('laminated', true))
  await wait(page, 2200)
  check(await page.evaluate(() => document.querySelector('.ui-doc')?.innerText.includes('她还在等人点到')), 'light-only block revealed when lit')
  await shot(page, 'doc-laminated-lit')
  await page.touchscreen.tap(60, 300)
  await wait(page, 400)
  check((await page.evaluate(() => window.__results.doc)) === 'closed', 'tap outside the paper closes')

  for (const p of ['lined', 'ledger', 'plain', 'form', 'old', 'photo', 'card', 'screen']) {
    await page.evaluate(x => window.__t.doc(x), p)
    await wait(page, 800)
    check(await has(page, `.ui-paper.paper-${p}`), `paper ${p} renders`)
    await shot(page, `doc-${p}`)
    await page.tap('[data-ui=doc-close]')
    await wait(page, 350)
  }

  // kept documents open again from the notes app
  await page.evaluate(() => window.__ui.phone.setNotes([{ id: 'D_RULES', title: '宿舍守则', text: '' }, { id: 'N1', title: '值日表', text: '周一 林悦' }]))
  await page.evaluate(() => window.__ui.phone.open('notes'))
  await wait(page, 700)
  await page.tap('[data-note=D_RULES]')
  await wait(page, 700)
  check(await has(page, '.ui-doc .paper-laminated'), 'a kept document reopens on paper from 备忘录')
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)
  check(await has(page, '.ui-phone-layer.open'), 'closing the re-read returns to the phone')
  await page.evaluate(() => window.__ui.phone.close())
  await wait(page, 500)

  console.log('subtitles, choice, loading')
  await page.evaluate(() => window.__t.sub('三零二，周宁。', '宿管'))
  await wait(page, 600)
  await shot(page, 'subtitle')
  await page.evaluate(() => window.__ui.subtitle(null))
  await wait(page, 700)
  check(!(await has(page, '[data-ui=subtitle]')), 'subtitle(null) fades out')

  await page.evaluate(() => window.__t.choice(8))
  await wait(page, 900)
  await shot(page, 'choice')
  await page.tap('[data-ui=choice-opt][data-index="1"]')
  await wait(page, 500)
  check((await page.evaluate(() => window.__results.choice)) === 1, 'choice resolves the picked index')
  await page.evaluate(() => window.__t.choice(1))
  await wait(page, 1500)
  check((await page.evaluate(() => window.__results.choice)) === -1, 'choice times out with -1')

  await page.evaluate(() => window.__ui.showLoading(0.4))
  await wait(page, 400)
  await shot(page, 'loading')
  await page.evaluate(() => window.__ui.showLoading(1))
  await wait(page, 700)
  check(!(await has(page, '[data-ui=loading]')), 'loading at 100% hides itself')
  await page.evaluate(() => { window.__ui.showLoading(-1); window.__ui.showLoading(null) })
  await wait(page, 100)
  check(!(await has(page, '[data-ui=loading]')), 'showLoading(null) hides')

  console.log('trace')
  await page.evaluate(() => window.__t.trace('许静'))
  await page.waitForFunction(() => window.__uiTrace && window.__uiTrace.samples(3).length > 20, null, { timeout: 5000 })
  // a stray stroke is not enough
  await page.mouse.move(1000, 250)
  await page.mouse.down()
  await page.mouse.move(1010, 260)
  await page.mouse.up()
  await wait(page, 200)
  check((await page.evaluate(() => window.__uiTrace.index())) === 0, 'a stray stroke does not accept the character')
  await page.tap('[data-ui=trace-clear]')
  const traceChar = async () => {
    const startIndex = await page.evaluate(() => window.__uiTrace.index())
    // sweep the glyph every 6 scoring pixels (the scoring pen is ~9 wide), lifting the finger at gaps
    const pts = await page.evaluate(() => window.__uiTrace.samples(6))
    const stepPx = await page.evaluate(() => (document.querySelector('[data-ui=trace-canvas]').getBoundingClientRect().width / 96) * 6)
    const rows = new Map()
    for (const [x, y] of pts) {
      const k = Math.round(y)
      if (!rows.has(k)) rows.set(k, [])
      rows.get(k).push(x)
    }
    const keys = [...rows.keys()].sort((a, b) => a - b)
    let strokes = 0
    for (const y of keys) {
      // stop once the character has been accepted
      if ((await page.evaluate(() => (window.__uiTraceLog ?? []).length)) > startIndex) break
      const xs = rows.get(y).sort((a, b) => a - b)
      let start = xs[0]
      let prev = xs[0]
      const flush = async (a, b) => {
        await page.mouse.move(a, y)
        await page.mouse.down()
        await page.mouse.move((a + b) / 2, y)
        await page.mouse.move(b + 0.5, y)
        await page.mouse.up()
        strokes++
      }
      for (const x of xs.slice(1)) {
        if (x - prev > stepPx * 1.6) { await flush(start, prev); start = x }
        prev = x
      }
      await flush(start, prev)
    }
    return strokes
  }
  await traceChar()
  await wait(page, 300)
  const log1 = await page.evaluate(() => (window.__uiTraceLog ?? [])[0])
  check(log1 && log1.cov >= 0.55 && log1.strokes < 32, `tracing the glyph reaches the coverage threshold (${log1 ? log1.cov.toFixed(2) + ' after ' + log1.strokes + ' strokes' : 'not accepted'})`)
  await wait(page, 700)
  check((await page.evaluate(() => window.__uiTrace.index())) === 1, 'first character accepted, second shown')
  check(await page.evaluate(() => !!document.querySelector('[data-ui=trace-cell] img')), 'accepted character is written into the ledger cell')
  // a few strokes on the second character for the screenshot
  const pts2 = await page.evaluate(() => window.__uiTrace.samples(4))
  if (pts2.length) {
    await page.mouse.move(pts2[0][0], pts2[0][1])
    await page.mouse.down()
    for (const [x, y] of pts2.slice(0, 18)) await page.mouse.move(x, y)
    await page.mouse.up()
  }
  await wait(page, 300)
  await shot(page, 'trace')
  await page.tap('[data-ui=trace-clear]')
  await traceChar()
  await wait(page, 2200)
  check((await page.evaluate(() => window.__results.trace)) === 'done' && !(await has(page, '[data-ui=trace]')), 'trace resolves after the last character')

  console.log('ending')
  await page.evaluate(() => window.__t.ending('counted'))
  await wait(page, 4600)
  await page.waitForFunction(() => document.querySelector('[data-ui=ending]')?.dataset.phase === 'lines', null, { timeout: 4000 })
  await wait(page, 6400)
  await shot(page, 'ending')
  for (let i = 0; i < 4; i++) {
    const phase = await page.evaluate(() => document.querySelector('[data-ui=ending]')?.dataset.phase)
    if (phase === 'done') break
    await page.touchscreen.tap(590, 200)
    await wait(page, 300)
  }
  await wait(page, 1700)
  check(await page.evaluate(() => document.querySelector('[data-ui=ending-return]')?.classList.contains('on')), 'ending ends with a return button')
  await shot(page, 'ending-credits')
  await page.tap('[data-ui=ending-return]')
  await wait(page, 1200)
  check((await page.evaluate(() => window.__results.ending)) === 'done', 'return button resolves showEnding')
  await page.evaluate(() => window.__t.ending('loop'))
  await wait(page, 300)
  for (let i = 0; i < 4; i++) { await page.touchscreen.tap(590, 200); await wait(page, 200) }
  await wait(page, 1800)
  check((await page.evaluate(() => document.querySelector('[data-ui=ending-return]')?.textContent)) === '继续', 'loop ending continues instead of returning')
  await page.tap('[data-ui=ending-return]')
  await wait(page, 1200)

  console.log('input blocking + back')
  await page.evaluate(() => window.__bus.emit('state:view', { view: { kind: 'closeup' } }))
  await wait(page, 300)
  check(!(await cls(page, '[data-ui=back]')).includes('gone'), 'close-ups show a back button')
  await clearEv(page)
  await page.tap('[data-ui=back]')
  await wait(page, 150)
  check((await ev(page)).some(x => x.type === 'ui:back'), 'back button emits ui:back')
  await page.evaluate(() => window.__ui.setInputBlocked(true))
  await wait(page, 450)
  const gone = await page.evaluate(() => ['menu', 'phone', 'flash-quick', 'back'].every(k => document.querySelector(`[data-ui=${k}]`).classList.contains('gone')))
  check(gone, 'setInputBlocked(true) hides phone, flashlight, menu and back')
  await page.evaluate(() => window.__ui.setInputBlocked(false))
  await page.evaluate(() => window.__bus.emit('state:view', { view: { kind: 'scene' } }))
  await wait(page, 400)
  check(!(await cls(page, '[data-ui=phone]')).includes('gone'), 'controls return after the cutscene')

  check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`)
  await ctx.close()
}

// ================================================================ portrait

async function portrait(browser) {
  console.log('portrait')
  const { ctx, page, errors } = await open(browser, { width: 820, height: 1180 })
  await wait(page, 400)
  check(await has(page, '[data-ui=rotate]'), 'portrait shows the rotate overlay')
  check((await uiText(page)).includes('请将设备横置'), 'rotate overlay text')
  await shot(page, 'rotate')
  await page.setViewportSize({ width: 1180, height: 820 })
  await wait(page, 700)
  check(!(await has(page, '[data-ui=rotate]')), 'rotate overlay leaves in landscape')
  check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`)
  await ctx.close()
}

const browser = await chromium.launch()
try {
  await landscape(browser)
  await portrait(browser)
} catch (e) {
  failures.push(String(e?.stack ?? e))
  console.log('  FAIL ' + (e?.stack ?? e))
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall ui checks passed')
process.exit(failures.length ? 1 : 0)
