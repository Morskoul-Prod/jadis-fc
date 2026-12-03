import { beforeAll, describe, expect, it } from 'vitest'
import { drawWeek } from '../../supabase/functions/_shared/jobs/draw.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let service: ReturnType<typeof serviceRpc>
let users: string[]
let leagueId: string
let teamIds: string[]
let brest: string

beforeAll(async () => {
  t = await createTestDb()
  service = serviceRpc(t.db)
  brest = await seedClub(t.db, 'brest', DEEP_SHAPE)
  await seedClub(t.db, 'lens', DEEP_SHAPE)
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))
  const { rows } = await t.db.query<{ id: string }>('select id from clubs where slug in (\'brest\', \'lens\') order by slug')
  const [brestId, lensId] = [rows[0]!.id, rows[1]!.id]

  leagueId = (await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Ligue test', 'Équipe 0') as id`)).rows[0]!.id))
  const code = (await t.db.query<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId])).rows[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  // Trois équipes avec Brest (clubs partagés), deux avec Lens.
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, i < 3 ? brestId : lensId]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
  teamIds = (await t.db.query<{ id: string }>('select id from teams where league_id = $1', [leagueId])).rows.map((r) => r.id)
})

const weekId = async (n: number) =>
  (await t.db.query<{ id: string }>('select id from weeks where league_id = $1 and number = $2', [leagueId, n])).rows[0]!.id

describe('calendrier créé au lancement', () => {
  it('crée 2 × (équipes − 1) semaines, la première tirable tout de suite', async () => {
    const { rows } = await t.db.query<{ number: number; draw_at: Date; match_at: Date }>(
      'select number, draw_at, match_at from weeks where league_id = $1 order by number',
      [leagueId],
    )
    expect(rows).toHaveLength(10) // 5 humains + 1 bot = 6 équipes
    expect(rows[0]!.draw_at.getTime()).toBeLessThanOrEqual(Date.now())
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i]!.match_at.getTime() - rows[i - 1]!.match_at.getTime()).toBeGreaterThanOrEqual(7 * 86400_000 - 3600_000)
      expect(rows[i]!.draw_at.getTime()).toBeLessThan(rows[i]!.match_at.getTime())
    }
    // Le tirage de la semaine 2 est après le match de la semaine 1.
    expect(rows[1]!.draw_at.getTime()).toBeGreaterThan(rows[0]!.match_at.getTime())
  })

  it('n’annonce comme dû que la semaine 1', async () => {
    const { rows } = await t.db.query<{ number: number }>('select number from due_draws(now())')
    expect(rows.map((r) => r.number)).toEqual([1])
  })
})

describe('tirage de la semaine 1', () => {
  it('donne à chaque équipe 16 joueurs valides au total exact et commun', async () => {
    const id = await weekId(1)
    const result = await drawWeek(service, id)
    expect(result.done).toBe(true)

    const week = (await t.db.query<{ star_total: number; drawn_at: Date | null }>('select star_total, drawn_at from weeks where id = $1', [id])).rows[0]!
    expect(week.drawn_at).not.toBeNull()
    expect(week.star_total).toBeGreaterThanOrEqual(34)
    expect(week.star_total).toBeLessThanOrEqual(46)

    for (const team of teamIds) {
      const { rows } = await t.db.query<{ n: number; stars: number; gk: number; legends: number }>(
        `select count(*)::int n, sum(r.stars)::int stars,
                count(*) filter (where p.position = 'GB')::int gk,
                count(*) filter (where r.stars >= 4)::int legends
         from squad_cards c join players p on p.id = c.player_id
         join teams t on t.id = c.team_id
         join club_ratings r on r.player_id = p.id and r.club_id = t.club_id
         where c.week_id = $1 and c.team_id = $2`,
        [id, team],
      )
      expect(rows[0]).toMatchObject({ n: 16, stars: week.star_total, gk: 2 })
      expect(rows[0]!.legends).toBeLessThanOrEqual(2)
    }
  })

  it('est idempotent', async () => {
    const before = (await t.db.query<{ n: number }>('select count(*)::int n from squad_cards')).rows[0]!.n
    const again = await drawWeek(service, await weekId(1))
    expect(again.done).toBe(false)
    expect((await t.db.query<{ n: number }>('select count(*)::int n from squad_cards')).rows[0]!.n).toBe(before)
  })

  it('n’annonce plus la semaine 1 comme due', async () => {
    const { rows } = await t.db.query('select * from due_draws(now())')
    expect(rows).toHaveLength(0)
  })
})

