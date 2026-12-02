import { supabase } from '@/lib/supabase'

export type QuizState = {
  status: 'none' | 'ready' | 'running' | 'answered' | 'expired'
  day?: string
  /** Somme des effets du quiz sur le prochain match (ex. 0,005). */
  week_bonus?: number
  remaining_ms?: number | null
  question?: string | null
  choices?: string[] | null
  result?: { correct: boolean; choice: number; correct_index: number; correct_answer: string; delta: number } | null
}

async function call(name: 'quiz_today' | 'quiz_start', leagueId: string) {
  const { data, error } = await supabase.rpc(name, { target_league: leagueId })
  if (error) throw error
  return data as unknown as QuizState
}

export const fetchQuiz = (leagueId: string) => call('quiz_today', leagueId)
export const startQuiz = (leagueId: string) => call('quiz_start', leagueId)

export async function answerQuiz(leagueId: string, choice: number) {
  const { data, error } = await supabase.rpc('quiz_answer', { target_league: leagueId, target_choice: choice })
  if (error) throw error
  return data as unknown as QuizState
}
