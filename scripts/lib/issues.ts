/** Issue records produced by the content checks. */
export interface Issue {
  level: 'error' | 'warning'
  /** content file, e.g. "content/locations/302.json" */
  file?: string
  /** path inside the content, e.g. "view V_302_BED › exit x_door" */
  where: string
  message: string
  /** grouping key for summaries (e.g. "ref", "dup", "latin", "unused") */
  code: string
}

export function formatIssue(i: Issue): string {
  return `${i.file ? i.file + ': ' : ''}${i.where}: ${i.message}`
}

/** Group issues by file for readable console output. */
export function formatIssues(issues: Issue[], limitPerCode = Infinity): string {
  const byCode = new Map<string, number>()
  const lines: string[] = []
  const byFile = new Map<string, Issue[]>()
  for (const i of issues) {
    const n = (byCode.get(i.code) ?? 0) + 1
    byCode.set(i.code, n)
    if (n > limitPerCode) continue
    const k = i.file ?? '(content)'
    const list = byFile.get(k)
    if (list) list.push(i)
    else byFile.set(k, [i])
  }
  for (const [file, list] of byFile) {
    lines.push(`  ${file}`)
    for (const i of list) lines.push(`    ${i.where}: ${i.message}`)
  }
  for (const [code, n] of byCode) if (n > limitPerCode) lines.push(`  … and ${n - limitPerCode} more [${code}]`)
  return lines.join('\n')
}