describe('lecture et protégés par le manager', () => {
  const squad = (user: string) =>
    t.as(user, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)

  it('le manager voit son groupe, pas celui des autres', async () => {
    const mine = await squad(users[0]!)
    expect(mine.cards).toHaveLength(16)
    const rows = await t.as(users[0]!, async (tx) => (await tx.query('select * from squad_cards')).rows)
    expect(rows).toHaveLength(16)
    const stranger = await t.createUser('stranger')
    expect(await t.as(stranger, async (tx) => (await tx.query('select * from squad_cards')).rows)).toHaveLength(0)
    await expect(squad(stranger)).rejects.toThrow(/not_member/)
  })

  it('refuse un protégé hors du groupe, accepte un joueur du groupe, un par ligne', async () => {
    const mine = await squad(users[0]!)
    const outsider = (await t.db.query<{ id: string }>(
      `select p.id from players p where p.id not in (select player_id from squad_cards where team_id = $1) limit 1`,
      [mine.team_id],
    )).rows[0]!.id
    await expect(t.as(users[0]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, outsider]))).rejects.toThrow(/player_not_in_squad/)

    const defenders = mine.cards.filter((c: any) => ['DD', 'DC', 'DG'].includes(c.position) && c.stars <= 3)
    await t.as(users[0]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, defenders[0].player_id]))
    await t.as(users[0]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, defenders[1].player_id]))
    const after = await squad(users[0]!)
    expect(after.protections).toEqual([{ line: 'defence', player_id: defenders[1].player_id }])

    await t.as(users[0]!, (tx) => tx.query(`select clear_protection($1, 'defence')`, [leagueId]))
    expect((await squad(users[0]!)).protections).toEqual([])
  })

  it('les protections sont privées', async () => {
    const mine = await squad(users[0]!)
    const card = mine.cards.find((c: any) => ['BU', 'AIL'].includes(c.position) && c.stars <= 3)
    await t.as(users[0]!, (tx) => tx.query('select set_protection($1, $2)', [leagueId, card.player_id]))
    expect(await t.as(users[0]!, async (tx) => (await tx.query('select * from protections')).rows)).toHaveLength(1)
    expect(await t.as(users[1]!, async (tx) => (await tx.query('select * from protections')).rows)).toHaveLength(0)
    await t.as(users[0]!, (tx) => tx.query(`select clear_protection($1, 'attack')`, [leagueId]))
  })

  it('le client ne peut pas appeler les fonctions serveur', async () => {
    const week2 = await weekId(2)
    await expect(t.as(users[0]!, (tx) => tx.query('select apply_draw($1, $2)', [week2, '{}']))).rejects.toThrow()
    await expect(t.as(users[0]!, (tx) => tx.query('select draw_inputs($1)', [week2]))).rejects.toThrow()
  })
})

describe('semaine 2 : protégés gardés, exclusivité entre équipes du même club', () => {
  it('garde un protégé et ne le donne pas aux autres équipes du même club', async () => {
    const squad = (user: string) =>
      t.as(user, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)
    const protect = async (user: string, position: string) => {
      const s = await squad(user)
      const card = s.cards.find((c: any) => c.position === position && c.stars <= 3) ?? s.cards.find((c: any) => c.position === position)
      await t.as(user, (tx) => tx.query('select set_protection($1, $2)', [leagueId, card.player_id]))
      return card.player_id as string
    }
    // Équipes 0, 1, 2 : Brest. L'équipe 0 protège un milieu ; l'équipe 1 aussi quelqu'un d'autre.
    const keeper = await protect(users[0]!, 'GB')
    const striker = await protect(users[1]!, 'BU')

    // Le tirage de la semaine 2 est dû ; on le déclenche à la main.
    const result = await drawWeek(service, await weekId(2))
    expect(result.done).toBe(true)

    const holders = async (player: string) =>
      (await t.db.query<{ team_id: string; is_protected: boolean }>(
        `select c.team_id, c.is_protected from squad_cards c join weeks w on w.id = c.week_id
         where w.number = 2 and w.league_id = $1 and c.player_id = $2`,
        [leagueId, player],
      )).rows
    const keeperHolders = await holders(keeper)
    expect(keeperHolders.filter((h) => h.is_protected)).toHaveLength(1)
    // Aucune autre équipe de Brest ne l'a tiré : exclusif.
    const brestTeams = (await t.db.query<{ id: string }>('select id from teams where league_id = $1 and club_id = $2', [leagueId, brest])).rows.map((r) => r.id)
    expect(keeperHolders.filter((h) => brestTeams.includes(h.team_id))).toHaveLength(1)
    expect((await holders(striker)).filter((h) => brestTeams.includes(h.team_id))).toHaveLength(1)

    // Le total de la semaine 2 est exact pour tous, protégés compris.
    const totals = (await t.db.query<{ total: number }>(
      `select sum(r.stars)::int total from squad_cards c join weeks w on w.id = c.week_id
       join teams t on t.id = c.team_id join club_ratings r on r.player_id = c.player_id and r.club_id = t.club_id
       where w.number = 2 and w.league_id = $1 group by c.team_id`,
      [leagueId],
    )).rows
    const target = (await t.db.query<{ star_total: number }>('select star_total from weeks where league_id = $1 and number = 2', [leagueId])).rows[0]!.star_total
    expect(totals.every((r) => r.total === target)).toBe(true)

    // La semaine courante est maintenant la 2 : le protégé y figure, avec 2 semaines de suite.
    const current = await squad(users[0]!)
    expect(current.week.number).toBe(2)
    expect(current.cards).toHaveLength(16)
    expect(current.cards.find((c: any) => c.player_id === keeper)).toMatchObject({ is_protected: true, consecutive_weeks: 2 })
  })
})

