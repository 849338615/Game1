import { describe, expect, it } from 'vitest'
import { beatAdvance, cctvStamp, chapterForMinute, chaptersCrossed, formatClock, nextChapterMinute } from '../../src/core/clock'
import { GyroTracker, screenTilt } from '../../src/core/gyro'
import { areaSize, isDrag, pickSmallest, pointInArea, zoneAt } from '../../src/core/zones'
import { dwellTension, effectiveTension, DWELL_GRACE, DWELL_MAX } from '../../src/core/tension'
import { memoryStore, sanitizeSettings, loadSettings, saveSettings, SETTINGS_KEY } from '../../src/core/save'
import { DEFAULT_SETTINGS } from '../../src/core/contracts'
import { withTimeout } from '../../src/core/util'
import { fontFaceCss } from '../../src/core/fonts'

describe('clock', () => {
  it('formats game minutes as wall-clock time', () => {
    expect(formatClock(0)).toBe('23:00')
    expect(formatClock(59)).toBe('23:59')
    expect(formatClock(60)).toBe('00:00')
    expect(formatClock(344)).toBe('04:44')
    expect(formatClock(390)).toBe('05:30')
  })
  it('knows chapters', () => {
    expect(chapterForMinute(0)).toBe('23:00')
    expect(chapterForMinute(119)).toBe('00:00')
    expect(chapterForMinute(343)).toBe('03:00')
    expect(chapterForMinute(400)).toBe('05:30')
    expect(nextChapterMinute('03:00')).toBe(344)
    expect(nextChapterMinute('05:30')).toBe(Infinity)
    expect(chaptersCrossed('23:00', 130)).toEqual(['00:00', '01:00'])
    expect(chaptersCrossed('01:00', 130)).toEqual([])
  })
  it('caps beats-mode advances below the next chapter', () => {
    expect(beatAdvance(10, '23:00', 2)).toBe(12)
    expect(beatAdvance(58, '23:00', 2)).toBe(59)
    expect(beatAdvance(59, '23:00', 2)).toBe(59)
    expect(beatAdvance(400, '05:30', 2)).toBe(402)
  })
  it('makes CCTV stamps (dated, rolling past midnight)', () => {
    expect(cctvStamp(75, 9)).toBe('00:15:09')
    expect(cctvStamp(30, 0, '2019-01-18')).toBe('2019-01-18 23:30:00')
    expect(cctvStamp(75, 9, '2019-01-18')).toBe('2019-01-19 00:15:09')
    expect(cctvStamp(75, 9, 'nonsense')).toBe('00:15:09')
  })
})

describe('zones and hit tests', () => {
  it('tests rects and polygons', () => {
    expect(pointInArea([0.1, 0.1, 0.3, 0.3], 0.2, 0.2)).toBe(true)
    expect(pointInArea([0.3, 0.3, 0.1, 0.1], 0.2, 0.2)).toBe(true)
    expect(pointInArea([0.1, 0.1, 0.3, 0.3], 0.4, 0.2)).toBe(false)
    const tri: [number, number][] = [[0, 0], [1, 0], [0, 1]]
    expect(pointInArea(tri, 0.2, 0.2)).toBe(true)
    expect(pointInArea(tri, 0.8, 0.8)).toBe(false)
    expect(areaSize([0, 0, 0.5, 0.5])).toBeCloseTo(0.25)
    expect(areaSize(tri)).toBeCloseTo(0.5)
  })
  it('prefers the smallest overlapping area', () => {
    const items = [{ id: 'big', area: [0, 0, 1, 1] as [number, number, number, number] }, { id: 'small', area: [0.4, 0.4, 0.6, 0.6] as [number, number, number, number] }]
    expect(pickSmallest(items, i => i.area, 0.5, 0.5)?.id).toBe('small')
    expect(pickSmallest(items, i => i.area, 0.1, 0.1)?.id).toBe('big')
    expect(pickSmallest(items, i => i.area, 0.5, 0.5, i => i.id !== 'small')?.id).toBe('big')
  })
  it('classifies screen zones', () => {
    expect(zoneAt(50, 400, 1180, 820)).toBe('left')
    expect(zoneAt(1150, 400, 1180, 820)).toBe('right')
    expect(zoneAt(590, 800, 1180, 820)).toBe('back')
    expect(zoneAt(50, 800, 1180, 820)).toBe('back')
    expect(zoneAt(590, 400, 1180, 820)).toBe(null)
  })
  it('tells taps from drags', () => {
    expect(isDrag(3, 4, 100)).toBe(false)
    expect(isDrag(8, 8, 100)).toBe(true)
    expect(isDrag(0, 0, 300)).toBe(true)
  })
})

