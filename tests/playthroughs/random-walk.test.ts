/**
 * Random-walk robustness over the real content: many seeded sessions tap random hotspots, take random exits and
 * turns, answer every choice at random (or let a timed one lapse), finish every trace and let random amounts of time
 * pass. A session must never throw, never report a runtime problem (missing media, unknown sequence, bad condition)
 * and must always reach an ending (`counted` / `erased`) or the loop within its action budget: every hour has a
 * soft cap, 04:44 runs in real time and the 05:30 roll call waits only for an answer, so time alone ends any night.
 */
import { describe, expect, it } from 'vitest'
import { HeadlessRunner, loadContentFromDisk } from '../core/runner'

const { bundle, errors } = loadContentFromDisk()

/** mulberry32: small, fast, deterministic */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Walk { seed: number; endings: string[]; variants: string[]; actions: number; seconds: number; hours: string[]; problems: string[] }

const WAITS = [1, 2, 5, 10, 20, 45]

async function walk(seed: number, scares: boolean, loops = 1, maxActions = 5000 * loops): Promise<Walk> {
  const rand = rng(seed)
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!
  const r = new HeadlessRunner(bundle, { jumpScares: scares })
  await r.start()
  const hours = new Set<string>()
  let seconds = 0
  let actions = 0
  const done = () => r.endings.some(e => e === 'counted' || e === 'erased') || r.endings.filter(e => e === 'loop').length >= loops
  const wait = async (sec: number) => {
    for (let s = 0; s < sec && !done(); s++) {
      r.story.tick(1)
      seconds++
      // like HeadlessRunner.real: drain microtasks, settle only when something started
      for (let i = 0; i < 3; i++) await Promise.resolve()
      if (r.story.busy || r.pending) await r.settle()
      if (r.pending) return
    }
    await r.settle()
  }
  while (!done() && actions < maxActions) {
    actions++
    hours.add(r.state.hour)
    const p = r.pending
    if (p) {
      if (p.kind === 'trace') { r.finishTrace(); await r.settle(); continue }
      // a timed choice may lapse (its timeout branch), otherwise any option
      if (p.timeout !== undefined && p.timeout > 0 && rand() < 0.25) {
        r.pending = null
        p.resolve(-1)
      } else r.answer(Math.floor(rand() * p.options.length))
      await r.settle()
      continue
    }
    if (!r.current) break
    const cur = r.resolve(r.current.id) ?? r.current
    const roll = rand()
    if (roll < 0.3 && cur.hotspots.length) await r.hotspot(pick(cur.hotspots).id)
    else if (roll < 0.55 && cur.exits.length) await r.exit(pick(cur.exits).id)
    else if (roll < 0.7) {
      const dirs = (['left', 'right', 'back'] as const).filter(d => cur.turns[d])
      if (dirs.length) await r.turn(pick(dirs))
      else if (cur.kind !== 'scene') await r.back()
      else await wait(pick(WAITS))
    } else if (roll < 0.78 && cur.kind !== 'scene') await r.back()
    else await wait(pick(WAITS))
  }
  return { seed, endings: [...r.endings], variants: [...r.endingVariants], actions, seconds, hours: [...hours], problems: [...r.problems] }
}

describe('random walk', () => {
  it('the content loads', () => expect(errors).toEqual([]))
  const seeds = Array.from({ length: 10 }, (_, i) => 1009 + i * 7919)
  for (const [i, seed] of seeds.entries()) {
    it(`seed ${seed} reaches an ending or the loop without problems`, async () => {
      const w = await walk(seed, i % 2 === 0)
      expect(w.problems).toEqual([])
      expect(w.endings.length, `no ending after ${w.actions} actions, ${w.seconds} s (hours seen: ${w.hours.join(' ')})`).toBeGreaterThan(0)
      console.info(`[random-walk] seed ${seed}: ${w.endings.join(',')}${w.variants.some(Boolean) ? ` (${w.variants.join(',')})` : ''} after ${w.actions} actions, ${w.seconds} s`)
    }, 120_000)
  }
  // loop nights too: keep walking through up to two loops (skip offers, persistent flags, loop echoes)
  for (const seed of [40604, 48523, 104729]) {
    it(`seed ${seed} walks on through loop nights without problems`, async () => {
      const w = await walk(seed, true, 3)
      expect(w.problems).toEqual([])
      expect(w.endings.length).toBeGreaterThan(0)
      console.info(`[random-walk] seed ${seed} (loops): ${w.endings.join(',')}${w.variants.some(Boolean) ? ` (${w.variants.join(',')})` : ''} after ${w.actions} actions, ${w.seconds} s`)
    }, 240_000)
  }
})
