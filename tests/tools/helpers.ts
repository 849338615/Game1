import { join } from 'node:path'
import type { ContentBundle } from '../../src/content/schema'
import { loadContent, type LoadedContent } from '../../scripts/lib/content'

export const FIXTURE_ROOT = join(import.meta.dirname, 'fixtures', 'project')

export function fixture(): LoadedContent {
  return loadContent(FIXTURE_ROOT)
}

/** Deep copy of the fixture bundle for mutation tests. */
export function fixtureBundle(): ContentBundle {
  return structuredClone(fixture().bundle)
}
