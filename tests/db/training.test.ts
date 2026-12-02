import { beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let service: ReturnType<typeof serviceRpc>
let users: string[]
let leagueId: string
let team0: string

const rows = async <T>(sql: string, params: unknown[] = []) => (await t.db.query<T & Record<string, unknown>>(sql, params)).rows
const week = async (n: number) => (await rows<{ id: string; draw_at: Date; match_at: Date }>('select id, draw_at, match_at from weeks where league_id = $1 and number = $2', [leagueId, n]))[0]!
const levels = async (team: string) =>
  Object.fromEntries((await rows<{ axis: string; level: number }>('select axis, level from training_levels where team_id = $1', [team])).map((r) => [r.axis, r.level]))
const train = (user: string, axis: string) => t.as(user, (tx) => tx.query('select set_training($1, $2)', [leagueId, axis]))

beforeAll(async () => {
  t = await createTestDb()
  service = serviceRpc(t.db)
  const brest = await seedClub(t.db, 'brest', DEEP_SHAPE)
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))
  leagueId = await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Entraînement', 'Équipe 0') as id`)).rows[0]!.id)
  const code = (await rows<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId]))[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, brest]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
  team0 = (await rows<{ id: string }>('select id from teams where manager_id = $1', [users[0]]))[0]!.id
  await tick(service as never, new Date(Date.now() + 1000), leagueId)
})

describe('choix d’entraînement', () => {
  it('s’enregistre, se change jusqu’au match, reste privé', async () => {
    await train(users[0]!, 'attack')
    await train(users[0]!, 'fitness')
    const mine = await t.as(users[0]!, async (tx) => (await tx.query<any>('select axis from trainings')).rows)
    expect(mine).toEqual([{ axis: 'fitness' }])
    expect(await t.as(users[1]!, async (tx) => (await tx.query('select * from trainings')).rows)).toHaveLength(0)
    await expect(train(users[0]!, 'tennis')).rejects.toThrow()
    const outsider = await t.createUser('outsider')
    await expect(train(outsider, 'attack')).rejects.toThrow(/not_member/)
  })

  it('ajoute 5 niveaux à l’axe choisi au match de la semaine', async () => {
    const w = await week(1)
    const report = await tick(service as never, new Date(w.match_at.getTime() + 60_000), leagueId)
    expect(report.errors).toEqual([])
    expect(await levels(team0)).toEqual({ defence: 0, midfield: 0, attack: 0, fitness: 5 })
    // Les robots s'entraînent aussi, les managers sans choix non.
    const [bot] = await rows<{ id: string }>('select id from teams where league_id = $1 and is_bot', [leagueId])
    const total = (await rows<{ s: number }>('select coalesce(sum(level), 0)::int s from training_levels where team_id = $1', [bot!.id]))[0]!.s
    expect(total).toBe(5)
    const idle = (await rows<{ id: string }>('select id from teams where manager_id = $1', [users[1]]))[0]!.id
    expect(await levels(idle)).toEqual({})
  })

  it('se cumule d’une semaine à l’autre', async () => {
    const w2 = await week(2)
    await tick(service as never, new Date(w2.draw_at.getTime() + 60_000), leagueId)
    await train(users[0]!, 'fitness')
    await tick(service as never, new Date(w2.match_at.getTime() + 60_000), leagueId)
    expect((await levels(team0)).fitness).toBe(10)
  })

  it('est refusé une fois le match passé', async () => {
    const w3 = await week(3)
    await tick(service as never, new Date(w3.draw_at.getTime() + 60_000), leagueId)
    await t.db.query(`update weeks set match_at = now() - interval '1 minute' where id = $1`, [w3.id])
    await expect(train(users[0]!, 'attack')).rejects.toThrow(/training_closed/)
  })
})
