/**
 * One-shot pool scheduling (pure; the engine feeds it the audio clock).
 *
 * Each pool fires every uniform(minGap, maxGap) seconds, picks a sound avoiding the last `noRepeat` picks,
 * and a random position inside its az / el / dist ranges. `when` is checked at fire time (via the
 * `isActive` callback): an inactive pool skips that slot and waits a fresh gap.
 */
import type { OneShotPool } from '../content/schema'
import { polarOf, randomInAzRange, randomInRange, type Polar } from './math'

export type Rng = () => number

/** small fast seeded PRNG (tests and deterministic impulse responses) */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** random index in [0, n) avoiding `avoid` when possible */
export function pickAvoiding(n: number, avoid: readonly number[], rnd: Rng): number {
  if (n <= 1) return 0
  const allowed: number[] = []
  for (let i = 0; i < n; i++) if (!avoid.includes(i)) allowed.push(i)
  const list = allowed.length ? allowed : Array.from({ length: n }, (_, i) => i)
  return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]!
}

/** picks a file index per sound id, never repeating the previous pick of the same sound when it has several files */
export class FilePicker {
  private last = new Map<string, number>()
  constructor(private rnd: Rng = Math.random) {}

  pick(key: string, count: number): number {
    if (count <= 1) return 0
    const prev = this.last.get(key)
    const i = pickAvoiding(count, prev === undefined ? [] : [prev], this.rnd)
    this.last.set(key, i)
    return i
  }
}

export const MIN_GAP = 0.25

/** next interval for a pool, uniform in [minGap, maxGap] (sanitised) */
export function poolGap(pool: Pick<OneShotPool, 'minGap' | 'maxGap'>, rnd: Rng): number {
  const lo = Math.max(MIN_GAP, Number.isFinite(pool.minGap) ? pool.minGap : MIN_GAP)
  const hi = Math.max(lo, Number.isFinite(pool.maxGap) ? pool.maxGap : lo)
  return lo + rnd() * (hi - lo)
}

/** first interval after entering a location: shorter, so a pool is heard reasonably soon */
export function firstGap(pool: Pick<OneShotPool, 'minGap' | 'maxGap'>, rnd: Rng): number {
  const lo = Math.max(MIN_GAP, Number.isFinite(pool.minGap) ? pool.minGap : MIN_GAP)
  const hi = Math.max(lo, Number.isFinite(pool.maxGap) ? pool.maxGap : lo)
  return Math.max(0.5, lo * 0.35 + rnd() * (hi * 0.7 - lo * 0.35))
}

/** pick a sound id from the pool avoiding the last `noRepeat` picks (capped so a pick is always possible) */
export function pickPoolSound(pool: Pick<OneShotPool, 'sounds' | 'noRepeat'>, history: readonly string[], rnd: Rng): string {
  const sounds = pool.sounds
  if (sounds.length <= 1) return sounds[0] ?? ''
  const n = Math.max(0, Math.min(Math.floor(pool.noRepeat ?? 0), sounds.length - 1))
  const recent = n > 0 ? history.slice(-n) : []
  const avoid: number[] = []
  sounds.forEach((s, i) => { if (recent.includes(s)) avoid.push(i) })
  return sounds[pickAvoiding(sounds.length, avoid, rnd)]!
}

export function pushHistory(history: string[], id: string, keep: number): void {
  history.push(id)
  const k = Math.max(1, keep)
  while (history.length > k) history.shift()
}

/** random placement inside a pool's ranges (az may wrap, e.g. [150, 210] or [300, 60]) */
export function pickPlacement(pool: Pick<OneShotPool, 'az' | 'el' | 'dist'>, rnd: Rng): Polar {
  const az = randomInAzRange(pool.az, rnd)
  const el = randomInRange(pool.el, 0, rnd)
  const dist = randomInRange(pool.dist, 2, rnd)
  return polarOf({ az, el, dist })
}

export interface PoolFire {
  pool: OneShotPool
  sound: string
  at: Polar
  /** audio-clock time to start at */
  time: number
}

interface PoolState {
  pool: OneShotPool
  history: string[]
  next: number
}

export class PoolScheduler {
  private states = new Map<string, PoolState>()

  constructor(private rnd: Rng = Math.random) {}

  get size(): number { return this.states.size }

  /** replace all pools (entering a location); first fires are scheduled from `now` */
  setPools(pools: readonly OneShotPool[], now: number): void {
    this.states.clear()
    for (const pool of pools) {
      if (!pool || !Array.isArray(pool.sounds) || pool.sounds.length === 0) continue
      this.states.set(pool.id, { pool, history: [], next: now + firstGap(pool, this.rnd) })
    }
  }

  clear(): void {
    this.states.clear()
  }

  /** time of the next scheduled fire for a pool (tests / debug) */
  nextTime(poolId: string): number | undefined {
    return this.states.get(poolId)?.next
  }

  /** push a pool's next fire back (e.g. its sound is still loading), without consuming a pick */
  postpone(poolId: string, until: number): void {
    const s = this.states.get(poolId)
    if (s && s.next < until) s.next = until
  }

  /**
   * Collect fires due before `now + lookahead` and schedule each pool's following slot.
   * At most one fire per pool per call; a pool that fell far behind (clock jump) fires once and restarts its gap from now.
   */
  due(now: number, lookahead: number, isActive: (pool: OneShotPool) => boolean): PoolFire[] {
    const out: PoolFire[] = []
    for (const s of this.states.values()) {
      if (s.next > now + lookahead) continue
      const late = now - s.next > 2
      const time = late ? now + 0.02 : Math.max(s.next, now + 0.02)
      let active = false
      try { active = isActive(s.pool) } catch { active = false }
      if (active) {
        const sound = pickPoolSound(s.pool, s.history, this.rnd)
        pushHistory(s.history, sound, Math.max(1, s.pool.noRepeat ?? 1))
        out.push({ pool: s.pool, sound, at: pickPlacement(s.pool, this.rnd), time })
      }
      s.next = time + poolGap(s.pool, this.rnd)
    }
    return out
  }
}
