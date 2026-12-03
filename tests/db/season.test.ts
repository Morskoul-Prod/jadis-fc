import { beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let service: ReturnType<typeof serviceRpc>
let users: string[]
let leagueId: string
let report: Awaited<ReturnType<typeof tick>>

const rows = async <T>(sql: string, params: unknown[] = []) => (await t.db.query<T & Record<string, unknown>>(sql, params)).rows

beforeAll(async () => {
  t = await createTestDb()
  service = serviceRpc(t.db)
  await seedClub(t.db, 'brest', DEEP_SHAPE)
  await seedClub(t.db, 'lens', DEEP_SHAPE)
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))
  const clubs = await rows<{ id: string }>(`select id from clubs where slug in ('brest', 'lens') order by slug`)

  leagueId = await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Saison test', 'Équipe 0') as id`)).rows[0]!.id)
  const code = (await rows<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId]))[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, clubs[i % 2]!.id]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
})

describe('calendrier', () => {
  it('chaque équipe joue une fois par semaine ; chaque paire se rencontre deux fois, à domicile puis à l’extérieur', async () => {
    const matches = await rows<{ number: number; home_team_id: string; away_team_id: string }>(
      `select w.number, m.home_team_id, m.away_team_id from matches m join weeks w on w.id = m.week_id where m.league_id = $1`,
      [leagueId],
    )
    expect(matches).toHaveLength(30) // 6 équipes : 10 semaines × 3 matchs
    const teams = (await rows<{ id: string }>('select id from teams where league_id = $1', [leagueId])).map((r) => r.id)
    for (let week = 1; week <= 10; week++) {
      const playing = matches.filter((m) => m.number === week).flatMap((m) => [m.home_team_id, m.away_team_id])
      expect(new Set(playing).size).toBe(6)
    }
    for (const a of teams) {
      for (const b of teams.filter((x) => x !== a)) {
        const forth = matches.filter((m) => m.home_team_id === a && m.away_team_id === b)
        const back = matches.filter((m) => m.home_team_id === b && m.away_team_id === a)
        expect(forth).toHaveLength(1)
        expect(back).toHaveLength(1)
        expect(back[0]!.number - forth[0]!.number).not.toBe(0)
      }
      expect(matches.filter((m) => m.home_team_id === a)).toHaveLength(5)
    }
  })

  it('le bot a un club jouable', async () => {
    const [bot] = await rows<{ slug: string }>(`select c.slug from teams t join clubs c on c.id = t.club_id where t.league_id = $1 and t.is_bot`, [leagueId])
    expect(['brest', 'lens']).toContain(bot!.slug)
  })
})

