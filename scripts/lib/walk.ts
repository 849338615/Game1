/** Walk every action list in the content (triggers, sequences, exits, hotspots, variants), recursively. */
import type { Action, ContentBundle, Exit, Hotspot } from '../../src/content/schema'
import type { SourceIndex } from './content'

export interface ActionSite {
  /** human-readable context, e.g. "trigger t_start" or "view V_302_BED › exit x_door › locked" */
  where: string
  file?: string
  /** the view the actions run in, when known (exits/hotspots/variants and enterView triggers) */
  viewId?: string
  actions: Action[]
}

export interface ActionVisit {
  action: Action
  /** context path including nested branches, e.g. "trigger t_x › actions[2] › choice option 1" */
  where: string
  file?: string
  viewId?: string
}

const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])

/** Visit every action in `actions` and its nested branches (choice options / onTimeout / reprompt, trace, jumpScare fallback, if/else). */
export function walkActions(actions: Action[] | undefined, visit: (a: Action, where: string) => void, where = ''): void {
  arr(actions).forEach((a, i) => {
    if (!a || typeof a !== 'object') return
    const here = `${where}${where ? ' › ' : ''}#${i + 1} ${String((a as { do?: unknown }).do ?? '?')}`
    visit(a, here)
    switch (a.do) {
      case 'choice':
        arr(a.options).forEach((o, j) => walkActions(o?.actions, visit, `${here} › option ${j + 1}`))
        walkActions(a.onTimeout, visit, `${here} › onTimeout`)
        walkActions(a.reprompt?.actions, visit, `${here} › reprompt`)
        break
      case 'trace':
        walkActions(a.actions, visit, `${here} › then`)
        break
      case 'jumpScare':
        walkActions(a.fallback, visit, `${here} › fallback`)
        break
      case 'if':
        walkActions(a.then, visit, `${here} › then`)
        walkActions(a.else, visit, `${here} › else`)
        break
      default:
        break
    }
  })
}

/** Every root action list in the content, with file context. */
export function collectActionSites(bundle: ContentBundle, sources?: SourceIndex): ActionSite[] {
  const sites: ActionSite[] = []
  for (const t of arr(bundle.triggers)) {
    const viewId = t.on === 'enterView' || t.on === 'leaveView' || t.on === 'dwell' ? t.target : undefined
    sites.push({ where: `trigger ${t.id}`, file: sources?.trigger.get(t.id), viewId, actions: arr(t.actions) })
  }
  for (const [name, actions] of Object.entries(bundle.game?.sequences ?? {})) {
    sites.push({ where: `sequence ${name}`, file: sources?.sequence.get(name), actions: arr(actions) })
  }
  for (const m of arr(bundle.chat?.messages)) {
    arr(m?.replies).forEach((r, i) => { if (r?.actions) sites.push({ where: `chat message ${m.id} › reply ${i + 1}`, file: sources?.chat, actions: r.actions }) })
  }
  const exitSites = (exits: Exit[] | undefined, base: string, file: string | undefined, viewId: string) => {
    for (const x of arr(exits)) {
      if (x.actions) sites.push({ where: `${base} › exit ${x.id} › actions`, file, viewId, actions: x.actions })
      if (x.locked) sites.push({ where: `${base} › exit ${x.id} › locked`, file, viewId, actions: x.locked })
    }
  }
  const hotspotSites = (hs: Hotspot[] | undefined, base: string, file: string | undefined, viewId: string) => {
    for (const h of arr(hs)) if (h.actions) sites.push({ where: `${base} › hotspot ${h.id} › actions`, file, viewId, actions: h.actions })
  }
  for (const loc of arr(bundle.locations)) {
    for (const v of arr(loc.views)) {
      const file = sources?.view.get(v.id) ?? sources?.location.get(loc.id)
      const base = `view ${v.id}`
      exitSites(v.exits, base, file, v.id)
      hotspotSites(v.hotspots, base, file, v.id)
      for (const vr of arr(v.variants)) {
        exitSites(vr.addExits, `${base} › variant ${vr.id}`, file, v.id)
        hotspotSites(vr.addHotspots, `${base} › variant ${vr.id}`, file, v.id)
      }
    }
  }
  return sites
}

/** Flatten every action in the content (all sites, all nesting levels). */
export function allActions(bundle: ContentBundle, sources?: SourceIndex): ActionVisit[] {
  const out: ActionVisit[] = []
  for (const site of collectActionSites(bundle, sources)) {
    walkActions(site.actions, (action, where) => out.push({ action, where: `${site.where} › ${where}`, file: site.file, viewId: site.viewId }))
  }
  return out
}
