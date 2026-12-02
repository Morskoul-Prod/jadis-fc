import type { MatchEvent } from '@game/engine/match.ts'

export type MatchStats = {
  possession: { home: number; away: number }
  shots: { home: number; away: number }
  onTarget: { home: number; away: number }
}
export type MatchCommentary = { headline: string; lines: { minute: number; text: string }[] }
export type { MatchEvent }

/** Ligne de matchs telle que lue par le client (les colonnes JSON sont typées ici, pas par Supabase). */
export type MatchRow = {
  id: string
  league_id: string
  week_id: string
  home_team_id: string
  away_team_id: string
  home_goals: number | null
  away_goals: number | null
  played_at: string | null
  stats: MatchStats | null
  events: MatchEvent[] | null
  commentary: MatchCommentary | null
  weeks: { number: number } | null
}
