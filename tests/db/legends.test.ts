import { beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let service: ReturnType<typeof serviceRpc>
let users: string[]
let leagueId: string
let team0: string
let legend: string
let brest: string

const rows = async <T>(sql: string, params: unknown[] = []) => (await t.db.query<T & Record<string, unknown>>(sql, params)).rows
const week = async (n: number) => (await rows<{ id: string; draw_at: Date; match_at: Date }>('select id, draw_at, match_at from weeks where league_id = $1 and number = $2', [leagueId, n]))[0]!
const asOf = (date: Date) => new Date(date.getTime() + 60_000)

beforeAll(async () => {
  t = await createTestDb()
  service = serviceRpc(t.db)
  brest = await seedClub(t.db, 'brest', DEEP_SHAPE)
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))

  leagueId = await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Légendes', 'Équipe 0') as id`)).rows[0]!.id)
  const code = (await rows<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId]))[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, brest]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
  team0 = (await rows<{ id: string }>('select id from teams where manager_id = $1', [users[0]]))[0]!.id
  legend = (await rows<{ player_id: string }>(
    `select r.player_id from club_ratings r join players p on p.id = r.player_id where r.club_id = $1 and r.stars = 5 and p.position = 'MIL' limit 1`,
    [brest],
  ))[0]!.player_id
})

describe('album', () => {
  it('chaque joueur tiré entre dans l’album du manager (pas dans celui du bot ni des autres)', async () => {
    await tick(service as never, new Date(Date.now() + 1000), leagueId)
    const mine = await t.as(users[0]!, async (tx) => (await tx.query<{ a: any[] }>('select my_album() as a')).rows[0]!.a)
    expect(mine.length).toBeGreaterThanOrEqual(16)
    expect(mine[0]).toHaveProperty('first_seen_at')
    const squad = await t.as(users[0]!, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)
    const inAlbum = new Set(mine.map((e: any) => e.player_id))
    expect(squad.cards.every((c: any) => inAlbum.has(c.player_id))).toBe(true)
    expect(await rows('select * from album_entries where user_id is null')).toHaveLength(0)
  })
})

describe('légende acquise', () => {
  it('se gagne en étant protégée 4 semaines de suite, puis peut être rappelée', async () => {
    // Semaines 1 à 4 : le manager protège la même légende. On force l'entrée (hors groupe) pour la première fois.
    for (let n = 1; n <= 4; n++) {
      const w = await week(n)
      await t.db.query(`delete from protections where team_id = $1 and week_id = $2 and line = 'midfield'`, [team0, w.id])
      await t.db.query(`insert into protections (team_id, week_id, line, player_id) values ($1, $2, 'midfield', $3)`, [team0, w.id, legend])
      // Joue la semaine n et tire la suivante.
      const next = await week(n + 1)
      const report = await tick(service as never, asOf(next.draw_at), leagueId)
      expect(report.errors).toEqual([])
      if (n < 4) {
        expect(await rows('select 1 from acquired_legends')).toHaveLength(0)
      }
    }
    // Semaines 2, 3, 4, 5 : légende protégée 1, 2, 3, 4 semaines de suite.
    const cards = await rows<{ number: number; consecutive_weeks: number; is_protected: boolean }>(
      `select w.number, c.consecutive_weeks, c.is_protected from squad_cards c join weeks w on w.id = c.week_id
       where c.team_id = $1 and c.player_id = $2 order by w.number`,
      [team0, legend],
    )
    expect(cards.map((c) => c.consecutive_weeks)).toEqual([1, 2, 3, 4])
    expect(cards.every((c) => c.is_protected)).toBe(true)

    const acquired = await rows<{ user_id: string }>('select user_id from acquired_legends where player_id = $1', [legend])
    expect(acquired).toEqual([{ user_id: users[0] }])
  })

  it('le manager voit sa légende acquise et peut la rappeler, même sans qu’elle soit dans son groupe', async () => {
    const list = await t.as(users[0]!, async (tx) => (await tx.query<{ l: any[] }>('select my_acquired_legends($1) as l', [leagueId])).rows[0]!.l)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ player_id: legend, recalled: false, stars: 5 })
    // Les autres managers n'ont rien d'acquis.
    expect(await t.as(users[1]!, async (tx) => (await tx.query<{ l: any[] }>('select my_acquired_legends($1) as l', [leagueId])).rows[0]!.l)).toHaveLength(0)
    expect(await t.as(users[1]!, async (tx) => (await tx.query('select * from acquired_legends')).rows)).toHaveLength(0)

    // Retirer la légende de la protection puis la rappeler via la fonction publique.
    const current = (await rows<{ id: string }>('select id from weeks where league_id = $1 and drawn_at is not null order by number desc limit 1', [leagueId]))[0]!.id
    await t.db.query('delete from protections where team_id = $1 and week_id = $2', [team0, current])
    await t.as(users[0]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, legend]))
    const after = await t.as(users[0]!, async (tx) => (await tx.query<{ l: any[] }>('select my_acquired_legends($1) as l', [leagueId])).rows[0]!.l)
    expect(after[0].recalled).toBe(true)
  })

  it('un manager ne peut pas rappeler la légende acquise par un autre', async () => {
    await expect(t.as(users[1]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, legend]))).rejects.toThrow(/player_not_in_squad/)
  })

  it('la légende rappelée revient dans le groupe suivant, exclusive pour les autres équipes de Brest', async () => {
    const current = (await rows<{ number: number }>('select number from weeks where league_id = $1 and drawn_at is not null order by number desc limit 1', [leagueId]))[0]!.number
    const w = await week(current)
    const next = await week(current + 1)
    await tick(service as never, asOf(w.match_at), leagueId)
    await tick(service as never, asOf(next.draw_at), leagueId)
    const holders = await rows<{ team_id: string; is_protected: boolean }>(
      `select c.team_id, c.is_protected from squad_cards c join weeks w on w.id = c.week_id where w.league_id = $1 and w.number = $2 and c.player_id = $3`,
      [leagueId, current + 1, legend],
    )
    expect(holders).toEqual([{ team_id: team0, is_protected: true }])
  })
})