describe('saison complète', () => {
  it('joue toute la saison en un passage de rattrapage', async () => {
    // Un manager enregistre une composition à la semaine 1 avant le match.
    await tick(service as never, new Date(Date.now() + 1000), leagueId)
    const squad = await t.as(users[1]!, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)
    expect(squad.cards).toHaveLength(16)
    const starters = squad.cards.slice(0, 11).map((c: any) => c.player_id)
    await t.as(users[1]!, (tx) => tx.query(`select save_lineup($1, '3-5-2', 'counter', $2)`, [leagueId, starters]))

    report = await tick(service as never, new Date('2100-01-01T00:00:00Z'))
    expect(report.errors).toEqual([])
    expect(report.matches).toBe(10)
  })

  it('a tout joué : 30 matchs, 10 semaines, ligue terminée', async () => {
    expect((await rows<{ n: number }>('select count(*)::int n from matches where league_id = $1 and played_at is not null', [leagueId]))[0]!.n).toBe(30)
    expect((await rows<{ n: number }>('select count(*)::int n from weeks where league_id = $1 and played_at is not null and drawn_at is not null', [leagueId]))[0]!.n).toBe(10)
    expect((await rows<{ status: string }>('select status from leagues where id = $1', [leagueId]))[0]!.status).toBe('finished')
  })

  it('donne un classement cohérent', async () => {
    const table = await t.as(users[0]!, async (tx) => (await tx.query<any>('select * from get_standings($1)', [leagueId])).rows)
    expect(table).toHaveLength(6)
    expect(table.map((r: any) => r.rank)).toEqual([1, 2, 3, 4, 5, 6])
    for (const row of table) {
      expect(row.played).toBe(10)
      expect(row.won + row.drawn + row.lost).toBe(10)
      expect(row.points).toBe(row.won * 3 + row.drawn)
    }
    const sum = (k: string) => table.reduce((s: number, r: any) => s + r[k], 0)
    expect(sum('goals_for')).toBe(sum('goals_against'))
    expect(sum('won')).toBe(sum('lost'))
    const points = table.map((r: any) => r.points)
    expect(points).toEqual([...points].sort((a: number, b: number) => b - a))
    // Ici presque toutes les compositions sont tirées au hasard (gardiens hors des buts) : les scores sont élevés.
    expect(sum('goals_for') / 30).toBeGreaterThan(1.5)
    expect(sum('goals_for') / 30).toBeLessThan(9)
  })

  it('utilise la composition du manager, tire au hasard pour les absents, compose pour le bot', async () => {
    const lineups = await rows<{ is_random: boolean; formation: string; manager_id: string | null; is_bot: boolean; week: number }>(
      `select l.is_random, l.formation, t.manager_id, t.is_bot, w.number week
       from lineups l join teams t on t.id = l.team_id join weeks w on w.id = l.week_id where t.league_id = $1`,
      [leagueId],
    )
    const mine = lineups.find((l) => l.manager_id === users[1] && l.week === 1)!
    expect(mine).toMatchObject({ is_random: false, formation: '3-5-2' })
    expect(lineups.filter((l) => l.week === 1)).toHaveLength(6)
    expect(lineups.filter((l) => l.is_bot).every((l) => !l.is_random)).toBe(true)
    expect(lineups.filter((l) => !l.is_bot && l.manager_id !== users[1] && l.week === 1).every((l) => l.is_random)).toBe(true)
  })

  it('le détail est visible de la ligue une fois joué', async () => {
    const visible = await t.as(users[3]!, async (tx) => (await tx.query<any>('select commentary, events from matches limit 1')).rows)
    expect(visible[0].commentary.headline).toBeTruthy()
    const lineupsVisible = await t.as(users[3]!, async (tx) => (await tx.query('select * from lineups')).rows)
    expect(lineupsVisible).toHaveLength(60)
  })

  it('est idempotent : un second passage ne change rien', async () => {
    const before = (await rows<{ n: number }>('select sum(home_goals + away_goals)::int n from matches'))[0]!.n
    const again = await tick(service as never, new Date('2100-01-02T00:00:00Z'))
    expect(again).toMatchObject({ draws: 0, matches: 0, errors: [] })
    expect((await rows<{ n: number }>('select sum(home_goals + away_goals)::int n from matches'))[0]!.n).toBe(before)
  })

  it('met la forme à jour : un titulaire de plus de deux semaines a une série', async () => {
    const [max] = await rows<{ m: number }>('select max(streak)::int m from player_form')
    expect(max!.m).toBeGreaterThanOrEqual(1)
  })
})

describe('mode test', () => {
  it('réservé au créateur et à une ligue en saison', async () => {
    await expect(t.as(users[1]!, (tx) => tx.query('select set_test_mode($1, true)', [leagueId]))).rejects.toThrow(/not_owner/)
    await t.as(users[0]!, (tx) => tx.query('select set_test_mode($1, true)', [leagueId]))
    await expect(t.as(users[0]!, (tx) => tx.query('select advance_league($1)', [leagueId]))).rejects.toThrow(/league_closed/)
    await expect(t.as(users[1]!, (tx) => tx.query('select advance_league($1)', [leagueId]))).rejects.toThrow(/not_owner/)
  })
})

describe('notes des joueurs', () => {
  it('enregistre une fiche par joueur ayant joué et un seul homme du match par rencontre', async () => {
    const motm = await rows<{ match_id: string; n: number }>(
      `select match_id, count(*)::int n from match_player_stats where league_id = $1 and man_of_the_match group by match_id`,
      [leagueId],
    )
    expect(motm).toHaveLength(30)
    expect(motm.every((r) => r.n === 1)).toBe(true)
    const [goals] = await rows<{ n: number }>(`select coalesce(sum(goals), 0)::int n from match_player_stats where league_id = $1`, [leagueId])
    const [scored] = await rows<{ n: number }>(`select sum(home_goals + away_goals)::int n from matches where league_id = $1`, [leagueId])
    expect(goals!.n).toBe(scored!.n)
    const [bad] = await rows<{ n: number }>(`select count(*)::int n from match_player_stats where league_id = $1 and (rating < 3 or rating > 10)`, [leagueId])
    expect(bad!.n).toBe(0)
  })

  it('cumuls de saison réservés aux membres de la ligue', async () => {
    const stats = await t.as(users[0]!, async (tx) => (await tx.query<any>('select * from league_player_stats($1)', [leagueId])).rows)
    expect(stats.length).toBeGreaterThan(20)
    expect(stats.every((s: any) => s.matches >= 1 && Number(s.average_rating) >= 3)).toBe(true)
    const outsider = await t.createUser('intrus')
    await expect(t.as(outsider, (tx) => tx.query('select * from league_player_stats($1)', [leagueId]))).rejects.toThrow()
    const hidden = await t.as(outsider, async (tx) => (await tx.query('select 1 from match_player_stats')).rows)
    expect(hidden).toHaveLength(0)
  })
})
