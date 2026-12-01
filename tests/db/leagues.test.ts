import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb } from './harness.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let users: string[]
let clubs: string[]
let outsider: string
let serial = 0

beforeAll(async () => {
  t = await createTestDb()
  users = []
  for (let i = 0; i < 13; i++) users.push(await t.createUser(`manager_${i}`))
  outsider = await t.createUser('outsider')
  const { rows } = await t.db.query<{ id: string }>('select id from clubs order by slug')
  clubs = rows.map((r) => r.id)
})

const create = (user: string | null, name = 'Les potes', team = 'FC Un') =>
  t.as(user, async (tx) => {
    const { rows } = await tx.query<{ id: string }>('select create_league($1, $2) as id', [name, team])
    return rows[0]!.id
  })
const join = (user: string | null, code: string, team: string) =>
  t.as(user, (tx) => tx.query('select join_league($1, $2)', [code, team]))
const choose = (user: string | null, league: string, club: string) =>
  t.as(user, (tx) => tx.query('select choose_club($1, $2)', [league, club]))
const start = (user: string | null, league: string) =>
  t.as(user, (tx) => tx.query('select start_season($1)', [league]))
const select = (user: string, sql: string, params: unknown[] = []) =>
  t.as(user, async (tx) => (await tx.query(sql, params)).rows)

/** Ligue de `size` managers (les premiers de `users`), avec ou sans club. */
async function league(size: number, withClubs = true) {
  const id = await create(users[0]!, `Ligue ${++serial}`)
  const { rows } = await t.db.query<{ invite_code: string }>('select invite_code from leagues where id = $1', [id])
  const code = rows[0]!.invite_code
  for (let i = 1; i < size; i++) await join(users[i]!, code, `Équipe ${i}`)
  if (withClubs) for (let i = 0; i < size; i++) await choose(users[i]!, id, clubs[i]!)
  return { id, code }
}

const teamsOf = async (id: string) =>
  (
    await t.db.query<{ name: string; is_bot: boolean; club_id: string; manager_id: string | null }>(
      'select name, is_bot, club_id, manager_id from teams where league_id = $1',
      [id],
    )
  ).rows

describe('clubs', () => {
  it('sont lisibles par tout connecté, mais ni modifiables ni publics', async () => {
    expect(clubs.length).toBeGreaterThanOrEqual(12)
    expect(await select(outsider, `select name from clubs where slug = 'brest'`)).toEqual([{ name: 'Brest' }])
    await expect(select(outsider, `update clubs set name = 'x'`)).rejects.toThrow(/permission denied/)
    await expect(t.as(null, (tx) => tx.query('select * from clubs'))).rejects.toThrow(/permission denied/)
  })
})

describe('création et arrivée', () => {
  it('crée la ligue avec l’équipe du créateur et un code lisible', async () => {
    const { id, code } = await league(1, false)
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/)
    expect(await teamsOf(id)).toEqual([{ name: 'FC Un', is_bot: false, club_id: null, manager_id: users[0] }])
  })

  it('cache la ligue aux non-membres, puis montre les membres entre eux', async () => {
    const { id, code } = await league(1, false)
    expect(await select(outsider, 'select * from leagues')).toEqual([])
    expect(await select(outsider, 'select * from teams')).toEqual([])
    await join(users[1]!, ` ${code.toLowerCase()} `, 'FC Deux')
    expect(await select(users[1]!, 'select id from leagues where id = $1', [id])).toHaveLength(1)
    expect(await select(users[1]!, 'select username from profiles where id = $1', [users[0]])).toHaveLength(1)
    expect(await select(outsider, 'select username from profiles')).toEqual([{ username: 'outsider' }])
  })

  it('refuse un code inconnu, un doublon et un nom d’équipe pris', async () => {
    const { code } = await league(2, false)
    await expect(join(outsider, 'ZZZZZZZZ', 'FC Autre')).rejects.toThrow('league_not_found')
    await expect(join(users[1]!, code, 'FC Bis')).rejects.toThrow('already_member')
    await expect(join(outsider, code, 'fc un')).rejects.toThrow('team_name_taken')
  })

  it('s’arrête à 12 équipes', async () => {
    const { code } = await league(12, false)
    await expect(join(users[12]!, code, 'FC Treize')).rejects.toThrow('league_full')
  })

  it('valide les noms sans laisser de ligue orpheline', async () => {
    await expect(create(outsider, 'ab')).rejects.toThrow(/leagues_name_length/)
    await expect(create(outsider, 'Orpheline', 'x')).rejects.toThrow(/teams_name_length/)
    expect((await t.db.query(`select 1 from leagues where name = 'Orpheline'`)).rows).toEqual([])
  })
})

