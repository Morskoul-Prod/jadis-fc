// Prépare le CSV d'un club depuis Wikidata (CC0) et Wikimedia Commons (photos).
// Usage : npm run wikidata -- <club> [--force]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS } from '../supabase/functions/_shared/game/import/club.ts'
import { convert, toCsv, type Photo, type RawPlayer, type Row, type Target, type Team } from './wikidata/transform.ts'

const CLUBS: Record<string, Target> = {
  // Saisons dans l'élite saisies à la main : à vérifier pour tout nouveau club.
  brest: { team: 'Q218372', topFlight: [[1979, 1980], [1981, 1988], [1989, 1991], [2010, 2013], [2019, null]] },
}
// Identifiant générique : aucune donnée personnelle envoyée aux services.
const HEADERS = { 'User-Agent': 'football-data-import/0.1', Accept: 'application/json' }

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const force = args.includes('--force')
const slug = args.find((arg) => arg !== '--force') ?? ''
const target = CLUBS[slug] ?? fail(`Usage : npm run wikidata -- <club> [--force]\nClubs configurés : ${Object.keys(CLUBS).join(', ')}`)
const output = `data/${slug}.csv`
if (existsSync(output) && !force) {
  fail(`${output} existe déjà (peut-être corrigé à la main). Renomme-le, ou ajoute --force pour l'écraser.`)
}

/** Réessaie en cas de surcharge passagère du service. */
async function post(url: string, body: Record<string, string>) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { method: 'POST', headers: HEADERS, body: new URLSearchParams(body), signal: AbortSignal.timeout(90_000) })
    if (response.ok) return response.json()
    if (attempt >= 4 || ![429, 500, 502, 503, 504].includes(response.status)) {
      fail(`${new URL(url).host} : HTTP ${response.status}. Réessaie plus tard.`)
    }
    const seconds = Math.min(Number(response.headers.get('retry-after')) || attempt * 5, 60)
    console.log(`  service occupé (HTTP ${response.status}), nouvel essai dans ${seconds} s`)
    await sleep(seconds * 1000)
  }
}

async function sparql(query: string): Promise<Record<string, string>[]> {
  const data = await post('https://query.wikidata.org/sparql', { query })
  return data.results.bindings.map((binding: Record<string, { value: string }>) =>
    Object.fromEntries(Object.entries(binding).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '')])),
  )
}

const OF_CLUB = `?p wdt:P106 wd:Q937857 ; wdt:P54 wd:${target.team} .`
const number = (value: string | undefined) => (value === undefined ? null : Math.max(0, Math.round(Number(value))))
const year = (value: string | undefined) => (value && /^\d{4}-/.test(value) ? Number(value.slice(0, 4)) : null)

console.log('Joueurs…')
const identities = await sparql(`SELECT ?p ?name ?birth ?precision ?positionLabel ?image WHERE {
  ${OF_CLUB}
  OPTIONAL { ?p rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
  OPTIONAL { ?p rdfs:label ?other FILTER(LANG(?other) IN ("mul", "en")) }
  BIND(COALESCE(?fr, ?other) AS ?name)
  OPTIONAL { ?p p:P569 ?b . ?b a wikibase:BestRank ; psv:P569 [ wikibase:timeValue ?birth ; wikibase:timePrecision ?precision ] }
  OPTIONAL { ?p wdt:P413 ?position . ?position rdfs:label ?positionLabel FILTER(LANG(?positionLabel) = "fr") }
  OPTIONAL { ?p wdt:P18 ?image }
}`)

console.log('Parcours…')
const spells = await sparql(`SELECT ?p ?s ?t ?start ?end ?matches ?goals WHERE {
  ${OF_CLUB}
  ?p p:P54 ?s . ?s ps:P54 ?t ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
  OPTIONAL { ?s pq:P580 ?start } OPTIONAL { ?s pq:P582 ?end }
  OPTIONAL { ?s pq:P1350 ?matches } OPTIONAL { ?s pq:P1351 ?goals }
}`)

console.log('Clubs et sélections…')
const teamIds = [...new Set(spells.map((row) => row.t!))]
const teamRows: Record<string, string>[] = []
for (let i = 0; i < teamIds.length; i += 150) {
  const values = teamIds.slice(i, i + 150).map((id) => `wd:${id}`).join(' ')
  teamRows.push(...(await sparql(`SELECT ?t ?name ?sitelinks ?class ?league WHERE {
  VALUES ?t { ${values} }
  ?t wikibase:sitelinks ?sitelinks .
  OPTIONAL { ?t rdfs:label ?name FILTER(LANG(?name) = "fr") }
  OPTIONAL { ?t wdt:P31 ?class } OPTIONAL { ?t wdt:P118 ?league }
}`)))
}

