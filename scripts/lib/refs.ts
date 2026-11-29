/**
 * Collects every asset path referenced by the content, with enough context to generate a meaningful
 * placeholder (view id/label, variant id, clip, sound, voice line …) and to report where it is used.
 */
import type {
  CctvFeed, ChatMember, Clip, ContentBundle, DarkSpec, Location, Sound, Variant, View, VoiceLine,
} from '../../src/content/schema'
import type { SourceIndex } from './content'
import { normalizeWebPath } from './paths'
import { allActions } from './walk'

export type AssetRole =
  | 'still' | 'variant' | 'lightOnly' | 'dark' | 'ambientMask' | 'depth' | 'feed'
  | 'docImage' | 'avatar' | 'chatImage' | 'jumpscare' | 'clip' | 'sound' | 'voice'

export type AssetCategory = 'image' | 'depth' | 'mask' | 'video' | 'audio'

export interface AssetRef {
  /** normalized web path relative to public/ */
  path: string
  role: AssetRole
  /** human-readable usage, e.g. "view V_302_BED › variant slippers6 › still" */
  where: string
  file?: string
  location?: Location
  view?: View
  variant?: Variant
  clip?: Clip
  sound?: Sound
  /** index of this file within sound.files */
  soundFileIndex?: number
  voice?: VoiceLine
  feed?: CctvFeed
  docId?: string
  member?: ChatMember
  messageId?: string
  jumpScareId?: string
}

export function categoryOf(role: AssetRole): AssetCategory {
  switch (role) {
    case 'depth': return 'depth'
    case 'ambientMask': return 'mask'
    case 'clip': return 'video'
    case 'sound':
    case 'voice': return 'audio'
    default: return 'image'
  }
}

const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])

/** Collect every asset reference in the bundle (one entry per usage; a path may appear several times). */
export function collectAssetRefs(bundle: ContentBundle, sources?: SourceIndex): AssetRef[] {
  const refs: AssetRef[] = []
  const add = (raw: unknown, ref: Omit<AssetRef, 'path'>) => {
    const path = normalizeWebPath(raw)
    if (path) refs.push({ ...ref, path })
  }

  for (const location of arr(bundle.locations)) {
    for (const view of arr(location.views)) {
      const file = sources?.view.get(view.id) ?? sources?.location.get(location.id)
      const base = `view ${view.id}`
      const ctx = { file, location, view }
      add(view.still, { ...ctx, role: 'still', where: `${base} › still` })
      add(view.depth, { ...ctx, role: 'depth', where: `${base} › depth` })
      addDark(add, view.dark, ctx, base)
      arr(view.lightOnly).forEach((lo, i) => add(lo?.image, { ...ctx, role: 'lightOnly', where: `${base} › lightOnly[${i}]` }))
      for (const feed of arr(view.feeds)) {
        add(feed?.still, { ...ctx, feed, role: 'feed', where: `${base} › feed ${feed?.id}` })
      }
      for (const variant of arr(view.variants)) {
        const vctx = { ...ctx, variant }
        const vbase = `${base} › variant ${variant.id}`
        add(variant.still, { ...vctx, role: 'variant', where: `${vbase} › still` })
        add(variant.depth, { ...vctx, role: 'depth', where: `${vbase} › depth` })
        addDark(add, variant.dark, vctx, vbase)
        arr(variant.lightOnly).forEach((lo, i) => add(lo?.image, { ...vctx, role: 'lightOnly', where: `${vbase} › lightOnly[${i}]` }))
      }
    }
  }

  for (const clip of arr(bundle.clips)) {
    add(clip.file, { file: sources?.clips, clip, role: 'clip', where: `clip ${clip.id}` })
  }
  for (const sound of arr(bundle.sounds)) {
    arr(sound.files).forEach((f, i) => add(f, { file: sources?.sounds, sound, soundFileIndex: i, role: 'sound', where: `sound ${sound.id}${sound.files.length > 1 ? ` › files[${i}]` : ''}` }))
  }
  for (const voice of arr(bundle.voice)) {
    add(voice.file, { file: sources?.voice, voice, role: 'voice', where: `voice ${voice.id}` })
  }
  for (const doc of arr(bundle.docs)) {
    arr(doc.pages).forEach((page, i) => add(page?.image, { file: sources?.doc.get(doc.id), docId: doc.id, role: 'docImage', where: `doc ${doc.id} › page ${i + 1} › image` }))
  }
  for (const thread of arr(bundle.chat?.threads)) {
    for (const member of arr(thread.members)) {
      add(member?.avatar, { file: sources?.chat, member, role: 'avatar', where: `chat thread ${thread.id} › member ${member?.id} › avatar` })
      arr(member?.variants).forEach((v, i) => add(v?.avatar, { file: sources?.chat, member, role: 'avatar', where: `chat thread ${thread.id} › member ${member?.id} › variants[${i}] › avatar` }))
    }
  }
  for (const msg of arr(bundle.chat?.messages)) {
    add(msg?.image, { file: sources?.chat, messageId: msg.id, role: 'chatImage', where: `chat message ${msg.id} › image` })
  }
  for (const visit of allActions(bundle, sources)) {
    const a = visit.action
    if (a.do === 'jumpScare') add(a.image, { file: visit.file, jumpScareId: a.id, role: 'jumpscare', where: `${visit.where} › image` })
  }
  return refs
}

