/**
 * Platform helpers on phones (src/ui/platform.ts): iPhone Safari has no element fullscreen (no 全屏 button, no
 * request), and fullscreen elsewhere also locks the screen to landscape where the browser allows it (Android Chrome).
 * The browser globals are stubbed per test.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fullscreenSupported, isIOS, isIPhone, lockLandscape, requestFullscreen } from '../../src/ui/platform'

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
}

function stub(ua: string, opts: { lock?: (o: string) => Promise<void> } = {}) {
  const calls = { fullscreen: 0 }
  const docEl = {
    requestFullscreen: () => { calls.fullscreen++; doc.fullscreenElement = docEl; return Promise.resolve() },
  }
  const doc: Record<string, unknown> = { fullscreenEnabled: true, fullscreenElement: null, documentElement: docEl }
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', { userAgent: ua, platform: '', maxTouchPoints: 5 })
  vi.stubGlobal('screen', { orientation: opts.lock ? { lock: opts.lock } : {} })
  return calls
}

afterEach(() => { vi.unstubAllGlobals() })

describe('platform on phones', () => {
  it('iPhone: no element fullscreen, never requested', async () => {
    const calls = stub(UA.iphone)
    expect(isIPhone()).toBe(true)
    expect(isIOS()).toBe(true)
    expect(fullscreenSupported()).toBe(false)
    expect(await requestFullscreen()).toBe(false)
    expect(calls.fullscreen).toBe(0)
  })
  it('iPad: element fullscreen as before', async () => {
    const calls = stub(UA.ipad)
    expect(isIPhone()).toBe(false)
    expect(fullscreenSupported()).toBe(true)
    expect(await requestFullscreen()).toBe(true)
    expect(calls.fullscreen).toBe(1)
  })
  it('Android: fullscreen, then the screen locks to landscape', async () => {
    const locks: string[] = []
    const calls = stub(UA.android, { lock: o => { locks.push(o); return Promise.resolve() } })
    expect(fullscreenSupported()).toBe(true)
    expect(await requestFullscreen()).toBe(true)
    expect(calls.fullscreen).toBe(1)
    await Promise.resolve()
    expect(locks).toEqual(['landscape'])
  })
  it('the orientation lock fails silently where it is refused or missing', async () => {
    stub(UA.android, { lock: () => Promise.reject(new Error('NotSupportedError')) })
    expect(await lockLandscape()).toBe(false)
    stub(UA.ipad)
    expect(await lockLandscape()).toBe(false)
    stub(UA.android, { lock: () => { throw new Error('sync') } })
    expect(await lockLandscape()).toBe(false)
  })
})
