/**
 * Copy text from a tap handler. iPad Safari only allows clipboard writes inside the user gesture, and the async
 * Clipboard API is missing on plain-http dev servers (not a secure context), so:
 *   1. navigator.clipboard.writeText when available (called synchronously in the gesture);
 *   2. otherwise a hidden textarea + execCommand('copy'), also synchronous;
 *   3. if both fail the caller shows the text selected in a visible textarea for a manual copy.
 */
export type CopyResult = 'clipboard' | 'execCommand' | 'manual'

function execCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  // 16 px avoids the iOS focus zoom; off-screen but still selectable
  ta.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;font-size:16px;-webkit-user-select:text;user-select:text;'
  document.body.appendChild(ta)
  const active = document.activeElement as HTMLElement | null
  let ok = false
  try {
    ta.contentEditable = 'true'
    ta.readOnly = false
    ta.focus({ preventScroll: true })
    ta.select()
    ta.setSelectionRange(0, text.length)
    ok = document.execCommand('copy')
  } catch {
    ok = false
  } finally {
    ta.remove()
    try { active?.focus?.({ preventScroll: true }) } catch { /* ignore */ }
  }
  return ok
}

/** must be called synchronously from the tap / click handler */
export function copyText(text: string): Promise<CopyResult> {
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  const secure = typeof window !== 'undefined' && window.isSecureContext !== false
  if (clip && typeof clip.writeText === 'function' && secure) {
    let p: Promise<void>
    try {
      p = clip.writeText(text)
    } catch {
      return Promise.resolve(execCopy(text) ? 'execCommand' : 'manual')
    }
    return p.then(() => 'clipboard' as const, () => 'manual' as const)
  }
  return Promise.resolve(execCopy(text) ? 'execCommand' : 'manual')
}
