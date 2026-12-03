import type { MatchRow } from '@/lib/match'
import { supabase } from '@/lib/supabase'

export async function fetchStandings(leagueId: string) {
  const { data, error } = await supabase.rpc('get_standings', { target_league: leagueId })
  if (error) throw error
  return data
}

export async function fetchWeeks(leagueId: string) {
  const { data, error } = await supabase
    .from('weeks')
    .select('id, number, match_at, drawn_at, played_at, matches(id, home_team_id, away_team_id, home_goals, away_goals, played_at)')
    .eq('league_id', leagueId)
    .order('number')
  if (error) throw error
  return data
}

export async function fetchMatch(matchId: string): Promise<MatchRow | null> {
  const { data, error } = await supabase
    .from('matches')
    .select('id, league_id, week_id, home_team_id, away_team_id, home_goals, away_goals, played_at, stats, events, commentary, weeks(number)')
    .eq('id', matchId)
    .maybeSingle()
  if (error) throw error
  return data as unknown as MatchRow | null
}

/** Compositions des deux équipes : visibles une fois le match joué (RLS). */
export async function fetchMatchLineups(weekId: string, teamIds: string[]) {
  const { data, error } = await supabase
    .from('lineups')
    .select('team_id, formation, style, starters, is_random')
    .eq('week_id', weekId)
    .in('team_id', teamIds)
  if (error) throw error
  const ids = [...new Set(data.flatMap((l) => l.starters))]
  const players = ids.length
    ? await supabase.from('players').select('id, name, position').in('id', ids)
    : { data: [], error: null }
  if (players.error) throw players.error
  return { lineups: data, players: players.data ?? [] }
}

export async function setTestMode(leagueId: string, enabled: boolean) {
  const { error } = await supabase.rpc('set_test_mode', { target_league: leagueId, enabled })
  if (error) throw error
}

/** Mode test : avance le calendrier d'un cran et traite ce qui est dû (Edge Function advance). */
export async function advanceLeague(leagueId: string) {
  const { data, error } = await supabase.functions.invoke('advance', { body: { league: leagueId } })
  if (error) {
    // Le corps de la réponse porte le code d'erreur de la base.
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(body?.error ?? 'advance_failed')
  }
  return data as { draws: number; matches: number; errors: string[] }
}

/** Notes et statistiques de chaque joueur pour un match (RLS : membres de la ligue). */
export async function fetchMatchPlayerStats(matchId: string) {
  const { data, error } = await supabase
    .from('match_player_stats')
    .select(
      'team_id, player_id, player_name, slot, starter, minutes, goals, assists, saves, tackles, interceptions, blocks, clearances, key_passes, goals_conceded, clean_sheet, rating, man_of_the_match',
    )
    .eq('match_id', matchId)
    .order('rating', { ascending: false })
  if (error) throw error
  return data
}

/** Cumuls de saison par joueur pour toute la ligue ; le client en tire les classements (ligue ou équipe). */
export async function fetchLeagueStats(leagueId: string) {
  const { data, error } = await supabase.rpc('league_player_stats', { target_league: leagueId })
  if (error) throw error
  return data as unknown as import('@/lib/stats').PlayerSeasonStats[]
}
