import { beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import { LINE_BY_POSITION } from '../../supabase/functions/_shared/game/positions.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let users: string[]
let leagueId: string
let weekId: string

const rows = async <T>(sql: string, params: unknown[] = []) => (await t.db.query<T & Record<string, unknown>>(sql, params)).rows
const squad = (user: string) => t.as(user, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)
const mystery = (user: string) => t.as(user, async (tx) => (await tx.query<{ m: any }>('select my_mystery($1) as m', [leagueId])).rows[0]!.m)
const swap = (user: string, player: string) =>
  t.as(user, async (tx) => (await tx.query<{ m: any }>('select open_mystery_card($1, $2) as m', [leagueId, player])).rows[0]!.m)
/** Place le match de la semaine 1 dans `hours` heures. */
const matchIn = (hours: number) => t.db.query(`update weeks set match_at = now() + $1 * interval '1 hour' where id = $2`, [hours, weekId])

beforeAll(async () => {
  t = await createTestDb()
  const brest = await seedClub(t.db, 'brest', DEEP_SHAPE)
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))
  leagueId = await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Mystère', 'Équipe 0') as id`)).rows[0]!.id)
  const code = (await rows<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId]))[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, brest]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
  await tick(serviceRpc(t.db) as never, new Date(Date.now() + 1000), leagueId)
  weekId = (await rows<{ id: string }>('select id from weeks where league_id = $1 and number = 1', [leagueId]))[0]!.id
})

describe('carte mystère', () => {
  it('est préparée au tirage pour chaque carte des managers, pas pour le bot', async () => {
    const counts = await rows<{ is_bot: boolean; n: number }>(
      `select t.is_bot, count(m.*)::int as n from teams t left join mystery_cards m on m.team_id = t.id and m.week_id = $1
       where t.league_id = $2 group by t.id, t.is_bot`,
      [weekId, leagueId],
    )
    expect(counts.filter((c) => !c.is_bot).every((c) => c.n === 16)).toBe(true)
    expect(counts.filter((c) => c.is_bot).every((c) => c.n === 0)).toBe(true)
  })

  it('reste cachée au client', async () => {
    await expect(t.as(users[0]!, (tx) => tx.query('select * from mystery_cards'))).rejects.toThrow(/permission denied/)
  })

  it('ne s’ouvre que du mardi au coup d’envoi', async () => {
    const card = (await squad(users[0]!)).cards[0].player_id
    await matchIn(24 * 6)
    expect((await mystery(users[0]!)).available).toBe(true)
    await expect(swap(users[0]!, card)).rejects.toThrow(/mystery_not_open/)
    await matchIn(-1)
    await expect(swap(users[0]!, card)).rejects.toThrow(/mystery_closed/)
    await matchIn(48)
  })

  it('échange le joueur, met à jour la composition et retire son protégé', async () => {
    const before = await squad(users[1]!)
    const ids: string[] = before.cards.map((c: any) => c.player_id)
    const out = before.cards.find((c: any) => c.position !== 'GB')
    // Le joueur donné est titulaire et gardé pour le tirage suivant.
    const starters = [out.player_id, ...ids.filter((id) => id !== out.player_id).slice(0, 10)]
    await t.as(users[1]!, (tx) => tx.query('select save_lineup($1, $2, $3, $4)', [leagueId, '4-4-2', 'pressing', starters]))
    await t.as(users[1]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, out.player_id]))

    const result = await swap(users[1]!, out.player_id)
    expect(result.out.player_id).toBe(out.player_id)
    const got = result.in
    expect(ids).not.toContain(got.player_id)
    expect(LINE_BY_POSITION[got.position as 'DC']).toBe(LINE_BY_POSITION[out.position as 'DC'])
    const expected = got.stars > out.stars ? (got.stars >= 4 ? 'legend' : 'better') : got.stars === out.stars ? 'equal' : 'worse'
    expect(result.outcome).toBe(expected)

    const after = await squad(users[1]!)
    const afterIds = after.cards.map((c: any) => c.player_id)
    expect(afterIds).toHaveLength(16)
    expect(afterIds).toContain(got.player_id)
    expect(afterIds).not.toContain(out.player_id)
    expect(after.lineup.starters[0]).toBe(got.player_id)
    expect(after.protections.map((p: any) => p.player_id)).not.toContain(out.player_id)
    const album = await rows('select 1 from album_entries where user_id = $1 and player_id = $2', [users[1], got.player_id])
    expect(album).toHaveLength(1)

    const state = await mystery(users[1]!)
    expect(state.swap.in.player_id).toBe(got.player_id)
    expect(state.swap.outcome).toBe(result.outcome)
  })

  it('ne sert qu’une fois par semaine', async () => {
    const card = (await squad(users[1]!)).cards.find((c: any) => c.position === 'GB').player_id
    await expect(swap(users[1]!, card)).rejects.toThrow(/mystery_used/)
  })

  it('refuse un protégé, un joueur hors du groupe et un inconnu', async () => {
    const s = await squad(users[2]!)
    const protectedCard = s.cards[3].player_id
    await t.db.query('update squad_cards set is_protected = true where week_id = $1 and player_id = $2 and team_id = $3', [weekId, protectedCard, s.team_id])
    await expect(swap(users[2]!, protectedCard)).rejects.toThrow(/mystery_protected/)
    const stranger = (await rows<{ id: string }>('select id from players where id <> all($1) limit 1', [s.cards.map((c: any) => c.player_id)]))[0]!.id
    await expect(swap(users[2]!, stranger)).rejects.toThrow(/player_not_in_squad/)
    const outsider = await t.createUser('outsider')
    await expect(swap(outsider, protectedCard)).rejects.toThrow(/not_member/)
  })

  it('reste privée jusqu’au match et ne se modifie pas depuis le client', async () => {
    expect(await t.as(users[0]!, async (tx) => (await tx.query('select * from mystery_swaps')).rows)).toHaveLength(0)
    expect(await t.as(users[1]!, async (tx) => (await tx.query('select * from mystery_swaps')).rows)).toHaveLength(1)
    await expect(t.as(users[1]!, (tx) => tx.query('delete from mystery_swaps'))).rejects.toThrow()
  })
})
