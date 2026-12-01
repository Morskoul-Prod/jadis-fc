import { describe, expect, it } from 'vitest'
import { passwordError, usernameError } from '../../src/lib/validation.ts'

describe('usernameError', () => {
  it.each(['abc', 'Coach_92', 'a-b-c', 'x'.repeat(20)])('accepte %s', (name) => {
    expect(usernameError(name)).toBeNull()
  })

  it.each(['', 'ab', 'x'.repeat(21), 'avec espace', 'canapé'])('refuse « %s »', (name) => {
    expect(usernameError(name)).not.toBeNull()
  })
})

describe('passwordError', () => {
  it('exige 8 caractères', () => {
    expect(passwordError('1234567')).not.toBeNull()
    expect(passwordError('12345678')).toBeNull()
  })
})
