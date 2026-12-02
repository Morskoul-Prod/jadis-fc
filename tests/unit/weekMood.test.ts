import { describe, expect, it } from 'vitest'
import { weekMood } from '../../src/lib/weekMood.ts'
import type { Position } from '../../supabase/functions/_shared/game/positions.ts'

let n = 0
const group = (positions: Position[], stars = 2) => positions.map((position) => ({ player_id: `p${++n}`, position, stars }))
const keepers: Position[] = ['GB', 'GB']

describe('message de la semaine', () => {
  it('beaucoup de défenseurs, peu d’attaquants : béton', () => {
    const mood = weekMood(group([...keepers, 'DD', 'DD', 'DC', 'DC', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'MIL', 'AIL', 'AIL', 'BU']))
    expect(mood.kind).toBe('concrete')
    expect(mood.counts).toEqual({ defence: 7, midfield: 4, attack: 3 })
    expect(mood.title).toMatch(/béton/)
  })

  it('beaucoup d’attaquants : feu', () => {
    const mood = weekMood(group([...keepers, 'DD', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'MIL', 'AIL', 'AIL', 'AIL', 'BU', 'BU', 'BU']))
    expect(mood.kind).toBe('fire')
  })

  it('milieu blindé : possession', () => {
    const mood = weekMood(group([...keepers, 'DD', 'DC', 'DC', 'DG', 'DC', 'MIL', 'MIL', 'MIL', 'MIL', 'MIL', 'MIL', 'AIL', 'AIL', 'BU']))
    expect(mood.kind).toBe('midfield')
  })

  it('sinon équilibré, et conseille une formation qui colle au groupe', () => {
    const mood = weekMood(group([...keepers, 'DD', 'DC', 'DC', 'DG', 'DC', 'MIL', 'MIL', 'MIL', 'MIL', 'MIL', 'AIL', 'AIL', 'BU', 'BU']))
    expect(mood.kind).toBe('balanced')
    const fiveBack = weekMood(group([...keepers, 'DD', 'DC', 'DC', 'DC', 'DG', 'DC', 'DD', 'MIL', 'MIL', 'MIL', 'BU', 'BU', 'BU', 'BU'], 3))
    expect(fiveBack.formation).toBe('5-3-2')
  })
})
