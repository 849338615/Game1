/**
 * Reference integrity for the content bundle: every id referenced anywhere exists, no duplicate ids within
 * a kind, asset paths have a sensible extension, plus warnings for unused / unreachable content.
 */
import { HOURS, HOUR_MINUTE, type Action, type Condition, type ContentBundle, type Exit, type Hotspot, type LoopRef, type SceneLayer, type SoundPlacement, type TextOverlay, type View } from '../../src/content/schema'
import type { SourceIndex } from './content'
import type { Issue } from './issues'
import { IMAGE_EXTS, VIDEO_EXTS, AUDIO_EXTS, extOf, normalizeWebPath } from './paths'
import { collectAssetRefs, categoryOf } from './refs'
import { collectActionSites, walkActions } from './walk'

/**
 * Sound ids the engine plays by name (never referenced from content): the tension layer (src/audio, including the
 * optional tense breath), footsteps per location surface, impulse-response overrides per space, and the UI sounds
 * the Game controller plays when the flashlight is toggled, the phone opens or the player turns (src/core/game.ts).
 */
export const ENGINE_SOUND = /^(?:heartbeat|player_breath|player_breath_tense|ui_flashlight|ui_phone|turn|step_[\w-]+|ir_[\w-]+)$/

/** timers every night has (src/core/state.ts) */
const BUILTIN_TIMERS = new Set(['chapter', 'night'])
/** at most this many scene layers per view (base + variants) */
const MAX_LAYERS = 8
/** at most this many streamed ambience beds per location (the media element pool) */
const MAX_STREAMED_BEDS = 3

/** every leaf of a condition (all / any / not are descended) */
export function walkCondition(c: Condition | undefined, fn: (leaf: Exclude<Condition, boolean>) => void, depth = 0): void {
  if (!c || typeof c !== 'object' || depth > 64) return
  if ('all' in c) { for (const x of arr((c as { all: Condition[] }).all)) walkCondition(x, fn, depth + 1); return }
  if ('any' in c) { for (const x of arr((c as { any: Condition[] }).any)) walkCondition(x, fn, depth + 1); return }
  if ('not' in c) { walkCondition((c as { not: Condition }).not, fn, depth + 1); return }
  fn(c)
}

/** every condition in the content, with context */
export function collectConditions(bundle: ContentBundle, sources?: SourceIndex): { cond: Condition; where: string; file?: string }[] {
  const out: { cond: Condition; where: string; file?: string }[] = []
  const add = (cond: Condition | undefined, where: string, file?: string) => { if (cond !== undefined) out.push({ cond, where, file }) }
  for (const t of arr(bundle.triggers)) add(t.when, `trigger ${t.id} › when`, sources?.trigger.get(t.id))
  for (const loc of arr(bundle.locations)) {
    const lf = sources?.location.get(loc.id)
    arr(loc.ambience).forEach((p, i) => add(p.when, `location ${loc.id} › ambience[${i}] › when`, lf))
    for (const pool of arr(loc.oneShots)) add(pool.when, `location ${loc.id} › oneShots ${pool.id} › when`, lf)
    for (const v of arr(loc.views)) {
      const f = sources?.view.get(v.id) ?? lf
      const base = `view ${v.id}`
      const viewParts = (b: string, x: { exits?: Exit[]; hotspots?: Hotspot[]; text?: TextOverlay[]; sounds?: SoundPlacement[]; layers?: SceneLayer[]; lightOnly?: { when?: Condition }[] }) => {
        for (const e of arr(x.exits)) add(e.when, `${b} › exit ${e.id} › when`, f)
        for (const h of arr(x.hotspots)) add(h.when, `${b} › hotspot ${h.id} › when`, f)
        for (const t of arr(x.text)) add(t.when, `${b} › text ${t.id} › when`, f)
        arr(x.sounds).forEach((p, i) => add(p.when, `${b} › sounds[${i}] › when`, f))
        for (const l of arr(x.layers)) add(l.when, `${b} › layer ${l.id} › when`, f)
        arr(x.lightOnly).forEach((l, i) => add(l.when, `${b} › lightOnly[${i}] › when`, f))
      }
      viewParts(base, v)
      for (const fd of arr(v.feeds)) add(fd.when, `${base} › feed ${fd.id} › when`, f)
      for (const vr of arr(v.variants)) {
        const vb = `${base} › variant ${vr.id}`
        add(vr.when, `${vb} › when`, f)
        viewParts(vb, { exits: vr.addExits, hotspots: vr.addHotspots, text: vr.addText, sounds: vr.addSounds, layers: vr.addLayers, lightOnly: vr.lightOnly })
      }
    }
  }
  for (const d of arr(bundle.docs)) {
    arr(d.pages).forEach((p, pi) => arr(p.blocks).forEach((b, bi) => add(b.when, `doc ${d.id} › page ${pi + 1} › block ${b.id ?? bi + 1} › when`, sources?.doc.get(d.id))))
  }
  for (const th of arr(bundle.chat?.threads)) {
    arr(th.variants).forEach((v, i) => add(v.when, `chat thread ${th.id} › variants[${i}] › when`, sources?.chat))
    for (const m of arr(th.members)) arr(m.variants).forEach((v, i) => add(v.when, `chat thread ${th.id} › member ${m.id} › variants[${i}] › when`, sources?.chat))
  }
  for (const m of arr(bundle.chat?.messages)) add(m.recalledWhen, `chat message ${m.id} › recalledWhen`, sources?.chat)
  for (const site of collectActionSites(bundle, sources)) {
    walkActions(site.actions, (a, w) => { if (a.do === 'if') add(a.when, `${site.where} › ${w} › when`, site.file) })
  }
  return out
}

