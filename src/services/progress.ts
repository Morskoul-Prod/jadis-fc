import type { SquadCard } from '@/lib/squad'
import { supabase } from '@/lib/supabase'

export type AlbumEntry = {
  club_id: string
  player_id: string
  name: string
  position: SquadCard['position']
  stars: number
  photo_url: string | null
  photo_author: string | null
  photo_license: string | null
  first_seen_at: string
  acquired: boolean
}

export async function fetchAlbum(): Promise<AlbumEntry[]> {
  const { data, error } = await supabase.rpc('my_album')
  if (error) throw error
  return data as unknown as AlbumEntry[]
}

export type RecallableLegend = SquadCard & { recalled: boolean }

export async function fetchAcquiredLegends(leagueId: string): Promise<RecallableLegend[]> {
  const { data, error } = await supabase.rpc('my_acquired_legends', { target_league: leagueId })
  if (error) throw error
  return data as unknown as RecallableLegend[]
}

export async function fetchObjectiveProgress(teamId: string) {
  const { data, error } = await supabase
    .from('objective_progress')
    .select('key, progress, target, completed_at')
    .eq('team_id', teamId)
  if (error) throw error
  return data
}

export async function fetchHonours() {
  const { data, error } = await supabase
    .from('honours')
    .select('id, kind, created_at, leagues(name), clubs(name)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}
