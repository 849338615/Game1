/**
 * Chat model for the phone's 消息 app: pure functions over immutable arrays so the store can diff cheaply.
 * The player's own account is a member whose id is one of SELF_IDS (or the id in strings['chat.self']).
 */
import type { ChatMember, ChatMessage, ChatThread } from '../../content/schema'
import { parseClock } from './clock'
import type { T } from '../strings'

export const SELF_IDS: readonly string[] = ['me', 'self', 'player']

export function isSelf(memberId: string | undefined, extra?: string): boolean {
  if (!memberId) return false
  return SELF_IDS.includes(memberId) || (!!extra && memberId === extra)
}

/** add a message, or replace the one with the same id in place (e.g. a later recalled version) */
export function upsertMessage(list: readonly ChatMessage[], msg: ChatMessage): ChatMessage[] {
  const i = list.findIndex(m => m.id === msg.id)
  if (i < 0) return [...list, msg]
  const out = list.slice()
  out[i] = { ...list[i], ...msg }
  return out
}

export function messagesFor(list: readonly ChatMessage[], threadId: string): ChatMessage[] {
  return list.filter(m => m.thread === threadId)
}

export function findMember(thread: ChatThread | undefined, id: string): ChatMember | undefined {
  return thread?.members?.find(m => m.id === id)
}

/** display name with the deleted-account marker */
export function memberName(member: ChatMember | undefined, t: T): string {
  if (!member) return ''
  return member.deleted ? `${member.name}${t('chat.deleted')}` : member.name
}

/** group header: name plus member count for groups of 3+ */
export function threadTitle(thread: ChatThread): string {
  const n = thread.members?.length ?? 0
  return n > 2 ? `${thread.name}（${n}）` : thread.name
}

export function recalledLine(msg: ChatMessage, thread: ChatThread | undefined, t: T, selfId?: string): string {
  if (isSelf(msg.from, selfId)) return t('chat.recalledSelf')
  const m = findMember(thread, msg.from)
  return `${m?.name ?? ''}${t('chat.recalled')}`
}

/** one-line preview for the thread list */
export function previewText(msg: ChatMessage | undefined, thread: ChatThread | undefined, t: T, selfId?: string): string {
  if (!msg) return ''
  if (msg.recalled) return recalledLine(msg, thread, t, selfId)
  if (msg.system) return msg.text ?? ''
  const body = msg.text ?? (msg.image ? t('chat.image') : '')
  const group = (thread?.members?.length ?? 0) > 2
  if (!group || isSelf(msg.from, selfId)) return body
  const m = findMember(thread, msg.from)
  return m ? `${m.name}：${body}` : body
}

export interface ThreadSummary {
  thread: ChatThread
  last?: ChatMessage
  unread: number
}

/** threads ordered by latest activity (message order), threads without messages keep their given order at the end */
export function threadSummaries(threads: readonly ChatThread[], list: readonly ChatMessage[], unread: Readonly<Record<string, number>>): ThreadSummary[] {
  const lastIndex = new Map<string, number>()
  list.forEach((m, i) => lastIndex.set(m.thread, i))
  const rows = threads.map((thread, order) => {
    const li = lastIndex.get(thread.id)
    return { thread, last: li === undefined ? undefined : list[li], unread: Math.max(0, unread[thread.id] ?? 0), li: li ?? -1, order }
  })
  rows.sort((a, b) => (b.li - a.li) || (a.order - b.order))
  return rows.map(({ thread, last, unread: u }) => ({ thread, last, unread: u }))
}

export function totalUnread(unread: Readonly<Record<string, number>>): number {
  let n = 0
  for (const k in unread) n += Math.max(0, unread[k] ?? 0)
  return n
}

/** whether to print a centred time label before each message: first message, or ≥ 5 minutes after the last label */
export function timeLabels(list: readonly ChatMessage[], gap = 5): boolean[] {
  let last: number | null = null
  let lastRaw: string | undefined
  return list.map((m, i) => {
    const t = parseClock(m.time)
    if (t === null) {
      const show = !!m.time && m.time !== lastRaw
      if (show) lastRaw = m.time
      return i === 0 ? !!m.time : show
    }
    let show = last === null
    if (last !== null) {
      let d = t - last
      if (d < -720) d += 1440
      show = Math.abs(d) >= gap
    }
    if (show) { last = t; lastRaw = m.time }
    return show
  })
}

/** the first character (grapheme-ish) of a name, for letter avatars */
export function initial(name: string | undefined): string {
  if (!name) return ''
  const chars = [...name.trim()]
  return chars[0] ?? ''
}
