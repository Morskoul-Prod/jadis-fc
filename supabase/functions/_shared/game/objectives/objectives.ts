// Objectifs (conception §9) : un objectif rempli augmente la chance de tirer une légende à un poste.
import type { Line } from '../positions.ts'

export type ObjectiveKey = 'clean_sheets' | 'goals_scored' | 'losing_streak' | 'quiz_correct'

export type ObjectiveDef = { key: ObjectiveKey; line: Line; target: number; label: string; hint: string }

export const OBJECTIVES: ObjectiveDef[] = [
  { key: 'clean_sheets', line: 'goal', target: 2, label: '2 clean sheets', hint: 'Ne pas encaisser de but dans 2 matchs : plus de chances de croiser une légende dans les buts.' },
  { key: 'goals_scored', line: 'attack', target: 8, label: '8 buts marqués', hint: 'Marquer 8 buts sur la saison : plus de chances de croiser une légende en attaque.' },
  // Accessible aux mal classés : les défaites servent à quelque chose.
  { key: 'losing_streak', line: 'defence', target: 3, label: '3 défaites de suite', hint: 'Une mauvaise série finit par payer : plus de chances de croiser une légende en défense.' },
  { key: 'quiz_correct', line: 'midfield', target: 10, label: '10 bonnes réponses au quiz', hint: 'Répondre juste au quiz du club : plus de chances de croiser une légende au milieu.' },
]

/** Objectifs mis à jour par les résultats de match (le quiz a son propre compteur). */
export const MATCH_OBJECTIVE_KEYS: ObjectiveKey[] = ['clean_sheets', 'goals_scored', 'losing_streak']

export type Progress = Partial<Record<ObjectiveKey, number>>

/** Nouvelle progression après un match. Un objectif rempli ne bouge plus. */
export function updateAfterMatch(current: Progress, match: { goalsFor: number; goalsAgainst: number }): Progress {
  const next: Progress = { ...current }
  const bump = (key: ObjectiveKey, value: number) => {
    const target = OBJECTIVES.find((o) => o.key === key)!.target
    if ((current[key] ?? 0) >= target) return
    next[key] = Math.min(target, value)
  }
  bump('clean_sheets', (current.clean_sheets ?? 0) + (match.goalsAgainst === 0 ? 1 : 0))
  bump('goals_scored', (current.goals_scored ?? 0) + match.goalsFor)
  bump('losing_streak', match.goalsFor < match.goalsAgainst ? (current.losing_streak ?? 0) + 1 : 0)
  return next
}
