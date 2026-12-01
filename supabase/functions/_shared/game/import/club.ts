// Transforme le CSV d'un club (une ligne par passage) en fiches joueurs notées.
import { POSITIONS, type Position } from '../positions.ts'
import { computeStars, type Stars } from '../rating/rating.ts'
import { parseCsv } from './csv.ts'

export const REQUIRED_COLUMNS = [
  'name', 'birth_date', 'position', 'secondary_positions', 'start_year', 'end_year', 'appearances',
  'goals', 'division', 'international_caps', 'top_flight_appearances', 'best_level',
  'career_appearances', 'career_goals', 'trait', 'stars_override',
] as const
export const OPTIONAL_COLUMNS = ['photo_url', 'photo_author', 'photo_license'] as const
/** Liste libre des valeurs estimées à relire ; ignorée à l'import, mais comptée. */
const REVIEW_COLUMN = 'to_check'
/** Note affichée pour la relecture ; ignorée à l'import, qui la recalcule. */
const INFO_COLUMN = 'computed_stars'

type Column = (typeof REQUIRED_COLUMNS)[number] | (typeof OPTIONAL_COLUMNS)[number]

export type Stint = {
  start_year: number
  end_year: number | null
  appearances: number
  goals: number
  division: string | null
}

/** Mêmes noms que les colonnes SQL : la fiche part telle quelle vers la base. */
export type ImportedPlayer = {
  name: string
  birth_date: string
  position: Position
  secondary_positions: Position[]
  international_caps: number
  top_flight_appearances: number
  best_level: number
  career_appearances: number
  career_goals: number
  computed_stars: Stars
  // null : le fichier ne dit rien, la valeur en base est conservée.
  trait: string | null
  stars_override: Stars | null
  photo_url: string | null
  photo_author: string | null
  photo_license: string | null
  stints: Stint[]
}

export type ImportError = { line: number; message: string }

const FIRST_YEAR = 1850

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  // Rejette les dates inexistantes (31 février), que Date décalerait.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Note du joueur pour le club du fichier. */
function rate(player: ImportedPlayer, currentYear: number): Stars {
  return computeStars(
    {
      position: player.position,
      internationalCaps: player.international_caps,
      topFlightAppearances: player.top_flight_appearances,
      bestLevel: player.best_level,
      careerAppearances: player.career_appearances,
      careerGoals: player.career_goals,
    },
    player.stints.map((s) => ({ startYear: s.start_year, endYear: s.end_year, appearances: s.appearances })),
    currentYear,
  )
}

