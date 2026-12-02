// Tirage du groupe de 16 d'une équipe (docs/conception.md §5).
import { LINE_BY_POSITION, POSITIONS, type Line, type Position } from '../positions.ts'
import { createRng, pickOne, pickWeighted, shuffle, type Rng } from '../random.ts'
import { isLegend, type Stars } from '../rating/rating.ts'
import { LEGEND_ODDS, OBJECTIVE_LEGEND_CHANCE, SQUAD, SQUAD_MINIMUMS, WEEK_PROFILES, type WeekProfile } from './rules.ts'

export type DrawPlayer = { id: string; position: Position; stars: Stars }

export type DrawInput = {
  /** Joueurs éligibles du club, avec leur note pour ce club. */
  pool: DrawPlayer[]
  /** Total d'étoiles de la semaine, commun à toute la ligue. */
  targetTotal: number
  seed: number
  /** Protégés de l'équipe : déjà dans le groupe, comptés dans le total. Au plus un par ligne. */
  protectedIds?: string[]
  /** Protégés exclusifs d'autres équipes du même club. */
  excludedIds?: string[]
  /** Semaine type ; tirée au sort si absente. */
  profile?: WeekProfile
  /** Lignes des objectifs remplis : chacune augmente la chance d'une légende à ce poste. */
  legendBoostLines?: Line[]
}

export type DrawResult = {
  playerIds: string[]
  protectedIds: string[]
  legendIds: string[]
  total: number
  profile: WeekProfile
}

const MAX_ATTEMPTS = 300
const FREE_STARS: Stars[] = [1, 2, 3]

/**
 * Poids de chaque poste pour les places libres. Chaque ligne pèse autant (1) quel que soit son nombre de postes,
 * sinon la défense (3 postes) l'emporte ; la semaine type triple ensuite le poids de sa ligne.
 */
const BASE_WEIGHT: Record<Position, number> = { GB: 0, DD: 0.27, DC: 0.46, DG: 0.27, MIL: 1, AIL: 0.5, BU: 0.5 }
const PROFILE_LINES: Record<WeekProfile, Line | null> = {
  balanced: null,
  concrete: 'defence',
  fire: 'attack',
  midfield: 'midfield',
}

function legendCount(rng: Rng): number {
  const roll = rng()
  if (roll < LEGEND_ODDS.none) return 0
  return roll < LEGEND_ODDS.none + LEGEND_ODDS.one ? 1 : 2
}

/**
 * Tire un groupe valide dont le total d'étoiles est exactement `targetTotal`.
 * Renvoie null si aucun groupe n'a été trouvé (club incomplet, protégés incompatibles avec le total).
 */
export function drawSquad(input: DrawInput): DrawResult | null {
  const rng = createRng(input.seed)
  const profile = input.profile ?? pickOne(rng, WEEK_PROFILES)!
  const excluded = new Set(input.excludedIds ?? [])
  const byId = new Map(input.pool.map((p) => [p.id, p]))

  const protectedPlayers = (input.protectedIds ?? []).map((id) => {
    const player = byId.get(id)
    if (!player) throw new Error(`Protégé hors du groupe du club : ${id}`)
    if (excluded.has(id)) throw new Error(`Protégé exclusif d'une autre équipe : ${id}`)
    return player
  })
  const lines = protectedPlayers.map((p) => LINE_BY_POSITION[p.position])
  if (new Set(lines).size !== lines.length) throw new Error('Un seul protégé par ligne')
  const protectedLegends = protectedPlayers.filter((p) => isLegend(p.stars)).length
  if (protectedLegends > SQUAD.maxLegends) throw new Error('Trop de légendes protégées')

  const protectedSet = new Set(protectedPlayers.map((p) => p.id))
  const available = input.pool.filter((p) => !excluded.has(p.id) && !protectedSet.has(p.id))
  const legends = available.filter((p) => isLegend(p.stars))
  const free = available.filter((p) => !isLegend(p.stars))

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const squad = tryDraw(rng, profile, input.targetTotal, protectedPlayers, legends, free, input.legendBoostLines ?? [])
    if (squad) {
      return {
        playerIds: squad.map((p) => p.id),
        protectedIds: protectedPlayers.map((p) => p.id),
        legendIds: squad.filter((p) => isLegend(p.stars)).map((p) => p.id),
        total: squad.reduce((sum, p) => sum + p.stars, 0),
        profile,
      }
    }
  }
  return null
}

