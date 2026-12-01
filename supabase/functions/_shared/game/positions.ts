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
