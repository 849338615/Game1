/**
 * Entry point: wires the real modules into the bootstrap (src/core/bootstrap.ts).
 */
import { createAudioEngine } from './audio'
import { startApp } from './core/bootstrap'
import { dropOldMediaCaches } from './core/mediaCache'
import { createRenderer } from './render'
import { createUI } from './ui'
import { acquireWakeLock, isFullscreen, isStandalone, requestFullscreen, requestMotionPermission } from './ui/platform'

void startApp({
  createRenderer: (bus, opts) => createRenderer(bus, opts),
  createAudioEngine: bus => createAudioEngine(bus),
  createUI: () => createUI(),
  platform: { requestFullscreen, acquireWakeLock, requestMotionPermission, isStandalone, isFullscreen },
})

// after a deploy that changed media: drop the service worker's media caches of older versions (production only)
if (import.meta.env.PROD) window.addEventListener('load', () => setTimeout(() => void dropOldMediaCaches(), 5000), { once: true })
