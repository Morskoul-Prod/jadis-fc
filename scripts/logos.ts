// Récupère les logos des clubs : le logo actuel (Wikipédia en français, souvent non libre) et les anciens
// (Wikimedia Commons via Wikidata, avec leurs dates). Les fichiers vont dans public/logos/<club>/ et la base
// garde le chemin, la source, l'auteur et la licence. Relançable sans risque.
// Usage : npm run logos -- <club|all> [--dry-run]
//         npm run logos -- <club> --dir=<dossier> [--source=<url>]   (ajoute des anciens logos que tu as téléchargés toi-même :
//         fichiers nommés 1985-1996.png, 1996-.png (« depuis 1996 ») ou -1985.png (« jusqu'en 1985 »))
import { createClient } from '@supabase/supabase-js'
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'

// Page Wikipédia en français de chaque club de la base.
const PAGES: Record<string, string> = {
  angers: 'Angers Sporting Club de l\'Ouest',
  auxerre: 'AJ Auxerre',
  bordeaux: 'Girondins de Bordeaux',
  brest: 'Stade brestois 29',
  'le-havre': 'Le Havre Athletic Club (football)',
  'le-mans': 'Le Mans Football Club',
  lens: 'Racing Club de Lens',
  lille: 'Lille Olympique Sporting Club',
  lorient: 'Football Club de Lorient',
  lyon: 'Olympique lyonnais',
  marseille: 'Olympique de Marseille',
  metz: 'Football Club de Metz',
  monaco: 'Association sportive de Monaco football club',
  montpellier: 'Montpellier Hérault Sport Club',
  nantes: 'Football Club de Nantes',
  nice: 'OGC Nice',
  'paris-fc': 'Paris Football Club',
  paris: 'Paris Saint-Germain Football Club',
  rennes: 'Stade rennais Football Club',
  'saint-etienne': 'Association sportive de Saint-Étienne',
  sochaux: 'Football Club Sochaux-Montbéliard',
  strasbourg: 'Racing Club de Strasbourg Alsace',
  toulouse: 'Toulouse Football Club',
  troyes: 'Espérance sportive Troyes Aube Champagne',
}
// Identifiant générique : aucune donnée personnelle envoyée aux services.
const HEADERS = { 'User-Agent': 'football-data-import/0.1', Accept: 'application/json' }

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const [arg] = args.filter((a) => !a.startsWith('--'))
const dirArg = args.find((a) => a.startsWith('--dir='))?.slice(6)
const sourceArg = args.find((a) => a.startsWith('--source='))?.slice(9)
if (!arg || (arg !== 'all' && !PAGES[arg])) fail(`Usage : npm run logos -- <club|all> [--dry-run]\nClubs : ${Object.keys(PAGES).join(', ')}`)

try {
  loadEnvFile('.env')
} catch {
  fail('Fichier .env introuvable.')
}
const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) fail('VITE_SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires dans .env.')
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

async function getJson(endpoint: string, params: Record<string, string>) {
  const target = `${endpoint}?${new URLSearchParams({ format: 'json', ...params })}`
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(target, { headers: HEADERS, signal: AbortSignal.timeout(60_000) })
    if (response.ok) {
      await sleep(600)
      return response.json()
    }
    if (attempt >= 6 || ![429, 500, 502, 503, 504].includes(response.status)) throw new Error(`${new URL(target).host} : HTTP ${response.status}`)
    // Service saturé : on respecte son délai, sinon on attend de plus en plus longtemps.
    await sleep(Math.min(Number(response.headers.get('retry-after')) || attempt * 10, 60) * 1000)
  }
}

type Info = { filename: string; fileUrl: string; thumbUrl: string | null; shared: boolean; author: string | null; license: string | null; page: string }
const plain = (html?: string) => (html ? html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim() || null : null)
const normalise = (name: string) => decodeURIComponent(name).replace(/_/g, ' ').replace(/^(File|Fichier):/i, '').trim()

