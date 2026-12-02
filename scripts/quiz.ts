// Génère les questions du quiz d'un club depuis la base : npm run quiz -- <club> [--dry-run]
// Ajoute aussi, si le fichier existe, les questions écrites à la main : data/quiz-<club>.json
// (liste de { "question": "…?", "choices": ["a", "b", "c", "d"], "correct_index": 0 }).
import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { generateQuestions, type QuizPlayer, type QuizQuestion } from '../supabase/functions/_shared/game/quiz/generate.ts'
import { hashSeed } from '../supabase/functions/_shared/game/random.ts'
import type { Json } from '../src/types/database.ts'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const [slug] = args.filter((a) => !a.startsWith('--'))
if (!slug) fail('Usage : npm run quiz -- <club> [--dry-run]')

try {
  loadEnvFile('.env')
} catch {
  fail('Fichier .env introuvable.')
}
const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) fail('VITE_SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires dans .env.')
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const club = await db.from('clubs').select('id, name').eq('slug', slug).maybeSingle()
if (club.error || !club.data) fail(`Club inconnu : ${slug}`)

const players: QuizPlayer[] = []
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from('players')
    .select('id, name, position, birth_date, stints:club_stints!inner(start_year, clubs!inner(slug))')
    .eq('stints.clubs.slug', slug)
    .order('id')
    .range(from, from + 999)
  if (error) fail(`Lecture impossible : ${error.message}`)
  players.push(
    ...data.map((p) => ({
      id: p.id,
      name: p.name,
      position: p.position,
      birthYear: Number(p.birth_date.slice(0, 4)),
      startYear: Math.min(...p.stints.map((s) => s.start_year)),
    })),
  )
  if (data.length < 1000) break
}

const questions: QuizQuestion[] = generateQuestions(club.data.name, players, hashSeed(slug))

const manualFile = `data/quiz-${slug}.json`
let manual = 0
if (existsSync(manualFile)) {
  const items = JSON.parse(readFileSync(manualFile, 'utf8')) as { question: string; choices: string[]; correct_index: number }[]
  for (const item of items) {
    if (item.choices?.length !== 4 || !(item.correct_index >= 0 && item.correct_index < 4) || !item.question) {
      fail(`Question manuelle invalide : ${JSON.stringify(item)}`)
    }
    questions.push({ key: `manual:${hashSeed(item.question)}`, question: item.question, choices: item.choices, correct_index: item.correct_index, source: 'generated' })
    manual++
  }
}

console.log(`${club.data.name} : ${players.length} joueurs, ${questions.length - manual} questions générées, ${manual} manuelles.`)
if (questions.length < 154) console.log('Attention : moins de 154 questions (saison de 22 semaines).')
if (dryRun) {
  for (const q of questions.slice(0, 3)) console.log(`  ${q.question}  →  ${q.choices[q.correct_index]}`)
  process.exit(0)
}

const { data, error } = await db.rpc('import_quiz', { club_slug: slug, questions: questions as unknown as Json })
if (error) fail(`Import impossible : ${error.message}`)
console.log(`${data} questions enregistrées.`)
