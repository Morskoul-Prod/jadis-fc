import { describe, expect, it } from 'vitest'
import { safeRedirect } from '../../src/lib/redirect.ts'

describe('redirection après connexion', () => {
  it('ne redirige que vers des chemins internes', () => {
    expect(safeRedirect('/rejoindre?code=ABC')).toBe('/rejoindre?code=ABC')
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil.test', undefined, ['/a']]) {
      expect(safeRedirect(bad)).toBe('/')
    }
  })
})
