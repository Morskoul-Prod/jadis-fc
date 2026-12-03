// Transforme des données Wikidata en lignes du CSV d'import. Les estimations sont
// signalées dans la colonne `to_check` : elles doivent être relues à la main.
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS } from '../../supabase/functions/_shared/game/import/club.ts'
import type { Position } from '../../supabase/functions/_shared/game/positions.ts'
import { careerScore, clubScore, starsFromScore } from '../../supabase/functions/_shared/game/rating/rating.ts'

export type Spell = {
  team: string
  start: number | null
  end: number | null
  matches: number | null
  goals: number | null
  /** Joueur annoncé comme toujours au club. */
  ongoing?: boolean
}
export type Team = { name: string; classes: string[]; leagues: string[]; sitelinks: number }
export type Photo = { url: string; author: string; license: string }
export type RawPlayer = {
  id: string
  name: string
  /** AAAA-MM-JJ, null si la date n'est pas connue au jour près. */
  birthDate: string | null
  /** Libellés français de Wikidata. */
  positions: string[]
  spells: Spell[]
  photo: Photo | null
  // Compléments venus de Wikipédia.
  /** Sélections, quand Wikidata n'en compte aucune. */
  caps?: number
  /** Matchs dans l'élite avec le club cible. */
  clubTopFlight?: number
  /** Valeurs reprises de Wikipédia, à signaler. */
  wikipedia?: string[]
}
export type Target = {
  team: string
  /** Page Wikipédia en français listant les joueurs du club. */
  wikipediaList?: string
  /** Mise en forme de la liste : « seasons » = joueur, né en, nationalité, poste, saisons, matchs, buts ; « table » = colonnes lues dans l'en-tête. */
  listFormat?: 'seasons' | 'table'
  /** Saisons dans l'élite : [année de début, année de fin]. null : jusqu'à aujourd'hui. */
  topFlight: [number, number | null][]
}

// Sélections A. Les équipes de jeunes et olympiques portent d'autres classes.
const SENIOR_NATIONAL = ['Q135408445', 'Q6979593']
const OTHER_NATIONAL = ['Q6979740', 'Q23904671', 'Q23895910', 'Q23901137', 'Q23901123', 'Q23904672', 'Q23759293']

// Championnats actuels des clubs (Wikidata ne donne pas la division par saison).
const MAJOR_LEAGUES = ['Q13394', 'Q9448', 'Q324867', 'Q15804', 'Q82595', 'Q167541', 'Q182994', 'Q216022']
const OTHER_TOP_LEAGUES = [
  'Q223170', 'Q18543', 'Q235114', 'Q235307', 'Q237753', 'Q477309', 'Q202699', 'Q647746', 'Q1033349', 'Q60681',
  'Q155965', 'Q485568', 'Q764690', 'Q14377162', 'Q5334350', 'Q4646905', 'Q217016', 'Q12837728', 'Q338121',
  'Q326859', 'Q794235', 'Q954911', 'Q209318', 'Q162604', 'Q201671', 'Q204752', 'Q202243', 'Q206813', 'Q276445',
]
const SECOND_LEAGUES = ['Q217374', 'Q19510', 'Q35615', 'Q194052', 'Q754488', 'Q63980269', 'Q2573693', 'Q610823', 'Q1141692', 'Q152665']

// La notoriété (nombre de pages Wikipédia) sert à repérer les grands clubs.
const ELITE_SITELINKS = 100
const BIG_SITELINKS = 70

const SPECIFIC: Record<string, Position> = {
  'gardien de but': 'GB', gardien: 'GB',
  'défenseur droit': 'DD', 'défenseur gauche': 'DG', 'arrière central': 'DC',
  'milieu relayeur': 'MIL', 'milieu récupérateur': 'MIL', 'milieu polyvalent': 'MIL', 'milieu axial': 'MIL', 'milieu central': 'MIL',
  'milieu gauche': 'AIL', 'milieu droit': 'AIL', 'milieu latéral': 'AIL', buteur: 'BU',
  'latéral droit': 'DD', 'arrière droit': 'DD',
  'latéral gauche': 'DG', 'arrière gauche': 'DG',
  'défenseur central': 'DC', libéro: 'DC', stoppeur: 'DC',
  'milieu défensif': 'MIL', 'milieu offensif': 'MIL', 'milieu de terrain axial': 'MIL', 'meneur de jeu': 'MIL',
  ailier: 'AIL', 'ailier droit': 'AIL', 'ailier gauche': 'AIL', 'milieu excentré': 'AIL',
  'milieu offensif gauche': 'AIL', 'milieu offensif droit': 'AIL',
  'avant-centre': 'BU', 'attaquant de pointe': 'BU',
}
// Libellés vagues : le poste précis reste à vérifier.
const VAGUE: Record<string, Position> = {
  défenseur: 'DC', 'arrière latéral': 'DD', latéral: 'DD', 'milieu de terrain': 'MIL', milieu: 'MIL', attaquant: 'BU',
}