function tryDraw(
  rng: Rng,
  profile: WeekProfile,
  target: number,
  protectedPlayers: DrawPlayer[],
  legends: DrawPlayer[],
  free: DrawPlayer[],
  boostLines: Line[],
): DrawPlayer[] | null {
  const fixed = [...protectedPlayers]
  const isGoalkeeper = (p: { position: Position }) => p.position === 'GB'
  const outfieldCount = () => fixed.filter((p) => !isGoalkeeper(p)).length

  // 1. « Une légende ? » puis laquelle : indépendant du club.
  const room = SQUAD.maxLegends - fixed.filter((p) => isLegend(p.stars)).length
  let wanted = Math.min(legendCount(rng), room)
  // Objectifs remplis : chance supplémentaire d'une légende, de préférence à la ligne de l'objectif.
  let preferred: Line | null = null
  for (const line of boostLines) {
    if (rng() < OBJECTIVE_LEGEND_CHANCE && legends.some((p) => LINE_BY_POSITION[p.position] === line)) {
      wanted = Math.min(Math.max(wanted, 1), room)
      preferred ??= line
    }
  }
  const candidates = shuffle(rng, legends)
  if (preferred) candidates.sort((a, b) => Number(LINE_BY_POSITION[b.position] === preferred) - Number(LINE_BY_POSITION[a.position] === preferred))
  for (const legend of candidates) {
    if (fixed.filter((p) => isLegend(p.stars)).length - protectedPlayers.filter((p) => isLegend(p.stars)).length >= wanted) break
    const goalkeepers = fixed.filter(isGoalkeeper).length
    if (isGoalkeeper(legend) ? goalkeepers >= SQUAD.goalkeepers : outfieldCount() >= SQUAD.outfield) continue
    fixed.push(legend)
  }

  // 2. Structure : postes des places libres.
  const freeByBucket = (position: Position, stars?: Stars) =>
    free.filter((p) => p.position === position && (stars === undefined || p.stars === stars)).length
  const slots: Position[] = []
  const taken = (position: Position) =>
    fixed.filter((p) => p.position === position).length + slots.filter((p) => p === position).length
  const canAdd = (position: Position) => freeByBucket(position) > slots.filter((p) => p === position).length
  const have = (positions: Position[]) =>
    fixed.filter((p) => positions.includes(p.position)).length + slots.filter((p) => positions.includes(p)).length

  const lineBonus = PROFILE_LINES[profile]
  const weightOf = (position: Position) => BASE_WEIGHT[position] * (LINE_BY_POSITION[position] === lineBonus ? 3 : 1)

  while (taken('GB') < SQUAD.goalkeepers) {
    if (!canAdd('GB')) return null
    slots.push('GB')
  }
  for (const { positions, count } of SQUAD_MINIMUMS) {
    while (have(positions) < count) {
      const position = pickWeighted(rng, positions.filter(canAdd), weightOf)
      if (!position) return null
      slots.push(position)
    }
  }
  while (outfieldCount() + slots.filter((p) => p !== 'GB').length < SQUAD.outfield) {
    const position = pickWeighted(rng, POSITIONS.filter((p) => p !== 'GB' && canAdd(p)), weightOf)
    if (!position) return null
    slots.push(position)
  }
  if (outfieldCount() + slots.filter((p) => p !== 'GB').length !== SQUAD.outfield) return null
  if (taken('GB') !== SQUAD.goalkeepers) return null

  // 3. Étoiles : atteindre le total exact. reach[i] = sommes possibles avec les places i et suivantes.
  const need = target - fixed.reduce((sum, p) => sum + p.stars, 0)
  const reach: Set<number>[] = Array.from({ length: slots.length + 1 }, () => new Set<number>())
  reach[slots.length]!.add(0)
  for (let i = slots.length - 1; i >= 0; i--) {
    for (const sum of reach[i + 1]!) for (const s of FREE_STARS) reach[i]!.add(sum + s)
  }
  if (!reach[0]!.has(need)) return null

  // Qualité variable d'une ligne à l'autre : un facteur par ligne, plus un bonus pour la semaine type.
  const quality: Record<Line, number> = { goal: rng() * 2 - 1, defence: rng() * 2 - 1, midfield: rng() * 2 - 1, attack: rng() * 2 - 1 }
  if (lineBonus) quality[lineBonus] += 0.8

  const picked: DrawPlayer[] = [...fixed]
  const used = new Set<string>()
  let remaining = need
  for (let i = 0; i < slots.length; i++) {
    const position = slots[i]!
    const q = quality[LINE_BY_POSITION[position]]
    const options = FREE_STARS.filter(
      (s) => reach[i + 1]!.has(remaining - s) && free.some((p) => p.position === position && p.stars === s && !used.has(p.id)),
    )
    const stars = pickWeighted(rng, options, (s) => Math.exp(q * (s - 2)))
    if (stars === undefined) return null
    const player = pickOne(rng, free.filter((p) => p.position === position && p.stars === stars && !used.has(p.id)))!
    used.add(player.id)
    picked.push(player)
    remaining -= stars
  }
  return picked
}
