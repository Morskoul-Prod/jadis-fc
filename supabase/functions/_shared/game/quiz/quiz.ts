// Quiz quotidien (conception §11) : effets sur le prochain match, bots.
import { createRng } from '../random.ts'

export const QUIZ = {
  seconds: 20,
  /** Marge côté serveur pour la latence du réseau. */
  graceSeconds: 2,
  correct: 0.005,
  wrong: -0.0025,
  /** Taux de réussite fixé des robots. */
  botSuccessRate: 0.5,
  questionsPerWeek: 7,
} as const

export const quizDelta = (correct: boolean) => (correct ? QUIZ.correct : QUIZ.wrong)

/** Effet cumulé des 7 questions d'une semaine pour un robot (graine = semaine + équipe). */
export function botQuizBonus(seed: number): number {
  const rng = createRng(seed)
  let total = 0
  for (let i = 0; i < QUIZ.questionsPerWeek; i++) total += quizDelta(rng() < QUIZ.botSuccessRate)
  return Math.round(total * 10000) / 10000
}
