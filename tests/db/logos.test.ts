import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb } from './harness.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let owner: string
let outsider: string
let leagueId: string
let brest: string
let lyon: string
let brestCurrent: string
let brestOld: string
let lyonCurrent: string

const logo = async (club: string, path: string, current: boolean) =>
  (
    await t.db.query<{ id: string }>(
      `insert into club_logos (club_id, path, label, is_current, source_url) values ($1, $2, 'x', $3, 'https://example.org') returning id`,
      [club, path, current],
    )
  ).rows[0]!.id
const choose = (user: string, sql: string, params: unknown[]) => t.as(user, (tx) => tx.query(sql, params))

beforeAll(async () => {
  t = await createTestDb()
  await t.db.exec('update clubs set playable = true')
  owner = await t.createUser('owner')
  outsider = await t.createUser('outsider')
  brest = (await t.db.query<{ id: string }>(`select id from clubs where slug = 'brest'`)).rows[0]!.id
  lyon = (await t.db.query<{ id: string }>(`select id from clubs where slug = 'lyon'`)).rows[0]!.id
  brestCurrent = await logo(brest, '/logos/brest/current.svg', true)
  brestOld = await logo(brest, '/logos/brest/1960.svg', false)
  lyonCurrent = await logo(lyon, '/logos/lyon/current.svg', true)
  leagueId = await t.as(owner, async (tx) => (await tx.query<{ id: string }>(`select create_league('Ligue', 'FC Un') as id`)).rows[0]!.id)
})

const teamLogo = async () => (await t.db.query<{ logo_id: string | null }>('select logo_id from teams where league_id = $1', [leagueId])).rows[0]!.logo_id

describe('logos de club', () => {
  it('choisir un club donne son logo actuel', async () => {
    await choose(owner, 'select choose_club($1, $2)', [leagueId, brest])
    expect(await teamLogo()).toBe(brestCurrent)
  })

  it('on peut prendre un ancien logo de son club', async () => {
    await choose(owner, 'select choose_logo($1, $2)', [leagueId, brestOld])
    expect(await teamLogo()).toBe(brestOld)
  })

  it('changer de club remet le logo actuel du nouveau club', async () => {
    await choose(owner, 'select choose_club($1, $2)', [leagueId, lyon])
    expect(await teamLogo()).toBe(lyonCurrent)
  })

  it('refuse le logo d’un autre club', async () => {
    await expect(choose(owner, 'select choose_logo($1, $2)', [leagueId, brestOld])).rejects.toThrow('logo_not_found')
  })

  it('refuse à quelqu’un hors de la ligue', async () => {
    await expect(choose(outsider, 'select choose_logo($1, $2)', [leagueId, lyonCurrent])).rejects.toThrow('not_member')
  })

  it('reste possible une fois la saison lancée, mais pas le club', async () => {
    await t.db.query(`update leagues set status = 'season' where id = $1`, [leagueId])
    await choose(owner, 'select choose_logo($1, $2)', [leagueId, lyonCurrent])
    await expect(choose(owner, 'select choose_club($1, $2)', [leagueId, brest])).rejects.toThrow('league_closed')
    await t.db.query(`update leagues set status = 'lobby' where id = $1`, [leagueId])
  })

  it('un seul logo actuel par club', async () => {
    await expect(logo(brest, '/logos/brest/autre.svg', true)).rejects.toThrow()
  })

  it('les logos sont en lecture seule pour un manager', async () => {
    await expect(choose(owner, `update club_logos set label = 'pirate'`, [])).rejects.toThrow()
  })
})
