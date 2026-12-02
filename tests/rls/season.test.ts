// Tourne contre le projet Supabase de DÉVELOPPEMENT défini dans .env : saison complète sur le vrai Postgres.
// Crée cinq comptes et une ligue jetables avec Brest, joue toute la saison, vérifie, puis supprime tout.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tick } from '../../supabase/functions/_shared/jobs/tick.ts'
import type { Database } from '../../src/types/database.ts'

type Client = SupabaseClient<Database>

function env(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Variable manquante dans .env : ${name}`)
  return value
}

const options = { auth: { persistSession: false, autoRefreshToken: false } }
const run = Date.now().toString(36)
const userIds: string[] = []
let admin: Client
let clients: Client[] = []
let leagueId = ''

async function createUser(index: number) {
  const email = `saison${index}-${run}@example.com`
  const password = crypto.randomUUID()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: `s${index}_${run}` },
  })
  if (error) throw error
  userIds.push(data.user.id)
  const client: Client = createClient<Database>(env('VITE_SUPABASE_URL'), env('VITE_SUPABASE_PUBLISHABLE_KEY'), options)
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return client
}

beforeAll(async () => {
  admin = createClient<Database>(env('VITE_SUPABASE_URL'), env('SUPABASE_SECRET_KEY'), options)
  for (let i = 0; i < 5; i++) clients.push(await createUser(i))
})

afterAll(async () => {
  if (leagueId) await admin.from('leagues').delete().eq('id', leagueId)
  for (const id of userIds) await admin.auth.admin.deleteUser(id)
})

describe('saison complète sur le projet', () => {
  it('lance une ligue de cinq managers (Brest) et un bot', async () => {
    const created = await clients[0]!.rpc('create_league', { league_name: `Saison ${run}`, team_name: 'Équipe 0' })
    expect(created.error).toBeNull()
    leagueId = created.data!
    const { data: league } = await clients[0]!.from('leagues').select('invite_code').eq('id', leagueId).single()
    for (let i = 1; i < 5; i++) {
      expect((await clients[i]!.rpc('join_league', { code: league!.invite_code, team_name: `Équipe ${i}` })).error).toBeNull()
    }
    const { data: club } = await clients[0]!.from('clubs').select('id, playable').eq('slug', 'brest').single()
    expect(club!.playable).toBe(true)
    for (const c of clients) expect((await c.rpc('choose_club', { target_league: leagueId, target_club: club!.id })).error).toBeNull()
    expect((await clients[0]!.rpc('start_season', { target_league: leagueId })).error).toBeNull()
  })

  it('tire le premier groupe et le montre à son seul manager', async () => {
    const report = await tick(admin as never, new Date(Date.now() + 5_000), leagueId)
    expect(report.errors).toEqual([])

    const squad = await clients[1]!.rpc('my_squad', { target_league: leagueId })
    expect(squad.error).toBeNull()
    const cards = (squad.data as unknown as { cards: { stars: number }[]; week: { star_total: number } }).cards
    expect(cards).toHaveLength(16)
    expect(cards.reduce((s, c) => s + c.stars, 0)).toBe((squad.data as any).week.star_total)

    expect((await clients[1]!.from('squad_cards').select('id')).data).toHaveLength(16)
  })

  it('mode test : « Avancer » joue le match de la semaine par l’Edge Function (créateur seulement)', async () => {
    // Un simple membre ne peut ni activer le mode test ni avancer.
    expect((await clients[1]!.rpc('set_test_mode', { target_league: leagueId, enabled: true })).error).not.toBeNull()
    expect((await clients[0]!.rpc('set_test_mode', { target_league: leagueId, enabled: true })).error).toBeNull()
    const refused = await clients[1]!.functions.invoke('advance', { body: { league: leagueId } })
    expect(refused.error).not.toBeNull()

    const advanced = await clients[0]!.functions.invoke('advance', { body: { league: leagueId } })
    expect(advanced.error).toBeNull()
    expect((advanced.data as { matches: number; errors: string[] }).errors).toEqual([])
    expect((advanced.data as { matches: number }).matches).toBe(1)

    const table = await clients[0]!.rpc('get_standings', { target_league: leagueId })
    expect(table.data!.every((row) => row.played === 1)).toBe(true)
  })

  it('protège les fonctions réservées au serveur et la bonne réponse du quiz', async () => {
    const week = (await admin.from('weeks').select('id').eq('league_id', leagueId).eq('number', 2).single()).data!
    expect((await clients[0]!.rpc('apply_draw', { target_week: week.id, payload: {} })).error).not.toBeNull()
    expect((await clients[0]!.rpc('draw_inputs', { target_week: week.id })).error).not.toBeNull()
    expect((await clients[0]!.rpc('verify_cron_secret', { candidate: 'x' })).error).not.toBeNull()
    expect((await clients[0]!.from('quiz_questions').select('correct_index')).error).not.toBeNull()

    const quiz = await clients[0]!.rpc('quiz_start', { target_league: leagueId })
    expect(quiz.error).toBeNull()
    const state = quiz.data as unknown as { status: string; question: string; choices: string[] }
    expect(state.status).toBe('running')
    expect(state.choices).toHaveLength(4)
    expect(JSON.stringify(state)).not.toMatch(/correct_index|correct_answer/)
  })

  it('joue toute la saison : 30 matchs, ligue terminée, classement cohérent', async () => {
    const report = await tick(admin as never, new Date('2100-01-01T00:00:00Z'), leagueId)
    expect(report.errors).toEqual([])

    const { data: league } = await admin.from('leagues').select('status').eq('id', leagueId).single()
    expect(league!.status).toBe('finished')
    const { count } = await admin.from('matches').select('id', { count: 'exact', head: true }).eq('league_id', leagueId).not('played_at', 'is', null)
    expect(count).toBe(30)

    const table = await clients[2]!.rpc('get_standings', { target_league: leagueId })
    expect(table.error).toBeNull()
    expect(table.data).toHaveLength(6)
    for (const row of table.data!) expect(row.played).toBe(10)
    expect(table.data!.reduce((s, r) => s + r.goals_for, 0)).toBe(table.data!.reduce((s, r) => s + r.goals_against, 0))
  })

  it('montre le détail d’un match à toute la ligue une fois joué', async () => {
    const { data } = await clients[3]!.from('matches').select('commentary, events').eq('league_id', leagueId).limit(1).single()
    expect((data!.commentary as { headline: string }).headline).toBeTruthy()
  })
})
