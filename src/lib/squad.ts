// Types et libellés du groupe de la semaine (réponse de la fonction my_squad).
import type { SubstitutionRule } from '@game/lineup/substitutions.ts'
import { LINE_BY_POSITION, POSITION_NAMES, type Line, type Position } from '@game/positions.ts'

export type SquadCard = {
  player_id: string
  name: string
  position: Position
  secondary_positions: Position[]
  stars: number
  trait: string | null
  photo_url: string | null
  photo_author: string | null
  photo_license: string | null
  is_protected: boolean
  consecutive_weeks: number
  years: string | null
  /** Matchs joués au club (somme des passages). */
  appearances: number
  /** Semaines de suite comme titulaire avant ce match. */
  form_streak: number
}

export type MySquad = {
  team_id: string
  profile: string | null
  /** Moment où le manager a ouvert la pochette du tirage ; null tant qu'elle est scellée. */
  pack_opened_at: string | null
  week: { id: string; number: number; star_total: number; match_at: string; draw_at: string; played: boolean }
  cards: SquadCard[]
  protections: { line: Line; player_id: string }[]
  lineup: { formation: string; style: string; starters: string[]; substitutions?: SubstitutionRule[] } | null
}

export const POSITION_LABELS = POSITION_NAMES

export const LINE_LABELS: Record<Line, string> = {
  goal: 'Gardiens',
  defence: 'Défense',
  midfield: 'Milieu',
  attack: 'Attaque',
}
export const LINES: Line[] = ['goal', 'defence', 'midfield', 'attack']

export const PROFILE_LABELS: Record<string, string> = {
  balanced: 'Semaine équilibrée',
  concrete: 'Semaine béton',
  fire: 'Semaine de feu',
  midfield: 'Semaine milieu',
}

export const LEGEND_STARS = 4
export const isLegendCard = (card: { stars: number }) => card.stars >= LEGEND_STARS
export const lineOf = (position: Position): Line => LINE_BY_POSITION[position]

export function formatMatchDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso))
}
