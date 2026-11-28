/**
 * Vite config for the dev-tools browser checks: the project config without the PWA plugin, file watching or HMR,
 * so edits other agents make in the shared tree can't reload the page mid-run.
 *   npx vite --config tests/dev/vite.e2e.config.mjs --port 5306 --strictPort --bypass-lock
 */
import { defineConfig, mergeConfig } from 'vite'
import base from '../../vite.config.ts'

export default mergeConfig({ ...base, plugins: [] }, defineConfig({
  server: { hmr: false, watch: null },
}))
