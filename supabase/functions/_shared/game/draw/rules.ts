// Règles du groupe hebdomadaire (docs/conception.md §5).
import type { Position } from '../positions.ts'

export const SQUAD = {
  goalkeepers: 2,
  outfield: 14,
  maxLegends: 2,
  minTotalStars: 34,
  maxTotalStars: 46,
} as const

/** Minimums garantis parmi les joueurs de champ. L'ordre compte : le plus précis d'abord. */
export const SQUAD_MINIMUMS: { label: string; positions: Position[]; count: number }[] = [
  { label: 'arrière droit (DD)', positions: ['DD'], count: 1 },
  { label: 'arrière gauche (DG)', positions: ['DG'], count: 1 },
  { label: 'défenseur central (DC)', positions: ['DC'], count: 2 },
  { label: 'défenseur', positions: ['DD', 'DC', 'DG'], count: 4 },
  { label: 'milieu (MIL)', positions: ['MIL'], count: 3 },
  { label: 'avant-centre (BU)', positions: ['BU'], count: 1 },
  { label: 'ailier (AIL)', positions: ['AIL'], count: 2 },
  { label: 'attaquant (AIL ou BU)', positions: ['AIL', 'BU'], count: 3 },
]

/** Nombre de légendes tirées en plus des protégés : même loi pour tous les clubs. */
export const LEGEND_ODDS = { none: 0.6, one: 0.32 } as const // le reste : deux

/** Semaines types : elles gonflent une ligne et améliorent sa qualité. */
export const WEEK_PROFILES = ['balanced', 'concrete', 'fire', 'midfield'] as const
export type WeekProfile = (typeof WEEK_PROFILES)[number]

/** Par objectif rempli : chance de tirer en plus une légende à la ligne de l'objectif (conception §9). */
export const OBJECTIVE_LEGEND_CHANCE = 0.2
