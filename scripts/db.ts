// Lance la CLI Supabase sur le projet désigné par .env, et lui seul : sans cela,
// `--remote` propose les projets du compte connecté, y compris ceux d'autres applications.
import { spawnSync } from 'node:child_process'
import { renameSync, writeFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'

const TYPES = 'src/types/database.ts'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

try {
  loadEnvFile('.env')
} catch {
  fail('Fichier .env introuvable : copie .env.example vers .env.')
}

const ref = process.env.VITE_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1]
if (!ref) fail('VITE_SUPABASE_URL absente ou inattendue dans .env.')

const [command, ...extra] = process.argv.slice(2)
if (command !== 'push' && command !== 'types' && command !== 'functions') fail('Usage : node scripts/db.ts push|types|functions')

console.log(`Projet visé (.env) : ${ref}`)

if (command === 'functions') {
  // Déploiement des Edge Functions, sans Docker (--use-api). `tick` s'ouvre au cron par secret partagé, `advance` exige une connexion.
  for (const [name, flags] of [['tick', ['--no-verify-jwt']], ['advance', []]] as const) {
    const run = spawnSync('supabase', ['functions', 'deploy', name, `--remote=${ref}`, '--use-api', '--yes', ...flags, ...extra], { stdio: 'inherit' })
    if (run.error) fail(run.error.message)
    if (run.status !== 0) process.exit(run.status ?? 1)
  }
  process.exit(0)
}

const args = command === 'push' ? ['db', 'push'] : ['gen', 'types', 'typescript']
const result = spawnSync('supabase', [...args, `--remote=${ref}`, ...extra], {
  // Pour les types, la sortie est capturée afin de ne pas écraser le fichier en cas d'échec.
  stdio: ['inherit', command === 'types' ? 'pipe' : 'inherit', 'inherit'],
  encoding: 'utf8',
})
if (result.error) fail(result.error.message)
if (result.status !== 0) process.exit(result.status ?? 1)

if (command === 'types') {
  if (!result.stdout.includes('export type Database')) fail('Sortie inattendue : types non remplacés.')
  writeFileSync(`${TYPES}.tmp`, result.stdout)
  renameSync(`${TYPES}.tmp`, TYPES)
  console.log(`${TYPES} mis à jour.`)
}
