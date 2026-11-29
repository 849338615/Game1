// Browser checks for the WP-PRES UI additions (docs/ENGINE_ADDITIONS.md P8–P11), Playwright Chromium,
// iPad landscape emulation (1180x820, touch).
// Start Vite first:  npx vite --config tests/audio/vite.e2e.config.mjs --port 5305 --strictPort --bypass-lock
// Run:               node tests/ui/additions.e2e.mjs [baseUrl] [screenshotDir]   (NODE_PATH=$(npm root -g))
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5305'
const SHOTS = process.argv[3] || join(tmpdir(), 'ui-additions-shots')
mkdirSync(SHOTS, { recursive: true })

const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

const wait = (page, ms) => page.waitForTimeout(ms)
const ev = page => page.evaluate(() => window.__events.map(e => ({ type: e.type, payload: e.payload })))
const clearEv = page => page.evaluate(() => { window.__events.length = 0 })
const has = (page, sel) => page.evaluate(s => !!document.querySelector(s), sel)
const cls = (page, sel) => page.evaluate(s => document.querySelector(s)?.className ?? '', sel)
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.textContent ?? '', sel)
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `ui-add-${name}.png`) })

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await page.goto(`${BASE}/tests/pages/ui.html?clean`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 })
  // the test page's panel toggle sits in the top-left corner where the HUD clock goes
  await page.evaluate(() => { document.getElementById('panel').style.display = 'none' })
  await wait(page, 300)
  return { ctx, page, errors }
}

