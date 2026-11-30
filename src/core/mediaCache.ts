/**
 * The service worker caches media (stills, clips, sounds) on first use in caches named after a hash of
 * public/assets (vite.config.ts: dorm7-media-<v>, dorm7-images-<v>). A deploy that changes any media file gets new
 * cache names; this drops the caches of older versions (and the unversioned ones of the first builds) so they do not
 * keep filling the iPad's storage. Runs once after load, in production only; never touches the app-shell precache.
 */
declare const __MEDIA_VERSION__: string

const PREFIXES = ['dorm7-media', 'dorm7-images']

export async function dropOldMediaCaches(): Promise<string[]> {
  if (typeof caches === 'undefined' || typeof __MEDIA_VERSION__ === 'undefined') return []
  const keep = new Set(PREFIXES.map(p => `${p}-${__MEDIA_VERSION__}`))
  const dropped: string[] = []
  try {
    for (const k of await caches.keys()) {
      if (!PREFIXES.some(p => k === p || k.startsWith(p + '-')) || keep.has(k)) continue
      if (await caches.delete(k)) dropped.push(k)
    }
  } catch { /* storage unavailable (private mode): nothing to clean */ }
  return dropped
}
