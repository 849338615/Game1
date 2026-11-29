// Browser checks for the WP-PRES dev tool additions (docs/ENGINE_ADDITIONS.md P12) against the real game (?dev):
// dev.* presets (button + automatic dev.<hour> after an hour jump), negative minutes, the runtime rows.
// Start Vite first:  npx vite --config tests/dev/vite.e2e.config.mjs --port 5306 --strictPort --bypass-lock
// Run:               node tests/dev/additions.e2e.mjs [baseUrl]   (NODE_PATH=$(npm root -g))
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://127.0.0.1:5306'
const failures = []
const check = (cond, msg) => {
  if (cond) console.log('  ok   ' + msg)
  else { console.log('  FAIL ' + msg); failures.push(msg) }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error' && /\[dev\]|src\/dev\//.test(m.text())) errors.push(m.text()) })
const st = () => page.evaluate(() => {
  const s = window.__dorm7.state()
  return { hour: s.hour, minute: s.minute, flags: { ...s.flags } }
})
const shadow = (sel, fn = 'textContent') => page.evaluate(([s, f]) => document.getElementById('dorm7-dev').shadowRoot.querySelector(s)?.[f] ?? null, [sel, fn])

try {
  console.log('boot')
  await page.goto(`${BASE}/?dev`, { waitUntil: 'load' })
  await page.waitForFunction(() => !!window.__dorm7dev && !!window.__dorm7, null, { timeout: 30000 })
  await page.tap('[data-ui="start"]')
  await page.waitForFunction(() => !!window.__dorm7.view(), null, { timeout: 30000 })
  await page.waitForTimeout(800)
  await page.evaluate(() => {
    const c = window.__dorm7dev.controller
    c.resetLayout()
    for (const id of ['hotspots', 'radar', 'jump', 'flags', 'assets']) c.closePanel(id)
    // presets as content would define them (the sample has none)
    const g = window.__dorm7.content.game
    g.sequences = { ...(g.sequences ?? {}), 'dev.e2e': [{ do: 'set', flag: 'dev_preset_ran', value: true }], 'dev.01:00': [{ do: 'set', flag: 'dev_hour_preset', value: 1 }] }
  })
  if (!(await page.evaluate(() => window.__dorm7dev.visible))) await page.tap('[data-dev="toggle"]')

  console.log('jump panel')
  await page.tap('[data-open="jump"]')
  await page.waitForSelector('[data-dev="jump"]')
  check(await page.$('[data-preset="dev.e2e"]') !== null && await page.$('[data-preset="dev.01:00"]') !== null, 'one button per dev.* sequence')
  await page.tap('[data-preset="dev.e2e"]')
  await page.waitForTimeout(400)
  check((await st()).flags.dev_preset_ran === true, 'a preset runs through hooks.run')
  await page.tap('[data-hour="01:00"]')
  await page.waitForTimeout(600)
  const s1 = await st()
  check(s1.hour === '01:00' && s1.flags.dev_hour_preset === 1, `an hour jump runs dev.<hour> (${s1.hour}, ${s1.flags.dev_hour_preset})`)
  await page.tap('[data-hour="23:00"]')
  await page.waitForTimeout(400)
  await page.fill('[data-dev="minute-input"]', '-10')
  await page.tap('[data-act="set-minute"]')
  await page.waitForTimeout(500)
  const s2 = await st()
  check(s2.minute === -10 && s2.hour === '23:00', `a negative minute is accepted (minute ${s2.minute})`)
  check(((await shadow('[data-dev="clock"]')) ?? '').startsWith('22:50'), `the clock reads 22:50 (${await shadow('[data-dev="clock"]')})`)
  await page.fill('[data-dev="minute-input"]', '-500')
  await page.tap('[data-act="set-minute"]')
  await page.waitForTimeout(300)
  check((await st()).minute === -10 && !!(await shadow('.dv-err')), 'a minute below the floor is refused with a message')
  await page.tap('[data-panel="jump"] [data-act="close"]')

  console.log('flag panel')
  await page.tap('[data-open="flags"]')
  await page.waitForSelector('[data-dev="runtime"]')
  const rows = await page.evaluate(() => [...document.getElementById('dorm7-dev').shadowRoot.querySelectorAll('[data-dev="runtime"] [data-row]')].map(e => e.textContent))
  check(['hold', 'chatQueue', 'memory', 'replies', 'signal'].every(k => rows.includes(k)), `runtime rows render (${rows.join(', ')})`)
  check(rows.some(r => r.startsWith('timer ')) || rows.includes('timers'), 'with the live timers')
  const t1 = await page.evaluate(() => document.getElementById('dorm7-dev').shadowRoot.querySelector('[data-row="timer night"]')?.nextElementSibling?.textContent ?? null)
  await page.waitForTimeout(2200)
  const t2 = await page.evaluate(() => document.getElementById('dorm7-dev').shadowRoot.querySelector('[data-row="timer night"]')?.nextElementSibling?.textContent ?? null)
  check(t1 === null || (t1 !== t2), `timers tick live (${t1} → ${t2})`)
  await page.tap('[data-panel="flags"] [data-act="close"]')

  check(errors.length === 0, `no errors (${errors.slice(0, 3).join(' | ')})`)
} catch (e) {
  failures.push(String(e?.stack ?? e))
  console.log('  FAIL ' + (e?.stack ?? e))
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall dev addition checks passed')
process.exit(failures.length ? 1 : 0)