describe('composition', () => {
  const squad = (user: string) =>
    t.as(user, async (tx) => (await tx.query<{ s: any }>('select my_squad($1) as s', [leagueId])).rows[0]!.s)
  const save = (user: string, starters: string[], formation = '4-4-2', style = 'pressing') =>
    t.as(user, (tx) => tx.query('select save_lineup($1, $2, $3, $4)', [leagueId, formation, style, starters]))

  it('enregistre onze titulaires du groupe et les rend dans my_squad', async () => {
    const s = await squad(users[2]!)
    const starters = s.cards.slice(0, 11).map((c: any) => c.player_id)
    await save(users[2]!, starters)
    const after = await squad(users[2]!)
    expect(after.lineup).toEqual({ formation: '4-4-2', style: 'pressing', starters, substitutions: [] })
    expect(after.cards[0].form_streak).toBe(0)
  })

  it('refuse une composition invalide', async () => {
    const s = await squad(users[2]!)
    const ids = s.cards.map((c: any) => c.player_id)
    await expect(save(users[2]!, ids.slice(0, 10))).rejects.toThrow(/bad_starters/)
    await expect(save(users[2]!, [ids[0], ...ids.slice(0, 10)])).rejects.toThrow(/bad_starters/)
    const stranger = (await t.db.query<{ id: string }>(`select id from players where id <> all($1) limit 1`, [ids])).rows[0]!.id
    await expect(save(users[2]!, [...ids.slice(0, 10), stranger])).rejects.toThrow(/starter_not_in_squad/)
    await expect(save(users[2]!, ids.slice(0, 11), '9-9-9')).rejects.toThrow(/bad_formation/)
  })

  it('enregistre jusqu’à cinq remplacements programmés', async () => {
    const s = await squad(users[2]!)
    const ids = s.cards.map((c: any) => c.player_id)
    const starters = ids.slice(0, 11)
    const bench = ids.slice(11)
    const rule = (i: number, when = 'minute', minute = 60 + i) => ({ out: starters[i + 1], in: bench[i], when, minute })
    const saveSubs = (subs: unknown[], list = starters) =>
      t.as(users[2]!, (tx) => tx.query('select save_lineup($1, $2, $3, $4, $5::jsonb)', [leagueId, '4-4-2', 'pressing', list, JSON.stringify(subs)]))

    const five = [0, 1, 2, 3, 4].map((i) => rule(i, i % 2 ? 'losing' : 'minute'))
    await saveSubs(five)
    expect((await squad(users[2]!)).lineup.substitutions).toEqual(five)

    await expect(saveSubs([...five, rule(0)])).rejects.toThrow(/too_many_substitutions/)
    await expect(saveSubs([{ ...rule(0), in: starters[3] }])).rejects.toThrow(/bad_substitutions/)
    await expect(saveSubs([{ ...rule(0), out: bench[1] }])).rejects.toThrow(/bad_substitutions/)
    await expect(saveSubs([rule(0), { ...rule(1), in: bench[0] }])).rejects.toThrow(/bad_substitutions/)
    await expect(saveSubs([rule(0, 'minute', 95)])).rejects.toThrow(/bad_substitutions/)
    await expect(saveSubs([rule(0, 'dimanche')])).rejects.toThrow(/bad_substitutions/)
    // Un échec ne touche pas à ce qui était enregistré.
    expect((await squad(users[2]!)).lineup.substitutions).toEqual(five)
    // Enregistrer sans remplacement les efface.
    await t.as(users[2]!, (tx) => tx.query('select save_lineup($1, $2, $3, $4)', [leagueId, '4-4-2', 'pressing', starters]))
    expect((await squad(users[2]!)).lineup.substitutions).toEqual([])
  })

  it('reste privée jusqu’au match', async () => {
    expect(await t.as(users[2]!, async (tx) => (await tx.query('select * from lineups')).rows)).toHaveLength(1)
    expect(await t.as(users[3]!, async (tx) => (await tx.query('select * from lineups')).rows)).toHaveLength(0)
  })

  it('est refusée une fois l’heure du match passée', async () => {
    await t.db.query(`update weeks set match_at = now() - interval '1 minute' where league_id = $1 and number = 2`, [leagueId])
    const s = await squad(users[2]!)
    await expect(save(users[2]!, s.cards.slice(0, 11).map((c: any) => c.player_id))).rejects.toThrow(/lineup_closed/)
  })
})
