// Adéquation d'un joueur à une place : le hors-poste coûte de la force (conception §10).
import { LINE_BY_POSITION, type Line, type Position } from '../positions.ts'

export type FitKind = 'exact' | 'secondary' | 'sameLine' | 'adjacent' | 'far' | 'goalkeeper'

export const FIT_FACTOR: Record<FitKind, number> = {
  exact: 1,
  secondary: 0.92,
  sameLine: 0.85,
  adjacent: 0.7,
  far: 0.55,
  // Joueur de champ dans les buts, ou gardien dans le champ : malus très lourd.
  goalkeeper: 0.1,
}

const LINE_ORDER: Line[] = ['defence', 'midfield', 'attack']

export type Placeable = { position: Position; secondary_positions?: readonly Position[] }

export function fitKind(player: Placeable, slot: Position): FitKind {
  if (player.position === slot) return 'exact'
  if (player.secondary_positions?.includes(slot)) return 'secondary'
  if ((player.position === 'GB') !== (slot === 'GB')) return 'goalkeeper'
  const [a, b] = [LINE_BY_POSITION[player.position], LINE_BY_POSITION[slot]]
  if (a === b) return 'sameLine'
  return Math.abs(LINE_ORDER.indexOf(a) - LINE_ORDER.indexOf(b)) === 1 ? 'adjacent' : 'far'
}

export const fitFactor = (player: Placeable, slot: Position) => FIT_FACTOR[fitKind(player, slot)]

export const FIT_LABELS: Record<FitKind, string> = {
  exact: 'à son poste',
  secondary: 'poste secondaire',
  sameLine: 'même ligne',
  adjacent: 'hors poste',
  far: 'très hors poste',
  goalkeeper: 'gardien / champ inversés',
}
