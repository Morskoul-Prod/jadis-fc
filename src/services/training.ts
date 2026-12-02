import { supabase } from '@/lib/supabase'
import type { TrainingAxis } from '@game/training/training.ts'

export async function fetchTraining(teamId: string, weekId: string) {
  const [levels, choice] = await Promise.all([
    supabase.from('training_levels').select('axis, level').eq('team_id', teamId),
    supabase.from('trainings').select('axis').eq('team_id', teamId).eq('week_id', weekId).maybeSingle(),
  ])
  if (levels.error) throw levels.error
  if (choice.error) throw choice.error
  return {
    levels: Object.fromEntries(levels.data.map((r) => [r.axis, r.level])) as Partial<Record<TrainingAxis, number>>,
    choice: (choice.data?.axis ?? null) as TrainingAxis | null,
  }
}

export async function setTraining(leagueId: string, axis: TrainingAxis) {
  const { error } = await supabase.rpc('set_training', { target_league: leagueId, target_axis: axis })
  if (error) throw error
}
