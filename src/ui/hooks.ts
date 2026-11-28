/** Small shared hooks. */
import { useEffect, useState } from 'preact/hooks'

export interface Viewport { w: number; h: number }

function read(): Viewport {
  if (typeof window === 'undefined') return { w: 1180, h: 820 }
  return { w: Math.max(1, window.innerWidth), h: Math.max(1, window.innerHeight) }
}

/** window size, updated on resize / orientation / fullscreen changes */
export function useViewport(): Viewport {
  const [vp, setVp] = useState(read)
  useEffect(() => {
    let raf = 0
    const on = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const n = read()
        setVp(o => (o.w === n.w && o.h === n.h ? o : n))
      })
    }
    window.addEventListener('resize', on)
    window.addEventListener('orientationchange', on)
    document.addEventListener('fullscreenchange', on)
    document.addEventListener('webkitfullscreenchange', on)
    return () => {
      window.removeEventListener('resize', on)
      window.removeEventListener('orientationchange', on)
      document.removeEventListener('fullscreenchange', on)
      document.removeEventListener('webkitfullscreenchange', on)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])
  return vp
}

/** CSS env() safe-area insets in px (read once per resize through a probe element) */
export function readSafeAreas(): { top: number; right: number; bottom: number; left: number } {
  const zero = { top: 0, right: 0, bottom: 0, left: 0 }
  if (typeof document === 'undefined' || !document.body) return zero
  try {
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;'
      + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);'
    document.body.appendChild(probe)
    const cs = getComputedStyle(probe)
    const r = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0,
    }
    probe.remove()
    return r
  } catch {
    return zero
  }
}
