import { beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let users: string[]
let leagueId: string
let weekId: string

const rows = async <T>(sql: string, params: unknown[] = []) => (await t.db.query<T & Record<string, unknown>>(sql, params)).rows
const squad = (user: string) => t.as(user, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)
const open = (user: string, week: string) => t.as(user, (tx) => tx.query('select open_pack($1, $2)', [leagueId, week]))

beforeAll(async () => {
  t = await createTestDb()
  const brest = await seedClub(t.db, 'brest', DEEP_SHAPE)
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))
  leagueId = await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Pochettes', 'Équipe 0') as id`)).rows[0]!.id)
  const code = (await rows<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId]))[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, brest]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
  await tick(serviceRpc(t.db) as never, new Date(Date.now() + 1000), leagueId)
  weekId = (await rows<{ id: string }>('select id from weeks where league_id = $1 and number = 1', [leagueId]))[0]!.id
})

describe('pochette du tirage', () => {
  it('est scellée après le tirage', async () => {
    const s = await squad(users[0]!)
    expect(s.cards).toHaveLength(16)
    expect(s.pack_opened_at).toBeNull()
  })

  it('s’ouvre une fois, pour le seul manager concerné', async () => {
    await open(users[0]!, weekId)
    const first = (await squad(users[0]!)).pack_opened_at
    expect(first).not.toBeNull()
    await open(users[0]!, weekId)
    expect((await squad(users[0]!)).pack_opened_at).toBe(first)
    expect((await squad(users[1]!)).pack_opened_at).toBeNull()
  })

  it('refuse un inconnu ou une semaine d’une autre ligue', async () => {
    const outsider = await t.createUser('outsider')
    await expect(open(outsider, weekId)).rejects.toThrow(/not_member/)
    await expect(open(users[1]!, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(/week_not_found/)
  })

  it('ne se modifie pas directement depuis le client', async () => {
    await expect(
      t.as(users[1]!, (tx) => tx.query('update team_weeks set pack_opened_at = now()')),
    ).rejects.toThrow()
  })
})
