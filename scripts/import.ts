// Importe le CSV d'un club : npm run import -- <club> <fichier.csv> [--dry-run]
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import type { Database, Json } from '../src/types/database.ts'
import { isEligibleStint } from '../supabase/functions/_shared/game/eligibility.ts'
import { findGaps, starRange, type Candidate } from '../supabase/functions/_shared/game/draw/gaps.ts'
import { parseClubCsv } from '../supabase/functions/_shared/game/import/club.ts'
import { POSITIONS } from '../supabase/functions/_shared/game/positions.ts'
import { effectiveStars, type Stars } from '../supabase/functions/_shared/game/rating/rating.ts'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const [slug, file, ...extra] = args.filter((arg) => arg !== '--dry-run')
if (!slug || !file || extra.length || slug.startsWith('-') || file.startsWith('-')) {
  fail('Usage : npm run import -- <club> <fichier.csv> [--dry-run]')
}

const currentYear = new Date().getFullYear()
const { players, errors, unchecked } = parseClubCsv(readFileSync(file, 'utf8'), currentYear)
if (errors.length) {
  for (const { line, message } of errors) console.error(`ligne ${line} : ${message}`)
  fail(`\n${errors.length} erreur(s) : rien n'a été importé.`)
}

if (unchecked) console.log(`${unchecked} joueur(s) avec des valeurs estimées à vérifier (colonne to_check).`)

if (dryRun) {
  console.log(`Essai à blanc : ${players.length} joueurs lus, rien n'est écrit.`)
  report(players.map((p) => ({ ...p, stars: effectiveStars(p.computed_stars, p.stars_override) })))
} else {
  try {
    loadEnvFile('.env')
  } catch {
    fail('Fichier .env introuvable.')
  }
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) fail('VITE_SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires dans .env.')
  const db = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  const { data, error } = await db.rpc('import_club', { club_slug: slug, players: players as unknown as Json })
  if (error) fail(error.message === 'club_not_found' ? `Club inconnu : ${slug}` : `Import annulé : ${error.message}`)
  const result = data as { created: number; updated: number; stints: number; absent: string[] }
  console.log(`${slug} : ${result.created} fiches créées, ${result.updated} mises à jour, ${result.stints} passages.`)
  if (result.absent.length) {
    console.log(`En base mais absents du fichier (non supprimés) :\n  - ${result.absent.join('\n  - ')}`)
  }
  const gaps = report(await clubPlayers(db, slug))
  const { error: flagError } = await db.rpc('set_club_playable', { club_slug: slug, value: gaps.length === 0 })
  if (flagError) fail(`Import fait, mais le club n'a pas pu être marqué : ${flagError.message}`)
  console.log(gaps.length ? 'Club non jouable tant que des manques subsistent.' : 'Club marqué jouable.')
}

type Rated = Candidate & { stints: { end_year: number | null }[] }

/** Tous les joueurs du club en base, notes forcées comprises. */
async function clubPlayers(db: ReturnType<typeof createClient<Database>>, club: string) {
  const all: Rated[] = []
  const page = 1000 // Limite de lignes par requête côté Supabase.
  for (let from = 0; ; from += page) {
    const { data, error } = await db
      .from('players')
      .select('position, ratings:club_ratings!inner(stars, clubs!inner(slug)), stints:club_stints!inner(end_year, clubs!inner(slug))')
      .eq('ratings.clubs.slug', club)
      .eq('stints.clubs.slug', club)
      .order('id')
      .range(from, from + page - 1)
    if (error) fail(`Import fait, mais rapport impossible : ${error.message}`)
    all.push(...data.map((p) => ({ position: p.position, stars: p.ratings[0]!.stars as Stars, stints: p.stints })))
    if (data.length < page) return all
  }
}

function report(rated: Rated[]): string[] {
  const eligible = rated.filter((p) =>
    p.stints.some((s) => isEligibleStint({ endYear: s.end_year }, currentYear)),
  )
  console.log(`\nJoueurs éligibles : ${eligible.length} sur ${rated.length}`)
  console.log('Poste  1★  2★  3★  4★  5★  total')
  for (const position of POSITIONS) {
    const at = eligible.filter((p) => p.position === position)
    const cells = [1, 2, 3, 4, 5].map((n) => String(at.filter((p) => p.stars === n).length).padStart(3))
    console.log(`${position.padEnd(5)} ${cells.join(' ')}  ${String(at.length).padStart(5)}`)
  }
  const range = starRange(eligible)
  if (range) console.log(`Total d'étoiles d'un groupe : de ${range.min} à ${range.max}.`)
  const gaps = findGaps(eligible)
  console.log(gaps.length ? `\nManques :\n  - ${gaps.join('\n  - ')}` : '\nAucun manque : le club peut être proposé.')
  return gaps
}
