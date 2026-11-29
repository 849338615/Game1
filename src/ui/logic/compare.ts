/** 笔迹对照 (pure): verdicts of comparing a document block's hand with a handwriting sample. */
import type { CompareSample } from '../../core/contracts'

export type Verdict = 'same' | 'diff'

export function compareVerdict(blockHand: string | undefined, sampleHand: string | undefined): Verdict {
  return !!blockHand && blockHand === sampleHand ? 'same' : 'diff'
}

export interface VerdictLine { sampleId: string; title: string; verdict: Verdict }

/** comparisons already made for one block (ctx.compares), in the order they were made; unknown samples skipped */
export function verdictsFor(
  blockId: string,
  blockHand: string | undefined,
  compares: Readonly<Record<string, readonly string[]>> | undefined,
  samples: readonly CompareSample[] | undefined,
): VerdictLine[] {
  const ids = compares?.[blockId]
  if (!Array.isArray(ids) || !ids.length) return []
  const byId = new Map((samples ?? []).map(s => [s.id, s]))
  const out: VerdictLine[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    const s = byId.get(id)
    if (!s || seen.has(id)) continue
    seen.add(id)
    out.push({ sampleId: id, title: s.title, verdict: compareVerdict(blockHand, s.hand) })
  }
  return out
}

/** the compare toggle shows when the player holds samples and the page has markable blocks */
export function canCompare(samples: readonly CompareSample[] | undefined, pageHasMarkable: boolean): boolean {
  return !!pageHasMarkable && Array.isArray(samples) && samples.length > 0
}
