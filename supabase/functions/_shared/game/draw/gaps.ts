// Un club a-t-il assez de joueurs pour remplir tous les groupes possibles ?
import type { Position } from '../positions.ts'
import { isLegend, type Stars } from '../rating/rating.ts'
import { SQUAD, SQUAD_MINIMUMS } from './rules.ts'

/** Poste principal seulement : estimation prudente. */
export type Candidate = { position: Position; stars: Stars }

/**
 * Total d'étoiles du meilleur (direction 1) ou du moins bon (-1) groupe contenant
 * les légendes imposées, ou null si aucun groupe valide n'existe.
 */
function extremeWith(forced: Candidate[], others: Candidate[], direction: 1 | -1): number | null {
  const sorted = [...others].sort((a, b) => direction * (b.stars - a.stars))
  const picked = new Set<Candidate>(forced)
  const outfield = () => [...picked].filter((p) => p.position !== 'GB').length

  const fill = (matches: (p: Candidate) => boolean, count: number) => {
    let have = [...picked].filter(matches).length
    for (const player of sorted) {
      if (have >= count) break
      if (!picked.has(player) && matches(player)) {
        picked.add(player)
        have++
      }
    }
    return have >= count
  }

  if (!fill((p) => p.position === 'GB', SQUAD.goalkeepers)) return null
  for (const { positions, count } of SQUAD_MINIMUMS) {
    if (!fill((p) => positions.includes(p.position), count)) return null
  }
  if (!fill((p) => p.position !== 'GB', SQUAD.outfield)) return null
  // Les légendes imposées peuvent faire déborder un quota.
  const keepers = picked.size - outfield()
  if (keepers !== SQUAD.goalkeepers || outfield() !== SQUAD.outfield) return null

  return [...picked].reduce((total, p) => total + p.stars, 0)
}

/** Totaux d'étoiles extrêmes atteignables, au plus `maxLegends` légendes. */
export function starRange(players: Candidate[]): { min: number; max: number } | null {
  const legends = players.filter((p) => isLegend(p.stars))
  const others = players.filter((p) => !isLegend(p.stars))
  const choices: Candidate[][] = [[]]
  legends.forEach((first, i) => {
    choices.push([first])
    for (const second of legends.slice(i + 1)) choices.push([first, second])
  })

  const totals = (direction: 1 | -1) =>
    choices.flatMap((forced) => extremeWith(forced, others, direction) ?? [])
  const highest = totals(1)
  const lowest = totals(-1)
  return highest.length ? { min: Math.min(...lowest), max: Math.max(...highest) } : null
}

/** Liste des manques, en français. Vide : le club peut être proposé. */
export function findGaps(players: Candidate[]): string[] {
  const gaps: string[] = []
  const need = (label: string, matches: (p: Candidate) => boolean, count: number) => {
    // Seules deux légendes peuvent figurer dans un groupe.
    const found = players.filter(matches)
    const legends = found.filter((p) => isLegend(p.stars)).length
    const usable = found.length - Math.max(0, legends - SQUAD.maxLegends)
    if (usable < count) gaps.push(`${label} : ${usable} sur ${count} nécessaires`)
  }

  need('gardien', (p) => p.position === 'GB', SQUAD.goalkeepers)
  for (const { label, positions, count } of SQUAD_MINIMUMS) {
    need(label, (p) => positions.includes(p.position), count)
  }
  need('joueur de champ', (p) => p.position !== 'GB', SQUAD.outfield)

  const range = starRange(players)
  if (!range) {
    if (!gaps.length) gaps.push('aucun groupe valide possible (trop de légendes à des postes obligatoires)')
    return gaps
  }
  if (range.max < SQUAD.maxTotalStars) {
    gaps.push(`étoiles : le meilleur groupe atteint ${range.max}, il en faut ${SQUAD.maxTotalStars}`)
  }
  if (range.min > SQUAD.minTotalStars) {
    gaps.push(`étoiles : le groupe le plus faible vaut ${range.min}, il faut pouvoir descendre à ${SQUAD.minTotalStars}`)
  }
  return gaps
}
