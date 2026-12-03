// Lit la liste des joueurs d'un club sur Wikipédia (CC BY-SA) et la fiche d'un joueur,
// puis recoupe avec Wikidata : les trous sont remplis, les désaccords signalés.
import type { RawPlayer, Spell } from '../wikidata/transform.ts'

export type WikiSpell = { start: number; end: number | null; matches: number | null; goals: number | null; partial: boolean }
export type WikiEntry = {
  name: string
  /** Titre de la fiche liée, null si le joueur n'en a pas. */
  title: string | null
  spells: WikiSpell[]
  topFlight: number | null
  caps: number | null
}

const clean = (text: string) =>
  text
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')

/** « 46/16<br>43 » → [{ matches: 46, goals: 16 }, { matches: 43, goals: null }]. */
function counts(cell: string) {
  return cell.split(/<br\s*\/?>/i).map((part) => {
    const found = clean(part).match(/(\d+)\s*(?:\/\s*(\d+))?/)
    return found ? { matches: Number(found[1]), goals: found[2] === undefined ? null : Number(found[2]) } : null
  })
}

const total = (list: ReturnType<typeof counts>, key: 'matches' | 'goals') => {
  const values = list.flatMap((c) => c?.[key] ?? [])
  return values.length ? values.reduce((a, b) => a + b, 0) : null
}

function periods(cell: string) {
  return cell.split(/<br\s*\/?>/i).flatMap((part) => {
    const text = clean(part).trim()
    const years = (text.match(/(?:19|20)\d\d/g) ?? []).map(Number)
    if (!years.length) return []
    const open = /[-–—]\s*$/.test(text)
    const end = years[1] ?? (open ? null : years[0]!)
    return end !== null && end < years[0]! ? [] : [{ start: years[0]!, end }]
  })
}

/** Colonnes : nom, poste, période, nationalité, Total, L1, L2, sélections (« matchs/buts »). */
export function parseList(wikitext: string): WikiEntry[] {
  return wikitext.split('\n').flatMap((line) => {
    const cells = line.split('||').map((cell) => cell.replace(/^\s*\|?\s*(?:bgcolor="[^"]*"\s*)?\|?/, '').trim())
    if (cells.length < 5 || !line.startsWith('|')) return []
    const [nameCell = '', , periodCell = '', , totalCell = '', l1Cell = '', l2Cell = '', capsCell = ''] = cells
    const link = nameCell.match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/)
    const name = clean(nameCell).trim()
    const dates = periods(periodCell)
    if (!name || !dates.length) return []

    const all = counts(totalCell)
    const l1 = counts(l1Cell)
    const l2 = counts(l2Cell)
    // Sans total, la somme des championnats donne un minimum.
    const partial = total(all, 'matches') === null
    const source = partial ? [...l1, ...l2] : all

    // Une valeur par période quand les listes s'alignent, sinon le tout sur la première.
    const aligned = !partial && source.length === dates.length
    const spells = dates.map((period, i): WikiSpell => {
      const own = aligned ? [source[i]!] : i === 0 ? source : []
      return { ...period, matches: total(own, 'matches'), goals: total(own, 'goals'), partial }
    })
    return [{
      name,
      title: link?.[1]!.trim() ?? null,
      spells,
      topFlight: total(l1, 'matches'),
      caps: total(counts(capsCell), 'matches'),
    }]
  })
}

/**
 * Autre mise en forme (Olympique lyonnais) : joueur, né en, nationalité, poste, saisons, matchs, buts, sélection.
 * Pas de détail par championnat : seuls les matchs et buts au club sont lus.
 */
export function parseSeasonsList(wikitext: string): WikiEntry[] {
  return wikitext.split('\n').flatMap((line) => {
    if (!line.startsWith('|') || line.startsWith('|-') || line.startsWith('|+')) return []
    const cells = line.split('||').map((cell) => cell.replace(/^\s*\|\s*/, '').trim())
    if (cells.length < 7) return []
    const [nameCell = '', , , , seasonCell = '', matchCell = '', goalCell = ''] = cells
    const link = nameCell.match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/)
    const name = clean(nameCell.replace(/\{\{[^}]*\}\}/g, '')).trim()
    const dates = periods(seasonCell)
    if (!name || !dates.length) return []
    const matches = total(counts(matchCell), 'matches')
    const goals = total(counts(goalCell), 'matches')
    const spells = dates.map((period, i): WikiSpell => ({
      ...period,
      matches: i === 0 ? matches : null,
      goals: i === 0 ? goals : null,
      partial: false,
    }))
    return [{ name, title: link?.[1]!.trim() ?? null, spells, topFlight: null, caps: null }]
  })
}

