/**
 * "No English in the game": collects every player-visible string in the content and flags Latin letters.
 * Digits and punctuation are fine. Dev-only fields (view labels, ids, file paths, hand labels) are not checked.
 */
import type { ContentBundle } from '../../src/content/schema'
import type { SourceIndex } from './content'
import type { Issue } from './issues'
import { allActions } from './walk'

export interface VisibleString {
  where: string
  file?: string
  text: string
}

/** ASCII letters plus full-width and accented Latin letters (× and ÷ excluded). */
export const LATIN_RE = /[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿＡ-Ｚａ-ｚ]+/g

/** The Latin-letter runs in `text` (empty = clean). */
export function findLatin(text: unknown): string[] {
  if (typeof text !== 'string') return []
  return text.match(LATIN_RE) ?? []
}

const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])

/** Every string a player can see, with its context. */
export function collectVisibleStrings(bundle: ContentBundle, sources?: SourceIndex): VisibleString[] {
  const out: VisibleString[] = []
  const add = (text: unknown, where: string, file?: string) => {
    if (typeof text === 'string' && text.length) out.push({ text, where, file })
  }
  const g = bundle.game ?? ({} as ContentBundle['game'])
  const gf = sources?.game
  add(g.title, 'game.title', gf)
  add(g.subtitle, 'game.subtitle', gf)
  for (const [k, v] of Object.entries(g.strings ?? {})) add(v, `game.strings["${k}"]`, gf)
  arr(g.credits).forEach((c, i) => add(c, `game.credits[${i}]`, gf))

  for (const loc of arr(bundle.locations)) {
    const lf = sources?.location.get(loc.id)
    add(loc.name, `location ${loc.id} › name`, lf)
    for (const v of arr(loc.views)) {
      const vf = sources?.view.get(v.id) ?? lf
      for (const t of arr(v.text)) add(t?.text, `view ${v.id} › text ${t?.id}`, vf)
      for (const f of arr(v.feeds)) add(f?.name, `view ${v.id} › feed ${f?.id} › name`, vf)
      for (const vr of arr(v.variants)) for (const t of arr(vr.addText)) add(t?.text, `view ${v.id} › variant ${vr.id} › text ${t?.id}`, vf)
    }
  }
  for (const d of arr(bundle.docs)) {
    const df = sources?.doc.get(d.id)
    add(d.title, `doc ${d.id} › title`, df)
    arr(d.pages).forEach((p, pi) => arr(p?.blocks).forEach((b, bi) => add(b?.text, `doc ${d.id} › page ${pi + 1} › block ${b?.id ?? bi + 1}`, df)))
  }
  for (const th of arr(bundle.chat?.threads)) {
    add(th.name, `chat thread ${th.id} › name`, sources?.chat)
    for (const m of arr(th.members)) add(m?.name, `chat thread ${th.id} › member ${m?.id} › name`, sources?.chat)
  }
  for (const m of arr(bundle.chat?.messages)) add(m?.text, `chat message ${m?.id} › text`, sources?.chat)
  for (const v of arr(bundle.voice)) {
    add(v.text, `voice ${v.id} › text`, sources?.voice)
    add(v.speaker, `voice ${v.id} › speaker`, sources?.voice)
    arr(v.subs).forEach((s, i) => add(s?.text, `voice ${v.id} › subs[${i}]`, sources?.voice))
  }
  for (const n of arr(bundle.notes)) {
    add(n.title, `note ${n.id} › title`, sources?.notes)
    add(n.text, `note ${n.id} › text`, sources?.notes)
  }
  for (const { action: a, where, file } of allActions(bundle, sources)) {
    switch (a.do) {
      case 'subtitle': add(a.text, `${where} › text`, file); add(a.speaker, `${where} › speaker`, file); break
      case 'notify': add(a.text, `${where} › text`, file); break
      case 'choice':
        add(a.prompt, `${where} › prompt`, file)
        arr(a.options).forEach((o, i) => add(o?.label, `${where} › option ${i + 1} › label`, file))
        break
      case 'trace': add(a.text, `${where} › text`, file); add(a.prompt, `${where} › prompt`, file); break
      default: break
    }
  }
  return out
}

/** Latin-letter lint over every visible string. */
export function lintLatin(bundle: ContentBundle, sources?: SourceIndex): Issue[] {
  const issues: Issue[] = []
  for (const s of collectVisibleStrings(bundle, sources)) {
    const hits = findLatin(s.text)
    if (!hits.length) continue
    const snippet = s.text.length > 60 ? s.text.slice(0, 57) + '…' : s.text
    issues.push({
      level: 'error', code: 'latin', file: s.file, where: s.where,
      message: `Latin letters in player-visible text: ${[...new Set(hits)].map(h => `"${h}"`).join(', ')} in "${snippet}"`,
    })
  }
  return issues
}