export function mapPositions(labels: string[]) {
  const lower = labels.map((label) => label.toLowerCase())
  const specific = [...new Set(lower.flatMap((l) => SPECIFIC[l] ?? []))]
  // « arrière latéral » précise « défenseur » : il passe avant.
  const vague = Object.keys(VAGUE)
    .sort((a, b) => Number(b.endsWith('latéral')) - Number(a.endsWith('latéral')))
    .filter((l) => lower.includes(l))
    .map((l) => VAGUE[l]!)
  if (specific.includes('GB') || (!specific.length && vague.length === 0)) {
    return specific.includes('GB') ? { position: 'GB' as Position, secondary: [], sure: true } : null
  }
  if (specific.length) return { position: specific[0]!, secondary: specific.slice(1), sure: specific.length === 1 }
  // Un milieu de terrain est sans ambiguïté sur la ligne ; les autres libellés vagues non.
  return { position: vague[0]!, secondary: [], sure: vague.every((p) => p === 'MIL') }
}

type Kind = 'senior' | 'youth' | 'club'
function kind(team: Team | undefined): Kind {
  if (team?.classes.some((c) => SENIOR_NATIONAL.includes(c))) return 'senior'
  return team?.classes.some((c) => OTHER_NATIONAL.includes(c)) ? 'youth' : 'club'
}

/** Part des années d'un passage au club cible jouées dans l'élite. */
function topFlightShare(spell: { start: number; end: number }, periods: Target['topFlight'], currentYear: number) {
  const length = Math.max(spell.end - spell.start, 1)
  const end = spell.start + length
  const covered = periods.reduce(
    (total, [from, to]) => total + Math.max(0, Math.min(end, to ?? currentYear + 1) - Math.max(spell.start, from)),
    0,
  )
  return Math.min(covered / length, 1)
}

function clubLevel(team: Team | undefined) {
  if (!team) return 1
  if (team.sitelinks >= ELITE_SITELINKS) return 5
  if (team.sitelinks >= BIG_SITELINKS) return 4
  if (team.leagues.some((l) => MAJOR_LEAGUES.includes(l))) return 3
  return team.leagues.some((l) => OTHER_TOP_LEAGUES.includes(l) || SECOND_LEAGUES.includes(l)) ? 2 : 1
}

export type Row = Record<(typeof REQUIRED_COLUMNS | typeof OPTIONAL_COLUMNS)[number] | 'to_check' | 'computed_stars', string>
export type Sheet = {
  rows: Row[]
  documented: number
  position: Position
  stars: number
  score: number
  clubMatches: number
  /** Niveau de carrière, de 0 à 100. */
  level: number
}
export type Converted = Sheet | { reason: string }

/** Matchs en sélection A recensés par Wikidata. */
export function nationalCaps(player: RawPlayer, teams: Map<string, Team>) {
  return player.spells.filter((s) => kind(teams.get(s.team)) === 'senior').reduce((total, s) => total + (s.matches ?? 0), 0)
}

/**
 * Fusionne les passages au club cible qui se chevauchent : ce sont le plus souvent
 * des doublons, on garde donc les chiffres les plus élevés sans les additionner.
 */
function mergeOverlaps(spells: Spell[], currentYear: number): Spell[] {
  const merged: Spell[] = []
  const dated = spells.filter((s) => s.start !== null).sort((a, b) => a.start! - b.start!)
  const highest = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b))
  for (const spell of dated) {
    const last = merged.at(-1)
    if (!last || (spell.start !== last.start && spell.start! >= (last.end ?? last.start!))) {
      merged.push({ ...spell })
      continue
    }
    const open = (s: Spell) => s.end === null && (s.ongoing || currentYear - s.start! <= 3)
    last.ongoing ||= spell.ongoing
    last.end = open(last) || open(spell) ? null : highest(last.end, spell.end)
    last.matches = highest(last.matches, spell.matches)
    last.goals = highest(last.goals, spell.goals)
  }
  return [...merged, ...spells.filter((s) => s.start === null)]
}