/** Détails d'un fichier : adresse, auteur, licence, et s'il vient de Commons (donc libre). */
async function fileInfo(wiki: 'fr.wikipedia.org' | 'commons.wikimedia.org', name: string): Promise<Info | null> {
  const data = await getJson(`https://${wiki}/w/api.php`, {
    action: 'query',
    titles: `File:${normalise(name)}`,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '320',
  })
  const page = Object.values(data.query.pages)[0] as { imagerepository?: string; imageinfo?: { url: string; thumburl?: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] }
  const info = page.imageinfo?.[0]
  if (!info) return null
  const meta = info.extmetadata ?? {}
  return {
    filename: normalise(name),
    fileUrl: info.url,
    thumbUrl: info.thumburl ?? null,
    shared: page.imagerepository === 'shared' || wiki === 'commons.wikimedia.org',
    author: plain(meta.Artist?.value),
    license: plain(meta.LicenseShortName?.value) ?? plain(meta.UsageTerms?.value),
    page: info.descriptionurl,
  }
}

type Found = { info: Info; label: string; yearFrom: number | null; yearTo: number | null; current: boolean }

async function logosOf(slug: string): Promise<Found[]> {
  const wiki = await getJson('https://fr.wikipedia.org/w/api.php', {
    action: 'query', titles: PAGES[slug]!, redirects: '1', prop: 'pageimages|pageprops', piprop: 'name', ppprop: 'wikibase_item',
  })
  const page = Object.values(wiki.query.pages)[0] as { pageimage?: string; pageprops?: { wikibase_item?: string } }
  const qid = page.pageprops?.wikibase_item
  const found: Found[] = []

  if (page.pageimage) {
    const info = await fileInfo('fr.wikipedia.org', page.pageimage)
    if (info) found.push({ info, label: 'Logo actuel', yearFrom: null, yearTo: null, current: true })
  }
  if (!qid) return found

  // Anciens logos : P154 (image du logo) avec dates de début (P580) et de fin (P582).
  const sparql = `SELECT ?logo ?start ?end WHERE { wd:${qid} p:P154 ?s . ?s ps:P154 ?logo . OPTIONAL{?s pq:P580 ?start} OPTIONAL{?s pq:P582 ?end} } ORDER BY ?start`
  const rows = (await getJson('https://query.wikidata.org/sparql', { query: sparql })).results.bindings as Record<string, { value: string }>[]
  for (const row of rows) {
    const name = normalise(row.logo!.value.split('/Special:FilePath/')[1] ?? '')
    if (!name) continue
    // Wikidata mêle parfois photos et doublons : sans date, on exige que le nom parle d'un logo ancien.
    const dated = Boolean(row.start || row.end)
    if (/\.jpe?g$/i.test(name)) continue
    if (!dated && (!/logo/i.test(name) || /current|actuel/i.test(name))) continue
    if (found.some((f) => normalise(f.info.filename) === name)) {
      // Le logo actuel est aussi sur Commons : on garde ses dates.
      const same = found.find((f) => normalise(f.info.filename) === name)!
      same.yearFrom = row.start ? Number(row.start.value.slice(0, 4)) : same.yearFrom
      continue
    }
    const info = await fileInfo('commons.wikimedia.org', name)
    if (!info) continue
    const from = row.start ? Number(row.start.value.slice(0, 4)) : null
    const to = row.end ? Number(row.end.value.slice(0, 4)) : null
    // Sans date de fin ni autre logo actuel, c'est le dernier en date : on ne le marque pas « actuel » à la légère.
    const label = from && to ? `${from} – ${to}` : from ? `Depuis ${from}` : to ? `Jusqu'en ${to}` : 'Ancien logo'
    found.push({ info, label, yearFrom: from, yearTo: to, current: false })
  }
  return found
}

const safeName = (name: string) => name.replace(/\s+/g, '-').replace(/[^A-Za-z0-9._-]/g, '-').replace(/-+/g, '-').toLowerCase()