const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])

/** Formats iPad Safari decodes everywhere the engine uses them (H.264 MP4, AAC, WebP/PNG/JPEG). */
const SAFARI_SAFE = {
  video: ['.mp4', '.m4v', '.mov'],
  audio: ['.m4a', '.aac', '.mp3', '.wav', '.caf'],
  image: ['.webp', '.png', '.jpg', '.jpeg'],
}

export interface IntegrityOptions {
  /** extra known shot ids (e.g. from assets/SHOTLIST.md) accepted for clip.from / clip.to */
  shotIds?: Set<string>
  /** duplicate sequence names found across files (the loader silently keeps the last one) */
  duplicateSequences?: { name: string; files: string[] }[]
}

export function checkIntegrity(bundle: ContentBundle, sources?: SourceIndex, opts: IntegrityOptions = {}): Issue[] {
  const issues: Issue[] = []
  const err = (file: string | undefined, where: string, message: string, code = 'ref') => issues.push({ level: 'error', file, where, message, code })
  const warn = (file: string | undefined, where: string, message: string, code = 'warn') => issues.push({ level: 'warning', file, where, message, code })

  // ------------------------------------------------------------------ id tables + duplicates
  const table = <T>(kind: string, items: T[], idOf: (t: T) => unknown, fileOf: (t: T) => string | undefined, whereOf: (id: string) => string) => {
    const seen = new Map<string, string | undefined>()
    for (const it of items) {
      const id = idOf(it)
      if (typeof id !== 'string' || !id) continue
      if (seen.has(id)) {
        const first = seen.get(id)
        err(fileOf(it), whereOf(id), `duplicate ${kind} id "${id}"${first && first !== fileOf(it) ? ` (also in ${first})` : ''}`, 'dup')
      } else seen.set(id, fileOf(it))
    }
    return new Set(seen.keys())
  }
  const views = bundle.locations.flatMap(loc => arr(loc.views).map(view => ({ loc, view })))
  const viewFile = (v: { loc: { id: string }; view: View }) => sources?.view.get(v.view.id) ?? sources?.location.get(v.loc.id)
  const locIds = table('location', bundle.locations, l => l.id, l => sources?.location.get(l.id), id => `location ${id}`)
  const viewIds = table('view', views, v => v.view.id, viewFile, id => `view ${id}`)
  const clipIds = table('clip', bundle.clips, c => c.id, () => sources?.clips, id => `clip ${id}`)
  const soundIds = table('sound', bundle.sounds, s => s.id, () => sources?.sounds, id => `sound ${id}`)
  const voiceIds = table('voice line', bundle.voice, v => v.id, () => sources?.voice, id => `voice ${id}`)
  table('trigger', bundle.triggers, t => t.id, t => sources?.trigger.get(t.id), id => `trigger ${id}`)
  const docIds = table('doc', bundle.docs, d => d.id, d => sources?.doc.get(d.id), id => `doc ${id}`)
  const threadIds = table('chat thread', bundle.chat.threads, t => t.id, () => sources?.chat, id => `chat thread ${id}`)
  const messageIds = table('chat message', bundle.chat.messages, m => m.id, () => sources?.chat, id => `chat message ${id}`)
  const noteIds = table('note', bundle.notes, n => n.id, () => sources?.notes, id => `note ${id}`)
  const handIds = table('hand', arr(bundle.game.hands), h => h.id, () => sources?.game, id => `game.hands ${id}`)
  const feeds = views.flatMap(v => arr(v.view.feeds).map(feed => ({ ...v, feed })))
  const feedIds = table('CCTV feed', feeds, f => f.feed.id, viewFile, id => `feed ${id}`)
  const sequenceNames = new Set(Object.keys(bundle.game.sequences ?? {}))
  for (const d of opts.duplicateSequences ?? []) err(d.files[1], `sequence ${d.name}`, `duplicate sequence "${d.name}" (also in ${d.files.filter((f, i) => i !== 1).join(', ')}); only one survives`, 'dup')

  // per-view ids (hotspots, exits, variants, text) and global maps for trigger targets
  const hotspotOwners = new Map<string, string[]>()
  const exitOwners = new Map<string, string[]>()
  const variantOwners = new Map<string, string[]>()
  const note = (m: Map<string, string[]>, id: string | undefined, owner: string) => {
    if (!id) return
    const l = m.get(id)
    if (l) { if (!l.includes(owner)) l.push(owner) } else m.set(id, [owner])
  }
  for (const v of views) {
    const f = viewFile(v)
    const base = `view ${v.view.id}`
    const local = (kind: string, ids: (string | undefined)[], where: string) => {
      const s = new Set<string>()
      for (const id of ids) {
        if (!id) continue
        if (s.has(id)) err(f, where, `duplicate ${kind} id "${id}" in this view`, 'dup')
        s.add(id)
      }
    }
    local('hotspot', arr(v.view.hotspots).map(h => h.id), base)
    local('exit', arr(v.view.exits).map(x => x.id), base)
    local('variant', arr(v.view.variants).map(x => x.id), base)
    local('text', arr(v.view.text).map(x => x.id), base)
    for (const h of arr(v.view.hotspots)) note(hotspotOwners, h.id, v.view.id)
    for (const x of arr(v.view.exits)) note(exitOwners, x.id, v.view.id)
    for (const vr of arr(v.view.variants)) {
      note(variantOwners, vr.id, v.view.id)
      for (const h of arr(vr.addHotspots)) note(hotspotOwners, h.id, v.view.id)
      for (const x of arr(vr.addExits)) note(exitOwners, x.id, v.view.id)
    }
  }
  for (const [kind, m] of [['hotspot', hotspotOwners], ['exit', exitOwners], ['variant', variantOwners]] as const) {
    for (const [id, owners] of m) if (owners.length > 1) warn(sources?.view.get(owners[1]!), `${kind} ${id}`, `${kind} id "${id}" is used in several views (${owners.join(', ')}); triggers targeting it match all of them`, 'dup')
  }
  for (const loc of bundle.locations) {
    const s = new Set<string>()
    for (const p of arr(loc.oneShots)) {
      if (s.has(p.id)) err(sources?.location.get(loc.id), `location ${loc.id}`, `duplicate one-shot pool id "${p.id}"`, 'dup')
      s.add(p.id)
    }
  }
  for (const th of bundle.chat.threads) {
    const s = new Set<string>()
    for (const m of arr(th.members)) {
      if (s.has(m.id)) err(sources?.chat, `chat thread ${th.id}`, `duplicate member id "${m.id}"`, 'dup')
      s.add(m.id)
    }
  }
  const blockOwners = new Map<string, string[]>()
  for (const d of bundle.docs) {
    const s = new Set<string>()
    for (const [pi, p] of arr(d.pages).entries()) {
      for (const b of arr(p.blocks)) {
        if (!b.id) continue
        if (s.has(b.id)) err(sources?.doc.get(d.id), `doc ${d.id} › page ${pi + 1}`, `duplicate block id "${b.id}" in this doc`, 'dup')
        s.add(b.id)
        note(blockOwners, b.id, d.id)
      }
    }
  }
  for (const [id, owners] of blockOwners) if (owners.length > 1) warn(sources?.doc.get(owners[1]!), `doc block ${id}`, `block id "${id}" appears in several docs (${owners.join(', ')}); they share one pencil mark`, 'dup')

  // ------------------------------------------------------------------ reference helpers
  const used = { clip: new Set<string>(), sound: new Set<string>(), voice: new Set<string>(), doc: new Set<string>(), message: new Set<string>(), note: new Set<string>(), view: new Set<string>(), seq: new Set<string>() }
  const need = (set: Set<string>, kind: string, id: unknown, file: string | undefined, where: string, track?: Set<string>) => {
    if (id === undefined || id === null) return
    if (typeof id !== 'string' || !id) { err(file, where, `invalid ${kind} reference ${JSON.stringify(id)}`); return }
    track?.add(id)
    if (!set.has(id)) err(file, where, `unknown ${kind} "${id}"${suggest(id, set)}`)
  }
  const viewById = new Map(views.map(v => [v.view.id, v.view]))
  const clipById = new Map(bundle.clips.map(c => [c.id, c]))
  const hand = (t: { hand?: string } | undefined, file: string | undefined, where: string) => {
    if (t?.hand !== undefined) need(handIds, 'hand', t.hand, file, where)
  }
  const placement = (p: SoundPlacement, file: string | undefined, where: string) => need(soundIds, 'sound', p.sound, file, `${where} › sound`, used.sound)
  const loopRef = (r: LoopRef | null | undefined, file: string | undefined, where: string, expectLoop: boolean) => {
    if (!r) return
    need(clipIds, 'clip', r.clip, file, where, used.clip)
    const c = clipById.get(r.clip)
    if (c && expectLoop && c.kind !== 'loop') warn(file, where, `clip "${r.clip}" is used as a loop but has kind "${c.kind}"`)
  }
  const exit = (x: Exit, file: string | undefined, where: string) => {
    need(viewIds, 'view', x.to, file, `${where} › to`, used.view)
    need(clipIds, 'clip', x.clip, file, `${where} › clip`, used.clip)
    const c = x.clip ? clipById.get(x.clip) : undefined
    if (c && c.kind !== 'transition' && c.kind !== 'story') warn(file, `${where} › clip`, `exit clip "${x.clip}" has kind "${c.kind}" (expected transition)`)
  }
  const hotspot = (h: Hotspot, file: string | undefined, where: string) => {
    need(viewIds, 'view', h.closeup, file, `${where} › closeup`, used.view)
    need(clipIds, 'clip', h.clip, file, `${where} › clip`, used.clip)
    need(docIds, 'doc', h.doc, file, `${where} › doc`, used.doc)
    if (h.closeup) {
      const cv = viewById.get(h.closeup)
      if (cv && cv.kind && cv.kind !== 'closeup') warn(file, `${where} › closeup`, `"${h.closeup}" is a ${cv.kind} view, not a close-up`)
    }
  }
  const text = (t: TextOverlay, file: string | undefined, where: string) => hand(t, file, `${where} › hand`)

  // ------------------------------------------------------------------ game
  const gf = sources?.game
  need(viewIds, 'view', bundle.game.start?.view, gf, 'game.start.view', used.view)
  for (const h of arr(bundle.game.hands)) if (!h.font) err(gf, `game.hands ${h.id}`, 'missing font')

  // ------------------------------------------------------------------ locations and views
  for (const loc of bundle.locations) {
    const lf = sources?.location.get(loc.id)
    arr(loc.ambience).forEach((p, i) => placement(p, lf, `location ${loc.id} › ambience[${i}]`))
    for (const pool of arr(loc.oneShots)) arr(pool.sounds).forEach(s => need(soundIds, 'sound', s, lf, `location ${loc.id} › oneShots ${pool.id}`, used.sound))
    if (!arr(loc.views).length) err(lf, `location ${loc.id}`, 'has no views')
  }
  for (const v of views) {
    const f = viewFile(v)
    const view = v.view
    const base = `view ${view.id}`
    for (const dir of ['left', 'right', 'back'] as const) need(viewIds, 'view', view.turns?.[dir], f, `${base} › turns.${dir}`, used.view)
    arr(view.exits).forEach(x => exit(x, f, `${base} › exit ${x.id}`))
    arr(view.hotspots).forEach(h => hotspot(h, f, `${base} › hotspot ${h.id}`))
    arr(view.sounds).forEach((p, i) => placement(p, f, `${base} › sounds[${i}]`))
    arr(view.text).forEach(t => text(t, f, `${base} › text ${t.id}`))
    loopRef(view.loop, f, `${base} › loop`, true)
    loopRef(view.overlayClip, f, `${base} › overlayClip`, false)
    need(viewIds, 'view', view.back, f, `${base} › back`, used.view)
    need(clipIds, 'clip', view.backClip, f, `${base} › backClip`, used.clip)
    for (const feed of arr(view.feeds)) {
      need(viewIds, 'view', feed.view, f, `${base} › feed ${feed.id} › view`, used.view)
      loopRef(feed.overlayClip, f, `${base} › feed ${feed.id} › overlayClip`, false)
    }
    if ((view.kind === 'cctv') !== (arr(view.feeds).length > 0)) {
      warn(f, base, view.kind === 'cctv' ? 'CCTV view has no feeds' : 'view has feeds but kind is not "cctv"')
    }
    const hotspotIds = new Set(arr(view.hotspots).map(h => h.id))
    const exitIdsHere = new Set(arr(view.exits).map(x => x.id))
    for (const vr of arr(view.variants)) for (const h of arr(vr.addHotspots)) hotspotIds.add(h.id)
    for (const vr of arr(view.variants)) for (const x of arr(vr.addExits)) exitIdsHere.add(x.id)
    for (const vr of arr(view.variants)) {
      const vb = `${base} › variant ${vr.id}`
      arr(vr.hideHotspots).forEach(id => { if (!hotspotIds.has(id)) err(f, `${vb} › hideHotspots`, `unknown hotspot "${id}" in this view${suggest(id, hotspotIds)}`) })
      arr(vr.hideExits).forEach(id => { if (!exitIdsHere.has(id)) err(f, `${vb} › hideExits`, `unknown exit "${id}" in this view${suggest(id, exitIdsHere)}`) })
      arr(vr.addExits).forEach(x => exit(x, f, `${vb} › exit ${x.id}`))
      arr(vr.addHotspots).forEach(h => hotspot(h, f, `${vb} › hotspot ${h.id}`))
      arr(vr.addSounds).forEach((p, i) => placement(p, f, `${vb} › addSounds[${i}]`))
      arr(vr.addText).forEach(t => text(t, f, `${vb} › text ${t.id}`))
      loopRef(vr.loop, f, `${vb} › loop`, true)
      loopRef(vr.overlayClip, f, `${vb} › overlayClip`, false)
    }
  }

  // ------------------------------------------------------------------ clips
  const variantIds = new Set(variantOwners.keys())
  for (const c of bundle.clips) {
    const f = sources?.clips
    const base = `clip ${c.id}`
    const d = c.derive
    if (d) {
      const srcs = [d.reverseOf, d.pingpongOf, d.retimeOf, d.gradeOf].filter(Boolean)
      if (srcs.length > 1) err(f, `${base} › derive`, 'set only one of reverseOf / pingpongOf / retimeOf / gradeOf')
      if (!srcs.length && d.speed === undefined) warn(f, `${base} › derive`, 'derive has no source')
      for (const s of srcs) {
        need(clipIds, 'clip', s, f, `${base} › derive`, used.clip)
        if (s === c.id) err(f, `${base} › derive`, 'a clip cannot be derived from itself')
        const sc = s ? clipById.get(s) : undefined
        if (sc && sc.file === c.file) err(f, `${base} › derive`, `derived clip must have its own file (same file as "${s}")`)
      }
      if (d.speed !== undefined && !(d.speed > 0)) err(f, `${base} › derive.speed`, 'speed must be > 0')
      const sc = srcs[0] ? clipById.get(srcs[0]) : undefined
      if (sc?.region && !c.region) warn(f, base, `source clip "${sc.id}" covers region [${sc.region.join(', ')}] but this derived clip has no region (its file is cropped the same way)`)
      if (d.trim) {
        const [a, b] = d.trim
        if (!(b > a)) err(f, `${base} › derive.trim`, `trim end ${b}s must be after its start ${a}s`)
        else if (sc && sc.duration > 0 && (a >= sc.duration || b > sc.duration + 0.05)) err(f, `${base} › derive.trim`, `trim [${a}, ${b}] is outside the source clip "${sc.id}" (0–${sc.duration}s)`)
        if (!srcs.length) warn(f, `${base} › derive.trim`, 'trim without a source clip does nothing')
      }
      const g = d.grade
      if (g && c.duration > 0 && (g.fadeIn ?? 0) + (g.fadeOut ?? 0) > c.duration) err(f, `${base} › derive.grade`, `fadeIn + fadeOut (${(g.fadeIn ?? 0) + (g.fadeOut ?? 0)}s) is longer than the clip (${c.duration}s)`)
      if (g && !srcs.length) warn(f, `${base} › derive.grade`, 'grade without a source clip does nothing (use gradeOf)')
    }
    if (!(c.duration > 0)) err(f, `${base} › duration`, 'duration must be > 0')
    arr(c.cues).forEach((cue, i) => {
      need(soundIds, 'sound', cue.sound, f, `${base} › cues[${i}]`, used.sound)
      if (cue.t < 0 || (c.duration > 0 && cue.t > c.duration)) warn(f, `${base} › cues[${i}]`, `cue time ${cue.t}s is outside the clip (0–${c.duration}s)`)
    })
    for (const k of ['from', 'to'] as const) {
      const id = c[k]
      if (id && !viewIds.has(id) && !variantIds.has(id) && !opts.shotIds?.has(id)) {
        warn(f, `${base} › ${k}`, `"${id}" is not a view, variant or SHOTLIST id (frame-match check skipped)`, 'shot')
      }
    }
    if ((c.kind === 'transition' || c.kind === 'interaction') && !d && (!c.from || !c.to)) warn(f, base, `${c.kind} clip without from/to stills (frame matching cannot be checked)`, 'shot')
  }
  // derive cycles
  for (const c of bundle.clips) {
    const seen = new Set<string>([c.id])
    let cur = c
    for (;;) {
      const s = cur.derive?.reverseOf ?? cur.derive?.pingpongOf ?? cur.derive?.retimeOf ?? cur.derive?.gradeOf
      const next = s ? clipById.get(s) : undefined
      if (!next) break
      if (seen.has(next.id)) { if (next.id === c.id) err(sources?.clips, `clip ${c.id} › derive`, `derive cycle: ${[...seen, next.id].join(' > ')}`); break }
      seen.add(next.id)
      cur = next
    }
  }

  // ------------------------------------------------------------------ triggers
  const hours = new Set<string>(HOURS)
  for (const t of bundle.triggers) {
    const f = sources?.trigger.get(t.id)
    const where = `trigger ${t.id} › target`
    const tg = t.target
    switch (t.on) {
      case 'enterView':
      case 'leaveView': need(viewIds, 'view', tg, f, where, used.view); break
      case 'enterLocation':
      case 'leaveLocation': need(locIds, 'location', tg, f, where); break
      case 'hotspot': if (tg !== undefined && !hotspotOwners.has(tg)) err(f, where, `unknown hotspot "${tg}"${suggest(tg, new Set(hotspotOwners.keys()))}`); break
      case 'exit': if (tg !== undefined && !exitOwners.has(tg)) err(f, where, `unknown exit "${tg}"${suggest(tg, new Set(exitOwners.keys()))}`); break
      case 'chapter': if (tg !== undefined && !hours.has(tg)) err(f, where, `unknown hour "${tg}" (expected one of ${HOURS.join(', ')})`); break
      case 'dwell':
        if (tg !== undefined && !viewIds.has(tg) && !locIds.has(tg)) err(f, where, `unknown view or location "${tg}"${suggest(tg, new Set([...viewIds, ...locIds]))}`)
        if (t.after === undefined) warn(f, `trigger ${t.id}`, 'dwell trigger without "after" seconds fires immediately')
        break
      case 'docClosed': need(docIds, 'doc', tg, f, where); break
      case 'clipEnd': need(clipIds, 'clip', tg, f, where, used.clip); break
      case 'chatOpen': need(threadIds, 'chat thread', tg, f, where); break
      case 'cctvFeed': need(feedIds, 'CCTV feed', tg, f, where); break
      case 'phoneOpen': if (tg !== undefined && !['home', 'chat', 'notes'].includes(tg)) warn(f, where, `phoneOpen target "${tg}" is not one of home / chat / notes`); break
      case 'minute': if (t.after === undefined) err(f, `trigger ${t.id}`, 'minute trigger needs "after" (the game minute)'); break
      case 'condition': if (t.when === undefined) err(f, `trigger ${t.id}`, 'condition trigger needs "when" (it fires when that becomes true)'); break
      case 'compare': {
        const [block, sample] = typeof tg === 'string' ? tg.split('|') : []
        if (tg !== undefined && (!block || !sample)) warn(f, where, `compare target "${tg}" should be "<block id>|<sample doc id>"`)
        else if (sample && !docIds.has(sample)) err(f, where, `unknown doc "${sample}" in compare target${suggest(sample, docIds)}`)
        else if (block && !blockOwners.has(block)) warn(f, where, `no doc has a block "${block}"`)
        break
      }
      default: break
    }
  }

  // ------------------------------------------------------------------ actions everywhere
  const sites = collectActionSites(bundle, sources)
  const runEdges = new Map<string, Set<string>>()
  const timersStarted = new Set<string>(BUILTIN_TIMERS)
  const triggerById = new Map(bundle.triggers.map(t => [t.id, t]))
  for (const site of sites) {
    const seqName = site.where.startsWith('sequence ') ? site.where.slice(9) : null
    walkActions(site.actions, (a: Action, w) => {
      const where = `${site.where} › ${w}`
      const f = site.file
      switch (a.do) {
        case 'goto': need(viewIds, 'view', a.view, f, `${where} › view`, used.view); need(clipIds, 'clip', a.clip, f, `${where} › clip`, used.clip); break
        case 'playClip': need(clipIds, 'clip', a.clip, f, `${where} › clip`, used.clip); break
        case 'sound': need(soundIds, 'sound', a.sound, f, `${where} › sound`, used.sound); break
        // the engine's stopSound also stops a playing voice line by id
        case 'stopSound':
          if (typeof a.sound === 'string' && !soundIds.has(a.sound) && voiceIds.has(a.sound)) used.voice.add(a.sound)
          else need(soundIds, 'sound', a.sound, f, `${where} › sound`, used.sound)
          break
        case 'say': need(voiceIds, 'voice line', a.line, f, `${where} › line`, used.voice); break
        case 'chat': need(messageIds, 'chat message', a.message, f, `${where} › message`, used.message); break
        case 'doc': need(docIds, 'doc', a.doc, f, `${where} › doc`, used.doc); break
        case 'note': need(noteIds, 'note', a.note, f, `${where} › note`, used.note); break
        case 'jumpScare':
          need(clipIds, 'clip', a.clip, f, `${where} › clip`, used.clip)
          need(soundIds, 'sound', a.sound, f, `${where} › sound`, used.sound)
          if (!a.clip && !a.image) warn(f, where, 'jump scare has neither clip nor image')
          break
        case 'cctv': if (a.feed !== undefined) need(feedIds, 'CCTV feed', a.feed, f, `${where} › feed`); break
        case 'run':
          need(sequenceNames, 'sequence', a.seq, f, `${where} › seq`, used.seq)
          if (seqName) { const s = runEdges.get(seqName) ?? new Set(); s.add(a.seq); runEdges.set(seqName, s) }
          break
        case 'chapter': if (!hours.has(a.hour)) err(f, `${where} › hour`, `unknown hour "${a.hour}"`); break
        case 'card': hand(a, f, `${where} › hand`); break
        case 'phone': if (a.thread !== undefined) need(threadIds, 'chat thread', a.thread, f, `${where} › thread`); break
        case 'timer': if (!a.stop) timersStarted.add(a.id); break
        case 'cancel': {
          const t = triggerById.get(a.trigger)
          if (!t) err(f, `${where} › trigger`, `unknown trigger "${a.trigger}"${suggest(a.trigger, new Set(triggerById.keys()))}`)
          else if (!t.background) warn(f, `${where} › trigger`, `trigger "${a.trigger}" is not a background trigger; cancel only stops background runs`)
          break
        }
        case 'ending':
          if (a.variant !== undefined && !bundle.game.endings?.[`${a.id}.${a.variant}`] && bundle.game.strings?.[`ending.${a.id}.${a.variant}.text`] === undefined) {
            warn(f, `${where} › variant`, `ending "${a.id}.${a.variant}" has neither a game.endings spec nor a strings["ending.${a.id}.${a.variant}.text"]; the plain "${a.id}" ending is shown`)
          }
          break
        default: break
      }
    })
  }
  // run-sequence cycles (infinite recursion)
  const visiting = new Set<string>(), finished = new Set<string>()
  const dfs = (n: string, path: string[]) => {
    if (finished.has(n)) return
    if (visiting.has(n)) { err(sources?.sequence.get(n), `sequence ${n}`, `sequence recursion: ${[...path, n].join(' > ')}`); return }
    visiting.add(n)
    for (const m of runEdges.get(n) ?? []) dfs(m, [...path, n])
    visiting.delete(n)
    finished.add(n)
  }
  for (const n of runEdges.keys()) dfs(n, [])

  // ------------------------------------------------------------------ chat
  const threadById = new Map(bundle.chat.threads.map(t => [t.id, t]))
  for (const m of bundle.chat.messages) {
    const where = `chat message ${m.id}`
    need(threadIds, 'chat thread', m.thread, sources?.chat, `${where} › thread`)
    const th = threadById.get(m.thread)
    if (th && !m.system && !arr(th.members).some(x => x.id === m.from)) err(sources?.chat, `${where} › from`, `"${m.from}" is not a member of thread ${th.id}${suggest(m.from, new Set(arr(th.members).map(x => x.id)))}`)
    if (!m.text && !m.image && !m.recalled) warn(sources?.chat, where, 'message has no text or image')
    need(docIds, 'doc', m.doc, sources?.chat, `${where} › doc`, used.doc)
    arr(m.replies).forEach((r, i) => need(messageIds, 'chat message', r.message, sources?.chat, `${where} › reply ${i + 1} › message`, used.message))
  }
  for (const th of bundle.chat.threads) arr(th.history).forEach(id => need(messageIds, 'chat message', id, sources?.chat, `chat thread ${th.id} › history`, used.message))

  // ------------------------------------------------------------------ docs, notes, voice, endings
  const sectionIds = new Set(arr(bundle.game.noteSections).map(s => s.id))
  const section = (id: string | undefined, file: string | undefined, where: string) => {
    if (id !== undefined && !sectionIds.has(id)) warn(file, where, `section "${id}" is not in game.noteSections${suggest(id, sectionIds)}`)
  }
  for (const d of bundle.docs) {
    const df = sources?.doc.get(d.id)
    arr(d.pages).forEach((p, pi) => arr(p.blocks).forEach((b, bi) => hand(b, df, `doc ${d.id} › page ${pi + 1} › block ${b.id ?? bi + 1} › hand`)))
    if (d.sample !== undefined) need(handIds, 'hand', d.sample, df, `doc ${d.id} › sample`)
    section(d.section, df, `doc ${d.id} › section`)
  }
  for (const n of bundle.notes) {
    hand(n, sources?.notes, `note ${n.id} › hand`)
    section(n.section, sources?.notes, `note ${n.id} › section`)
  }
  for (const [key, spec] of Object.entries(bundle.game.endings ?? {})) {
    const where = `game.endings["${key}"]`
    if (!/^(counted|erased|loop)(\.[^.]+)?$/.test(key)) warn(gf, where, `ending key "${key}" should be "<counted|erased|loop>" or "<id>.<variant>"`)
    arr(spec.lines).forEach((l, i) => { if (typeof l !== 'string') hand(l, gf, `${where} › lines[${i}] › hand`) })
    need(voiceIds, 'voice line', spec.voice, gf, `${where} › voice`, used.voice)
  }
  {
    const sh = bundle.game.start?.hour
    const sm = bundle.game.start?.minute
    if (typeof sm === 'number' && sh && hours.has(sh)) {
      const i = HOURS.indexOf(sh)
      const lo = i === 0 ? -120 : HOUR_MINUTE[sh]
      const next = HOURS[i + 1]
      const hi = next ? HOUR_MINUTE[next] - 1 : Infinity
      if (sm < lo || sm > hi) err(gf, 'game.start.minute', `start minute ${sm} is outside the start chapter ${sh} (${lo}…${hi === Infinity ? '' : hi})`)
    }
  }
  for (const v of bundle.voice) {
    let last = -Infinity
    for (const s of arr(v.subs)) {
      if (s.t < last) warn(sources?.voice, `voice ${v.id} › subs`, 'subtitle times are not ascending')
      last = s.t
    }
  }

  // ------------------------------------------------------------------ conditions: at / timer / remembered
  const jumpScareIds = new Set<string>()
  for (const site of sites) walkActions(site.actions, a => { if (a.do === 'jumpScare' && a.id) jumpScareIds.add(a.id) })
  const memoryIds = new Set<string>([...docIds, ...noteIds, ...hotspotOwners.keys(), ...feedIds, ...jumpScareIds])
  const atIds = new Set<string>([...viewIds, ...locIds])
  const timersRead = new Map<string, { file?: string; where: string }>()
  for (const { cond, where, file } of collectConditions(bundle, sources)) {
    walkCondition(cond, leaf => {
      if ('at' in leaf) {
        const id = (leaf as { at: string }).at
        if (!atIds.has(id)) err(file, where, `unknown view or location "${id}" in { at }${suggest(id, atIds)}`)
      } else if ('timer' in leaf) {
        const id = (leaf as { timer: string }).timer
        if (!timersRead.has(id)) timersRead.set(id, { file, where })
      } else if ('remembered' in leaf) {
        const id = (leaf as { remembered: string }).remembered
        if (!memoryIds.has(id)) warn(file, where, `{ remembered: "${id}" } matches no doc, note, hotspot, CCTV feed or jump-scare id${suggest(id, memoryIds)}`)
      }
    })
  }
  for (const [id, at] of timersRead) if (!timersStarted.has(id)) warn(at.file, at.where, `timer "${id}" is read but never started (add { "do": "timer", "id": "${id}" })`)

  // ------------------------------------------------------------------ layers, preload, signal, CCTV channels
  const refPaths = new Set(collectAssetRefs(bundle, sources).map(r => r.path))
  for (const v of views) {
    const f = viewFile(v)
    const base = `view ${v.view.id}`
    const ids = new Set<string>()
    const layerList = (list: SceneLayer[] | undefined, where: string) => {
      const local = new Set<string>()
      for (const l of arr(list)) {
        if (local.has(l.id)) err(f, where, `duplicate layer id "${l.id}"`, 'dup')
        local.add(l.id)
        ids.add(l.id)
      }
    }
    layerList(v.view.layers, base)
    for (const vr of arr(v.view.variants)) layerList(vr.addLayers, `${base} › variant ${vr.id}`)
    if (ids.size > MAX_LAYERS) warn(f, base, `${ids.size} scene layers (base + variants); at most ${MAX_LAYERS} are drawn`)
    const preload = (list: string[] | undefined, where: string) => {
      for (const p of arr(list)) {
        if (clipIds.has(p) || soundIds.has(p) || voiceIds.has(p)) continue
        const path = normalizeWebPath(p)
        if (!path || !refPaths.has(path)) warn(f, where, `preload entry "${p}" is neither a clip, sound or voice id nor an image path used elsewhere in the content`)
      }
    }
    preload(v.view.preload, `${base} › preload`)
    for (const vr of arr(v.view.variants)) preload(vr.addPreload, `${base} › variant ${vr.id} › addPreload`)
    if (v.view.cctvLayout !== 'split4') {
      for (const fd of arr(v.view.feeds)) if (fd.channel !== undefined) warn(f, `${base} › feed ${fd.id} › channel`, 'channel is only used on a view with "cctvLayout": "split4"')
    }
  }
  const soundById = new Map(bundle.sounds.map(x => [x.id, x]))
  for (const loc of bundle.locations) {
    const lf = sources?.location.get(loc.id)
    const streamed = arr(loc.ambience).filter(p => soundById.get(p.sound)?.stream).length
    if (streamed > MAX_STREAMED_BEDS) warn(lf, `location ${loc.id} › ambience`, `${streamed} streamed ambience beds; at most ${MAX_STREAMED_BEDS} play at once (the media element pool)`)
    if (loc.surface && !soundIds.has(`step_${loc.surface}`)) warn(lf, `location ${loc.id} › surface`, `surface "${loc.surface}" has no "step_${loc.surface}" sound (footsteps fall back to silence)`)
  }

  // ------------------------------------------------------------------ asset path extensions
  for (const r of collectAssetRefs(bundle, sources)) {
    const cat = categoryOf(r.role)
    const e = extOf(r.path)
    const ok = cat === 'video' ? VIDEO_EXTS.includes(e) : cat === 'audio' ? AUDIO_EXTS.includes(e) : IMAGE_EXTS.includes(e)
    if (!ok) err(r.file, r.where, `asset path "${r.path}" does not have a ${cat} extension`, 'path')
    else if (!SAFARI_SAFE[cat === 'video' ? 'video' : cat === 'audio' ? 'audio' : 'image'].includes(e)) {
      warn(r.file, r.where, `"${e}" may not play on iPad Safari (use ${SAFARI_SAFE[cat === 'video' ? 'video' : cat === 'audio' ? 'audio' : 'image'].join(' / ')})`, 'path')
    }
    if (/\s/.test(r.path)) warn(r.file, r.where, `asset path "${r.path}" contains whitespace`, 'path')
  }

  // ------------------------------------------------------------------ unused / unreachable (warnings)
  // sounds also used by the engine directly (footsteps, ui, heartbeat …) are only warnings.
  for (const c of bundle.clips) for (const s of [c.derive?.reverseOf, c.derive?.pingpongOf, c.derive?.retimeOf, c.derive?.gradeOf]) if (s) used.clip.add(s)
  for (const c of bundle.clips) if (!used.clip.has(c.id) && !c.derive) warn(sources?.clips, `clip ${c.id}`, 'clip is never used', 'unused')
  for (const c of bundle.clips) if (!used.clip.has(c.id) && c.derive) warn(sources?.clips, `clip ${c.id}`, 'derived clip is never used', 'unused')
  for (const s of bundle.sounds) {
    if (used.sound.has(s.id) || ENGINE_SOUND.test(s.id)) continue
    warn(sources?.sounds, `sound ${s.id}`, 'sound is not referenced by content (fine if the engine plays it by id)', 'unused')
  }
  for (const v of bundle.voice) if (!used.voice.has(v.id)) warn(sources?.voice, `voice ${v.id}`, 'voice line is never said', 'unused')
  for (const d of bundle.docs) if (!used.doc.has(d.id)) warn(sources?.doc.get(d.id), `doc ${d.id}`, 'doc is never opened', 'unused')
  for (const m of bundle.chat.messages) if (!used.message.has(m.id)) warn(sources?.chat, `chat message ${m.id}`, 'message is never sent (not in a chat action or thread history)', 'unused')
  for (const n of bundle.notes) if (!used.note.has(n.id)) warn(sources?.notes, `note ${n.id}`, 'note is never added', 'unused')
  for (const name of sequenceNames) if (!used.seq.has(name) && !name.startsWith('dev.')) warn(sources?.sequence.get(name), `sequence ${name}`, 'sequence is never run', 'unused')
  for (const v of views) if (!used.view.has(v.view.id)) warn(viewFile(v), `view ${v.view.id}`, 'view is unreachable (no exit, turn, close-up, goto, feed or start points to it)', 'unused')
  return issues
}

/** " (did you mean X?)" for near misses. */
export function suggest(id: string, known: Set<string>): string {
  let best: string | null = null
  let bestD = Infinity
  const a = id.toLowerCase()
  for (const k of known) {
    const d = levenshtein(a, k.toLowerCase())
    if (d < bestD) { bestD = d; best = k }
  }
  return best && bestD <= Math.max(2, Math.floor(id.length / 4)) ? ` (did you mean "${best}"?)` : ''
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > 6) return 99
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]!
}
