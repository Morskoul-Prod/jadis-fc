import type { SubstitutionRule } from '@game/lineup/substitutions.ts'
import type { Line } from '@game/positions.ts'
import type { MyMystery, MysterySwap } from '@/lib/mystery'
import type { MySquad } from '@/lib/squad'
import { supabase } from '@/lib/supabase'

/** Groupe de la dernière semaine tirée (ou de la semaine demandée) ; null avant le premier tirage. */
export async function fetchMySquad(leagueId: string, weekNumber?: number): Promise<MySquad | null> {
  const { data, error } = await supabase.rpc('my_squad', { target_league: leagueId, target_number: weekNumber })
  if (error) throw error
  return data as unknown as MySquad | null
}

/** Marque la pochette de la semaine comme ouverte (une seule fois, tous appareils). */
export async function openPack(leagueId: string, weekId: string) {
  const { error } = await supabase.rpc('open_pack', { target_league: leagueId, target_week: weekId })
  if (error) throw error
}

export async function setProtection(leagueId: string, playerId: string) {
  const { error } = await supabase.rpc('set_protection', { target_league: leagueId, target_player: playerId })
  if (error) throw error
}

export async function clearProtection(leagueId: string, line: Line) {
  const { error } = await supabase.rpc('clear_protection', { target_league: leagueId, target_line: line })
  if (error) throw error
}

export async function saveLineup(leagueId: string, formation: string, style: string, starters: string[], substitutions: SubstitutionRule[] = []) {
  const { error } = await supabase.rpc('save_lineup', {
    target_league: leagueId,
    target_formation: formation,
    target_style: style as 'pressing',
    target_starters: starters,
    target_substitutions: substitutions,
  })
  if (error) throw error
}

/** État de la carte mystère de la semaine en cours ; null avant le premier tirage. */
export async function fetchMyMystery(leagueId: string): Promise<MyMystery | null> {
  const { data, error } = await supabase.rpc('my_mystery', { target_league: leagueId })
  if (error) throw error
  return data as unknown as MyMystery | null
}

/** Échange un joueur du groupe contre sa carte mystère : le résultat est définitif. */
export async function openMysteryCard(leagueId: string, playerId: string): Promise<MysterySwap> {
  const { data, error } = await supabase.rpc('open_mystery_card', { target_league: leagueId, target_player: playerId })
  if (error) throw error
  return data as unknown as MysterySwap
}
