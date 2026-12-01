import { beforeAll, describe, expect, it } from 'vitest'
import { POSITIONS } from '../../supabase/functions/_shared/game/positions.ts'
import { createTestDb } from './harness.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let user: string
let club: string
let player: string

const insertPlayer = async (columns: Record<string, unknown> = {}) => {
  const row = { name: 'Joueur Test', birth_date: '1970-01-01', position: 'MIL', best_level: 3, ...columns }
  const keys = Object.keys(row)
  const { rows } = await t.db.query<{ id: string }>(
    `insert into players (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    Object.values(row),
  )
  return rows[0]!.id
}

const insertStint = (over: { start?: number; end?: number | null; goals?: number } = {}) =>
  t.db.query(
    'insert into club_stints (player_id, club_id, start_year, end_year, goals) values ($1, $2, $3, $4, $5)',
    [player, club, over.start ?? 1990, over.end === undefined ? 1995 : over.end, over.goals ?? 0],
  )

beforeAll(async () => {
  t = await createTestDb()
  user = await t.createUser('lecteur')
  club = (await t.db.query<{ id: string }>(`select id from clubs where slug = 'brest'`)).rows[0]!.id
  player = await insertPlayer()
  await insertStint()
  await t.db.query('insert into club_ratings (player_id, club_id, computed_stars) values ($1, $2, 2)', [player, club])
})

describe('modèle historique', () => {
  it('a les mêmes postes que le code', async () => {
    const { rows } = await t.db.query<{ values: string }>(
      `select array_to_string(enum_range(null::player_position), ',') as values`,
    )
    expect(rows[0]!.values).toBe(POSITIONS.join(','))
  })

  it('fait passer la note forcée avant la note calculée', async () => {
    const stars = async () => (await t.db.query('select stars from club_ratings where player_id = $1', [player])).rows
    expect(await stars()).toEqual([{ stars: 2 }])
    await t.db.query('update club_ratings set stars_override = 5 where player_id = $1', [player])
    expect(await stars()).toEqual([{ stars: 5 }])
    await t.db.query('update club_ratings set stars_override = null where player_id = $1', [player])
    expect(await stars()).toEqual([{ stars: 2 }])
  })

  it('n’admet qu’une note valide par joueur et par club', async () => {
    const nantes = (await t.db.query<{ id: string }>(`select id from clubs where slug = 'nantes'`)).rows[0]!.id
    const insert = (stars: number, other: string) =>
      t.db.query('insert into club_ratings (player_id, club_id, computed_stars) values ($1, $2, $3)', [player, other, stars])
    await expect(insert(3, club)).rejects.toThrow(/club_ratings_pkey/)
    await expect(insert(6, nantes)).rejects.toThrow(/club_ratings_computed_stars/)
    await expect(insert(5, nantes)).resolves.toBeDefined()
  })

  it('n’admet qu’une fiche par nom et date de naissance', async () => {
    await expect(insertPlayer()).rejects.toThrow(/players_identity_unique/)
    await expect(insertPlayer({ birth_date: '1971-01-01' })).resolves.toBeDefined()
  })

  it('refuse les fiches incohérentes', async () => {
    const bad: [Record<string, unknown>, RegExp][] = [
      [{ best_level: 6 }, /players_best_level/],
      [{ career_goals: -1 }, /players_career_counts/],
      [{ secondary_positions: '{MIL}' }, /players_secondary_positions/],
      [{ photo_url: 'https://example.com/a.jpg' }, /players_photo_credit/],
    ]
    for (const [columns, error] of bad) {
      await expect(insertPlayer({ name: 'Autre', ...columns })).rejects.toThrow(error)
    }
  })

  it('accepte plusieurs passages, sans doublon ni dates inversées', async () => {
    await expect(insertStint({ start: 2000, end: null })).resolves.toBeDefined()
    await expect(insertStint()).rejects.toThrow(/club_stints_unique/)
    await expect(insertStint({ start: 2005, end: 2004 })).rejects.toThrow(/club_stints_years/)
    await expect(insertStint({ start: 2006, goals: -1 })).rejects.toThrow(/club_stints_counts/)
  })

  it('est en lecture seule pour un connecté et fermé aux anonymes', async () => {
    for (const table of ['players', 'club_ratings', 'club_stints', 'coaches', 'coach_stints']) {
      await expect(t.as(user, (tx) => tx.query(`select * from ${table}`))).resolves.toBeDefined()
      await expect(t.as(user, (tx) => tx.query(`delete from ${table}`))).rejects.toThrow(/permission denied/)
      await expect(t.as(null, (tx) => tx.query(`select * from ${table}`))).rejects.toThrow(/permission denied/)
    }
    await expect(t.as(user, (tx) => tx.query('update club_ratings set stars_override = 5'))).rejects.toThrow(/permission denied/)
  })
})
