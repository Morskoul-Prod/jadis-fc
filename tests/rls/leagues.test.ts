// Tourne contre le projet Supabase de DÉVELOPPEMENT défini dans .env.
// Crée deux comptes et une ligue jetables puis les supprime.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Database } from '../../src/types/database.ts'

type Client = SupabaseClient<Database>

function env(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Variable manquante dans .env : ${name}`)
  return value
}

const options = { auth: { persistSession: false, autoRefreshToken: false } }
const run = Date.now().toString(36)
const users: string[] = []
let admin: Client
let alice: Client
let bob: Client
let leagueId: string | undefined

async function createUser(prefix: string) {
  const email = `${prefix}-ligue-${run}@example.com`
  const password = crypto.randomUUID()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: `${prefix}l_${run}` },
  })
  if (error) throw error
  users.push(data.user.id)

  const client: Client = createClient<Database>(env('VITE_SUPABASE_URL'), env('VITE_SUPABASE_PUBLISHABLE_KEY'), options)
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return client
}

beforeAll(async () => {
  admin = createClient<Database>(env('VITE_SUPABASE_URL'), env('SUPABASE_SECRET_KEY'), options)
  alice = await createUser('alice')
  bob = await createUser('bob')
})

afterAll(async () => {
  if (leagueId) await admin.from('leagues').delete().eq('id', leagueId)
  for (const id of users) await admin.auth.admin.deleteUser(id)
})

describe('RLS ligues', () => {
  it('cache la ligue aux non-membres et n’attribue un club qu’une fois', async () => {
    const created = await alice.rpc('create_league', { league_name: `Test ${run}`, team_name: 'FC Alice' })
    expect(created.error).toBeNull()
    leagueId = created.data!

    expect((await bob.from('leagues').select('id').eq('id', leagueId)).data).toEqual([])

    const { data: league } = await alice.from('leagues').select('invite_code').eq('id', leagueId).single()
    const joined = await bob.rpc('join_league', { code: league!.invite_code, team_name: 'FC Bob' })
    expect(joined.error).toBeNull()

    const { data: club } = await alice.from('clubs').select('id').eq('slug', 'brest').single()
    const first = await alice.rpc('choose_club', { target_league: leagueId, target_club: club!.id })
    expect(first.error).toBeNull()
    const second = await bob.rpc('choose_club', { target_league: leagueId, target_club: club!.id })
    expect(second.error?.message).toBe('club_taken')
  })

  it('charge la ligue avec les pseudos des membres', async () => {
    const { data, error } = await bob
      .from('leagues')
      .select('teams(name, profiles!teams_manager_id_fkey(username))')
      .eq('id', leagueId!)
      .single()
    expect(error).toBeNull()
    expect(data?.teams.map((team) => team.profiles?.username).sort()).toEqual([`alicel_${run}`, `bobl_${run}`])
  })
})
