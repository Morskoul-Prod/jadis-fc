// Planifie (ou replanifie) l'appel périodique de l'Edge Function tick sur le projet de .env : npm run cron
// Le secret partagé est créé dans la base ; rien de sensible ne passe par ce script.
import { createClient } from '@supabase/supabase-js'
import { loadEnvFile } from 'node:process'

try {
  loadEnvFile('.env')
} catch {
  console.error('Fichier .env introuvable.')
  process.exit(1)
}
const url = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '')
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) {
  console.error('VITE_SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires dans .env.')
  process.exit(1)
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const { data, error } = await db.rpc('schedule_tick', { project_url: url })
if (error) {
  console.error(`Planification impossible : ${error.message}`)
  console.error('Si pg_cron ou pg_net est refusé : Supabase > Database > Extensions, activer les deux, puis relancer.')
  process.exit(1)
}
console.log(data)
