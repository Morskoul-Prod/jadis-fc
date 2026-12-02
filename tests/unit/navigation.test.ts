import { describe, expect, it } from 'vitest'
import { activeSection, buildSections, isSubActive } from '../../src/lib/navigation.ts'

const keys = (leagueId: string | null, status: 'lobby' | 'season' | 'finished' | null) =>
  buildSections(leagueId, status).map((s) => s.key)

describe('navigation', () => {
  it('sans ligue : Accueil et Moi seulement', () => {
    expect(keys(null, null)).toEqual(['home', 'me'])
  })

  it('en inscription : pas de Mon équipe ni de Défis', () => {
    expect(keys('l1', 'lobby')).toEqual(['home', 'league', 'me'])
  })

  it('en saison et une fois terminée : les cinq onglets', () => {
    expect(keys('l1', 'season')).toEqual(['home', 'league', 'team', 'challenges', 'me'])
    expect(keys('l1', 'finished')).toEqual(['home', 'league', 'team', 'challenges', 'me'])
  })

  it('statut inconnu : on reste prudent', () => {
    expect(keys('l1', null)).toEqual(['home', 'league', 'me'])
  })

  it('retrouve la section d’une route, détail de match compris', () => {
    const sections = buildSections('l1', 'season')
    expect(activeSection(sections, 'home')?.key).toBe('home')
    expect(activeSection(sections, 'match')?.key).toBe('league')
    expect(activeSection(sections, 'lineup')?.key).toBe('team')
    expect(activeSection(sections, 'objectives')?.key).toBe('challenges')
    expect(activeSection(sections, 'league-join')?.key).toBe('me')
    expect(activeSection(sections, 'login')).toBeUndefined()
  })

  it('l’onglet ouvre son premier sous-menu', () => {
    const [, league, team] = buildSections('l1', 'season')
    expect(league.route).toBe('league')
    expect(team.route).toBe('squad')
  })

  it('le détail d’un match garde « Calendrier » actif', () => {
    const calendar = buildSections('l1', 'season')[1].subs[1]
    expect(isSubActive(calendar, 'match')).toBe(true)
    expect(isSubActive(calendar, 'league')).toBe(false)
  })
})
