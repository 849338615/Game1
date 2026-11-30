import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** app name for the manifest, read from content so the title lives in one place */
function gameTitle(): { name: string; subtitle: string } {
  try {
    const g = JSON.parse(readFileSync(new URL('./content/game.json', import.meta.url), 'utf8')) as { title?: string; subtitle?: string }
    return { name: g.title || '七号楼', subtitle: g.subtitle || '' }
  } catch {
    return { name: '七号楼', subtitle: '' }
  }
}

const { name, subtitle } = gameTitle()

/**
 * A short hash of everything under public/assets (paths and bytes). The media caches are named after it, so a deploy
 * that replaces a still, clip or sound under the same file name reaches installed players (CacheFirst would serve the
 * old file forever); a deploy that changes no media keeps the caches. src/core/mediaCache.ts drops the old ones.
 */
function mediaVersion(): string {
  const root = fileURLToPath(new URL('./public/assets', import.meta.url))
  const h = createHash('sha1')
  const walk = (dir: string): void => {
    let names: string[] = []
    try { names = readdirSync(dir).sort() } catch { return }
    for (const n of names) {
      const p = join(dir, n)
      if (statSync(p).isDirectory()) walk(p)
      else h.update(relative(root, p)).update('\0').update(readFileSync(p)).update('\0')
    }
  }
  walk(root)
  return h.digest('hex').slice(0, 10)
}

const MEDIA_VERSION = process.env.VITEST ? 'test' : mediaVersion()

export default defineConfig({
  // deployed under a sub-path: every URL is relative (content paths go through assetUrl())
  base: './',
  build: {
    target: ['es2022', 'safari15'],
    // content media lives in public/assets/**; keep the bundler's chunks out of that folder
    assetsDir: 'app',
    chunkSizeWarningLimit: 1500,
  },
  server: { host: true },
  // content/**.json is bundled through import.meta.glob (the loader imports each file's default export). Named
  // exports would duplicate every top-level key in the bundle; stringify ships the data as JSON.parse('…'), which
  // parses faster than an object literal on iPad Safari
  json: { namedExports: false, stringify: true },
  define: { __MEDIA_VERSION__: JSON.stringify(MEDIA_VERSION) },
  plugins: process.env.VITEST
    ? []
    : [
        // the page title and the Home Screen name (iOS reads apple-mobile-web-app-title, not the manifest) come
        // from content/game.json too, so an installed icon is named after the game
        {
          name: 'dorm7-title',
          transformIndexHtml: (html: string) =>
            html
              .replace(/<title>[^<]*<\/title>/, `<title>${name}</title>`)
              .replace(/(<meta name="apple-mobile-web-app-title" content=")[^"]*(")/, `$1${name}$2`),
        },
        VitePWA({
          registerType: 'autoUpdate',
          injectRegister: 'auto',
          includeAssets: ['icons/apple-touch-icon.png'],
          manifest: {
            name,
            short_name: name,
            description: subtitle || name,
            lang: 'zh-CN',
            dir: 'ltr',
            start_url: './',
            scope: './',
            display: 'fullscreen',
            display_override: ['fullscreen', 'standalone'],
            orientation: 'landscape',
            background_color: '#000000',
            theme_color: '#000000',
            icons: [
              { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
              { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
              { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: {
            // app shell + fonts are precached; media under assets/ is cached on first use (below)
            globPatterns: ['**/*.{js,css,html,woff2,webmanifest}'],
            // the dev tools chunk (?dev only) is fetched on demand, never precached for players
            globIgnores: ['assets/**', '**/node_modules/**', 'app/dev-*.js', 'app/dev-*.css'],
            maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
            navigateFallback: 'index.html',
            cleanupOutdatedCaches: true,
            clientsClaim: true,
            skipWaiting: true,
            runtimeCaching: [
              {
                // video and long audio are fetched with Range requests by media elements:
                // serve partial content out of the cached full response
                urlPattern: /\/assets\/.+\.(?:mp4|m4v|mov|m4a|aac|mp3)(?:\?.*)?$/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: `dorm7-media-${MEDIA_VERSION}`,
                  rangeRequests: true,
                  cacheableResponse: { statuses: [0, 200] },
                  expiration: { maxEntries: 1500, purgeOnQuotaError: true },
                },
              },
              {
                urlPattern: /\/assets\/.+\.(?:webp|png|jpe?g|avif|json)(?:\?.*)?$/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: `dorm7-images-${MEDIA_VERSION}`,
                  cacheableResponse: { statuses: [0, 200] },
                  expiration: { maxEntries: 3000, purgeOnQuotaError: true },
                },
              },
            ],
          },
        }),
      ],
})
