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
  { label: 'attaquant (AIL ou BU)', positions: ['AIL', 'BU'], count: 2 },
]
