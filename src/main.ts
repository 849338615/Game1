/**
 * Entry point: wires the real modules into the bootstrap (src/core/bootstrap.ts).
 */
import { createAudioEngine } from './audio'
import { startApp } from './core/bootstrap'
import { createRenderer } from './render'
import { createUI } from './ui'
import { acquireWakeLock, isFullscreen, isStandalone, requestFullscreen, requestMotionPermission } from './ui/platform'

void startApp({
  createRenderer: (bus, opts) => createRenderer(bus, opts),
  createAudioEngine: bus => createAudioEngine(bus),
  createUI: () => createUI(),
  platform: { requestFullscreen, acquireWakeLock, requestMotionPermission, isStandalone, isFullscreen },
})