async function download(address: string, file: string) {
  const response = await fetch(address, { headers: { 'User-Agent': HEADERS['User-Agent'] }, signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`téléchargement ${address} : HTTP ${response.status}`)
  writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  await sleep(500)
}

async function run(slug: string) {
  const { data: club, error } = await db.from('clubs').select('id').eq('slug', slug).single()
  if (error || !club) return console.log(`${slug} : club absent de la base, ignoré.`)
  const found = await logosOf(slug)
  if (!found.length) return console.log(`${slug} : aucun logo trouvé.`)
  console.log(`${slug} : ${found.length} logo${found.length > 1 ? 's' : ''}`)
  const dir = `public/logos/${slug}`
  if (!dryRun) mkdirSync(dir, { recursive: true })

  const rows = []
  for (const f of found) {
    // Les images en pixels sont réduites (320 px) ; les SVG gardent leur forme vectorielle.
    const isSvg = /\.svg$/i.test(f.info.filename)
    const name = safeName(f.info.filename).replace(/\.(png|jpe?g|gif|webp)$/i, '.png')
    const source = isSvg ? f.info.fileUrl : (f.info.thumbUrl ?? f.info.fileUrl)
    console.log(`  ${f.current ? '★' : '·'} ${f.label} · ${f.info.filename} · ${f.info.shared ? 'libre' : 'non libre'}${f.info.license ? ` (${f.info.license})` : ''}`)
    if (!dryRun) await download(source, `${dir}/${name}`)
    rows.push({
      club_id: club.id, path: `/logos/${slug}/${name}`, label: f.label, year_from: f.yearFrom, year_to: f.yearTo,
      is_current: f.current, source_url: f.info.page, author: f.info.author, license: f.info.license, is_free: f.info.shared,
    })
  }
  if (dryRun) return
  // Un seul logo actuel par club : on lève l'ancien marquage avant d'écrire.
  await db.from('club_logos').update({ is_current: false }).eq('club_id', club.id)
  const { error: upsertError } = await db.from('club_logos').upsert(rows, { onConflict: 'club_id,path' })
  if (upsertError) fail(`${slug} : ${upsertError.message}`)
}

/** Anciens logos fournis à la main : le nom du fichier donne la période. */
async function runLocal(slug: string, folder: string) {
  if (!existsSync(folder)) fail(`${folder} : dossier introuvable.`)
  if (!sourceArg) fail('Ajoute --source=<adresse de la page d\'où viennent les logos>.')
  const { data: club, error } = await db.from('clubs').select('id').eq('slug', slug).single()
  if (error || !club) fail(`${slug} : club absent de la base.`)
  const dir = `public/logos/${slug}`
  if (!dryRun) mkdirSync(dir, { recursive: true })
  const rows = []
  for (const file of readdirSync(folder).sort()) {
    if (file.startsWith('.')) continue
    if (!/\.(svg|png|jpe?g|webp)$/i.test(file)) {
      console.log(`  ignoré : ${file} (ce n'est pas une image)`)
      continue
    }
    // La période se lit dans le nom : « 1984-1991 » (n'importe où), « 1996- » (depuis), « -1985 » (jusqu'en) ou « 1990 ».
    const base = file.replace(/\.[^.]+$/, '')
    const range = base.match(/(\d{4})\s*[-–_]\s*(\d{4})/)
    const since = base.match(/(\d{4})\s*[-–_]\s*$/)
    const until = base.match(/^\s*[-–_]\s*(\d{4})/)
    const single = base.match(/(\d{4})/)
    const from = range ? Number(range[1]) : since ? Number(since[1]) : single && !until ? Number(single[1]) : null
    const to = range ? Number(range[2]) : until ? Number(until[1]) : null
    if (!from && !to) {
      console.log(`  ignoré : ${file} (aucune année dans le nom)`)
      continue
    }
    const label = from && to ? `${from} – ${to}` : since ? `Depuis ${from}` : to ? `Jusqu'en ${to}` : `${from}`
    const target = `source-${safeName(file)}`
    if (statSync(`${folder}/${file}`).size > 400_000) console.log(`  attention : ${file} est lourd (${Math.round(statSync(`${folder}/${file}`).size / 1000)} Ko)`)
    console.log(`  · ${label} · ${file}`)
    if (!dryRun) copyFileSync(`${folder}/${file}`, `${dir}/${target}`)
    rows.push({ club_id: club.id, path: `/logos/${slug}/${target}`, label, year_from: from, year_to: to, is_current: false, source_url: sourceArg, author: null, license: 'non libre', is_free: false })
  }
  if (!rows.length) fail('Aucun fichier utilisable.')
  if (dryRun) return
  const { error: upsertError } = await db.from('club_logos').upsert(rows, { onConflict: 'club_id,path' })
  if (upsertError) fail(upsertError.message)
  console.log(`${rows.length} logo(s) ajouté(s) pour ${slug}.`)
}

if (dirArg) {
  if (!arg || arg === 'all') fail('Avec --dir, indique un seul club.')
  await runLocal(arg, dirArg)
  process.exit(0)
}

for (const slug of arg === 'all' ? Object.keys(PAGES) : [arg]) {
  try {
    await run(slug)
  } catch (e) {
    console.log(`${slug} : échec (${(e as Error).message}), on continue.`)
  }
}
