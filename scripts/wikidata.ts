// Prépare le CSV d'un club depuis Wikidata (CC0), Wikipédia en français (CC BY-SA)
// et Wikimedia Commons (photos). Usage : npm run wikidata -- <club> [--force] [--max=180]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { isEligibleStint } from '../supabase/functions/_shared/game/eligibility.ts'
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS } from '../supabase/functions/_shared/game/import/club.ts'
import { selectSquad } from './wikidata/select.ts'
import { convert, nationalCaps, toCsv, type Photo, type RawPlayer, type Sheet, type Target, type Team } from './wikidata/transform.ts'
import { infoboxPositions, mergeEntry, parseList, parseSeasonsList, type Disagreement, type WikiEntry } from './wikipedia/list.ts'

const CLUBS: Record<string, Target> = {
  // Saisons dans l'élite saisies à la main : à vérifier pour tout nouveau club.
  brest: {
    team: 'Q218372',
    wikipediaList: 'Liste_des_joueurs_du_Stade_brestois_29',
    topFlight: [[1979, 1980], [1981, 1988], [1989, 1991], [2010, 2013], [2019, null]],
  },
  lyon: {
    team: 'Q704',
    wikipediaList: "Liste_des_joueurs_de_l'Olympique_lyonnais",
    listFormat: 'seasons',
    topFlight: [[1954, 1983], [1989, null]],
  },
}
// Identifiant générique : aucune donnée personnelle envoyée aux services.
const HEADERS = { 'User-Agent': 'football-data-import/0.1', Accept: 'application/json' }

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const USAGE = `Usage : npm run wikidata -- <club> [--force] [--max=180]\nClubs configurés : ${Object.keys(CLUBS).join(', ')}`
const args = process.argv.slice(2)
const force = args.includes('--force')
const max = Number(args.find((arg) => arg.startsWith('--max='))?.slice(6) ?? 180)
const slug = args.find((arg) => !arg.startsWith('--')) ?? ''
const target = CLUBS[slug] ?? fail(USAGE)
if (!Number.isInteger(max) || max < 16) fail(USAGE)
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

async function chunked<T, R>(items: T[], size: number, run: (chunk: T[]) => Promise<R[]>) {
  const results: R[] = []
  for (let i = 0; i < items.length; i += size) results.push(...(await run(items.slice(i, i + size))))
  return results
}

// Liste Wikipédia et fiches des joueurs qui y figurent.
let entries: WikiEntry[] = []
const articles = new Map<string, { id: string; positions: string[] }>()
if (target.wikipediaList) {
  console.log('Liste Wikipédia…')
  const wikipedia = 'https://fr.wikipedia.org/w/api.php'
  const list = await post(wikipedia, { action: 'parse', page: target.wikipediaList, prop: 'wikitext', format: 'json', formatversion: '2' })
  entries = (target.listFormat === 'seasons' ? parseSeasonsList : parseList)(list.parse?.wikitext ?? '')
  if (!entries.length) fail('Liste Wikipédia vide ou illisible : la page a peut-être changé.')
  const links = [...new Set(entries.flatMap((e) => e.title ?? []))]
  console.log(`  ${entries.length} joueurs, ${links.length} fiches…`)
  await chunked(links, 50, async (titles) => {
    const { query } = await post(wikipedia, {
      action: 'query', format: 'json', formatversion: '2', redirects: '1', titles: titles.join('|'),
      prop: 'pageprops|revisions', ppprop: 'wikibase_item', rvprop: 'content', rvslots: 'main',
    })
    const moved = (list: { from: string; to: string }[] | undefined) => new Map((list ?? []).map((m) => [m.from, m.to]))
    const normalized = moved(query.normalized)
    const redirects = moved(query.redirects)
    const pages = new Map<string, any>(query.pages.map((page: any) => [page.title, page]))
    for (const title of titles) {
      const clean = normalized.get(title) ?? title
      const page = pages.get(redirects.get(clean) ?? clean)
      const id = page?.pageprops?.wikibase_item
      if (id) articles.set(title, { id, positions: infoboxPositions(page.revisions?.[0]?.slots?.main?.content ?? '') })
    }
    return []
  })
}

const identityQuery = (who: string) => `SELECT ?p ?name ?birth ?precision ?positionLabel ?image WHERE {
  ${who}
  OPTIONAL { ?p rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
  OPTIONAL { ?p rdfs:label ?other FILTER(LANG(?other) IN ("mul", "en")) }
  BIND(COALESCE(?fr, ?other) AS ?name)
  OPTIONAL { ?p p:P569 ?b . ?b a wikibase:BestRank ; psv:P569 [ wikibase:timeValue ?birth ; wikibase:timePrecision ?precision ] }
  OPTIONAL { ?p wdt:P413 ?position . ?position rdfs:label ?positionLabel FILTER(LANG(?positionLabel) = "fr") }
  OPTIONAL { ?p wdt:P18 ?image }
}`
const spellsQuery = (who: string) => `SELECT ?p ?s ?t ?start ?end ?matches ?goals WHERE {
  ${who}
  ?p p:P54 ?s . ?s ps:P54 ?t ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
  OPTIONAL { ?s pq:P580 ?start } OPTIONAL { ?s pq:P582 ?end }
  OPTIONAL { ?s pq:P1350 ?matches } OPTIONAL { ?s pq:P1351 ?goals }
}`

