import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseClubCsv, type ImportedPlayer } from '../../supabase/functions/_shared/game/import/club.ts'
import { createTestDb } from './harness.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let players: ImportedPlayer[]

const run = (club: string, list: ImportedPlayer[], role = 'service_role') =>
  t.db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`)
    const { rows } = await tx.query<{ result: unknown }>('select import_club($1, $2::jsonb) as result', [
      club,
      JSON.stringify(list),
    ])
    return rows[0]!.result
  })

const count = async (table: string) =>
  (await t.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n

beforeAll(async () => {
  t = await createTestDb()
  const text = readFileSync(new URL('../../docs/exemples/club-fictif.csv', import.meta.url), 'utf8')
  players = parseClubCsv(text, 2026).players
})

describe('import d’un club', () => {
  it('crée fiches et passages, puis se relance sans doublon', async () => {
    expect(await run('brest', players)).toEqual({ created: 24, updated: 0, stints: 25, absent: [] })
    expect(await run('brest', players)).toEqual({ created: 0, updated: 24, stints: 25, absent: [] })
    expect(await count('players')).toBe(24)
    expect(await count('club_stints')).toBe(25)
  })

  it('partage la fiche entre deux clubs sans effacer les saisies', async () => {
    const first = players[0]!
    await run('brest', [{ ...first, stars_override: 5, trait: 'mur', photo_url: 'https://example.com/a.jpg', photo_author: 'A', photo_license: 'CC0' }])
    await run('nantes', [{ ...first, best_level: 4 }])
    const { rows } = await t.db.query(
      `select c.slug, p.best_level, r.stars, p.trait, p.photo_author
       from players p join club_ratings r on r.player_id = p.id join clubs c on c.id = r.club_id
       where p.name = $1 order by c.slug`,
      [first.name],
    )
    // La note forcée reste propre au club où elle a été saisie.
    expect(rows).toEqual([
      { slug: 'brest', best_level: 4, stars: 5, trait: 'mur', photo_author: 'A' },
      { slug: 'nantes', best_level: 4, stars: first.computed_stars, trait: 'mur', photo_author: 'A' },
    ])
    expect(await count('players')).toBe(24)
  })

  it('signale les passages absents du fichier sans les supprimer', async () => {
    const result = (await run('brest', players.slice(1))) as { absent: string[] }
    expect(result.absent).toEqual(['Fictif 01 (1980)', 'Fictif 01 (1990)'])
    expect(await count('club_stints')).toBeGreaterThanOrEqual(25)
  })

  it('annule tout si une fiche est refusée', async () => {
    const good = { ...players[0]!, name: 'Nouveau Fictif' }
    const bad = { ...players[1]!, name: 'Invalide Fictif', best_level: 9 }
    await expect(run('brest', [good, bad])).rejects.toThrow(/players_best_level/)
    expect(await count('players')).toBe(24)
  })

  it('refuse un club inconnu et tout appel hors script', async () => {
    await expect(run('inconnu', players)).rejects.toThrow('club_not_found')
    await expect(run('brest', players, 'authenticated')).rejects.toThrow(/permission denied/)
    await expect(run('brest', players, 'anon')).rejects.toThrow(/permission denied/)
  })
})
