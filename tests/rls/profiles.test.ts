// Tourne contre le projet Supabase de DÉVELOPPEMENT défini dans .env.
// Crée deux comptes jetables puis les supprime.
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
const created: string[] = []
let admin: Client
let anon: Client

async function createUser(prefix: string) {
  const email = `${prefix}-${run}@example.com`
  const password = crypto.randomUUID()
  const username = `${prefix}_${run}`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username },
  })
  if (error) throw error
  created.push(data.user.id)

  const client: Client = createClient<Database>(env('VITE_SUPABASE_URL'), env('VITE_SUPABASE_PUBLISHABLE_KEY'), options)
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return { id: data.user.id, username, client }
}

let alice: Awaited<ReturnType<typeof createUser>>
let bob: Awaited<ReturnType<typeof createUser>>

beforeAll(async () => {
  admin = createClient<Database>(env('VITE_SUPABASE_URL'), env('SUPABASE_SECRET_KEY'), options)
  anon = createClient<Database>(env('VITE_SUPABASE_URL'), env('VITE_SUPABASE_PUBLISHABLE_KEY'), options)
  alice = await createUser('alice')
  bob = await createUser('bob')
})

afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id)
})

describe('RLS profiles', () => {
  it('crée le profil à l’inscription et ne montre que le sien', async () => {
    const { data, error } = await alice.client.from('profiles').select('id, username')
    expect(error).toBeNull()
    expect(data).toEqual([{ id: alice.id, username: alice.username }])
  })

  it('ne permet pas de modifier le profil d’un autre', async () => {
    await alice.client.from('profiles').update({ username: `pirate_${run}` }).eq('id', bob.id)
    const { data } = await admin.from('profiles').select('username').eq('id', bob.id).single()
    expect(data?.username).toBe(bob.username)
  })

  it('refuse tout accès anonyme à la table', async () => {
    const { data, error } = await anon.from('profiles').select('id')
    expect(data).toBeNull()
    expect(error).not.toBeNull()
  })

  it('signale un pseudo pris, sans tenir compte de la casse', async () => {
    const { data } = await anon.rpc('username_available', { candidate: alice.username.toUpperCase() })
    expect(data).toBe(false)
  })
})
