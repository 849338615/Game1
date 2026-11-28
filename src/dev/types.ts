/**
 * Internal types of the dev tools (src/dev). The surface the tools drive is DevHooks (src/core/devhooks.ts).
 */
import type { Area } from '../content/schema'

export type { DevHooks } from '../core/devhooks'

export type PanelId = 'hotspots' | 'radar' | 'jump' | 'flags' | 'assets'
export const PANEL_IDS: readonly PanelId[] = ['hotspots', 'radar', 'jump', 'flags', 'assets']

export type ShapeType = 'hotspot' | 'exit'

/** [x, y] in frame fractions (0..1 of the 4:3 frame) */
export type Pt = [number, number]

/** an area being drawn or edited in the hotspot editor */
export interface DraftShape {
  /** local key (unique within the view's drafts) */
  key: string
  type: ShapeType
  area: Area
  /** every other field of the snippet (id, to, clip, actions, ...), in content form */
  fields: Record<string, unknown>
  /** 'existing' = a copy of an area of the resolved view; origId is its content id */
  origin: 'new' | 'existing'
  origId?: string
  origType?: ShapeType
  /** changed since it was created / copied */
  dirty: boolean
}

/** a hotspot or exit of the resolved view, as the editor shows it */
export interface ExistingItem {
  type: ShapeType
  id: string
  area: Area
  /** the content object (runtime-only fields such as `blocked` removed) */
  raw: Record<string, unknown>
  blocked?: boolean
  needsLight?: boolean
  to?: string
}

export type Tool = 'select' | 'rect' | 'poly'

export interface LogLine {
  t: number
  msg: string
  kind: 'trigger' | 'action' | 'warn' | 'info'
}