describe('objectifs et palmarès', () => {
  it('enregistre la progression des objectifs des managers (pas des bots)', async () => {
    const progress = await rows<{ team_id: string; key: string; progress: number; target: number }>(
      `select o.team_id, o.key, o.progress, o.target from objective_progress o join teams t on t.id = o.team_id where t.league_id = $1`,
      [leagueId],
    )
    expect(progress.length).toBeGreaterThan(0)
    const bots = await rows<{ id: string }>('select id from teams where league_id = $1 and is_bot', [leagueId])
    expect(progress.some((p) => bots.some((b) => b.id === p.team_id))).toBe(false)
    for (const p of progress) expect(p.progress).toBeLessThanOrEqual(p.target)
    // L'objectif propre au manager n'est visible que de lui.
    expect(await t.as(users[1]!, async (tx) => (await tx.query<any>('select team_id from objective_progress')).rows.every((r: any) => r.team_id !== team0))).toBe(true)
  })

  it('un objectif rempli donne un bonus de légende à la ligne concernée au tirage suivant', async () => {
    await t.db.query(
      `insert into objective_progress (team_id, key, line, progress, target, completed_at) values ($1, 'quiz_correct', 'midfield', 10, 10, now())
       on conflict (team_id, key) do update set completed_at = now(), progress = 10`,
      [team0],
    )
    const next = (await rows<{ id: string }>('select id from weeks where league_id = $1 and drawn_at is null order by number limit 1', [leagueId]))[0]!.id
    const inputs = (await service.rpc('draw_inputs', { target_week: next })).data as any
    expect(inputs.teams.find((x: any) => x.id === team0).legend_boosts).toContain('midfield')
  })

  it('le champion reçoit un trophée au palmarès en fin de saison', async () => {
    await tick(service as never, new Date('2100-01-01T00:00:00Z'))
    expect((await rows<{ status: string }>('select status from leagues where id = $1', [leagueId]))[0]!.status).toBe('finished')
    const honours = await rows<{ user_id: string; kind: string }>('select user_id, kind from honours where league_id = $1', [leagueId])
    const champion = (await t.as(users[0]!, async (tx) => (await tx.query<any>('select * from get_standings($1)', [leagueId])).rows))[0]
    if (champion.is_bot) expect(honours).toHaveLength(0)
    else expect(honours).toHaveLength(1)
    expect(honours.every((h) => h.kind === 'champion')).toBe(true)
  })
})
