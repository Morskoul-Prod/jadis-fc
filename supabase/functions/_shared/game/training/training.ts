// Entraînement (conception §10) : un axe par semaine, des niveaux collectifs sur 100.
export const TRAINING_AXES = ['defence', 'midfield', 'attack', 'fitness'] as const
export type TrainingAxis = (typeof TRAINING_AXES)[number]
export type TrainingLevels = Record<TrainingAxis, number>

export const TRAINING_GAIN = 5
export const TRAINING_MAX = 100

export const TRAINING_LABELS: Record<TrainingAxis, string> = {
  defence: 'Défense',
  midfield: 'Milieu',
  attack: 'Attaque',
  fitness: 'Condition physique',
}

export const TRAINING_HINTS: Record<TrainingAxis, string> = {
  defence: 'Une défense plus solide pèse dans chaque duel.',
  midfield: 'Le milieu gagne la bataille du ballon.',
  attack: 'Une attaque plus tranchante crée plus d’occasions.',
  fitness: 'Moins de fatigue en fin de match, surtout en pressing.',
}

export const emptyLevels = (): TrainingLevels => ({ defence: 0, midfield: 0, attack: 0, fitness: 0 })

/** Ajoute le gain de la semaine à l'axe choisi (plafonné à 100). */
export function applyTraining(levels: Partial<TrainingLevels>, axis: TrainingAxis | null): TrainingLevels {
  const next = { ...emptyLevels(), ...levels }
  if (axis) next[axis] = Math.min(TRAINING_MAX, next[axis] + TRAINING_GAIN)
  return next
}
