// Lance à la main le traitement périodique sur le projet de .env : npm run tick [-- --now=2026-12-12T21:05:00+01:00]
// Sert aux tests entre amis (avancer le jeu sans attendre le cron) et au développement.
import { createClient } from '@supabase/supabase-js'
import { loadEnvFile } from 'node:process'
import { tick } from '../supabase/functions/_shared/jobs/tick.ts'

try {
  loadEnvFile('.env')
} catch {
  console.error('Fichier .env introuvable.')
  process.exit(1)
}
const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) {
  console.error('VITE_SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires dans .env.')
  process.exit(1)
}

const nowArg = process.argv.find((a) => a.startsWith('--now='))?.slice(6)
const now = nowArg ? new Date(nowArg) : new Date()
if (Number.isNaN(now.getTime())) {
  console.error('--now : date invalide.')
  process.exit(1)
}

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const report = await tick(client as never, now)
console.log(`Tirages faits : ${report.draws}`)
for (const w of report.warnings) console.log(`Attention : ${w}`)
for (const e of report.errors) console.error(`Erreur : ${e}`)
process.exit(report.errors.length ? 1 : 0)
