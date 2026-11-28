/**
 * Asset overlay helpers: which files the current view uses, and whether each is real, a placeholder or missing.
 *
 * Placeholder status comes from public/assets/.placeholders.json (written by scripts/placeholders.ts; keys are web
 * paths like "assets/img/302/v_302_bed.webp"). A tracked file whose size differs from the manifest was replaced by
 * a real file. Existence is checked with HEAD requests (a text/html answer for a media path = SPA fallback = missing).
 */
import type { ContentBundle, SoundPlacement } from '../content/schema'
import type { ResolvedView } from '../core/contracts'

export type AssetGroup = 'image' | 'video' | 'audio'

export interface AssetRef {
  path: string
  /** what the file is for in this view (several roles joined) */
  role: string
  group: AssetGroup
}

export type AssetStatus = 'checking' | 'real' | 'placeholder' | 'missing' | 'unknown'

export interface ManifestEntry { size?: number; kind?: string }

export function normPath(p: string): string {
  return p.replace(/^\.?\/+/, '').replace(/[?#].*$/, '')
}

/** the views a view's assets come from: the resolved view plus its location (ambience, pools) */
export function collectViewAssets(view: ResolvedView | null | undefined, content: ContentBundle | null | undefined): AssetRef[] {
  if (!view) return []
  const refs = new Map<string, AssetRef>()
  const add = (path: unknown, role: string, group: AssetGroup) => {
    if (typeof path !== 'string' || !path) return
    const k = normPath(path)
    const prev = refs.get(k)
    if (prev) {
      if (!prev.role.split(', ').includes(role)) prev.role += ', ' + role
      return
    }
    refs.set(k, { path: k, role, group })
  }
  const clips = new Map((content?.clips ?? []).map(c => [c.id, c]))
  const sounds = new Map((content?.sounds ?? []).map(s => [s.id, s]))
  const clipFile = (id: string | undefined, role: string) => {
    if (!id) return
    const c = clips.get(id)
    if (c) add(c.file, `${role} ${id}`, 'video')
    else add(`(clip ${id} not in clips.json)`, role, 'video')
  }
  const soundFiles = (id: string, role: string) => {
    const s = sounds.get(id)
    if (!s) return
    for (const f of s.files ?? []) add(f, `${role} ${id}`, 'audio')
  }

  add(view.still, 'still', 'image')
  add(view.depth, 'depth', 'image')
  add(view.dark?.image, 'dark edit', 'image')
  add(view.dark?.ambientMask, 'ambient mask', 'image')
  for (const p of view.lightOnly ?? []) add(p, 'light-only', 'image')
  for (const f of view.feeds ?? []) {
    add(f.still, `feed ${f.id}`, 'image')
    clipFile(f.overlayClip?.clip, `feed ${f.id} overlay`)
  }

  if (view.loop) add(view.loop.file, `loop ${view.loop.id}`, 'video')
  if (view.overlay) add(view.overlay.file, `overlay ${view.overlay.id}`, 'video')
  for (const e of view.exits ?? []) clipFile(e.clip, `exit ${e.id}`)
  for (const h of view.hotspots ?? []) clipFile(h.clip, `hotspot ${h.id}`)
  clipFile(view.backClip, 'back')

  const placements: SoundPlacement[] = []
  const ex = (view as ResolvedView & { sounds?: SoundPlacement[] }).sounds
  if (Array.isArray(ex)) placements.push(...ex)
  for (const p of placements) if (p?.sound) soundFiles(p.sound, 'view')
  const loc = (content?.locations ?? []).find(l => l.id === view.locationId)
  for (const p of loc?.ambience ?? []) if (p?.sound) soundFiles(p.sound, 'ambience')
  for (const pool of loc?.oneShots ?? []) for (const s of pool.sounds ?? []) soundFiles(s, `pool ${pool.id}`)
  for (const e of view.exits ?? []) {
    const c = e.clip ? clips.get(e.clip) : undefined
    for (const cue of c?.cues ?? []) soundFiles(cue.sound, `cue ${c!.id}`)
  }
  const order: Record<AssetGroup, number> = { image: 0, video: 1, audio: 2 }
  return [...refs.values()].sort((a, b) => order[a.group] - order[b.group])
}

export function parseManifest(raw: unknown): Map<string, ManifestEntry> | null {
  if (!raw || typeof raw !== 'object') return null
  const files = (raw as { files?: unknown }).files
  if (!files || typeof files !== 'object') return null
  const out = new Map<string, ManifestEntry>()
  for (const [k, v] of Object.entries(files as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue
    const e = v as Record<string, unknown>
    out.set(normPath(k), {
      ...(typeof e.size === 'number' ? { size: e.size } : {}),
      ...(typeof e.kind === 'string' ? { kind: e.kind } : {}),
    })
  }
  return out
}

export interface HeadResult {
  ok: boolean
  status: number
  size: number | null
  html: boolean
}

/** status from the manifest entry (if tracked) and a HEAD answer (null = no answer) */
export function decideStatus(path: string, entry: ManifestEntry | undefined, head: HeadResult | null): AssetStatus {
  if (head && (!head.ok || (head.html && !/\.html?$/i.test(path)))) return 'missing'
  if (!entry) return head ? 'real' : 'unknown'
  if (head && head.size !== null && typeof entry.size === 'number' && head.size !== entry.size) return 'real'
  return 'placeholder'
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** probes asset status with a small concurrency limit; results are cached until refresh() */
export class AssetProbe {
  manifestState: 'idle' | 'loading' | 'ok' | 'failed' = 'idle'
  private manifest: Map<string, ManifestEntry> | null = null
  private results = new Map<string, AssetStatus>()
  private queue: string[] = []
  private running = 0
  private listeners = new Set<() => void>()
  private warned = false
  private manifestPromise: Promise<void> | null = null

  constructor(
    private readonly url: (path: string) => string,
    private readonly fetchFn: FetchLike = (i, o) => fetch(i, o),
    private readonly concurrency = 4,
  ) {}

  get placeholderCount(): number {
    return this.manifest?.size ?? 0
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private emit(): void {
    for (const fn of [...this.listeners]) {
      try { fn() } catch (e) { console.warn('[dev] asset listener failed', e) }
    }
  }

  loadManifest(): Promise<void> {
    if (this.manifestPromise) return this.manifestPromise
    this.manifestState = 'loading'
    this.manifestPromise = (async () => {
      try {
        const r = await this.fetchFn(this.url('assets/.placeholders.json'), { cache: 'no-store' })
        const type = r.headers.get('content-type') ?? ''
        const parsed = r.ok && !type.includes('text/html') ? parseManifest(await r.json()) : null
        this.manifest = parsed
        this.manifestState = parsed ? 'ok' : 'failed'
        if (!parsed) this.warnOnce(`placeholder manifest unavailable (HTTP ${r.status})`)
      } catch (e) {
        this.manifest = null
        this.manifestState = 'failed'
        this.warnOnce(`placeholder manifest failed: ${String(e)}`)
      }
      this.emit()
    })()
    return this.manifestPromise
  }

  private warnOnce(msg: string): void {
    if (this.warned) return
    this.warned = true
    console.warn('[dev] ' + msg)
  }

  /** cached status; starts a check the first time a path is asked for */
  status(path: string): AssetStatus {
    const k = normPath(path)
    const r = this.results.get(k)
    if (r) return r
    if (k.startsWith('(')) return 'missing'
    this.results.set(k, 'checking')
    this.queue.push(k)
    this.pump()
    return 'checking'
  }

  /** forget everything and reload the manifest */
  refresh(): void {
    this.results.clear()
    this.queue = []
    this.manifestPromise = null
    this.manifest = null
    this.warned = false
    void this.loadManifest()
    this.emit()
  }

  private pump(): void {
    while (this.running < this.concurrency && this.queue.length) {
      const k = this.queue.shift()!
      this.running++
      void this.check(k).finally(() => {
        this.running--
        this.pump()
      })
    }
  }

  private async check(k: string): Promise<void> {
    await this.loadManifest()
    let head: HeadResult | null = null
    try {
      const r = await this.fetchFn(this.url(k), { method: 'HEAD', cache: 'no-store' })
      const len = r.headers.get('content-length')
      head = {
        ok: r.ok,
        status: r.status,
        size: len !== null && /^\d+$/.test(len) ? Number(len) : null,
        html: (r.headers.get('content-type') ?? '').includes('text/html'),
      }
    } catch {
      head = null
    }
    if (!this.results.has(k)) return
    this.results.set(k, decideStatus(k, this.manifest?.get(k), head))
    this.emit()
  }
}
