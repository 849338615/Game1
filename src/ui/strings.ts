/**
 * UI strings. Every player-visible word comes from game.strings (passed to UI.mount). The defaults below are a
 * Simplified Chinese safety net for keys a content file forgets, so the UI never shows a raw key (which would put
 * Latin letters on screen). Content should define every key listed here; tools can import UI_STRING_KEYS to check.
 */
export const DEFAULT_STRINGS: Readonly<Record<string, string>> = {
  'title.start': '开始',
  'title.continue': '继续',
  'title.confirmNew': '再点一次，从头开始',
  'title.settings': '设置',
  'title.headphones': '请佩戴耳机，在安静的环境中游玩',
  'title.motion': '开启体感视差',
  'title.motionOn': '体感视差已开启',
  'title.fullscreen': '全屏',
  'title.homescreen': '在分享菜单中选择“添加到主屏幕”，可获得完整的全屏体验',
  rotate: '请将设备横置',
  loading: '加载中',
  'settings.title': '设置',
  'settings.master': '总音量',
  'settings.amb': '环境音',
  'settings.sfx': '音效',
  'settings.voice': '语音',
  'settings.music': '音乐',
  'settings.subtitles': '字幕',
  'settings.jumpScares': '惊吓镜头',
  'settings.hints': '常显互动提示',
  'hud.menu': '菜单',
  'hud.flash': '手电',
  'hud.phone': '手机',
  'settings.motion': '体感视差',
  'settings.quality': '画质',
  'settings.quality.auto': '自动',
  'settings.quality.high': '高',
  'settings.quality.medium': '中',
  'settings.quality.low': '低',
  'settings.fullscreen': '全屏',
  'settings.back': '返回',
  'settings.quit': '回到标题',
  on: '开',
  off: '关',
  'phone.open': '手机',
  'phone.chat': '消息',
  'phone.notes': '备忘录',
  'phone.flashlight': '手电筒',
  'phone.back': '返回',
  'phone.caller': '未知号码',
  'phone.incoming': '来电',
  'phone.noThreads': '没有消息',
  'phone.noService': '无服务',
  'chat.deleted': '（已注销）',
  'chat.recalled': '撤回了一条消息',
  'chat.recalledSelf': '你撤回了一条消息',
  'chat.image': '[图片]',
  'chat.members': '群成员（{n}）',
  'notes.empty': '没有备忘录',
  'doc.close': '放下',
  'doc.mark': '用铅笔标记',
  /** phones: the document reader's zoom button (the whole page / back to the reading size) */
  'doc.wholePage': '整页',
  'doc.zoomIn': '放大',
  'mark.true': '真',
  'mark.false': '假',
  'mark.unknown': '?',
  'choice.wait': '……',
  'compare.toggle': '对照',
  'compare.same': '像是同一个人写的。',
  'compare.diff': '不是一个人的字。',
  'trace.prompt': '用手指写下',
  'trace.clear': '重写',
  'ending.counted': '实到',
  'ending.erased': '缺勤',
  'ending.loop': '重来',
  'ending.return': '回到标题',
  'ending.continue': '继续',
}

export const UI_STRING_KEYS: readonly string[] = Object.keys(DEFAULT_STRINGS)

export type T = (key: string) => string

/** content string → default → empty; never returns the key itself */
export function makeT(strings: Record<string, string> | undefined | null): T {
  const s = strings && typeof strings === 'object' ? strings : {}
  return (key: string) => {
    const v = s[key]
    if (typeof v === 'string') return v
    return DEFAULT_STRINGS[key] ?? ''
  }
}
