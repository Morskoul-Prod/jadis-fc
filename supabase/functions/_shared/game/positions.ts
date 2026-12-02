// Même liste et même ordre que le type SQL player_position.
export const POSITIONS = ['GB', 'DD', 'DC', 'DG', 'MIL', 'AIL', 'BU'] as const
export type Position = (typeof POSITIONS)[number]

export type Line = 'goal' | 'defence' | 'midfield' | 'attack'

export const LINE_BY_POSITION: Record<Position, Line> = {
  GB: 'goal',
  DD: 'defence',
  DC: 'defence',
  DG: 'defence',
  MIL: 'midfield',
  AIL: 'attack',
  BU: 'attack',
}

export const POSITION_NAMES: Record<Position, string> = {
  GB: 'Gardien',
  DD: 'Arrière droit',
  DC: 'Défenseur central',
  DG: 'Arrière gauche',
  MIL: 'Milieu',
  AIL: 'Ailier',
  BU: 'Avant-centre',
}
