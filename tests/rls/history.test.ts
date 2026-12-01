// Tourne contre le projet Supabase défini dans .env. Lecture seule : aucune donnée créée.
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { Database } from '../../src/types/database.ts'

function env(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Variable manquante dans .env : ${name}`)
  return value
}

describe('RLS modèle historique', () => {
  it('refuse tout accès anonyme', async () => {
    const anon = createClient<Database>(env('VITE_SUPABASE_URL'), env('VITE_SUPABASE_PUBLISHABLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    for (const table of ['players', 'club_ratings', 'club_stints', 'coaches', 'coach_stints'] as const) {
      const { data, error } = await anon.from(table).select('*')
      expect(data).toBeNull()
      // 42501 : droit refusé (et non table absente).
      expect(error?.code).toBe('42501')
    }
  })
})