describe('gyro', () => {
  it('maps tilt to screen axes per orientation', () => {
    expect(screenTilt({ beta: 10, gamma: 5 }, 0)).toEqual([5, 10])
    expect(screenTilt({ beta: 10, gamma: 5 }, 90)).toEqual([10, -5])
    expect(screenTilt({ beta: 10, gamma: 5 }, 270)).toEqual([-10, 5])
    expect(screenTilt({ beta: 10, gamma: 5 }, -90)).toEqual([-10, 5])
  })
  it('is relative to the starting pose, smoothed and clamped', () => {
    const g = new GyroTracker()
    g.update({ beta: 40, gamma: -20 }, 90)
    expect(g.step(0.016)).toEqual([0, 0])
    g.update({ beta: 46, gamma: -20 }, 90)
    let out: [number, number] = [0, 0]
    for (let i = 0; i < 60; i++) out = [...g.step(0.016)] as [number, number]
    expect(out[0]).toBeGreaterThan(0.3)
    expect(out[0]).toBeLessThanOrEqual(1)
    expect(Math.abs(out[1])).toBeLessThan(0.01)
    g.update({ beta: 140, gamma: -20 }, 90)
    for (let i = 0; i < 60; i++) out = [...g.step(0.016)] as [number, number]
    expect(out[0]).toBeLessThanOrEqual(1)
    // rotation re-baselines
    g.update({ beta: 0, gamma: 0 }, 270)
    for (let i = 0; i < 200; i++) out = [...g.step(0.016)] as [number, number]
    expect(Math.abs(out[0])).toBeLessThan(0.05)
  })
})

describe('tension', () => {
  it('adds a dwell contribution after a grace period', () => {
    expect(dwellTension(0)).toBe(0)
    expect(dwellTension(DWELL_GRACE)).toBe(0)
    expect(dwellTension(DWELL_GRACE + 60)).toBeGreaterThan(0)
    expect(dwellTension(10_000)).toBe(DWELL_MAX)
    expect(effectiveTension(0.95, 10_000)).toBe(1)
    expect(effectiveTension(NaN, 0)).toBe(0)
  })
})

describe('settings persistence', () => {
  it('sanitises and round-trips', () => {
    const st = memoryStore()
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
    saveSettings(st, { ...DEFAULT_SETTINGS, master: 0.4, jumpScares: false, quality: 'low' })
    expect(loadSettings(st)).toMatchObject({ master: 0.4, jumpScares: false, quality: 'low' })
    st.setItem(SETTINGS_KEY, '{not json')
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings({ master: 7, sfx: -1, quality: 'ultra', subtitles: 'yes' })).toMatchObject({ master: 1, sfx: 0, quality: 'auto', subtitles: true })
  })
})

describe('util', () => {
  it('times out instead of hanging', async () => {
    const never = new Promise<number>(() => {})
    expect(await withTimeout(never, 10, -1)).toBe(-1)
    expect(await withTimeout(Promise.resolve(3), 10, -1)).toBe(3)
    expect(await withTimeout(Promise.reject(new Error('x')), 10, -1)).toBe(-1)
  })
  it('builds font-face rules from hands', () => {
    const css = fontFaceCss([{ id: 'a', font: 'LXGWWenKai' }, { id: 'b', font: 'LXGWWenKai' }, { id: 'c', font: 'bad"name' }])
    expect(css.match(/@font-face/g)?.length).toBe(1)
    expect(css).toContain('fonts/LXGWWenKai.woff2')
  })
})