function addDark(
  add: (raw: unknown, ref: Omit<AssetRef, 'path'>) => void,
  dark: DarkSpec | undefined,
  ctx: Omit<AssetRef, 'path' | 'role' | 'where'>,
  base: string,
) {
  if (!dark || typeof dark !== 'object') return
  add(dark.image, { ...ctx, role: 'dark', where: `${base} › dark.image` })
  add(dark.ambientMask, { ...ctx, role: 'ambientMask', where: `${base} › dark.ambientMask` })
}

/** Lower = more specific; the first-ranked usage of a path drives its placeholder. */
const ROLE_RANK: Record<AssetRole, number> = {
  still: 0, variant: 1, dark: 2, lightOnly: 3, feed: 4, depth: 5, ambientMask: 6, jumpscare: 7,
  docImage: 8, chatImage: 9, avatar: 10, clip: 11, voice: 12, sound: 13,
}

export interface AssetGroup {
  path: string
  /** the usage that defines how the placeholder looks */
  primary: AssetRef
  refs: AssetRef[]
}

/** Group usages by path (stable order: first appearance). */
export function groupAssetRefs(refs: AssetRef[]): AssetGroup[] {
  const map = new Map<string, AssetRef[]>()
  for (const r of refs) {
    const list = map.get(r.path)
    if (list) list.push(r)
    else map.set(r.path, [r])
  }
  return [...map.entries()].map(([path, list]) => ({
    path,
    refs: list,
    primary: [...list].sort((a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role])[0]!,
  }))
}

/** Paths that are referenced with conflicting categories (e.g. used as an image and as a video). */
export function conflictingCategories(groups: AssetGroup[]): { path: string; categories: AssetCategory[] }[] {
  const out: { path: string; categories: AssetCategory[] }[] = []
  for (const g of groups) {
    const cats = [...new Set(g.refs.map(r => categoryOf(r.role)))]
    if (cats.length > 1) out.push({ path: g.path, categories: cats })
  }
  return out
}

/** Index views and variants by id (for resolving clip.from / clip.to to stills). */
export function indexViews(bundle: ContentBundle) {
  const views = new Map<string, { view: View; location: Location }>()
  const variants = new Map<string, { view: View; variant: Variant; location: Location }>()
  for (const location of arr(bundle.locations)) {
    for (const view of arr(location.views)) {
      if (!views.has(view.id)) views.set(view.id, { view, location })
      for (const variant of arr(view.variants)) if (!variants.has(variant.id)) variants.set(variant.id, { view, variant, location })
    }
  }
  return { views, variants }
}

/** Resolve a SHOTLIST-ish id (view id or variant id) to the still path it shows. */
export function resolveShotStill(bundle: ContentBundle, id: string | undefined, idx = indexViews(bundle)): string | null {
  if (!id) return null
  const v = idx.views.get(id)
  if (v) return normalizeWebPath(v.view.still)
  const vr = idx.variants.get(id)
  if (vr) return normalizeWebPath(vr.variant.still ?? vr.view.still)
  return null
}