/** Lignes d'un joueur (une par passage au club cible), ou la raison pour laquelle il manque l'essentiel. */
export function convert(raw: RawPlayer, teams: Map<string, Team>, target: Target, currentYear: number): Converted {
  const player = {
    ...raw,
    spells: [
      ...raw.spells.filter((s) => s.team !== target.team),
      ...mergeOverlaps(raw.spells.filter((s) => s.team === target.team), currentYear),
    ],
  }
  if (!player.birthDate) return { reason: 'date de naissance inconnue' }
  const positions = mapPositions(player.positions)
  if (!positions) return { reason: `poste inconnu (${player.positions.join(', ') || 'aucun'})` }

  const dated = player.spells.filter((s) => s.team === target.team && s.start !== null)
  if (!dated.length) return { reason: 'année d’arrivée au club inconnue' }

  const clubSpells = player.spells.filter((s) => kind(teams.get(s.team)) === 'club')
  const national = player.spells.filter((s) => kind(teams.get(s.team)) === 'senior')
  const sum = (spells: Spell[], key: 'matches' | 'goals') => spells.reduce((total, s) => total + (s[key] ?? 0), 0)

  const flags = new Set<string>()
  if (!positions.sure) flags.add('position')
  if (dated.length < player.spells.filter((s) => s.team === target.team).length) flags.add('passage sans date')

  // Fin absente : départ vers le club suivant, sinon joueur encore là si l'arrivée est récente.
  const endOf = (spell: Spell & { start: number }) => {
    if (spell.end !== null) return { year: spell.end, known: true }
    if (spell.ongoing) return { year: null, known: true }
    const next = clubSpells
      .filter((s) => s.team !== spell.team && s.start !== null && s.start > spell.start)
      .map((s) => s.start!)
    if (next.length) return { year: Math.min(...next), known: false }
    return { year: currentYear - spell.start <= 3 ? null : spell.start, known: false }
  }

  const stints = new Map<number, { end: number | null; matches: number; goals: number }>()
  for (const spell of dated as (Spell & { start: number })[]) {
    const { year, known } = endOf(spell)
    if (!known) flags.add('end_year')
    if (spell.matches === null) flags.add('appearances')
    stints.set(spell.start, {
      end: year === null ? null : Math.max(year, spell.start),
      matches: spell.matches ?? 0,
      goals: spell.goals ?? 0,
    })
  }

  let topFlight = 0
  let targetTopFlight = 0
  let level = 1
  for (const spell of clubSpells) {
    const team = teams.get(spell.team)
    if (spell.team === target.team) {
      if (spell.start === null) continue
      const end = endOf(spell as Spell & { start: number }).year ?? currentYear
      const share = topFlightShare({ start: spell.start, end }, target.topFlight, currentYear)
      targetTopFlight += (spell.matches ?? 0) * share
      level = Math.max(level, share > 0 ? 3 : 2)
    } else {
      const top = team?.leagues.some((l) => MAJOR_LEAGUES.includes(l) || OTHER_TOP_LEAGUES.includes(l))
      if (top) topFlight += spell.matches ?? 0
      level = Math.max(level, clubLevel(team))
    }
  }
  // Le chiffre relevé au club vaut mieux que l'estimation d'après les dates.
  topFlight += Math.max(targetTopFlight, player.clubTopFlight ?? 0)
  if (player.clubTopFlight) level = Math.max(level, 3)
  const caps = Math.max(sum(national, 'matches'), player.caps ?? 0)
  if (national.length || player.caps) level = Math.max(level, 3)

  if (clubSpells.some((s) => s.matches === null)) flags.add('career_appearances')
  if (national.some((s) => s.matches === null)) flags.add('international_caps')
  // Toujours des estimations.
  flags.add('top_flight_appearances')
  flags.add('best_level')
  if (player.wikipedia?.length) flags.add(`wikipedia:${player.wikipedia.join('+')}`)

  const careerAppearances = sum(clubSpells, 'matches')
  const careerGoals = sum(clubSpells, 'goals')
  const career = {
      position: positions.position,
      internationalCaps: caps,
      topFlightAppearances: Math.round(topFlight),
      bestLevel: level,
      careerAppearances,
      careerGoals,
  }
  const score = clubScore(
    career,
    [...stints].map(([startYear, s]) => ({ startYear, endYear: s.end, appearances: s.matches })),
    currentYear,
  )
  const stars = starsFromScore(score)

  const rows = [...stints].sort(([a], [b]) => a - b).map(([start, stint]): Row => ({
    name: player.name,
    computed_stars: String(stars),
    birth_date: player.birthDate!,
    position: positions.position,
    secondary_positions: positions.secondary.join('|'),
    start_year: String(start),
    end_year: stint.end === null ? '' : String(stint.end),
    appearances: String(stint.matches),
    goals: String(stint.goals),
    division: '',
    international_caps: String(caps),
    top_flight_appearances: String(Math.round(topFlight)),
    best_level: String(level),
    career_appearances: String(careerAppearances),
    career_goals: String(careerGoals),
    trait: '',
    stars_override: '',
    photo_url: player.photo?.url ?? '',
    photo_author: player.photo?.author ?? '',
    photo_license: player.photo?.license ?? '',
    to_check: '',
  }))
  for (const row of rows) row.to_check = [...flags].join('|')

  const known = clubSpells.filter((s) => s.matches !== null).length
  return {
    rows,
    documented: clubSpells.length ? known / clubSpells.length : 0,
    position: positions.position,
    stars,
    score,
    clubMatches: [...stints.values()].reduce((total, s) => total + s.matches, 0),
    level: careerScore(career),
  }
}

export function toCsv(columns: readonly string[], rows: Record<string, string>[]) {
  const cell = (value: string) => (/[",;\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)
  return [columns, ...rows.map((row) => columns.map((c) => row[c] ?? ''))].map((r) => r.map(cell).join(',')).join('\n') + '\n'
}