/** Toute erreur bloque l'import : `players` n'est exploitable que si `errors` est vide. */
export function parseClubCsv(text: string, currentYear: number) {
  const errors: ImportError[] = []
  const players = new Map<string, { player: ImportedPlayer; line: number }>()
  const unchecked = new Set<string>()

  const [head, ...rows] = parseCsv(text)
  const header = head?.fields.map((value) => value.trim().toLowerCase()) ?? []
  const known: readonly string[] = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS, REVIEW_COLUMN, INFO_COLUMN]
  for (const column of REQUIRED_COLUMNS) {
    if (!header.includes(column)) errors.push({ line: 1, message: `colonne manquante : ${column}` })
  }
  header.forEach((column, i) => {
    if (!known.includes(column)) errors.push({ line: 1, message: `colonne inconnue : ${column}` })
    else if (header.indexOf(column) !== i) errors.push({ line: 1, message: `colonne en double : ${column}` })
  })
  if (errors.length) return { players: [], errors, unchecked: 0 }
  if (!rows.length) return { players: [], errors: [{ line: 1, message: 'aucun joueur dans le fichier' }], unchecked: 0 }

  for (const { line, fields } of rows) {
    const found: string[] = []
    if (fields.length !== header.length) {
      errors.push({ line, message: `${fields.length} champs au lieu de ${header.length}` })
      continue
    }
    const get = (column: Column) => (fields[header.indexOf(column)] ?? '').trim().normalize('NFC')
    const optional = (column: Column) => get(column) || null

    const integer = (column: Column, min: number, max: number, fallback?: number) => {
      const raw = get(column)
      if (raw === '' && fallback !== undefined) return fallback
      const value = Number(raw)
      if (/^\d+$/.test(raw) && value >= min && value <= max) return value
      found.push(`${column} : entier de ${min} à ${max} attendu, reçu « ${raw} »`)
      return min
    }
    const position = (raw: string, column: Column) => {
      const value = raw.trim().toUpperCase()
      if ((POSITIONS as readonly string[]).includes(value)) return value as Position
      found.push(`${column} : poste inconnu « ${raw} » (${POSITIONS.join(', ')})`)
      return 'MIL'
    }

    const name = get('name')
    if (!name) found.push('name : obligatoire')
    const birthDate = get('birth_date')
    if (!isDate(birthDate)) found.push(`birth_date : format AAAA-MM-JJ attendu, reçu « ${birthDate} »`)

    const primary = position(get('position'), 'position')
    const secondary = [
      ...new Set(
        get('secondary_positions')
          .split(/[|/ ]+/)
          .filter(Boolean)
          .map((raw) => position(raw, 'secondary_positions')),
      ),
    ].filter((value) => value !== primary)

    const startYear = integer('start_year', FIRST_YEAR, currentYear)
    const endYear = get('end_year') === '' ? null : integer('end_year', FIRST_YEAR, currentYear)
    if (endYear !== null && endYear < startYear) found.push('end_year : avant start_year')

    const stint: Stint = {
      start_year: startYear,
      end_year: endYear,
      appearances: integer('appearances', 0, 2000, 0),
      goals: integer('goals', 0, 2000, 0),
      division: optional('division'),
    }
    const career = {
      international_caps: integer('international_caps', 0, 500, 0),
      top_flight_appearances: integer('top_flight_appearances', 0, 2000, 0),
      best_level: integer('best_level', 1, 5),
      career_appearances: integer('career_appearances', 0, 3000, 0),
      career_goals: integer('career_goals', 0, 3000, 0),
    }
    if (career.career_appearances < stint.appearances) found.push('career_appearances : inférieur aux matchs du passage')
    if (career.career_goals < stint.goals) found.push('career_goals : inférieur aux buts du passage')

    const override = get('stars_override') === '' ? null : (integer('stars_override', 1, 5) as Stars)
    const photo = {
      photo_url: optional('photo_url'),
      photo_author: optional('photo_author'),
      photo_license: optional('photo_license'),
    }
    if (photo.photo_url && !photo.photo_url.startsWith('https://')) found.push('photo_url : adresse https attendue')
    if (photo.photo_url && (!photo.photo_author || !photo.photo_license)) {
      found.push('photo : auteur et licence obligatoires')
    }

    if (found.length) {
      errors.push(...found.map((message) => ({ line, message })))
      continue
    }

    const player: ImportedPlayer = {
      name,
      birth_date: birthDate,
      position: primary,
      secondary_positions: secondary,
      ...career,
      // Calculée plus bas, une fois tous les passages réunis.
      computed_stars: 1,
      trait: optional('trait'),
      stars_override: override,
      ...photo,
      stints: [stint],
    }

    const key = `${name.toLowerCase()}|${birthDate}`
    if ((fields[header.indexOf(REVIEW_COLUMN)] ?? '').trim()) unchecked.add(key)
    const existing = players.get(key)
    if (!existing) {
      players.set(key, { player, line })
      continue
    }
    // Second passage : la fiche doit être identique, seul le passage change.
    const sheet = ({ stints: _, computed_stars: __, ...rest }: ImportedPlayer) => JSON.stringify(rest)
    if (sheet(existing.player) !== sheet(player)) {
      errors.push({ line, message: `${name} : fiche différente de la ligne ${existing.line}` })
    } else if (existing.player.stints.some((s) => s.start_year === stint.start_year)) {
      errors.push({ line, message: `${name} : passage de ${stint.start_year} en double` })
    } else {
      existing.player.stints.push(stint)
    }
  }

  for (const { player } of players.values()) player.computed_stars = rate(player, currentYear)

  return {
    players: errors.length ? [] : [...players.values()].map((entry) => entry.player),
    errors,
    unchecked: unchecked.size,
  }
}