console.log('Joueurs…')
const identities = await sparql(identityQuery(OF_CLUB))
console.log('Parcours…')
const spells = await sparql(spellsQuery(OF_CLUB))

// Joueurs de la liste que Wikidata ne rattache pas au club.
const found = new Set(identities.map((row) => row.p))
const extra = [...new Set([...articles.values()].map((a) => a.id))].filter((id) => !found.has(id))
if (extra.length) console.log(`  ${extra.length} joueurs de plus d'après Wikipédia…`)
const values = (ids: string[]) => `VALUES ?p { ${ids.map((id) => `wd:${id}`).join(' ')} } ?p wdt:P106 wd:Q937857 .`
identities.push(...(await chunked(extra, 100, (ids) => sparql(identityQuery(values(ids))))))
spells.push(...(await chunked(extra, 100, (ids) => sparql(spellsQuery(values(ids))))))

console.log('Clubs et sélections…')
const teamIds = [...new Set(spells.map((row) => row.t!))]
const teamRows = await chunked(teamIds, 150, (ids) => sparql(`SELECT ?t ?name ?sitelinks ?class ?league WHERE {
  VALUES ?t { ${ids.map((id) => `wd:${id}`).join(' ')} }
  ?t wikibase:sitelinks ?sitelinks .
  OPTIONAL { ?t rdfs:label ?name FILTER(LANG(?name) = "fr") }
  OPTIONAL { ?t wdt:P31 ?class } OPTIONAL { ?t wdt:P118 ?league }
}`))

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

// Recoupement : par la fiche liée, sinon par le nom s'il désigne un seul joueur.
const plainName = (name: string) => name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim()
const byName = new Map<string, RawPlayer[]>()
for (const player of players.values()) {
  byName.set(plainName(player.name), [...(byName.get(plainName(player.name)) ?? []), player])
}
const disagreements: Disagreement[] = []
const unmatched: Record<string, string>[] = []
for (const entry of entries) {
  const article = entry.title ? articles.get(entry.title) : undefined
  const namesakes = byName.get(plainName(entry.name))
  const player = article ? players.get(article.id) : namesakes?.length === 1 ? players.get(namesakes[0]!.id) : undefined
  if (!player) {
    unmatched.push({ name: entry.name, wikidata: '', reason: 'listé sur Wikipédia, sans fiche exploitable' })
    continue
  }
  // Les postes de la fiche Wikipédia passent en premier : ils précisent souvent le côté.
  const positions = [...new Set([...(article?.positions ?? []), ...player.positions])]
  const merged = mergeEntry({ ...player, positions }, entry, target.team, nationalCaps(player, teams))
  players.set(player.id, merged.player)
  disagreements.push(...merged.disagreements)
}

const currentYear = new Date().getFullYear()
const complete: Sheet[] = []
const missing: Record<string, string>[] = []
for (const player of players.values()) {
  const result = player.name ? convert(player, teams, target, currentYear) : { reason: 'nom inconnu' }
  if ('rows' in result) complete.push(result)
  else missing.push({ name: player.name, wikidata: `https://www.wikidata.org/wiki/${player.id}`, reason: result.reason })
}

// Homonymes nés le même jour : l'import les confondrait.
const identity = (sheet: Sheet) => `${sheet.rows[0]!.name.toLowerCase()}|${sheet.rows[0]!.birth_date}`
// Les passages trop anciens ne permettent pas d'aligner le joueur.
const eligible = complete.filter((sheet) =>
  sheet.rows.some((row) => isEligibleStint({ endYear: row.end_year === '' ? null : Number(row.end_year) }, currentYear)),
)
const unique = [...new Map(eligible.map((sheet) => [identity(sheet), sheet])).values()]
const { kept, dropped } = selectSquad(unique, max)

const COLUMNS = ['name', 'computed_stars', ...REQUIRED_COLUMNS.slice(1), ...OPTIONAL_COLUMNS, 'to_check']
const sheets = (list: Sheet[]) => toCsv(COLUMNS, list.flatMap((sheet) => sheet.rows))
mkdirSync('data', { recursive: true })
writeFileSync(output, sheets(kept))
writeFileSync(`data/${slug}-ecartes.csv`, sheets(dropped))
writeFileSync(`data/${slug}-incomplets.csv`, toCsv(['name', 'wikidata', 'reason'], [...missing, ...unmatched]))
writeFileSync(`data/${slug}-desaccords.csv`, toCsv(['name', 'field', 'wikidata', 'wikipedia', 'kept'], disagreements))
console.log(`\n${output} : ${kept.length} joueurs retenus sur ${unique.length}.`)
console.log(`data/${slug}-ecartes.csv : ${dropped.length} joueurs au-delà de la limite.`)
console.log(`data/${slug}-incomplets.csv : ${missing.length + unmatched.length} lignes inexploitables.`)
console.log(`data/${slug}-desaccords.csv : ${disagreements.length} écarts entre les deux sources (colonne kept : source retenue).`)
