/** Resolve a content web path (e.g. "assets/img/302/v_302_door.webp") against the deployed base URL. */
export function assetUrl(path: string): string {
  if (/^(https?:|data:|blob:)/.test(path)) return path
  const base = import.meta.env.BASE_URL || '/'
  return base.replace(/\/?$/, '/') + path.replace(/^\//, '')
}
