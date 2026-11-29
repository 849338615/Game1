/**
 * The player's phone: a generic 2019 smartphone (no brand look) with a lock-screen style clock, status bar,
 * 消息 (threads → conversation), 备忘录 (kept documents + notes, grouped by section) and 手电筒.
 *
 * Chat extras: reply chips under the newest message that offers them (ui:chatReply), document messages that open
 * through the game (ui:doc), a member sheet behind a group's header and profile cards for members with `card`.
 * The status bar shows 无服务 at 0 bars.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ChatMember, ChatMessage, ChatThread, Note } from '../../content/schema'
import { assetUrl } from '../../core/assets'
import type { PhoneState, UIActions } from '../types'
import {
  IconBack, IconCall, IconChat, IconFlashlight, IconImageBroken, IconNotes, IconPerson,
} from '../icons'
import { formatClock } from '../logic/clock'
import {
  findMember, initial, isGroup, isSelf, memberCount, memberName, membersTitle, messagesFor, previewText, recalledLine,
  replyTarget, threadSummaries, threadTitle, timeLabels, totalUnread,
} from '../logic/chat'
import { groupNotes, noteFont, phoneDate } from '../logic/notes'
import { fontStack, safeColor } from '../logic/text'
import { warnOnce } from '../store'
import type { T } from '../strings'

interface Props {
  phone: PhoneState
  actions: UIActions
  /** the phone sits under another overlay (a document opened from notes) */
  covered: boolean
}

const AVATAR_COLORS = ['#3d5566', '#4d4a63', '#5b4a4a', '#3f5a52', '#5a5340', '#46505c', '#5e4a5a']

function hashColor(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length]
}

export function Phone({ phone: p, actions, covered }: Props) {
  const { t } = actions
  const close = (e: Event) => {
    e.stopPropagation()
    if (e.type === 'touchend' && e.cancelable) e.preventDefault()
    actions.closePhone()
  }
  return (
    <div class={`ui-phone-layer${p.open ? ' open' : ''}${covered ? ' covered' : ''}`} aria-hidden={!p.open}>
      <div class="ui-phone-backdrop" data-ui="phone-backdrop" onClick={close} />
      <div class="ui-phone-device" data-ui="phone-device">
        <div class="ui-phone-screen">
          <div class="ui-phone-cam" />
          <StatusBar phone={p} t={t} />
          <div class="ui-phone-body">
            {p.app === 'home' ? <Home phone={p} actions={actions} /> : null}
            {p.app === 'chat' ? (p.thread ? <Conversation phone={p} actions={actions} /> : <ChatList phone={p} actions={actions} />) : null}
            {p.app === 'notes' ? (p.note ? <NoteView phone={p} actions={actions} /> : <NotesList phone={p} actions={actions} />) : null}
            {p.app === 'flashlight' ? <FlashlightApp phone={p} actions={actions} /> : null}
          </div>
          {p.ringing ? <IncomingCall t={t} caller={p.caller} /> : null}
          <button class="ui-phone-homebar" data-ui="phone-home" aria-label={t('phone.back')} onClick={() => actions.phoneGo('home')}>
            <span />
          </button>
        </div>
      </div>
    </div>
  )
}

// ================================================================ chrome

function StatusBar({ phone: p, t }: { phone: PhoneState; t: T }) {
  const bars = Math.max(0, Math.min(4, Math.round(p.signal)))
  const pct = Math.max(0, Math.min(100, Math.round(p.battery)))
  return (
    <div class="ui-phone-status" data-ui="phone-status" data-bars={bars}>
      <span class="ui-ps-time">{p.app === 'home' ? '' : formatClock(p.minute)}</span>
      <span class="ui-ps-right">
        {bars === 0 ? (
          <span class="ui-ps-noservice" data-ui="no-service">{t('phone.noService')}</span>
        ) : (
          <span class="ui-ps-signal" aria-hidden="true" data-ui="signal">
            {[1, 2, 3, 4].map(i => <i key={i} class={i <= bars ? 'on' : ''} style={{ height: `${25 + i * 18}%` }} />)}
          </span>
        )}
        <span class="ui-ps-pct">{pct}%</span>
        <span class={`ui-ps-battery${pct <= 20 ? ' low' : ''}`} aria-hidden="true">
          <i style={{ width: `${Math.max(4, pct)}%` }} />
        </span>
      </span>
    </div>
  )
}

