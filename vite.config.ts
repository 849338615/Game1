import { readFileSync } from 'node:fs'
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
  plugins: process.env.VITEST
    ? []
    : [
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
                  cacheName: 'dorm7-media',
                  rangeRequests: true,
                  cacheableResponse: { statuses: [0, 200] },
                  expiration: { maxEntries: 1500, purgeOnQuotaError: true },
                },
              },
              {
                urlPattern: /\/assets\/.+\.(?:webp|png|jpe?g|avif|json)(?:\?.*)?$/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'dorm7-images',
                  cacheableResponse: { statuses: [0, 200] },
                  expiration: { maxEntries: 3000, purgeOnQuotaError: true },
                },
              },
            ],
          },
        }),
      ],
})
