import { beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import { createTestDb } from './harness.ts'
import { DEEP_SHAPE, seedClub, serviceRpc } from './seed.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let service: ReturnType<typeof serviceRpc>
let users: string[]
let leagueId: string
let teams: string[]

const rows = async <T>(sql: string, params: unknown[] = []) => (await t.db.query<T & Record<string, unknown>>(sql, params)).rows
const call = (user: string, sql: string, params: unknown[] = []) =>
  t.as(user, async (tx) => (await tx.query<{ r: any }>(sql, params)).rows[0]!.r)
const today = (user: string) => call(user, 'select quiz_today($1) as r', [leagueId])
const start = (user: string) => call(user, 'select quiz_start($1) as r', [leagueId])
const answer = (user: string, choice: number) => call(user, 'select quiz_answer($1, $2::smallint) as r', [leagueId, choice])
const correctIndex = async (user: string) =>
  (await rows<{ i: number }>(
    `select q.correct_index i from quiz_daily d join quiz_questions q on q.id = d.question_id
     join teams t on t.id = d.team_id where t.manager_id = $1 order by d.day desc limit 1`, [user]))[0]!.i

beforeAll(async () => {
  t = await createTestDb()
  service = serviceRpc(t.db)
  const brest = await seedClub(t.db, 'brest', DEEP_SHAPE)
  await seedClub(t.db, 'lens', DEEP_SHAPE)
  const questions = Array.from({ length: 30 }, (_, i) => ({
    key: `q${i}`, question: `Question ${i} ?`, choices: ['A', 'B', 'C', 'D'], correct_index: i % 4, source: 'generated',
  }))
  const imported = await service.rpc('import_quiz', { club_slug: 'brest', questions })
  expect(imported.error).toBeNull()
  users = []
  for (let i = 0; i < 5; i++) users.push(await t.createUser(`manager_${i}`))
  leagueId = await t.as(users[0]!, async (tx) => (await tx.query<{ id: string }>(`select create_league('Quiz', 'Équipe 0') as id`)).rows[0]!.id)
  const code = (await rows<{ invite_code: string }>('select invite_code from leagues where id = $1', [leagueId]))[0]!.invite_code
  for (let i = 1; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select join_league($1, $2)', [code, `Équipe ${i}`]))
  for (let i = 0; i < 5; i++) await t.as(users[i]!, (tx) => tx.query('select choose_club($1, $2)', [leagueId, brest]))
  await t.as(users[0]!, (tx) => tx.query('select start_season($1)', [leagueId]))
  teams = []
  for (const user of users) teams.push((await rows<{ id: string }>('select id from teams where manager_id = $1', [user]))[0]!.id)
  await tick(service as never, new Date(Date.now() + 1000), leagueId)
})

describe('confidentialité', () => {
  it('la table des questions et la bonne réponse sont fermées au client', async () => {
    await expect(t.as(users[0]!, (tx) => tx.query('select * from quiz_questions'))).rejects.toThrow()
    await expect(t.as(users[0]!, (tx) => tx.query('select question_id, choice from quiz_daily'))).rejects.toThrow()
  })

  it('la question n’est pas envoyée avant le départ, et jamais la bonne réponse', async () => {
    const ready = await today(users[0]!)
    expect(ready.status).toBe('ready')
    expect(ready.question).toBeNull()
    const running = await start(users[0]!)
    expect(running.status).toBe('running')
    expect(running.question).toMatch(/Question/)
    expect(running.choices).toEqual(['A', 'B', 'C', 'D'])
    expect(running.remaining_ms).toBeGreaterThan(15_000)
    expect(JSON.stringify(running)).not.toMatch(/correct_index|correct_answer/)
  })
})

describe('réponses', () => {
  it('une bonne réponse donne +0,5 % au prochain match', async () => {
    const good = await correctIndex(users[0]!)
    const result = await answer(users[0]!, good)
    expect(result.status).toBe('answered')
    expect(result.result).toMatchObject({ correct: true, delta: 0.005 })
    expect(result.week_bonus).toBeCloseTo(0.005, 4)
    const [d] = await rows<{ week_id: string }>('select week_id from quiz_daily d join teams t on t.id = d.team_id where t.manager_id = $1', [users[0]])
    const [week] = await rows<{ id: string }>('select id from weeks where league_id = $1 and number = 1', [leagueId])
    expect(d!.week_id).toBe(week!.id)
  })

  it('un seul essai par jour', async () => {
    await expect(answer(users[0]!, 0)).rejects.toThrow(/already_answered/)
    expect((await today(users[0]!)).status).toBe('answered')
  })

  it('une mauvaise réponse donne −0,25 %', async () => {
    await start(users[1]!)
    const bad = ((await correctIndex(users[1]!)) + 1) % 4
    const result = await answer(users[1]!, bad)
    expect(result.result).toMatchObject({ correct: false, delta: -0.0025 })
    expect(result.result.correct_answer).toMatch(/^[ABCD]$/)
  })

  it('hors délai : aucun effet', async () => {
    await start(users[2]!)
    await t.db.query(`update quiz_daily set shown_at = now() - interval '40 seconds' where team_id = $1`, [teams[2]])
    const result = await answer(users[2]!, 0)
    expect(result.status).toBe('expired')
    const [d] = await rows<{ delta: string; correct: boolean | null; week_id: string | null }>('select delta, correct, week_id from quiz_daily where team_id = $1', [teams[2]])
    expect(Number(d!.delta)).toBe(0)
    expect(d!.correct).toBeNull()
  })

  it('sans réponse : rien', async () => {
    await start(users[3]!)
    await t.db.query(`update quiz_daily set shown_at = now() - interval '40 seconds' where team_id = $1`, [teams[3]])
    expect((await today(users[3]!)).status).toBe('expired')
    expect(Number((await rows<{ delta: string }>('select delta from quiz_daily where team_id = $1', [teams[3]]))[0]!.delta)).toBe(0)
  })

  it('répondre sans avoir démarré est refusé', async () => {
    await today(users[4]!)
    await expect(answer(users[4]!, 0)).rejects.toThrow(/quiz_not_started/)
    await expect(answer(users[4]!, 9)).rejects.toThrow(/bad_choice/)
  })

  it('une question n’est pas reposée avant d’avoir épuisé les autres', async () => {
    await t.db.query('delete from quiz_daily where team_id = $1', [teams[4]])
    // 29 questions déjà posées les jours précédents : il ne reste que « q7 ».
    await t.db.query(
      `insert into quiz_daily (team_id, day, question_id)
       select $1, current_date - (row_number() over ())::int, q.id from quiz_questions q where q.key <> 'q7'`,
      [teams[4]],
    )
    await today(users[4]!)
    const [d] = await rows<{ key: string }>(
      `select q.key from quiz_daily d join quiz_questions q on q.id = d.question_id where d.team_id = $1 and d.day = (now() at time zone 'Europe/Paris')::date`,
      [teams[4]],
    )
    expect(d!.key).toBe('q7')
  })
})

describe('effet sur le match et objectif', () => {
  it('le bonus entre dans les entrées du match', async () => {
    const [week] = await rows<{ id: string }>('select id from weeks where league_id = $1 and number = 1', [leagueId])
    const inputs = (await service.rpc('match_inputs', { target_week: week!.id })).data as any
    const bonus = (id: string) => Number(inputs.teams.find((x: any) => x.id === id).quiz_bonus)
    expect(bonus(teams[0]!)).toBeCloseTo(0.005, 4)
    expect(bonus(teams[1]!)).toBeCloseTo(-0.0025, 4)
    expect(bonus(teams[2]!)).toBe(0)
  })

  it('une bonne réponse avance l’objectif « bonnes réponses » et le rend privé', async () => {
    const mine = await t.as(users[0]!, async (tx) => (await tx.query<any>(`select key, progress from objective_progress where key = 'quiz_correct'`)).rows)
    expect(mine).toEqual([{ key: 'quiz_correct', progress: 1 }])
    expect(await t.as(users[1]!, async (tx) => (await tx.query<any>(`select * from objective_progress where key = 'quiz_correct'`)).rows)).toHaveLength(0)
  })

  it('la réponse après 21 h le samedi compte pour le match suivant', async () => {
    const [w1, w2] = await rows<{ id: string; match_at: Date }>('select id, match_at from weeks where league_id = $1 and number in (1, 2) order by number', [leagueId])
    // Le match 1 est passé de peu : la semaine visée est la 2.
    await t.db.query(`update weeks set match_at = now() - interval '1 minute' where id = $1`, [w1!.id])
    await t.db.query(`update weeks set match_at = now() + interval '7 days' where id = $1`, [w2!.id])
    const [{ id: next }] = await rows<{ id: string }>('select next_match_week($1) as id', [leagueId])
    expect(next).toBe(w2!.id)
  })
})

describe('sans question', () => {
  it('un club sans question ne bloque pas', async () => {
    await t.db.query('delete from quiz_daily')
    await t.db.query('delete from quiz_questions')
    expect((await today(users[0]!)).status).toBe('none')
  })
})