function Header({ title, onBack, t, onTitle }: { title: string; onBack: () => void; t: T; onTitle?: () => void }) {
  return (
    <div class="ui-phone-header">
      <button class="ui-ph-back" data-ui="phone-back" onClick={onBack}>
        <IconBack />
        <span>{t('phone.back')}</span>
      </button>
      {onTitle
        ? <button class="ui-ph-title tappable" data-ui="phone-title" onClick={onTitle}>{title}</button>
        : <div class="ui-ph-title" data-ui="phone-title">{title}</div>}
    </div>
  )
}

function IncomingCall({ t, caller }: { t: T; caller?: string }) {
  return (
    <div class="ui-phone-call" data-ui="phone-call">
      <div class="ui-call-label">{t('phone.incoming')}</div>
      <div class="ui-call-name" data-ui="caller">{caller || t('phone.caller')}</div>
      <div class="ui-call-avatar">
        <span class="ui-call-wave" />
        <span class="ui-call-wave w2" />
        <IconCall />
      </div>
    </div>
  )
}

// ================================================================ home

function Home({ phone: p, actions }: { phone: PhoneState; actions: UIActions }) {
  const { t } = actions
  const unread = totalUnread(p.unread)
  const date = phoneDate(p.minute, t)
  return (
    <div class="ui-phone-home">
      <div class="ui-home-clock">
        <div class="ui-home-time" data-ui="phone-clock">{formatClock(p.minute)}</div>
        {date ? <div class="ui-home-date" data-ui="phone-date">{date}</div> : null}
      </div>
      <div class="ui-home-apps">
        <button class="ui-app" data-ui="app-chat" onClick={() => actions.phoneGo('chat')}>
          <span class="ui-app-icon chat"><IconChat />{unread > 0 ? <b class="ui-badge">{unread > 99 ? '99' : unread}</b> : null}</span>
          <span class="ui-app-label">{t('phone.chat')}</span>
        </button>
        <button class="ui-app" data-ui="app-notes" onClick={() => actions.phoneGo('notes')}>
          <span class="ui-app-icon notes"><IconNotes /></span>
          <span class="ui-app-label">{t('phone.notes')}</span>
        </button>
        <button class="ui-app" data-ui="app-flashlight" onClick={() => actions.phoneGo('flashlight')}>
          <span class={`ui-app-icon torch${p.flashlight ? ' on' : ''}`}><IconFlashlight /></span>
          <span class="ui-app-label">{t('phone.flashlight')}</span>
        </button>
      </div>
    </div>
  )
}

// ================================================================ chat

function Avatar({ member, fallbackName, size = 'm' }: { member?: ChatMember; fallbackName?: string; size?: 's' | 'm' }) {
  const [broken, setBroken] = useState(false)
  if (member?.deleted) {
    return <span class={`ui-avatar ${size} deleted`}><IconPerson /></span>
  }
  const name = member?.name ?? fallbackName ?? ''
  const id = member?.id ?? name
  const src = member?.avatar && !broken ? assetUrl(member.avatar) : null
  if (src) {
    return (
      <span class={`ui-avatar ${size}`}>
        <img
          src={src}
          alt=""
          draggable={false}
          onError={() => { warnOnce(`avatar:${member?.avatar}`, `chat avatar missing: ${member?.avatar}`); setBroken(true) }}
        />
      </span>
    )
  }
  return (
    <span class={`ui-avatar ${size}`} style={{ background: safeColor(member?.color) ?? hashColor(id) }}>
      {initial(name)}
    </span>
  )
}

