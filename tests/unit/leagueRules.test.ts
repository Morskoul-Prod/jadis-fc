import { describe, expect, it } from 'vitest'
import { LEAGUE_NAME, leagueErrorMessage, nameError, startBlocker } from '../../src/lib/leagueRules.ts'

const teams = (count: number, withClub = count) =>
  Array.from({ length: count }, (_, i) => ({ manager_id: `m${i}`, club_id: i < withClub ? `c${i}` : null }))

describe('règles de ligue côté client', () => {
  it('mesure le nom sans les espaces autour', () => {
    expect(nameError('Nom', '  ab  ', LEAGUE_NAME)).not.toBeNull()
    expect(nameError('Nom', ' abc ', LEAGUE_NAME)).toBeNull()
  })

  it('traduit les erreurs connues', () => {
    expect(leagueErrorMessage({ message: 'league_full' })).toBe('Cette ligue est complète.')
    expect(leagueErrorMessage(new Error('autre'))).toContain('Une erreur')
  })

  it('explique ce qui bloque le lancement', () => {
    expect(startBlocker(teams(3))).toBe('Encore 2 managers à inviter.')
    expect(startBlocker(teams(5, 4))).toBe('1 manager n’a pas choisi de club.')
    expect(startBlocker(teams(5))).toBeNull()
  })

  it('en mode test, un seul manager suffit (s’il a choisi son club)', () => {
    expect(startBlocker(teams(1), true)).toBeNull()
    expect(startBlocker(teams(1, 0), true)).toBe('1 manager n’a pas choisi de club.')
    expect(startBlocker(teams(1), false)).toBe('Encore 4 managers à inviter.')
  })

  it('ne compte pas les équipes sans manager', () => {
    expect(startBlocker([...teams(4), { manager_id: null, club_id: null }])).toBe('Encore 1 manager à inviter.')
  })
})
