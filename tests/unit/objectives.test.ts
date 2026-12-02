import { describe, expect, it } from 'vitest'
import { drawSquad, type DrawPlayer } from '../../supabase/functions/_shared/game/draw/draw.ts'
import { OBJECTIVES, updateAfterMatch } from '../../supabase/functions/_shared/game/objectives/objectives.ts'
import { LINE_BY_POSITION, type Position } from '../../supabase/functions/_shared/game/positions.ts'
import type { Stars } from '../../supabase/functions/_shared/game/rating/rating.ts'

describe('objectifs', () => {
  it('définit les quatre premiers objectifs de la conception', () => {
    expect(OBJECTIVES.map((o) => [o.key, o.line, o.target])).toEqual([
      ['clean_sheets', 'goal', 2],
      ['goals_scored', 'attack', 8],
      ['losing_streak', 'defence', 3],
      ['quiz_correct', 'midfield', 10],
    ])
  })

  it('compte les clean sheets et les buts', () => {
    let p = updateAfterMatch({}, { goalsFor: 2, goalsAgainst: 0 })
    expect(p).toMatchObject({ clean_sheets: 1, goals_scored: 2, losing_streak: 0 })
    p = updateAfterMatch(p, { goalsFor: 1, goalsAgainst: 1 })
    expect(p).toMatchObject({ clean_sheets: 1, goals_scored: 3 })
    p = updateAfterMatch(p, { goalsFor: 0, goalsAgainst: 0 })
    expect(p.clean_sheets).toBe(2)
  })

  it('suit la série de défaites et la remet à zéro', () => {
    let p = updateAfterMatch({}, { goalsFor: 0, goalsAgainst: 1 })
    p = updateAfterMatch(p, { goalsFor: 0, goalsAgainst: 3 })
    expect(p.losing_streak).toBe(2)
    expect(updateAfterMatch(p, { goalsFor: 1, goalsAgainst: 1 }).losing_streak).toBe(0)
    expect(updateAfterMatch(p, { goalsFor: 0, goalsAgainst: 2 }).losing_streak).toBe(3)
  })

  it('un objectif rempli ne redescend pas et ne dépasse pas sa cible', () => {
    const done = { losing_streak: 3, goals_scored: 8 }
    const next = updateAfterMatch(done, { goalsFor: 5, goalsAgainst: 0 })
    expect(next.losing_streak).toBe(3)
    expect(next.goals_scored).toBe(8)
  })
})

describe('bonus de légende des objectifs', () => {
  const shape: Record<Position, number[]> = {
    GB: [2, 2, 3, 1, 1], DD: [2, 3, 3, 1, 0], DC: [4, 5, 5, 2, 1], DG: [2, 3, 3, 1, 0],
    MIL: [4, 6, 6, 2, 2], AIL: [3, 3, 3, 1, 1], BU: [3, 4, 4, 2, 1],
  }
  const pool: DrawPlayer[] = []
  for (const [position, counts] of Object.entries(shape) as [Position, number[]][]) {
    counts.forEach((count, i) => {
      for (let n = 0; n < count; n++) pool.push({ id: `${position}-${i + 1}-${n}`, position, stars: (i + 1) as Stars })
    })
  }
  const byId = new Map(pool.map((p) => [p.id, p]))

  const stats = (boost: ('goal' | 'defence' | 'midfield' | 'attack')[]) => {
    let legends = 0
    let inLine = 0
    const runs = 800
    for (let seed = 1; seed <= runs; seed++) {
      const r = drawSquad({ pool, targetTotal: 42, seed, legendBoostLines: boost })!
      legends += r.legendIds.length > 0 ? 1 : 0
      inLine += r.legendIds.some((id) => LINE_BY_POSITION[byId.get(id)!.position] === 'goal') ? 1 : 0
    }
    return { legends: legends / runs, goalLegends: inLine / runs }
  }

  it('augmente la chance d’une légende, surtout à la ligne de l’objectif', () => {
    const base = stats([])
    const boosted = stats(['goal'])
    expect(boosted.legends).toBeGreaterThan(base.legends)
    expect(boosted.goalLegends).toBeGreaterThan(base.goalLegends + 0.05)
  })

  it('sans bonus, le tirage est identique à avant (même graine, même groupe)', () => {
    expect(drawSquad({ pool, targetTotal: 40, seed: 5 })).toEqual(drawSquad({ pool, targetTotal: 40, seed: 5, legendBoostLines: [] }))
  })

  it('respecte toujours le plafond de deux légendes et le total', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = drawSquad({ pool, targetTotal: 44, seed, legendBoostLines: ['goal', 'attack', 'defence', 'midfield'] })!
      expect(r.legendIds.length).toBeLessThanOrEqual(2)
      expect(r.total).toBe(44)
    }
  })
})