function ChatList({ phone: p, actions }: { phone: PhoneState; actions: UIActions }) {
  const { t } = actions
  const self = t('chat.self') || undefined
  const rows = threadSummaries(p.threads, p.messages, p.unread)
  return (
    <div class="ui-phone-app">
      <Header title={t('phone.chat')} onBack={() => actions.phoneGo('home')} t={t} />
      <div class="ui-phone-scroll" data-scroll>
        {rows.length === 0 ? <div class="ui-phone-empty">{t('phone.noThreads')}</div> : null}
        {rows.map(r => {
          const group = isGroup(r.thread)
          const other = group ? undefined : r.thread.members?.find(m => !isSelf(m.id, self))
          return (
            <button key={r.thread.id} class="ui-thread" data-ui="thread" data-thread={r.thread.id} onClick={() => actions.openThread(r.thread.id)}>
              {group ? <Avatar fallbackName={r.thread.name} member={{ id: r.thread.id, name: r.thread.name }} /> : <Avatar member={other} fallbackName={r.thread.name} />}
              <span class="ui-thread-main">
                <span class="ui-thread-top">
                  <span class={`ui-thread-name${other?.deleted ? ' deleted' : ''}`}>{group ? r.thread.name : (memberName(other, t) || r.thread.name)}</span>
                  <span class="ui-thread-time">{r.last?.time ?? ''}</span>
                </span>
                <span class="ui-thread-bottom">
                  <span class="ui-thread-preview">{previewText(r.last, r.thread, t, self)}</span>
                  {r.unread > 0 ? <b class="ui-badge">{r.unread > 99 ? '99' : r.unread}</b> : null}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ChatImage({ path, t, onOpen, doc }: { path: string; t: T; onOpen: (src: string) => void; doc?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (broken && !doc) {
    return <span class="ui-chat-img broken" aria-label={t('chat.image')}><IconImageBroken /></span>
  }
  const src = assetUrl(path)
  if (broken) {
    return <button class="ui-chat-img broken" data-ui="msg-doc" onClick={() => onOpen(src)}><IconNotes /></button>
  }
  return (
    <button class={`ui-chat-img${doc ? ' doc' : ''}`} data-ui={doc ? 'msg-doc' : 'chat-image'} onClick={() => onOpen(src)}>
      <img
        src={src}
        alt=""
        draggable={false}
        onError={() => { warnOnce(`chatimg:${path}`, `chat image missing: ${path}`); setBroken(true) }}
      />
    </button>
  )
}

/** the member sheet, or a profile card (opened from the sheet or from an avatar in the conversation) */
type Sheet = { kind: 'members' } | { kind: 'profile'; member: string; fromSheet: boolean } | null

function Conversation({ phone: p, actions }: { phone: PhoneState; actions: UIActions }) {
  const { t } = actions
  const self = t('chat.self') || undefined
  const thread = p.threads.find(x => x.id === p.thread)
  const list = messagesFor(p.messages, p.thread ?? '')
  const labels = timeLabels(list)
  const scroller = useRef<HTMLDivElement>(null)
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const group = isGroup(thread)
  const chips = replyTarget(list, p.thread ?? '', p.answered)

  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [list.length, p.thread, !!chips])

  // images finish loading after the first scroll: keep the newest message in view
  const onImgLoad = () => {
    const el = scroller.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 400) el.scrollTop = el.scrollHeight
  }

  const title = thread ? (group ? threadTitle(thread) : (memberName(thread.members.find(m => !isSelf(m.id, self)), t) || thread.name)) : ''
  const profile = (m: ChatMember | undefined, fromSheet = false) => (m?.card?.length ? () => setSheet({ kind: 'profile', member: m.id, fromSheet }) : undefined)
  const sheetMember = sheet?.kind === 'profile' ? findMember(thread, sheet.member) : undefined

  return (
    <div class="ui-phone-app">
      <Header title={title} onBack={() => actions.openThread(null)} t={t} onTitle={group ? () => setSheet({ kind: 'members' }) : undefined} />
      <div class="ui-phone-scroll ui-convo" data-scroll ref={scroller} onLoadCapture={onImgLoad}>
        {list.map((m, i) => (
          <MessageRow
            key={m.id} msg={m} thread={thread} group={group} showTime={labels[i]} t={t} self={self} onImage={setLightbox}
            onDoc={id => actions.openDocById(id)} onProfile={profile}
          />
        ))}
      </div>
      {chips ? (
        <div class="ui-chips" data-ui="reply-chips" data-message={chips.id}>
          {(chips.replies ?? []).map((r, i) => (
            <button key={i} class="ui-chip-reply" data-ui="reply-chip" data-index={i} onClick={() => actions.chatReply(chips.id, i)}>{r.label}</button>
          ))}
        </div>
      ) : (
        <div class="ui-convo-input" aria-hidden="true"><span /><i /></div>
      )}
      {lightbox ? (
        <button class="ui-lightbox" data-ui="lightbox" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" draggable={false} />
        </button>
      ) : null}
      {sheet?.kind === 'members' && thread ? (
        <div class="ui-sheet-layer" data-ui="member-sheet" onClick={e => { if (e.target === e.currentTarget) setSheet(null) }}>
          <div class="ui-sheet">
            <div class="ui-sheet-title">{membersTitle(t('chat.members'), memberCount(thread))}</div>
            <div class="ui-sheet-list" data-scroll>
              {thread.members.map(m => {
                const open = profile(m, true)
                return (
                  <button key={m.id} class={`ui-member${open ? '' : ' plain'}`} data-ui="member" data-member={m.id} onClick={() => open?.()}>
                    <Avatar member={m} size="s" />
                    <span class={`ui-member-name${m.deleted ? ' deleted' : ''}`}>{memberName(m, t)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}
      {sheet?.kind === 'profile' && sheetMember ? (
        <div class="ui-sheet-layer" data-ui="profile-card"
          onClick={e => { if (e.target === e.currentTarget) setSheet(sheet.fromSheet ? { kind: 'members' } : null) }}>
          <div class="ui-profile">
            <Avatar member={sheetMember} />
            <div class={`ui-profile-name${sheetMember.deleted ? ' deleted' : ''}`}>{sheetMember.name}</div>
            <div class="ui-profile-lines">
              {(sheetMember.card ?? []).map((l, i) => <p key={i}>{l}</p>)}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function MessageRow({ msg, thread, group, showTime, t, self, onImage, onDoc, onProfile }: {
  msg: ChatMessage; thread?: ChatThread; group: boolean; showTime: boolean; t: T; self?: string; onImage: (src: string) => void
  onDoc: (id: string) => void; onProfile: (m: ChatMember | undefined) => (() => void) | undefined
}) {
  const time = showTime && msg.time ? <div class="ui-msg-time">{msg.time}</div> : null
  if (msg.recalled) {
    return <>{time}<div class="ui-msg-system recalled" data-ui="msg-recalled" data-msg={msg.id}>{recalledLine(msg, thread, t, self)}</div></>
  }
  if (msg.system) {
    return <>{time}<div class="ui-msg-system" data-ui="msg-system">{msg.text ?? ''}</div></>
  }
  const mine = isSelf(msg.from, self)
  const member = findMember(thread, msg.from)
  const openProfile = onProfile(member)
  const doc = msg.doc
  return (
    <>
      {time}
      <div class={`ui-msg${mine ? ' mine' : ''}${member?.deleted ? ' ghost' : ''}`} data-ui="msg" data-from={msg.from} data-msg={msg.id}>
        {mine ? null : openProfile
          ? <button class="ui-avatar-btn" data-ui="avatar" onClick={openProfile}><Avatar member={member} fallbackName={msg.from} size="s" /></button>
          : <Avatar member={member} fallbackName={msg.from} size="s" />}
        <div class="ui-msg-col">
          {!mine && group ? <div class={`ui-msg-name${member?.deleted ? ' deleted' : ''}`}>{memberName(member, t)}</div> : null}
          {msg.image ? <ChatImage path={msg.image} t={t} onOpen={doc ? () => onDoc(doc) : onImage} doc={!!doc} /> : null}
          {doc && !msg.image ? (
            <button class="ui-bubble ui-doc-card" data-ui="msg-doc" onClick={() => onDoc(doc)}>
              <IconNotes />
              <span>{msg.text ?? ''}</span>
            </button>
          ) : msg.text ? <div class="ui-bubble">{msg.text}</div> : null}
        </div>
      </div>
    </>
  )
}

// ================================================================ notes

function NotesList({ phone: p, actions }: { phone: PhoneState; actions: UIActions }) {
  const { t } = actions
  const groups = groupNotes(p.notes, p.notesMeta?.sections)
  return (
    <div class="ui-phone-app notes">
      <Header title={t('phone.notes')} onBack={() => actions.phoneGo('home')} t={t} />
      <div class="ui-phone-scroll" data-scroll>
        {p.notes.length === 0 ? <div class="ui-phone-empty">{t('notes.empty')}</div> : null}
        {groups.map(g => (
          <div key={g.id || '_'} class="ui-note-group" data-section={g.id}>
            {g.title ? <div class="ui-note-section" data-ui="note-section">{g.title}</div> : null}
            {g.notes.map(n => (
              <button key={n.id} class="ui-note-row" data-ui="note" data-note={n.id} onClick={() => actions.openNote(n.id)}>
                <span class="ui-note-title">{n.title}</span>
                <span class="ui-note-preview">{firstLine(n)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function firstLine(n: Note): string {
  const line = (n.text ?? '').split('\n').find(s => s.trim())
  return line?.trim() ?? ''
}

function NoteView({ phone: p, actions }: { phone: PhoneState; actions: UIActions }) {
  const { t } = actions
  const n = p.notes.find(x => x.id === p.note)
  return (
    <div class="ui-phone-app notes">
      <Header title={t('phone.notes')} onBack={() => actions.openNote(null)} t={t} />
      <div class="ui-phone-scroll ui-note-page" data-scroll>
        {n ? (
          <>
            <h3>{n.title}</h3>
            <div class={`ui-note-text${noteFont(n, p.notesMeta) ? ' hand' : ''}`} data-ui="note-text"
              style={noteFont(n, p.notesMeta) ? { fontFamily: fontStack(noteFont(n, p.notesMeta)) } : undefined}>{n.text}</div>
          </>
        ) : <div class="ui-phone-empty">{t('notes.empty')}</div>}
      </div>
    </div>
  )
}

// ================================================================ flashlight

function FlashlightApp({ phone: p, actions }: { phone: PhoneState; actions: UIActions }) {
  const { t } = actions
  const [nope, setNope] = useState(0)
  useEffect(() => {
    if (!nope) return
    const id = setTimeout(() => setNope(0), 500)
    return () => clearTimeout(id)
  }, [nope])
  const toggle = () => {
    if (p.flashlightDisabled) { setNope(n => n + 1); return }
    actions.toggleFlashlight()
  }
  return (
    <div class={`ui-phone-app torch${p.flashlight ? ' on' : ''}`}>
      <Header title={t('phone.flashlight')} onBack={() => actions.phoneGo('home')} t={t} />
      <div class="ui-torch-wrap">
        <button
          class={`ui-torch-btn${p.flashlight ? ' on' : ''}${p.flashlightDisabled ? ' disabled' : ''}${nope ? ' nope' : ''}`}
          data-ui="torch-toggle"
          aria-pressed={p.flashlight}
          onClick={toggle}
        >
          <IconFlashlight />
        </button>
        <div class="ui-torch-state">{p.flashlight ? t('on') : t('off')}</div>
      </div>
    </div>
  )
}
