import { supabase } from '@/lib/supabase'

/** La RLS limite déjà le résultat aux ligues dont on est membre. */
export async function fetchMyLeagues() {
  const { data, error } = await supabase
    .from('leagues')
    .select('id, name, status, teams(id)')
    .order('created_at')
  if (error) throw error
  return data
}

export async function fetchLeague(id: string) {
  const { data, error } = await supabase
    .from('leagues')
    .select(
      'id, name, status, invite_code, owner_id, test_mode, teams(id, name, manager_id, club_id, logo_id, is_bot, created_at, profiles!teams_manager_id_fkey(username))',
    )
    .eq('id', id)
    .order('created_at', { referencedTable: 'teams' })
    .maybeSingle()
  if (error) throw error
  return data
}

export async function fetchClubs() {
  const { data, error } = await supabase
    .from('clubs')
    .select('id, name, primary_color, secondary_color')
    .eq('playable', true)
    .order('name')
  if (error) throw error
  return data
}

export async function fetchLogos() {
  const { data, error } = await supabase
    .from('club_logos')
    .select('id, club_id, path, label, year_from, is_current, author, license, is_free')
    .order('year_from', { ascending: false, nullsFirst: true })
  if (error) throw error
  return data
}

export async function chooseLogo(leagueId: string, logoId: string) {
  const { error } = await supabase.rpc('choose_logo', { target_league: leagueId, target_logo: logoId })
  if (error) throw error
}

export async function createLeague(leagueName: string, teamName: string) {
  const { data, error } = await supabase.rpc('create_league', {
    league_name: leagueName,
    team_name: teamName,
  })
  if (error) throw error
  return data
}

export async function joinLeague(code: string, teamName: string) {
  const { data, error } = await supabase.rpc('join_league', { code, team_name: teamName })
  if (error) throw error
  return data
}

export async function chooseClub(leagueId: string, clubId: string) {
  const { error } = await supabase.rpc('choose_club', { target_league: leagueId, target_club: clubId })
  if (error) throw error
}

export async function startSeason(leagueId: string) {
  const { error } = await supabase.rpc('start_season', { target_league: leagueId })
  if (error) throw error
}
