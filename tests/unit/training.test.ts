import { describe, expect, it } from 'vitest'
import { applyTraining, emptyLevels, TRAINING_GAIN, TRAINING_MAX } from '../../supabase/functions/_shared/game/training/training.ts'

describe('entraînement', () => {
  it('ajoute un gain à l’axe choisi seulement', () => {
    expect(applyTraining(emptyLevels(), 'attack')).toEqual({ defence: 0, midfield: 0, attack: TRAINING_GAIN, fitness: 0 })
    expect(applyTraining({ attack: 10, fitness: 3 }, 'fitness')).toMatchObject({ attack: 10, fitness: 3 + TRAINING_GAIN })
  })
  it('plafonne à 100 et ignore l’absence de choix', () => {
    expect(applyTraining({ defence: 98 }, 'defence').defence).toBe(TRAINING_MAX)
    expect(applyTraining({ defence: 40 }, null)).toEqual({ defence: 40, midfield: 0, attack: 0, fitness: 0 })
  })
})