const add = <T>(list: T[], value: T | undefined) => {
  if (value !== undefined && !list.includes(value)) list.push(value)
}

const teams = new Map<string, Team>()
for (const row of teamRows) {
  const team = teams.get(row.t!) ?? { name: row.name ?? row.t!, classes: [], leagues: [], sitelinks: Number(row.sitelinks) }
  add(team.classes, row.class)
  add(team.leagues, row.league)
  teams.set(row.t!, team)
}

const players = new Map<string, RawPlayer>()
const images = new Map<string, string>()
for (const row of identities) {
  const player = players.get(row.p!) ?? { id: row.p!, name: row.name ?? '', birthDate: null, positions: [], spells: [], photo: null }
  // Précision 11 : au jour près.
  if (row.birth && row.precision === '11') player.birthDate ??= row.birth.slice(0, 10)
  add(player.positions, row.positionLabel)
  if (row.image && !images.has(row.p!)) {
    images.set(row.p!, `File:${decodeURIComponent(row.image.split('/Special:FilePath/')[1] ?? '').replaceAll('_', ' ')}`)
  }
  players.set(row.p!, player)
}
const seen = new Set<string>()
for (const row of spells) {
  // Un passage à plusieurs valeurs (dates multiples) produirait plusieurs lignes.
  if (seen.has(row.s!)) continue
  seen.add(row.s!)
  players.get(row.p!)?.spells.push({
    team: row.t!, start: year(row.start), end: year(row.end), matches: number(row.matches), goals: number(row.goals),
  })
}

console.log(`Crédits de ${images.size} photos…`)
const plain = (html: string) =>
  html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim()
const photos = new Map<string, Photo>()
const titles = [...new Set(images.values())]
for (let i = 0; i < titles.length; i += 50) {
  const data = await post('https://commons.wikimedia.org/w/api.php', {
    action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'url|extmetadata',
    iiurlwidth: '600', iiextmetadatafilter: 'Artist|LicenseShortName', titles: titles.slice(i, i + 50).join('|'),
  })
  const renamed = new Map<string, string>((data.query.normalized ?? []).map((n: { to: string; from: string }) => [n.to, n.from]))
  for (const page of data.query.pages) {
    const info = page.imageinfo?.[0]
    const author = plain(info?.extmetadata?.Artist?.value ?? '')
    const license = plain(info?.extmetadata?.LicenseShortName?.value ?? '')
    // Sans auteur ni licence, la photo n'est pas reprise.
    if (info && author && license) {
      photos.set(renamed.get(page.title) ?? page.title, { url: info.thumburl ?? info.url, author, license })
    }
  }
}
for (const [id, title] of images) players.get(id)!.photo = photos.get(title) ?? null

const currentYear = new Date().getFullYear()
const complete: { rows: Row[]; documented: number }[] = []
const missing: Record<string, string>[] = []
for (const player of players.values()) {
  const result = player.name ? convert(player, teams, target, currentYear) : { reason: 'nom inconnu' }
  if ('rows' in result) complete.push(result)
  else missing.push({ name: player.name, wikidata: `https://www.wikidata.org/wiki/${player.id}`, reason: result.reason })
}

// Homonymes nés le même jour : l'import les confondrait.
const identity = (rows: Row[]) => `${rows[0]!.name.toLowerCase()}|${rows[0]!.birth_date}`
const unique = new Map(complete.map((entry) => [identity(entry.rows), entry]))

// Les fiches les mieux renseignées en tête : ce sont les plus rapides à vérifier.
const sorted = [...unique.values()].sort(
  (a, b) => b.documented - a.documented || a.rows[0]!.name.localeCompare(b.rows[0]!.name, 'fr'),
)

mkdirSync('data', { recursive: true })
writeFileSync(output, toCsv(['name', 'computed_stars', ...REQUIRED_COLUMNS.slice(1), ...OPTIONAL_COLUMNS, 'to_check'], sorted.flatMap((e) => e.rows)))
writeFileSync(`data/${slug}-incomplets.csv`, toCsv(['name', 'wikidata', 'reason'], missing))
console.log(`\n${output} : ${sorted.length} joueurs, dont ${sorted.filter((e) => e.documented === 1).length} avec tous leurs matchs en club.`)
console.log(`data/${slug}-incomplets.csv : ${missing.length} joueurs auxquels il manque l'essentiel.`)
