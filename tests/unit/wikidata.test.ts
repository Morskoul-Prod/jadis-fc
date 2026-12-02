import { describe, expect, it } from 'vitest'
import { convert, mapPositions, toCsv, type RawPlayer, type Spell, type Target, type Team } from '../../scripts/wikidata/transform.ts'
import { OPTIONAL_COLUMNS, parseClubCsv, REQUIRED_COLUMNS } from '../../supabase/functions/_shared/game/import/club.ts'

const target: Target = { team: 'CIBLE', topFlight: [[1980, 1990]] }
const team = (over: Partial<Team> = {}): Team => ({ name: 'x', classes: [], leagues: [], sitelinks: 10, ...over })
const teams = new Map<string, Team>([
  ['CIBLE', team({ leagues: ['Q13394'] })],
  ['GRAND', team({ leagues: ['Q9448'], sitelinks: 150 })],
  ['PETIT', team()],
  ['A', team({ classes: ['Q135408445'] })],
  ['ESPOIRS', team({ classes: ['Q6979740'] })],
])
const spell = (over: Partial<Spell> = {}): Spell => ({ team: 'CIBLE', start: 1982, end: 1986, matches: 100, goals: 10, ...over })
const player = (over: Partial<RawPlayer> = {}): RawPlayer => ({
  id: 'Q1', name: 'Jean Fictif', birthDate: '1960-01-02', positions: ['avant-centre'], spells: [spell()], photo: null, ...over,
})
const rows = (over: Partial<RawPlayer> = {}) => {
  const result = convert(player(over), teams, target, 2026)
  if (!('rows' in result)) throw new Error(result.reason)
  return result.rows
}

describe('postes Wikidata', () => {
  it('préfère le libellé précis et signale les libellés vagues', () => {
    expect(mapPositions(['défenseur', 'latéral gauche'])).toEqual({ position: 'DG', secondary: [], sure: true })
    expect(mapPositions(['défenseur', 'arrière latéral'])).toMatchObject({ position: 'DD', sure: false })
    expect(mapPositions(['milieu de terrain'])).toMatchObject({ position: 'MIL', sure: true })
    expect(mapPositions(['attaquant'])).toMatchObject({ position: 'BU', sure: false })
    expect(mapPositions(['entraîneur'])).toBeNull()
  })
})

describe('conversion d’un joueur', () => {
  it('additionne la carrière, sépare les sélections A et ignore les jeunes', () => {
    const [row] = rows({
      spells: [
        spell(),
        spell({ team: 'GRAND', start: 1986, end: 1990, matches: 90, goals: 30 }),
        spell({ team: 'A', matches: 12 }),
        spell({ team: 'ESPOIRS', matches: 8 }),
      ],
    })
    expect(row).toMatchObject({
      appearances: '100', career_appearances: '190', career_goals: '40', international_caps: '12',
      top_flight_appearances: '190', best_level: '5',
    })
    expect(row!.to_check).toBe('top_flight_appearances|best_level')
  })

  it('ne compte l’élite au club cible que sur les bonnes saisons', () => {
    expect(rows({ spells: [spell({ start: 1988, end: 1992 })] })[0]).toMatchObject({ top_flight_appearances: '50', best_level: '3' })
    expect(rows({ spells: [spell({ start: 1995, end: 1999 })] })[0]).toMatchObject({ top_flight_appearances: '0', best_level: '2' })
  })

  it('déduit une fin manquante et la signale', () => {
    const next = rows({ spells: [spell({ end: null }), spell({ team: 'PETIT', start: 1985 })] })[0]!
    expect(next.end_year).toBe('1985')
    expect(next.to_check).toContain('end_year')
    expect(rows({ spells: [spell({ start: 2025, end: null })] })[0]!.end_year).toBe('')
    expect(rows({ spells: [spell({ end: null })] })[0]!.end_year).toBe('1982')
  })

  it('écrit une ligne par passage et fusionne ceux qui se chevauchent', () => {
    const result = rows({ spells: [spell(), spell({ start: 1984, end: 1985, matches: 5, goals: 0 }), spell({ start: 1992, end: 1993, matches: null, goals: null })] })
    expect(result.map((r) => [r.start_year, r.appearances])).toEqual([['1982', '100'], ['1992', '0']])
    expect(result[0]!.to_check).toBe(result[1]!.to_check)
    expect(result[0]!.to_check).toContain('appearances')
  })

  it('écarte les fiches sans l’essentiel', () => {
    for (const over of [{ birthDate: null }, { positions: [] }, { spells: [spell({ start: null })] }]) {
      expect(convert(player(over), teams, target, 2026)).toHaveProperty('reason')
    }
  })

  it('produit un fichier accepté par l’import', () => {
    const photo = { url: 'https://upload.wikimedia.org/a.jpg', author: 'Nom, "Prénom"', license: 'CC BY-SA 4.0' }
    const csv = toCsv([...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS, 'to_check', 'computed_stars'], rows({ photo }))
    const { players, errors, unchecked } = parseClubCsv(csv, 2026)
    expect(errors).toEqual([])
    expect(unchecked).toBe(1)
    expect(rows()[0]!.computed_stars).toBe(String(players[0]!.computed_stars))
    expect(players[0]).toMatchObject({ name: 'Jean Fictif', photo_author: 'Nom, "Prénom"' })
  })
})
