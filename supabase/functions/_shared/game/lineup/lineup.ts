// Composition : validation, tirage au hasard (sans composition au coup d'envoi) et choix automatique (bots).
import type { Position } from '../positions.ts'
import { createRng, pickOne, shuffle, type Rng } from '../random.ts'
import { fitFactor, type Placeable } from './fit.ts'
import { FORMATION_IDS, FORMATIONS, STYLES, type FormationId, type Style } from './formations.ts'

export type SquadPlayer = Placeable & { id: string; stars: number }
export type Lineup = { formation: FormationId; style: Style; starters: string[] }

/** Erreurs de composition en français ; liste vide si valide. `starters[i]` occupe la place i de la formation. */
export function lineupErrors(lineup: Lineup, squadIds: ReadonlySet<string>): string[] {
  const errors: string[] = []
  if (!FORMATION_IDS.includes(lineup.formation)) errors.push('Formation inconnue.')
  if (!STYLES.includes(lineup.style)) errors.push('Style inconnu.')
  if (lineup.starters.length !== 11) errors.push('Il faut 11 titulaires.')
  if (new Set(lineup.starters).size !== lineup.starters.length) errors.push('Un joueur est placé deux fois.')
  if (lineup.starters.some((id) => !squadIds.has(id))) errors.push('Un titulaire ne fait pas partie du groupe.')
  return errors
}

/** Onze, formation, style et placement tirés au hasard : un gardien peut se retrouver devant. */
export function randomLineup(seed: number, squad: readonly SquadPlayer[]): Lineup {
  const rng = createRng(seed)
  return {
    formation: pickOne(rng, FORMATION_IDS)!,
    style: pickOne(rng, STYLES)!,
    starters: shuffle(rng, squad)
      .slice(0, 11)
      .map((p) => p.id),
  }
}

/** Meilleur placement glouton des joueurs sur les places d'une formation, avec son score. */
export function bestPlacement(formation: FormationId, squad: readonly SquadPlayer[], rng: Rng) {
  const slots = FORMATIONS[formation]
  const used = new Set<string>()
  const starters: string[] = []
  let score = 0
  // Les places rares d'abord : gardien, puis latéraux, centraux, milieux, attaquants.
  const order = slots.map((_, i) => i).sort((a, b) => priority(slots[a]!) - priority(slots[b]!))
  const placed: string[] = new Array(slots.length)
  for (const index of order) {
    const slot = slots[index]!
    let best: SquadPlayer | undefined
    let bestScore = -1
    for (const player of shuffle(rng, squad)) {
      if (used.has(player.id)) continue
      const value = player.stars * fitFactor(player, slot) + (rng() * 0.01)
      if (value > bestScore) {
        best = player
        bestScore = value
      }
    }
    if (!best) throw new Error('Groupe trop petit')
    used.add(best.id)
    placed[index] = best.id
    score += bestScore
  }
  starters.push(...placed)
  return { starters, score }
}

const priority = (position: Position) => ({ GB: 0, DD: 1, DG: 1, DC: 2, AIL: 3, BU: 3, MIL: 4 })[position]

/** Composition raisonnable (bots) : formation au meilleur score, style tiré au sort. */
export function autoLineup(seed: number, squad: readonly SquadPlayer[]): Lineup {
  const rng = createRng(seed)
  let best: { formation: FormationId; starters: string[]; score: number } | undefined
  for (const formation of FORMATION_IDS) {
    const placement = bestPlacement(formation, squad, rng)
    if (!best || placement.score > best.score) best = { formation, ...placement }
  }
  return { formation: best!.formation, style: pickOne(rng, STYLES)!, starters: best!.starters }
}
