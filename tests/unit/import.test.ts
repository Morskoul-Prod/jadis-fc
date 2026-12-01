import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseClubCsv, REQUIRED_COLUMNS } from '../../supabase/functions/_shared/game/import/club.ts'
import { parseCsv } from '../../supabase/functions/_shared/game/import/csv.ts'

const base: Record<string, string> = {
  name: 'Jean Fictif', birth_date: '1970-05-02', position: 'MIL', start_year: '1990', end_year: '1994',
  appearances: '80', goals: '6', best_level: '3', top_flight_appearances: '300',
  career_appearances: '350', career_goals: '30',
}
const csv = (...rows: Record<string, string>[]) =>
  [REQUIRED_COLUMNS.join(','), ...rows.map((row) => REQUIRED_COLUMNS.map((c) => ({ ...base, ...row })[c] ?? '').join(','))].join('\n')
const parse = (...rows: Record<string, string>[]) => parseClubCsv(csv(...rows), 2026)

describe('lecture CSV', () => {
  it('gère guillemets, BOM, fins de ligne Windows et lignes vides', () => {
    expect(parseCsv('﻿a,b\r\n"x, ""y""",2\r\n\r\n,\r\n3,"deux\nlignes"\r\n')).toEqual([
      { line: 1, fields: ['a', 'b'] },
      { line: 2, fields: ['x, "y"', '2'] },
      { line: 5, fields: ['3', 'deux\nlignes'] },
    ])
  })

  it('accepte le point-virgule d’un tableur français', () => {
    expect(parseCsv('a;b\n1,5;2')[1]!.fields).toEqual(['1,5', '2'])
  })

  it('signale un guillemet non refermé', () => {
    expect(() => parseCsv('a\n"x')).toThrow(/ligne 2/)
  })
})

describe('fichier d’un club', () => {
  it('note le joueur et garde le passage', () => {
    const { players, errors } = parse({})
    expect(errors).toEqual([])
    expect(players).toMatchObject([
      {
        name: 'Jean Fictif', computed_stars: 4, stars_override: null, secondary_positions: [],
        stints: [{ start_year: 1990, end_year: 1994, appearances: 80, goals: 6, division: null }],
      },
    ])
  })

  it('regroupe les passages d’une même personne', () => {
    const { players } = parse({}, { start_year: '2000', end_year: '' }, { birth_date: '1971-05-02' })
    expect(players.map((p) => p.stints.length)).toEqual([2, 1])
  })

  it('refuse deux fiches contradictoires et un passage répété', () => {
    expect(parse({}, { start_year: '2000', end_year: '2001', best_level: '4' }).errors[0]!.message).toContain('fiche différente')
    expect(parse({}, {}).errors[0]!.message).toContain('en double')
  })

  it('lit les postes secondaires sans répéter le principal', () => {
    expect(parse({ secondary_positions: 'ail|mil|AIL' }).players[0]!.secondary_positions).toEqual(['AIL'])
  })

  it.each([
    ['name', { name: '' }],
    ['birth_date', { birth_date: '1970-02-31' }],
    ['position', { position: 'XX' }],
    ['best_level', { best_level: '' }],
    ['appearances', { appearances: '-1' }],
    ['end_year', { end_year: '1989' }],
    ['start_year', { start_year: '2027' }],
    ['stars_override', { stars_override: '6' }],
    ['career_appearances', { career_appearances: '10' }],
  ])('signale une valeur invalide : %s', (column, row) => {
    const { players, errors } = parse({ name: 'Autre Fictif' }, row as unknown as Record<string, string>)
    expect(players).toEqual([])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({ line: 3 })
    expect(errors[0]!.message).toContain(column)
  })

  it('signale les colonnes manquantes ou inconnues et un fichier vide', () => {
    expect(parseClubCsv('name,age\nx,1', 2026).errors.map((e) => e.message)).toEqual(
      expect.arrayContaining(['colonne manquante : position', 'colonne inconnue : age']),
    )
    expect(parseClubCsv(REQUIRED_COLUMNS.join(','), 2026).errors[0]!.message).toContain('aucun joueur')
  })

  it('exige le crédit d’une photo', () => {
    const text = `${REQUIRED_COLUMNS.join(',')},photo_url\n${csv({}).split('\n')[1]},https://example.com/a.jpg`
    expect(parseClubCsv(text, 2026).errors[0]!.message).toContain('auteur et licence')
  })

  it('lit l’exemple fourni', () => {
    const text = readFileSync(new URL('../../docs/exemples/club-fictif.csv', import.meta.url), 'utf8')
    const { players, errors } = parseClubCsv(text, 2026)
    expect(errors).toEqual([])
    expect(players).toHaveLength(24)
  })
})