async function suite(browser) {
  const { ctx, page, errors } = await open(browser)

  // ------------------------------------------------------------ P8 hour card
  console.log('P8 hour card')
  await page.evaluate(() => window.__t.card('一点', '查寝', 2, 'LongCang'))
  await wait(page, 900)
  check(await has(page, '[data-ui=hour-card]'), 'the hour card renders')
  check((await text(page, '[data-ui=hour-card-text]')) === '一点' && (await text(page, '.ui-card-sub')) === '查寝', 'with its text and sub line')
  const card = await page.evaluate(() => {
    const el = document.querySelector('[data-ui=hour-card]')
    const cs = getComputedStyle(el)
    const hit = document.elementFromPoint(300, 300)
    return {
      bg: cs.backgroundColor, z: Number(cs.zIndex), font: getComputedStyle(document.querySelector('[data-ui=hour-card-text]')).fontFamily,
      covers: el.contains(hit), hudGone: document.querySelector('[data-ui=phone]').classList.contains('gone'),
    }
  })
  check(card.bg === 'rgb(0, 0, 0)' && card.covers, 'black, full screen, it takes the taps')
  check(card.font.includes('LongCang'), `in the hand's font (${card.font})`)
  check(card.hudGone, 'the corner controls step aside')
  await shot(page, 'card')
  await page.waitForFunction(() => typeof window.__results.card === 'number', null, { timeout: 4000 })
  const cardMs = await page.evaluate(() => window.__results.card)
  check(cardMs > 1900 && cardMs < 2500, `it resolves after its duration (${cardMs} ms for 2 s)`)
  await wait(page, 100)
  check(!(await has(page, '[data-ui=hour-card]')), 'and is gone')
  check(card.z === 78, `the card sits above the overlays and below settings / title / ending (z ${card.z})`)

  // ------------------------------------------------------------ P8 HUD clock
  console.log('P8 HUD clock')
  const clock = () => page.evaluate(() => {
    const el = document.querySelector('[data-ui=hud-clock]')
    return { gone: el.classList.contains('gone'), text: el.textContent, z: Number(getComputedStyle(el).zIndex) }
  })
  check((await clock()).gone, 'hidden until setHudClock(true)')
  await page.evaluate(() => { window.__ui.phone.setClock(344); window.__t.hud(true) })
  await wait(page, 100)
  let c = await clock()
  check(!c.gone && c.text === '04:44', `shows the phone clock (${c.text})`)
  const box = await page.evaluate(() => {
    const r = document.querySelector('[data-ui=hud-clock]').getBoundingClientRect()
    const m = document.querySelector('[data-ui=menu]').getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, menuLeft: m.left }
  })
  check(box.left >= 16 && box.top >= 12 && box.right < box.menuLeft - 100, 'in the top-left corner, clear of the corner controls')
  await page.evaluate(() => window.__t.choice())
  await wait(page, 300)
  c = await clock()
  const choiceZ = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.ui-choice')).zIndex))
  check(!c.gone && c.z > choiceZ, `visible over a choice (z ${c.z} > ${choiceZ})`)
  await page.tap('[data-ui=choice-opt][data-index="0"]')
  await wait(page, 400)
  await page.evaluate(() => window.__ui.phone.open())
  await wait(page, 500)
  check(!(await clock()).gone, 'visible over the phone')
  await page.evaluate(() => window.__ui.phone.close())
  await page.evaluate(() => window.__t.doc('plain'))
  await wait(page, 400)
  check((await clock()).gone, 'hidden under the document reader')
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)
  await page.evaluate(() => window.__t.trace('一'))
  await wait(page, 400)
  check(!(await clock()).gone, 'visible over the trace sheet')
  await page.evaluate(() => window.__ui.trace('')) // replaces the open trace; resolves at once
  await wait(page, 300)
  await page.evaluate(() => window.__t.title(true))
  await wait(page, 300)
  check((await clock()).gone, 'hidden under the title')
  await page.tap('[data-ui=continue]')
  await wait(page, 900)
  await page.evaluate(() => window.__t.hud(false))
  check((await clock()).gone, 'setHudClock(false) hides it')

  // ------------------------------------------------------------ P8 pause
  console.log('P8 settings pause')
  await clearEv(page)
  await page.tap('[data-ui=menu]')
  await wait(page, 300)
  await page.tap('[data-ui=settings-back]').catch(async () => { await page.evaluate(() => document.querySelector('.ui-settings')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))) })
  await wait(page, 300)
  let pauses = (await ev(page)).filter(e => e.type === 'ui:pause').map(e => e.payload.paused)
  check(JSON.stringify(pauses) === '[true,false]', `ui:pause fires on open and close (${JSON.stringify(pauses)})`)
  await page.evaluate(() => window.__t.title(false))
  await wait(page, 2600)
  await clearEv(page)
  await page.evaluate(() => window.__ui.openSettings())
  await wait(page, 300)
  await page.evaluate(() => document.querySelector('.ui-settings').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await wait(page, 300)
  pauses = (await ev(page)).filter(e => e.type === 'ui:pause')
  check(pauses.length === 0, 'but not from the title screen')
  await page.tap('[data-ui=start]')
  await wait(page, 900)

  // ------------------------------------------------------------ P8 choice over a document
  console.log('P8 choice over a document')
  await page.evaluate(() => window.__t.doc('laminated'))
  await wait(page, 700)
  await page.evaluate(() => window.__t.choice())
  await wait(page, 500)
  const over = await page.evaluate(() => {
    const b = document.querySelector('[data-ui=choice-opt][data-index="1"]').getBoundingClientRect()
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
    return !!hit?.closest('[data-ui=choice-opt]')
  })
  check(over, 'a story choice is visible (and tappable) over an open document')
  await shot(page, 'choice-over-doc')
  await page.tap('[data-ui=choice-opt][data-index="1"]')
  await wait(page, 400)
  check((await page.evaluate(() => window.__results.choice)) === 1, 'and resolves')
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)

  // ------------------------------------------------------------ P9 phone
  console.log('P9 phone')
  await page.evaluate(() => { window.__t.phone2(0); window.__ui.phone.open('chat', 'G_CLASS') })
  await wait(page, 700)
  check((await text(page, '[data-ui=no-service]')) === '无服务' && !(await has(page, '[data-ui=signal]')), 'the status bar shows 无服务 at 0 bars')
  check((await text(page, '[data-ui=phone-title]')).includes('高三（3）班（49）'), 'open(app, thread) opens straight into the thread, titled with `count`')
  await page.evaluate(() => window.__ui.phone.setSignal(2))
  await wait(page, 100)
  check(await page.evaluate(() => document.querySelectorAll('[data-ui=signal] i.on').length === 2), 'the bars otherwise')
  await shot(page, 'phone-group')

  // member sheet + profile card
  await page.tap('[data-ui=phone-title]')
  await wait(page, 300)
  check((await text(page, '.ui-sheet-title')) === '群成员（49）', 'tapping a group header opens the member sheet (群成员（49）)')
  await page.tap('[data-ui=member][data-member=del]')
  await wait(page, 300)
  const prof = await page.evaluate(() => ({
    lines: [...document.querySelectorAll('.ui-profile-lines p')].map(p => p.textContent),
    grey: !!document.querySelector('.ui-profile .ui-avatar.deleted'),
    name: document.querySelector('.ui-profile-name')?.textContent,
  }))
  check(prof.lines.length === 2 && prof.lines[0].includes('一九九九年') && prof.grey && prof.name === '该用户已注销', `a member with a card opens a profile card (${prof.lines.join(' / ')})`)
  await shot(page, 'phone-profile')
  await page.evaluate(() => document.querySelector('[data-ui=profile-card]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await wait(page, 200)
  await page.evaluate(() => document.querySelector('[data-ui=member-sheet]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await wait(page, 200)
  await page.tap('[data-msg=C2] [data-ui=avatar]')
  await wait(page, 300)
  check(await has(page, '[data-ui=profile-card]'), 'so does tapping that member\'s avatar')
  await page.evaluate(() => document.querySelector('[data-ui=profile-card]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await wait(page, 200)

  // document messages
  await page.evaluate(() => window.__t.setDocRoute(false))
  await clearEv(page)
  await page.tap('[data-msg=C3] [data-ui=msg-doc]')
  await page.tap('[data-msg=C4] [data-ui=msg-doc]')
  await wait(page, 200)
  let docs = (await ev(page)).filter(e => e.type === 'ui:doc').map(e => e.payload.doc)
  check(JSON.stringify(docs) === '["D_FORUM","D_PLAIN"]', `a doc message (image or card) emits ui:doc (${JSON.stringify(docs)})`)
  check(!(await has(page, '[data-ui=lightbox]')), 'instead of the lightbox')
  await page.evaluate(() => window.__t.setDocRoute(true))

  // updateThreads keeps messages and unread; a recalled re-push replaces in place
  const before = await page.evaluate(() => document.querySelectorAll('.ui-convo [data-msg]').length)
  await page.evaluate(() => {
    window.__ui.phone.pushChat({ id: 'X9', thread: 'P_ST', from: 'st', text: '在吗', time: '23:50' })
    window.__ui.phone.updateThreads([{ id: 'G_CLASS', name: '高三（3）班', count: 48, members: [{ id: 'me', name: '周□' }, { id: 'ly', name: '林悦' }, { id: 'cm', name: '陈曼' }, { id: 'del', name: '该用户已注销', deleted: true }] }, { id: 'P_ST', name: '孙婷', members: [{ id: 'me', name: '周□' }, { id: 'st', name: '孙婷' }] }])
  })
  await wait(page, 200)
  const after = await page.evaluate(() => ({ n: document.querySelectorAll('.ui-convo [data-msg]').length, title: document.querySelector('[data-ui=phone-title]').textContent }))
  check(after.n === before && after.title.includes('（48）'), `updateThreads replaces metadata and keeps the log (${before} → ${after.n}, ${after.title})`)
  const unread = await page.evaluate(() => window.__ui.store.get().phone.unread.P_ST)
  check(unread === 1, `and the unread counts (${unread})`)
  await page.evaluate(() => window.__ui.phone.pushChat({ id: 'C1', thread: 'G_CLASS', from: 'ly', text: '有人在吗', time: '23:10', recalled: true }, { silent: true }))
  await wait(page, 200)
  const rec = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.ui-convo [data-msg]')]
    return { i: rows.findIndex(r => r.dataset.msg === 'C1'), recalled: rows.find(r => r.dataset.msg === 'C1')?.dataset.ui }
  })
  check(rec.i === 0 && rec.recalled === 'msg-recalled', 'a recalled re-push replaces the message in place')

  // reply chips
  await page.tap('[data-ui=phone-back]')
  await wait(page, 300)
  await page.tap('[data-thread=P_ST]')
  await wait(page, 400)
  check(await has(page, '[data-ui=reply-chips][data-message=PS_0444]'), 'the newest message with replies shows its chips')
  await shot(page, 'phone-chips')
  await clearEv(page)
  await page.tap('[data-ui=reply-chip][data-index="0"]')
  await wait(page, 100)
  const replies = (await ev(page)).filter(e => e.type === 'ui:chatReply').map(e => e.payload)
  check(replies.length === 1 && replies[0].message === 'PS_0444' && replies[0].index === 0, `a chip tap emits ui:chatReply (${JSON.stringify(replies)})`)
  check(!(await has(page, '[data-ui=reply-chips]')), 'and the chips hide at once')
  await page.tap('[data-ui=phone-back]').catch(() => {})
  await wait(page, 200)

  // notes: sections, hand font, rereads through ui:doc
  await page.evaluate(() => window.__ui.phone.open('notes'))
  await wait(page, 400)
  const secs = await page.evaluate(() => [...document.querySelectorAll('[data-ui=note-section]')].map(e => e.textContent))
  const lastNote = await page.evaluate(() => [...document.querySelectorAll('[data-ui=note]')].pop()?.dataset.note)
  check(JSON.stringify(secs) === '["守则","呼吸","问题"]' && lastNote === 'N_LOOSE', `notes group by section order, unsectioned last (${secs.join(' ')} … ${lastNote})`)
  await shot(page, 'phone-notes')
  await page.tap('[data-note=N_BR_1]')
  await wait(page, 300)
  const font = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ui=note-text]')).fontFamily)
  check(font.includes('LXGWWenKai'), `a note with a hand shows in its font (${font.split(',')[0]})`)
  await page.tap('[data-ui=phone-back]')
  await wait(page, 300)
  await clearEv(page)
  await page.evaluate(() => { window.__results.docOpenedBy = null })
  await page.tap('[data-note=D_RULES]')
  await wait(page, 700)
  const reread = await page.evaluate(() => ({ by: window.__results.docOpenedBy, doc: !!document.querySelector('.ui-doc .paper-laminated') }))
  check((await ev(page)).some(e => e.type === 'ui:doc' && e.payload.doc === 'D_RULES') && reread.by === 'ui:doc:D_RULES' && reread.doc, 'a document note reopens through ui:doc (fresh context from the game)')
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)
  check(!(await has(page, '.ui-note-page')), 'closing it returns to the notes list')
  await page.tap('[data-note=N_Q]')
  await wait(page, 300)
  check((await text(page, '[data-ui=note-text]')).includes('第六个人是谁'), 'a plain note opens as before')
  await page.tap('[data-ui=phone-home]')
  await wait(page, 300)

  // lock-screen date, caller
  await page.evaluate(() => window.__ui.phone.setClock(30))
  await wait(page, 100)
  const d1 = await text(page, '[data-ui=phone-date]')
  await page.evaluate(() => window.__ui.phone.setClock(75))
  await wait(page, 100)
  const d2 = await text(page, '[data-ui=phone-date]')
  check(d1 === '一月十九日 星期六' && d2 === '一月二十日 星期日', `the lock-screen date turns at midnight (${d1} → ${d2})`)
  await page.evaluate(() => window.__ui.phone.ring(true, '孙婷'))
  await wait(page, 200)
  check((await text(page, '[data-ui=caller]')) === '孙婷', 'the incoming call shows the caller')
  await page.evaluate(() => window.__ui.phone.ring(false))
  await page.evaluate(() => window.__ui.phone.ring(true))
  await wait(page, 100)
  check((await text(page, '[data-ui=caller]')) === '未知号码', 'and the default without one')
  await page.evaluate(() => { window.__ui.phone.ring(false); window.__ui.phone.close() })
  await wait(page, 500)

  // ------------------------------------------------------------ P10 document reader
  console.log('P10 document reader')
  await page.evaluate(() => window.__t.doc('long'))
  await wait(page, 600)
  let mounted = await page.evaluate(() => document.querySelectorAll('.ui-paper').length)
  const slots = await page.evaluate(() => document.querySelectorAll('.ui-doc-slot').length)
  check(slots === 21 && mounted <= 3, `a 21-page document mounts at most 3 pages (${mounted} of ${slots})`)
  for (let i = 0; i < 5; i++) { await page.tap('[data-ui=doc-next]'); await wait(page, 120) }
  await wait(page, 300)
  mounted = await page.evaluate(() => [...document.querySelectorAll('.ui-doc-slot')].filter(s => s.querySelector('.ui-paper')).map(s => Number(s.dataset.page)))
  check(JSON.stringify(mounted) === '[4,5,6]', `after paging, the current page and its neighbours (${JSON.stringify(mounted)})`)
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)

  await page.evaluate(() => window.__t.compareDoc())
  await wait(page, 800)
  const abs = await page.evaluate(() => {
    const el = document.querySelector('[data-block=r_hanA]')
    const paper = el.closest('.ui-paper').getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return {
      cls: el.className, left: el.style.left, top: el.style.top, width: el.style.width, inAbs: !!el.closest('.ui-paper-abs'),
      x: (r.left - paper.left) / paper.width, tape: document.querySelector('[data-block=r_xu1]').className,
      offset: document.querySelector('[data-block=r_print]').className,
    }
  })
  check(abs.inAbs && abs.cls.includes('abs') && parseFloat(abs.left) === 56 && parseFloat(abs.top) === 33 && parseFloat(abs.width) === 36, `\`at\` places a block absolutely (${abs.left}, ${abs.top}, w ${abs.width})`)
  check(abs.x > 0.5 && abs.x < 0.62, `on the sheet (x ≈ ${abs.x.toFixed(2)})`)
  check(abs.tape.includes('fx-tape') && abs.tape.includes('fx-pencil') && abs.offset.includes('fx-offset'), 'fx map to classes')
  const prior = await text(page, '[data-block=r_hanA] [data-ui=verdicts]')
  check(prior === '值班日志：像是同一个人写的。', `earlier comparisons show on open (${prior})`)
  check(await has(page, '[data-ui=compare-toggle]'), 'the 对照 toggle appears with samples in hand')
  await shot(page, 'doc-positioned')
  await page.tap('[data-ui=compare-toggle]')
  await wait(page, 200)
  const tapBlock = async id => {
    const r = await page.evaluate(i => { const el = document.querySelector(`[data-block="${i}"] .ui-block-text`).getBoundingClientRect(); return { x: el.left + 20, y: el.top + el.height / 2 } }, id)
    await page.touchscreen.tap(r.x, r.y)
    await wait(page, 200)
  }
  await tapBlock('r_xu1')
  check(await has(page, '[data-ui=compare-sheet]'), 'in compare mode a markable block opens the sample sheet')
  check((await page.evaluate(() => window.__marks.length)) === 0, '(and takes no pencil mark)')
  await page.tap('[data-ui=compare-sample][data-sample=D_ESSAY]')
  await wait(page, 300)
  const cmp = await page.evaluate(() => window.__compares.slice())
  check(cmp.length === 1 && cmp[0].block === 'r_xu1' && cmp[0].sample === 'D_ESSAY' && cmp[0].same === true, `picking a sample calls onCompare (${JSON.stringify(cmp)})`)
  check((await text(page, '[data-block=r_xu1] [data-ui=verdicts]')) === '作文：像是同一个人写的。', 'the verdict shows under the block (same)')
  await tapBlock('r_xu1')
  await page.tap('[data-ui=compare-sample][data-sample=D_DUTYLOG]')
  await wait(page, 300)
  check((await text(page, '[data-block=r_xu1] [data-ui=verdicts]')).includes('值班日志：不是一个人的字。'), 'and the different hand (diff)')
  await shot(page, 'doc-compare')
  await page.tap('[data-ui=doc-close]')
  await wait(page, 400)

  // ------------------------------------------------------------ P11 endings and the trace fade
  console.log('P11 endings + trace fade')
  await page.evaluate(() => window.__t.endingStyled())
  await wait(page, 600)
  check((await text(page, '.ui-ending-heading')) === '应到六人', 'opts.heading is shown first')
  const lines = await page.evaluate(() => [...document.querySelectorAll('[data-ui=ending-line]')].map(p => ({ t: p.textContent, w: p.classList.contains('write'), c: getComputedStyle(p).color, f: getComputedStyle(p).fontFamily })))
  check(lines.length === 2 && lines[0].w && lines[0].c === 'rgb(39, 64, 139)' && lines[0].f.includes('LongCang') && !lines[1].w, 'styled lines replace the plain ones, in their font and colour')
  await page.waitForFunction(() => document.querySelector('[data-ui=ending-line].write.on'), null, { timeout: 8000 })
  await wait(page, 600)
  const mid = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ui=ending-line].write')).clipPath)
  const right = Number((/inset\(0px ([\d.]+)%/.exec(mid) ?? [])[1])
  check(right > 5 && right < 95, `the write line wipes on left to right (${mid})`)
  await shot(page, 'ending-write')
  await page.waitForFunction(() => document.querySelector('[data-ui=ending]')?.dataset.phase === 'done', null, { timeout: 20000 })
  const done = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ui=ending-line].write')).clipPath)
  check(/inset\(0px\)|inset\(0px 0px 0px 0px\)/.test(done), `and completes (${done})`)
  await page.tap('[data-ui=ending-return]')
  await wait(page, 1200)
  check((await page.evaluate(() => window.__results.ending)) === 'done', 'the ending promise resolves')

  // trace fade: write one character from memory
  const traceOne = async fade => {
    await page.evaluate(f => window.__t.traceFade('一', f), fade)
    await page.waitForFunction(() => window.__uiTrace && window.__uiTrace.samples(3).length > 5, null, { timeout: 5000 })
    const pts = await page.evaluate(() => window.__uiTrace.samples(2))
    const ys = pts.map(p => p[1]).sort((a, b) => a - b)
    const yMid = ys[Math.floor(ys.length / 2)]
    const xs = pts.map(p => p[0])
    const x0 = Math.min(...xs), x1 = Math.max(...xs)
    for (const dy of [-6, -3, 0, 3, 6]) {
      await page.mouse.move(x0 - 4, yMid + dy)
      await page.mouse.down()
      for (let x = x0; x <= x1 + 4; x += 6) await page.mouse.move(x, yMid + dy)
      await page.mouse.up()
      if ((await page.evaluate(() => (window.__uiTraceLog ?? []).length)) > 0) break
    }
    await page.waitForFunction(() => window.__results.trace === 'done', null, { timeout: 9000 })
    return page.evaluate(() => ({ ms: window.__results.traceMs, log: (window.__uiTraceLog ?? []).slice(-1)[0] }))
  }
  await page.evaluate(() => { window.__uiTraceLog = [] })
  const plain = await traceOne(false)
  await page.evaluate(() => { window.__uiTraceLog = [] })
  let fadeSeen = false
  const fadeRun = traceOne(true)
  for (let i = 0; i < 60 && !fadeSeen; i++) {
    fadeSeen = await page.evaluate(() => !!document.querySelector('[data-ui=trace][data-fading]'))
    await wait(page, 100)
  }
  const faded = await fadeRun
  check(fadeSeen, 'with fade, the ink blurs away after the last character')
  const delta = faded.ms - plain.ms
  check(delta > 1900 && delta < 3200, `and the promise resolves about 2.4 s later (${plain.ms} → ${faded.ms} ms)`)

  // ------------------------------------------------------------ polish round 1: subtitles over a choice / an ending
  console.log('R1 subtitles above a choice and over the ending card')
  const boxOf = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }, sel)
  const hits = (a, b) => !!a && !!b && !(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1])
  const subBase = async () => { await page.evaluate(() => window.__t.sub('三〇二，周宁。', '宿管')); await wait(page, 500); return boxOf('[data-ui=subtitle]') }
  const restSub = await subBase()
  await page.evaluate(() => window.__t.choice(6))
  await wait(page, 700)
  await page.evaluate(() => window.__t.sub('三〇二，周宁。', '宿管'))
  await wait(page, 700)
  const subOver = await boxOf('[data-ui=subtitle]')
  const prompt = await boxOf('.ui-choice-prompt')
  const optBoxes = await page.evaluate(() => [...document.querySelectorAll('[data-ui=choice-opt]')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
  check(optBoxes.length === 3 && !optBoxes.some(o => hits(o, subOver)) && !hits(prompt, subOver), `a subtitle clears the open choice's options and prompt (sub ${subOver?.map(Math.round)}, prompt top ${Math.round(prompt?.[1])})`)
  check(subOver && prompt && subOver[3] <= prompt[1] + 1, 'and sits above the prompt')
  await shot(page, 'r1-sub-over-choice')
  await page.tap('[data-ui=choice-opt]')
  await wait(page, 900)
  await page.evaluate(() => window.__t.sub('熄灯了。'))
  await wait(page, 600)
  const subAfter = await boxOf('[data-ui=subtitle]')
  check(!(await has(page, '[data-ui=choice]')) && subAfter && restSub && Math.abs(subAfter[3] - restSub[3]) < 2, `with the choice gone the subtitle is back at its place (${Math.round(subAfter?.[3])} vs ${Math.round(restSub?.[3])})`)
  await page.evaluate(() => window.__t.ending('erased'))
  await wait(page, 800)
  await page.evaluate(() => window.__t.sub('……我记得你。'))
  await wait(page, 600)
  const z = await page.evaluate(() => ({
    subs: Number(getComputedStyle(document.querySelector('.ui-subs')).zIndex),
    ending: Number(getComputedStyle(document.querySelector('[data-ui=ending]')).zIndex),
  }))
  check(z.subs > z.ending, `a subtitle stacks above the ending card (${z.subs} > ${z.ending})`)
  await shot(page, 'r1-sub-over-ending')
  await page.evaluate(() => window.__ui.subtitle(null))
  await page.waitForFunction(() => document.querySelector('[data-ui=ending]')?.dataset.phase === 'done', null, { timeout: 30000 })
  await page.tap('[data-ui=ending-return]')
  await wait(page, 1200)

  check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`)
  await ctx.close()
}

const browser = await chromium.launch()
try {
  await suite(browser)
} catch (e) {
  failures.push(String(e?.stack ?? e))
  console.log('  FAIL ' + (e?.stack ?? e))
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall ui addition checks passed')
process.exit(failures.length ? 1 : 0)