describe('choix du club', () => {
  it('ne permet pas de prendre un club deux fois', async () => {
    const { id } = await league(2, false)
    await choose(users[0]!, id, clubs[0]!)
    await expect(choose(users[1]!, id, clubs[0]!)).rejects.toThrow('club_taken')
    await expect(
      t.db.query('update teams set club_id = $1 where league_id = $2', [clubs[0], id]),
    ).rejects.toThrow(/teams_club_unique/)
  })

  it('permet d’en changer dans le salon, ce qui libère l’ancien', async () => {
    const { id } = await league(2, false)
    await choose(users[0]!, id, clubs[0]!)
    await choose(users[0]!, id, clubs[0]!)
    await choose(users[0]!, id, clubs[1]!)
    await choose(users[1]!, id, clubs[0]!)
    expect((await teamsOf(id)).map((team) => team.club_id).sort()).toEqual([clubs[0], clubs[1]].sort())
  })

  it('autorise le même club dans deux ligues différentes', async () => {
    const a = await league(1, false)
    const b = await league(1, false)
    await choose(users[0]!, a.id, clubs[0]!)
    await expect(choose(users[0]!, b.id, clubs[0]!)).resolves.toBeDefined()
  })

  it('refuse un non-membre et un club inconnu', async () => {
    const { id } = await league(1, false)
    await expect(choose(outsider, id, clubs[0]!)).rejects.toThrow('not_member')
    await expect(choose(users[0]!, id, '00000000-0000-0000-0000-000000000000')).rejects.toThrow('club_not_found')
  })
})

describe('lancement de la saison', () => {
  it('exige le créateur, 5 managers et un club chacun', async () => {
    const small = await league(4)
    await expect(start(users[0]!, small.id)).rejects.toThrow('not_enough_managers')
    const noClub = await league(5, false)
    await expect(start(users[1]!, noClub.id)).rejects.toThrow('not_owner')
    await expect(start(users[0]!, noClub.id)).rejects.toThrow('club_missing')
  })

  it('ajoute un bot avec un club libre si le nombre est impair, puis ferme la ligue', async () => {
    const { id, code } = await league(5)
    await start(users[0]!, id)
    const teams = await teamsOf(id)
    expect(teams).toHaveLength(6)
    expect(teams.filter((team) => team.is_bot)).toHaveLength(1)
    expect(new Set(teams.map((team) => team.club_id)).size).toBe(6)
    await expect(join(outsider, code, 'FC Retard')).rejects.toThrow('league_closed')
    await expect(choose(users[0]!, id, clubs[10]!)).rejects.toThrow('league_closed')
    await expect(start(users[0]!, id)).rejects.toThrow('league_closed')
  })

  it('n’ajoute pas de bot si le nombre est pair', async () => {
    const { id } = await league(6)
    await start(users[0]!, id)
    expect((await teamsOf(id)).filter((team) => team.is_bot)).toEqual([])
  })

  it('retire l’équipe d’un compte supprimé avant de compter', async () => {
    const leaver = await t.createUser('leaver')
    const { id, code } = await league(4)
    await join(leaver, code, 'FC Parti')
    await t.db.query('delete from auth.users where id = $1', [leaver])
    await expect(start(users[0]!, id)).rejects.toThrow('not_enough_managers')
  })

  it('interdit les écritures directes et les appels anonymes', async () => {
    const { id, code } = await league(1, false)
    await expect(select(users[0]!, `update teams set name = 'Triche'`)).rejects.toThrow(/permission denied/)
    await expect(select(users[0]!, `update leagues set status = 'season'`)).rejects.toThrow(/permission denied/)
    await expect(create(null)).rejects.toThrow(/permission denied/)
    await expect(join(null, code, 'FC Anon')).rejects.toThrow(/permission denied/)
    await expect(choose(null, id, clubs[0]!)).rejects.toThrow(/permission denied/)
    await expect(start(null, id)).rejects.toThrow(/permission denied/)
  })
})
