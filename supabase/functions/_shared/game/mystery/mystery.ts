// Carte mystère (conception §6 bis) : une fois par semaine, du mardi au coup d'envoi du samedi, le manager échange
// un joueur de son groupe contre un joueur inconnu de la même ligne. Le résultat est tiré au moment du tirage
// du lundi, pour chaque carte du groupe, et reste caché jusqu'à l'échange.
import type { DrawPlayer } from '../draw/draw.ts'
import { LINE_BY_POSITION } from '../positions.ts'
import { createRng, pickWeighted } from '../random.ts'
import { LEGEND_STARS } from '../rating/rating.ts'

/** Issue de l'échange ; « legend » : mieux noté, et c'est une légende (4 ou 5 ★). */
export type MysteryOutcome = 'legend' | 'better' | 'equal' | 'worse'
type Tier = 'better' | 'equal' | 'worse'

/**
 * Chances de chaque issue. Légèrement perdant en moyenne (30 % moins bien contre 25 % mieux) : l'échange se tente
 * sur un joueur faible ou un poste à renforcer, pas chaque semaine par réflexe.
 * Une issue sans candidat est retirée et les autres gardent leurs proportions. Dans « mieux », chaque joueur
 * pèse autant : les légendes, peu nombreuses, restent un gros lot.
 */
export const MYSTERY_ODDS: Record<Tier, number> = { better: 0.25, equal: 0.45, worse: 0.3 }

/** Un joueur du même poste pèse trois fois plus qu'un autre de la ligne : il prend plus facilement sa place dans le onze. */
const SAME_POSITION_WEIGHT = 3

export type MysteryInput = {
  /** Joueur échangé. */
  out: DrawPlayer
  /** Joueurs éligibles du club, avec leur note pour ce club. */
  pool: DrawPlayer[]
  /** Joueurs à écarter : le groupe de l'équipe et les protégés exclusifs des autres équipes du même club. */
  excludedIds: string[]
  seed: number
}

export type MysteryResult = { playerId: string; outcome: MysteryOutcome }

/** Issue d'un candidat par rapport au joueur échangé. Une légende n'est une « légende » que si elle fait mieux. */
export function outcomeOf(out: DrawPlayer, candidate: DrawPlayer): MysteryOutcome {
  if (candidate.stars > out.stars) return candidate.stars >= LEGEND_STARS ? 'legend' : 'better'
  return candidate.stars === out.stars ? 'equal' : 'worse'
}

/** Joueur reçu en échange de `out` ; null si personne d'autre ne joue dans sa ligne. */
export function drawMystery(input: MysteryInput): MysteryResult | null {
  const line = LINE_BY_POSITION[input.out.position]
  const excluded = new Set([...input.excludedIds, input.out.id])
  const candidates = input.pool.filter((p) => LINE_BY_POSITION[p.position] === line && !excluded.has(p.id))
  if (!candidates.length) return null

  const rng = createRng(input.seed)
  const byTier = new Map<Tier, DrawPlayer[]>()
  for (const c of candidates) {
    const outcome = outcomeOf(input.out, c)
    const tier: Tier = outcome === 'legend' ? 'better' : outcome
    byTier.set(tier, [...(byTier.get(tier) ?? []), c])
  }
  const tiers = (Object.keys(MYSTERY_ODDS) as Tier[]).filter((t) => byTier.has(t))
  const tier = pickWeighted(rng, tiers, (t) => MYSTERY_ODDS[t])!
  const player = pickWeighted(rng, byTier.get(tier)!, (p) => (p.position === input.out.position ? SAME_POSITION_WEIGHT : 1))!
  return { playerId: player.id, outcome: outcomeOf(input.out, player) }
}