/**
 * Liste dont les colonnes se lisent dans l'en-tête de chaque tableau (l'ordre change d'un club à l'autre) :
 * nom ou joueur, période (année, saisons), matchs (ou total), buts, L1, L2, sélections.
 */
export function parseTableList(wikitext: string): WikiEntry[] {
  const entries: WikiEntry[] = []
  let headers: string[] = []
  let collecting = false
  const label = (cell: string) =>
    clean(cell.replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '').replace(/^[^|]*\|(?!\|)/, '')).replace(/['"]/g, '').trim().toLowerCase()
  const find = (...keys: string[]) => headers.findIndex((h) => keys.some((k) => h.startsWith(k)))
  for (const line of wikitext.split('\n')) {
    if (line.startsWith('{|')) {
      headers = []
      collecting = true
      continue
    }
    if (line.startsWith('!')) {
      if (!collecting) headers = []
      collecting = true
      headers.push(...line.slice(1).split('!!').map(label))
      continue
    }
    if (!line.startsWith('|') || /^\|[-+}]/.test(line)) {
      if (line.startsWith('|-') || line.startsWith('|+')) collecting = false
      continue
    }
    collecting = false
    const nameCol = find('nom', 'joueur')
    const periodCol = find('période', 'periode', 'année', 'années', 'saison')
    if (nameCol < 0 || periodCol < 0) continue
    const cells = line.split('||').map((cell) => cell.replace(/^\s*\|\s*(?:bgcolor="[^"]*"\s*\|?)?/, '').trim())
    const totalCol = find('total', 'matchs', 'matches', 'mt')
    const l1Col = find('l1')
    const l2Col = find('l2')
    const capsCol = find('sél', 'sel')
    const nameCell = cells[nameCol] ?? ''
    const link = nameCell.match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/)
    const name = clean(nameCell.replace(/\{\{[^}]*\}\}/g, '')).trim()
    const dates = periods(cells[periodCol] ?? '')
    if (!name || !dates.length) continue

    const all = totalCol >= 0 ? counts(cells[totalCol] ?? '') : []
    const l1 = l1Col >= 0 ? counts(cells[l1Col] ?? '') : []
    const l2 = l2Col >= 0 ? counts(cells[l2Col] ?? '') : []
    const goalsCol = find('buts')
    const goals = goalsCol >= 0 ? total(counts(cells[goalsCol] ?? ''), 'matches') : null
    const partial = total(all, 'matches') === null && (l1.length > 0 || l2.length > 0)
    const source = partial ? [...l1, ...l2] : all
    const aligned = !partial && source.length === dates.length && goalsCol < 0
    entries.push({
      name,
      title: link?.[1]!.trim() ?? null,
      spells: dates.map((period, i): WikiSpell => {
        const own = aligned ? [source[i]!] : i === 0 ? source : []
        return {
          ...period,
          matches: total(own, 'matches'),
          goals: goalsCol >= 0 ? (i === 0 ? goals : null) : total(own, 'goals'),
          partial,
        }
      }),
      topFlight: l1.length ? total(l1, 'matches') : null,
      caps: capsCol >= 0 ? total(counts(cells[capsCol] ?? ''), 'matches') : null,
    })
  }
  return entries
}

/** Libellés de poste de l'infobox d'un joueur, dans l'ordre. */
export function infoboxPositions(wikitext: string): string[] {
  const field = wikitext.match(/^\s*\|\s*(?:position|poste)\s*=(.*)$/im)?.[1] ?? ''
  return clean(field)
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .split(/<br\s*\/?>|[,;/()]|\bet\b|\bpuis\b|\bou\b/i)
    .map((label) => label.trim().toLowerCase())
    .filter(Boolean)
}

export type Disagreement = { name: string; field: string; wikidata: string; wikipedia: string; kept: string }

// Un chiffre Wikipédia bien plus élevé signale un compte Wikidata resté incomplet.
const MUCH_HIGHER = { ratio: 1.5, difference: 20 }

/**
 * Réunit les passages Wikidata couverts par une seule période Wikipédia, pour ne pas
 * attribuer deux fois son total. Des doublons se chevauchent : leurs chiffres ne s'additionnent pas.
 */
