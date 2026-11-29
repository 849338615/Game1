/**
 * Polish round 1: a fatal start-up error shows players a Chinese headline and hint only; the English detail goes to
 * the console, and onto the panel only in dev.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppFactories, AppOptions } from '../../src/core/bootstrap'
import { startApp } from '../../src/core/bootstrap'

interface FakeEl { tag: string; textContent: string; style: Record<string, string>; children: FakeEl[]; append(...n: FakeEl[]): void }

function fakeDocument() {
  const mk = (tag: string): FakeEl => ({
    tag, textContent: '', style: {}, children: [],
    append(...n: FakeEl[]) { this.children.push(...n) },
  })
  const boot = mk('div')
  const doc = { getElementById: (id: string) => (id === 'boot' ? boot : null), createElement: (tag: string) => mk(tag) }
  return { doc, boot }
}

const factories = {} as AppFactories
/** content whose loading throws (as a broken bundle would) */
const broken = (dev: boolean): AppOptions => ({ dev, get content(): never { throw new Error('Unexpected token < in JSON') } })

const g = globalThis as { document?: unknown }
const saved = g.document

afterEach(() => {
  g.document = saved
  vi.restoreAllMocks()
})

describe('boot failure panel', () => {
  it('players see Chinese only', async () => {
    const { doc, boot } = fakeDocument()
    g.document = doc
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await startApp(factories, broken(false))).toBeNull()
    const text = boot.children.map(c => c.textContent).join('\n')
    expect(boot.style.display).toBe('block')
    expect(text).toContain('游戏数据无法载入')
    expect(text).toContain('请刷新页面重试')
    expect(text).not.toMatch(/[A-Za-z]/)
    // the detail is still logged
    expect(err.mock.calls.flat().join(' ')).toContain('Content failed to load')
  })

  it('dev builds show the technical detail', async () => {
    const { doc, boot } = fakeDocument()
    g.document = doc
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await startApp(factories, broken(true))
    const text = boot.children.map(c => c.textContent).join('\n')
    expect(text).toContain('Content failed to load')
    expect(text).toContain('Unexpected token')
  })
})
