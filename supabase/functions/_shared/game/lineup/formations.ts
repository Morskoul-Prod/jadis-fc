// Formations et styles (conception §10).
import type { Line, Position } from '../positions.ts'
import { LINE_BY_POSITION } from '../positions.ts'

export const FORMATION_IDS = ['4-3-3', '4-4-2', '3-5-2', '5-3-2', '4-5-1'] as const
export type FormationId = (typeof FORMATION_IDS)[number]

/** Les 11 places, dans l'ordre : le gardien d'abord, puis défense, milieu, attaque. */
export const FORMATIONS: Record<FormationId, Position[]> = {
  '4-3-3': ['GB', 'DD', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'AIL', 'BU', 'AIL'],
  '4-4-2': ['GB', 'DD', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'MIL', 'BU', 'BU'],
  '3-5-2': ['GB', 'DC', 'DC', 'DC', 'MIL', 'MIL', 'MIL', 'MIL', 'MIL', 'BU', 'BU'],
  '5-3-2': ['GB', 'DD', 'DC', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'BU', 'BU'],
  '4-5-1': ['GB', 'DD', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'MIL', 'MIL', 'BU'],
}

export const STYLES = ['pressing', 'possession', 'low_block', 'counter'] as const
export type Style = (typeof STYLES)[number]

export const STYLE_LABELS: Record<Style, string> = {
  pressing: 'Pressing haut',
  possession: 'Possession',
  low_block: 'Bloc bas',
  counter: 'Contre-attaque',
}

/** Chaque style a l'avantage sur le suivant : pressing > possession > bloc bas > contre > pressing. */
export const STYLE_BEATS: Record<Style, Style> = {
  pressing: 'possession',
  possession: 'low_block',
  low_block: 'counter',
  counter: 'pressing',
}

export function slotCountByLine(formation: FormationId): Record<Line, number> {
  const counts: Record<Line, number> = { goal: 0, defence: 0, midfield: 0, attack: 0 }
  for (const position of FORMATIONS[formation]) counts[LINE_BY_POSITION[position]]++
  return counts
}
