/**
 * Hotspot editor output: schema-valid Hotspot / Exit snippets (content/schema.ts) from editor drafts.
 * Areas are rounded to 3 decimals; fields the target type doesn't have are dropped (so switching a draft from
 * exit to hotspot never produces an invalid object); runtime-only fields (`blocked`) never leak into the output.
 */
import { z } from 'zod'
import { Exit, Hotspot, type Area } from '../content/schema'
import { formatJson } from './format'
import { roundArea } from './geometry'
import type { DraftShape, ExistingItem, ShapeType } from './types'

const SCHEMA = { hotspot: Hotspot, exit: Exit } as const

/** field names of a type, in schema order (id, area, ... / id, to, area, ...) */
export function fieldsOf(type: ShapeType): string[] {
  return Object.keys(SCHEMA[type].shape)
}

const Group = z.object({ hotspots: z.array(Hotspot).optional(), exits: z.array(Exit).optional() }).strict()

export interface BuiltItem {
  value: Record<string, unknown>
  /** schema errors: the snippet would not validate */
  errors: string[]
  /** content problems the schema can't see (duplicate id, unknown view) */
  warnings: string[]
}

export interface BuildContext {
  /** ids of the view's other hotspots / exits (duplicates are warned about) */
  takenIds?: ReadonlySet<string>
  viewIds?: ReadonlySet<string>
  docIds?: ReadonlySet<string>
  clipIds?: ReadonlySet<string>
}

/** optional fields left blank in the form are omitted (empty arrays such as `actions: []` are kept) */
function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || v === ''
}

function zodErrors(err: z.ZodError, prefix = ''): string[] {
  return err.issues.slice(0, 12).map(i => `${prefix}${i.path.join('.') || '(root)'}: ${i.message}`)
}

/** the content object for a draft, in schema field order */
export function buildItem(d: DraftShape, ctx: BuildContext = {}): BuiltItem {
  const keys = fieldsOf(d.type)
  const value: Record<string, unknown> = {}
  const area: Area = roundArea(d.area)
  for (const k of keys) {
    if (k === 'area') { value.area = area; continue }
    const v = d.fields[k]
    if (k === 'needsLight' && v !== true) continue
    if (k === 'to' && d.type === 'exit') { value.to = typeof v === 'string' ? v : ''; continue }
    if (isEmpty(v)) continue
    value[k] = v
  }
  const errors: string[] = []
  const warnings: string[] = []
  const r = SCHEMA[d.type].safeParse(value)
  if (!r.success) errors.push(...zodErrors(r.error))
  const id = typeof value.id === 'string' ? value.id : ''
  if (!id.trim()) errors.push('id: required')
  else if (/\s/.test(id)) warnings.push('id contains whitespace')
  if (id && ctx.takenIds?.has(id)) warnings.push(`id "${id}" is already used in this view`)
  if (d.type === 'exit') {
    const to = String(value.to ?? '')
    if (!to) errors.push('to: an exit needs a target view')
    else if (ctx.viewIds && !ctx.viewIds.has(to)) warnings.push(`unknown view "${to}"`)
  }
  const ref = (field: string, set: ReadonlySet<string> | undefined, what: string) => {
    const v = value[field]
    if (typeof v === 'string' && v && set && !set.has(v)) warnings.push(`unknown ${what} "${v}"`)
  }
  ref('closeup', ctx.viewIds, 'view')
  ref('doc', ctx.docIds, 'doc')
  ref('clip', ctx.clipIds, 'clip')
  return { value, errors, warnings }
}

export interface Snippet {
  text: string
  errors: string[]
  warnings: string[]
}

/** one draft → a single object; several → { "hotspots": [...], "exits": [...] } */
export function snippetFor(drafts: readonly DraftShape[], ctx: BuildContext = {}): Snippet {
  if (drafts.length === 0) return { text: '', errors: ['nothing to copy'], warnings: [] }
  const built = drafts.map(d => ({ d, b: buildItem(d, ctxFor(d, drafts, ctx)) }))
  const errors: string[] = []
  const warnings: string[] = []
  for (const { b } of built) {
    const id = String(b.value.id ?? '?')
    errors.push(...b.errors.map(e => (drafts.length > 1 ? `${id}: ${e}` : e)))
    warnings.push(...b.warnings.map(w => (drafts.length > 1 ? `${id}: ${w}` : w)))
  }
  if (drafts.length === 1) return { text: formatJson(built[0]!.b.value), errors, warnings }
  const hotspots = built.filter(x => x.d.type === 'hotspot').map(x => x.b.value)
  const exits = built.filter(x => x.d.type === 'exit').map(x => x.b.value)
  const group: Record<string, unknown> = {}
  if (hotspots.length) group.hotspots = hotspots
  if (exits.length) group.exits = exits
  const r = Group.safeParse(group)
  if (!r.success && !errors.length) errors.push(...zodErrors(r.error))
  return { text: formatJson(group), errors, warnings }
}

/** ids taken by the other drafts of the same type count as duplicates too */
function ctxFor(d: DraftShape, all: readonly DraftShape[], ctx: BuildContext): BuildContext {
  const taken = new Set(ctx.takenIds ?? [])
  if (d.origId) taken.delete(d.origId)
  for (const o of all) {
    if (o === d) continue
    const id = o.fields.id
    if (typeof id === 'string' && id) taken.add(id)
  }
  return { ...ctx, takenIds: taken }
}

/** validate pasted / copied snippet text (a Hotspot, an Exit, or a { hotspots, exits } group) */
export function validateSnippetText(text: string): { ok: boolean; kind: 'hotspot' | 'exit' | 'group' | null; errors: string[] } {
  let v: unknown
  try { v = JSON.parse(text) } catch (e) { return { ok: false, kind: null, errors: [`invalid JSON: ${String((e as Error).message ?? e)}`] } }
  if (v && typeof v === 'object' && !Array.isArray(v) && ('hotspots' in v || 'exits' in v) && !('area' in v)) {
    const r = Group.safeParse(v)
    return r.success ? { ok: true, kind: 'group', errors: [] } : { ok: false, kind: 'group', errors: zodErrors(r.error) }
  }
  const isExit = !!v && typeof v === 'object' && 'to' in (v as object)
  const r = (isExit ? Exit : Hotspot).safeParse(v)
  return r.success ? { ok: true, kind: isExit ? 'exit' : 'hotspot', errors: [] } : { ok: false, kind: isExit ? 'exit' : 'hotspot', errors: zodErrors(r.error) }
}

/** an existing hotspot / exit as a list item (copies the content object; drops runtime-only fields) */
export function existingItem(type: ShapeType, obj: unknown): ExistingItem | null {
  if (!obj || typeof obj !== 'object') return null
  const o = obj as Record<string, unknown>
  if (typeof o.id !== 'string') return null
  const area = o.area as Area
  if (!Array.isArray(area)) return null
  const keys = new Set(fieldsOf(type))
  const raw: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (keys.has(k)) raw[k] = v
  return {
    type, id: o.id, area, raw,
    ...(o.blocked === true ? { blocked: true } : {}),
    ...(o.needsLight === true ? { needsLight: true } : {}),
    ...(typeof o.to === 'string' ? { to: o.to } : {}),
  }
}

/** a fresh id: h_new_1, x_new_2, ... not in `taken` */
export function nextId(type: ShapeType, taken: ReadonlySet<string>): string {
  const prefix = type === 'exit' ? 'x_new_' : 'h_new_'
  for (let i = 1; i < 10000; i++) if (!taken.has(prefix + i)) return prefix + i
  return prefix + Date.now()
}
