/** Pencil marks on markable document blocks: tap cycles 真 → 假 → ? → (none). */
export type Mark = '真' | '假' | '?'

export const MARKS: readonly Mark[] = ['真', '假', '?']

export function nextMark(cur: Mark | null | undefined): Mark | null {
  switch (cur) {
    case '真': return '假'
    case '假': return '?'
    case '?': return null
    default: return '真'
  }
}

export function isMark(v: unknown): v is Mark {
  return v === '真' || v === '假' || v === '?'
}

/** the string key that labels a mark on screen */
export function markKey(m: Mark): string {
  return m === '真' ? 'mark.true' : m === '假' ? 'mark.false' : 'mark.unknown'
}