function joinCovered(own: Spell[], wiki: WikiSpell, periods: WikiSpell[]) {
  const [first, ...rest] = own
    .filter((s) => s.start! >= wiki.start && s.start! < (wiki.end ?? Infinity))
    // Un passage ouvrant une autre période Wikipédia lui reste réservé.
    .filter((s) => s.start === wiki.start || !periods.some((p) => p.start === s.start))
    .sort((a, b) => a.start! - b.start!)
  if (!first) return
  for (const next of rest) {
    const overlap = next.start! < (first.end ?? Infinity)
    for (const key of ['matches', 'goals'] as const) {
      const values = [first[key], next[key]].filter((v) => v !== null)
      if (values.length) first[key] = overlap ? Math.max(...values) : values.reduce((a, b) => a + b, 0)
    }
    first.end = first.end === null || next.end === null ? (next.end ?? first.end) : Math.max(first.end, next.end)
    if (next.ongoing) first.ongoing = true
    own.splice(own.indexOf(next), 1)
  }
}

/** Complète un joueur Wikidata avec sa ligne Wikipédia, sans écraser une valeur existante. */
export function mergeEntry(player: RawPlayer, entry: WikiEntry, club: string, nationalCaps: number) {
  const disagreements: Disagreement[] = []
  const sources = new Set<string>()
  const conflict = (field: string, wikidata: number, wikipedia: number, kept: 'wikidata' | 'wikipedia' = 'wikidata') => {
    if (Math.abs(wikidata - wikipedia) > 2) {
      disagreements.push({ name: player.name, field, wikidata: String(wikidata), wikipedia: String(wikipedia), kept })
    }
  }

  const others = player.spells.filter((s) => s.team !== club)
  const own: Spell[] = player.spells.filter((s) => s.team === club && s.start !== null).map((s) => ({ ...s }))
  for (const wiki of entry.spells) joinCovered(own, wiki, entry.spells)
  const groups = new Map<Spell, WikiSpell[]>()
  const added: Spell[] = []
  for (const wiki of entry.spells) {
    // Même arrivée à un an près, ou période comprise dans un passage déjà connu.
    const distance = (s: Spell) => Math.abs(s.start! - wiki.start)
    const match =
      own.filter((s) => distance(s) <= 1).sort((a, b) => distance(a) - distance(b))[0] ??
      own.find((s) => s.end !== null && wiki.start > s.start! && wiki.start < s.end)
    if (match) groups.set(match, [...(groups.get(match) ?? []), wiki])
    else {
      added.push({ team: club, start: wiki.start, end: wiki.end, matches: wiki.matches, goals: wiki.goals, ...(wiki.end === null && { ongoing: true }) })
      sources.add('passage')
      if (wiki.partial) sources.add('matchs partiels')
    }
  }

  for (const [spell, found] of groups) {
    const sum = (key: 'matches' | 'goals') => {
      const values = found.flatMap((w) => w[key] ?? [])
      return values.length ? values.reduce((a, b) => a + b, 0) : null
    }
    const partial = found.some((w) => w.partial)
    const matches = sum('matches')
    const goals = sum('goals')
    // Zéro vaut « non renseigné ».
    const missing = !spell.matches
    const incomplete =
      !missing && matches !== null &&
      matches >= spell.matches! * MUCH_HIGHER.ratio && matches - spell.matches! >= MUCH_HIGHER.difference

    if (matches !== null) {
      if (!missing && !partial) conflict('matchs au club', spell.matches!, matches, incomplete ? 'wikipedia' : 'wikidata')
      if (missing || incomplete) {
        spell.matches = matches
        sources.add('matchs')
        if (partial) sources.add('matchs partiels')
      }
    }
    if (goals !== null) {
      // Les buts suivent la source retenue pour les matchs.
      if (incomplete || spell.goals === null || (missing && !spell.goals)) {
        if (incomplete && !partial) conflict('buts au club', spell.goals ?? 0, goals, 'wikipedia')
        spell.goals = goals
        sources.add('buts')
      } else if (!partial) conflict('buts au club', spell.goals, goals)
    }
    if (spell.end === null) {
      const end = found.at(-1)!.end
      if (end === null) spell.ongoing = true
      else {
        spell.end = end
        sources.add('fin')
      }
    }
  }

  let caps = player.caps
  if (entry.caps) {
    if (!nationalCaps) {
      caps = entry.caps
      sources.add('sélections')
    } else conflict('sélections', nationalCaps, entry.caps)
  }
  if (entry.topFlight) sources.add('élite')

  const merged: RawPlayer = {
    ...player,
    // Un passage non daté est remplacé par ceux de Wikipédia.
    spells: [...others, ...own, ...added],
    caps,
    clubTopFlight: entry.topFlight ?? player.clubTopFlight,
    wikipedia: [...sources],
  }
  return { player: merged, disagreements }
}
