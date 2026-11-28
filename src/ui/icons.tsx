/** Small line glyphs drawn in SVG (no image assets, no text). */
import type { JSX } from 'preact'

type P = { class?: string; size?: number | string }

const svg = (p: P, children: JSX.Element | JSX.Element[], viewBox = '0 0 24 24', stroke = true) => (
  <svg
    class={p.class}
    width={p.size ?? '1em'}
    height={p.size ?? '1em'}
    viewBox={viewBox}
    fill={stroke ? 'none' : 'currentColor'}
    stroke={stroke ? 'currentColor' : 'none'}
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
)

export const IconHeadphones = (p: P) => svg(p, [
  <path key="a" d="M4 15v-3a8 8 0 0 1 16 0v3" />,
  <rect key="b" x="3" y="14" width="4.2" height="6.5" rx="1.6" />,
  <rect key="c" x="16.8" y="14" width="4.2" height="6.5" rx="1.6" />,
])

export const IconPhone = (p: P) => svg(p, [
  <rect key="a" x="7" y="2.8" width="10" height="18.4" rx="2.2" />,
  <path key="b" d="M10.6 18.4h2.8" />,
  <circle key="c" cx="12" cy="5.4" r=".55" fill="currentColor" stroke="none" />,
])

export const IconFlashlight = (p: P) => svg(p, [
  <path key="a" d="M8.5 3h7l-1 5.2H9.5z" />,
  <path key="b" d="M9.5 8.2h5v11.3a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5z" />,
  <path key="c" d="M12 11.6v2.6" />,
])

export const IconMenu = (p: P) => svg(p, [
  <path key="a" d="M6 9.5h12" />,
  <path key="b" d="M6 14.5h12" />,
])

export const IconBack = (p: P) => svg(p, [<path key="a" d="M14.5 5.5 8 12l6.5 6.5" />])
export const IconNext = (p: P) => svg(p, [<path key="a" d="M9.5 5.5 16 12l-6.5 6.5" />])
export const IconDown = (p: P) => svg(p, [<path key="a" d="M5.5 9.5 12 16l6.5-6.5" />])

export const IconChat = (p: P) => svg(p, [
  <path key="a" d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3.4V17H4.5A1.5 1.5 0 0 1 3 15.5V7a1.5 1.5 0 0 1 1.5-1.5z" />,
  <path key="b" d="M7.5 10.2h9M7.5 13.2h5.5" />,
])

export const IconNotes = (p: P) => svg(p, [
  <rect key="a" x="5" y="3" width="14" height="18" rx="2" />,
  <path key="b" d="M8.5 8h7M8.5 11.5h7M8.5 15h4.5" />,
])

export const IconBattery = (p: P) => svg(p, [
  <rect key="a" x="2.5" y="7.5" width="17" height="9" rx="2" />,
  <path key="b" d="M21.5 10.5v3" />,
  <path key="c" d="M5.5 10.5v3" stroke-width="2.4" />,
])

export const IconSignal = (p: P) => svg(p, [
  <path key="a" d="M5 18v-2M9.5 18v-5M14 18v-8M18.5 18V6" stroke-width="2" />,
])

export const IconClock = (p: P) => svg(p, [
  <circle key="a" cx="12" cy="12" r="8.5" />,
  <path key="b" d="M12 7.5V12l3 2" />,
])

export const IconPencil = (p: P) => svg(p, [
  <path key="a" d="M4 20l1.2-4.4L15.8 5a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.4 18.8z" />,
  <path key="b" d="M13.8 7l3.2 3.2" />,
])

export const IconPerson = (p: P) => svg(p, [
  <circle key="a" cx="12" cy="9" r="3.6" fill="currentColor" stroke="none" />,
  <path key="b" d="M4.8 20.5c.9-3.9 3.7-6 7.2-6s6.3 2.1 7.2 6z" fill="currentColor" stroke="none" />,
], '0 0 24 24', true)

export const IconImageBroken = (p: P) => svg(p, [
  <rect key="a" x="3.5" y="5" width="17" height="14" rx="1.6" />,
  <path key="b" d="M3.5 15.5l4.5-4.5 3.5 3.5 2.5-2.5 6.5 6" />,
  <path key="c" d="M14 5l-2 6 2 2-1.5 6" />,
])

export const IconMotion = (p: P) => svg(p, [
  <rect key="a" x="7" y="4" width="10" height="16" rx="2" />,
  <path key="b" d="M3.5 9.5c-1 1.5-1 3.5 0 5M20.5 9.5c1 1.5 1 3.5 0 5" />,
])

export const IconFullscreen = (p: P) => svg(p, [
  <path key="a" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
])

export const IconRotate = (p: P) => svg(p, [
  <rect key="a" x="7.5" y="3" width="9" height="16" rx="1.8" />,
  <path key="b" d="M11 16.4h2" />,
], '0 0 24 22')

export const IconCall = (p: P) => svg(p, [
  <path key="a" d="M6.6 3.5h2.6l1.5 4.3-2 1.4a11 11 0 0 0 6.1 6.1l1.4-2 4.3 1.5v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" />,
])

/** a quick, slightly uneven pencil circle drawn around a margin mark */
export const PencilRing = (p: { class?: string }) => (
  <svg class={p.class} viewBox="0 0 100 100" aria-hidden="true" focusable="false" preserveAspectRatio="none">
    <path
      d="M52 9c-21 0-41 13-42 37-1 23 17 43 41 44 24 1 40-17 40-39C91 29 76 11 50 11c-9 0-15 2-21 6"
      pathLength="100"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
    />
  </svg>
)

export function NotifyGlyph({ icon }: { icon?: string }) {
  switch (icon) {
    case 'chat': return <IconChat />
    case 'battery': return <IconBattery />
    case 'signal': return <IconSignal />
    case 'clock': return <IconClock />
    default: return <IconPhone />
  }
}
