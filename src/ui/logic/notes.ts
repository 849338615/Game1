/** Notes app helpers (pure): grouping by section, the hand font of a note, the lock-screen date. */
import type { Note } from '../../content/schema'
import type { NotesMeta } from '../../core/contracts'
import type { T } from '../strings'

export interface NoteGroup {
  /** section id ('' = notes without a known section) */
  id: string
  title: string
  notes: Note[]
}

/**
 * Group notes by `meta.sections` order; sections without notes are skipped; notes without a known section go
 * last in one untitled group. Without sections: one untitled group, in the given order.
 */
export function groupNotes(notes: readonly Note[], sections: NotesMeta['sections'] | undefined): NoteGroup[] {
  const list = Array.isArray(notes) ? notes.filter(n => n && n.id) : []
  const secs = Array.isArray(sections) ? sections.filter(s => s && typeof s.id === 'string') : []
  if (!secs.length) return list.length ? [{ id: '', title: '', notes: list }] : []
  const known = new Set(secs.map(s => s.id))
  const out: NoteGroup[] = []
  for (const s of secs) {
    const ns = list.filter(n => n.section === s.id)
    if (ns.length) out.push({ id: s.id, title: s.title ?? '', notes: ns })
  }
  const rest = list.filter(n => !n.section || !known.has(n.section))
  if (rest.length) out.push({ id: '', title: '', notes: rest })
  return out
}

/** CSS font name of a note's hand (meta.fonts[note.hand]) */
export function noteFont(note: Pick<Note, 'hand'> | undefined, meta: NotesMeta | undefined): string | undefined {
  const h = note?.hand
  if (!h) return undefined
  const f = meta?.fonts?.[h]
  return typeof f === 'string' && f ? f : undefined
}

/** the lock-screen date: phone.date.next from midnight (minute ≥ 60) when it is defined, else phone.date */
export function phoneDate(minute: number, t: T): string {
  const next = t('phone.date.next')
  if (Number.isFinite(minute) && minute >= 60 && next) return next
  return t('phone.date')
}
