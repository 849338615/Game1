/** Shared UI state, written by the controller (index.tsx) and read by the components. */
import type { ChatMessage, ChatThread, Doc, Note } from '../content/schema'
import type { DocContext, Settings } from '../core/contracts'
import type { T } from './strings'

export type PhoneApp = 'home' | 'chat' | 'notes' | 'flashlight'
export type NotifyIcon = 'chat' | 'battery' | 'signal' | 'clock'

export interface TitleState {
  title: string
  subtitle?: string
  canContinue: boolean
  /** set when the player picked; the screen fades out until hideTitle */
  leaving: boolean
}

export interface Banner {
  id: number
  text: string
  icon?: NotifyIcon
  leaving: boolean
}

export interface DocState {
  key: number
  doc: Doc
  ctx: DocContext
  /** opened again from the notes app: closing resolves nothing in the game */
  reread: boolean
}

export interface ChoiceState {
  key: number
  prompt?: string
  options: string[]
  timeoutSec?: number
}

export interface TraceState {
  key: number
  text: string
  prompt?: string
}

export interface EndingState {
  key: number
  id: 'counted' | 'erased' | 'loop'
  lines: string[]
  credits?: string[]
}

export interface PhoneState {
  open: boolean
  app: PhoneApp
  /** open conversation id inside the chat app */
  thread: string | null
  /** open note id inside the notes app */
  note: string | null
  minute: number
  battery: number
  signal: number
  ringing: boolean
  flashlight: boolean
  flashlightDisabled: boolean
  threads: ChatThread[]
  messages: ChatMessage[]
  unread: Record<string, number>
  notes: Note[]
  /** increments on every non-silent message: drives the button's buzz */
  buzz: number
}

export interface UIState {
  mounted: boolean
  strings: Record<string, string>
  title: TitleState | null
  loading: { progress: number | null } | null
  subtitle: { key: number; text: string; speaker?: string; leaving: boolean } | null
  banners: Banner[]
  doc: DocState | null
  choice: ChoiceState | null
  trace: TraceState | null
  ending: EndingState | null
  settings: Settings
  settingsOpen: boolean
  inputBlocked: boolean
  hintsAvailable: boolean
  phone: PhoneState
  /** the current game view's kind (close-ups and CCTV show a back button) */
  viewKind: 'scene' | 'closeup' | 'cctv' | null
  portrait: boolean
  fullscreen: boolean
}

/** what components may call back into the controller */
export interface UIActions {
  t: T
  pickTitle(choice: 'new' | 'continue'): void
  openSettings(): void
  closeSettings(): void
  changeSettings(s: Settings): void
  quitToTitle(): void
  requestMotion(): void
  requestFullscreen(): void
  // phone
  openPhone(app?: PhoneApp): void
  closePhone(): void
  phoneGo(app: PhoneApp): void
  openThread(id: string | null): void
  openNote(id: string | null): void
  toggleFlashlight(): void
  // overlays
  closeDoc(key: number): void
  markBlock(key: number, blockId: string, mark: '真' | '假' | '?' | null): void
  pickChoice(key: number, index: number): void
  finishTrace(key: number): void
  finishEnding(key: number): void
  dismissBanner(id: number): void
  tapBanner(id: number): void
  back(): void
}
