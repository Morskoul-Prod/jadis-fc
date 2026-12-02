import { describe, expect, it } from 'vitest'
import { drawSquad, type DrawPlayer } from '../../supabase/functions/_shared/game/draw/draw.ts'
import { findGaps } from '../../supabase/functions/_shared/game/draw/gaps.ts'
import { excludedFor, resolveProtections } from '../../supabase/functions/_shared/game/draw/protections.ts'
import { SQUAD, SQUAD_MINIMUMS } from '../../supabase/functions/_shared/game/draw/rules.ts'
import { createRng } from '../../supabase/functions/_shared/game/random.ts'
import { LINE_BY_POSITION, type Position } from '../../supabase/functions/_shared/game/positions.ts'
import type { Stars } from '../../supabase/functions/_shared/game/rating/rating.ts'

/** Répartition de Brest (essai à blanc de l'import) : [1★, 2★, 3★, 4★, 5★] par poste. */
const BREST: Record<Position, number[]> = {
  GB: [2, 1, 6, 3, 2],
  DD: [1, 4, 4, 1, 0],
  DC: [11, 14, 11, 3, 5],
  DG: [1, 7, 1, 1, 0],
  MIL: [11, 18, 10, 6, 7],
  AIL: [6, 3, 3, 4, 0],
  BU: [10, 9, 7, 7, 1],
}

function makePool(shape: Record<Position, number[]>, prefix = 'p'): DrawPlayer[] {
  const pool: DrawPlayer[] = []
  for (const [position, counts] of Object.entries(shape) as [Position, number[]][]) {
    counts.forEach((count, i) => {
      for (let n = 0; n < count; n++) pool.push({ id: `${prefix}-${position}-${i + 1}-${n}`, position, stars: (i + 1) as Stars })
    })
  }
  return pool
}

const pool = makePool(BREST)
const byId = new Map(pool.map((p) => [p.id, p]))

function expectValid(ids: string[], total: number, target: number) {
  const squad = ids.map((id) => byId.get(id)!)
  expect(new Set(ids).size).toBe(16)
  expect(squad.filter((p) => p.position === 'GB')).toHaveLength(SQUAD.goalkeepers)
  expect(squad.filter((p) => p.stars >= 4).length).toBeLessThanOrEqual(SQUAD.maxLegends)
  for (const m of SQUAD_MINIMUMS) {
    expect(squad.filter((p) => m.positions.includes(p.position)).length).toBeGreaterThanOrEqual(m.count)
  }
  expect(squad.reduce((sum, p) => sum + p.stars, 0)).toBe(total)
  expect(total).toBe(target)
}

describe('tirage du groupe', () => {
  it('le pool de test est jouable', () => {
    expect(findGaps(pool)).toEqual([])
  })

  it('donne un groupe valide au total exact, quelle que soit la graine et le total', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const target = SQUAD.minTotalStars + (seed % (SQUAD.maxTotalStars - SQUAD.minTotalStars + 1))
      const result = drawSquad({ pool, targetTotal: target, seed })
      expect(result, `graine ${seed}, total ${target}`).not.toBeNull()
      expectValid(result!.playerIds, result!.total, target)
    }
  })

  it('est reproductible avec la même graine et varie avec une autre', () => {
    const a = drawSquad({ pool, targetTotal: 40, seed: 7 })
    const b = drawSquad({ pool, targetTotal: 40, seed: 7 })
    const c = drawSquad({ pool, targetTotal: 40, seed: 8 })
    expect(a).toEqual(b)
    expect(c!.playerIds).not.toEqual(a!.playerIds)
  })

  it('garde les protégés dans le groupe, comptés dans le total', () => {
    const keeper = pool.find((p) => p.position === 'GB' && p.stars === 2)!
    const striker = pool.find((p) => p.position === 'BU' && p.stars === 5)!
    for (let seed = 1; seed <= 100; seed++) {
      const result = drawSquad({ pool, targetTotal: 42, seed, protectedIds: [keeper.id, striker.id] })!
      expect(result.playerIds).toContain(keeper.id)
      expect(result.playerIds).toContain(striker.id)
      expectValid(result.playerIds, result.total, 42)
    }
  })

  it('refuse deux protégés sur la même ligne', () => {
    const [a, b] = pool.filter((p) => p.position === 'DC')
    expect(() => drawSquad({ pool, targetTotal: 40, seed: 1, protectedIds: [a!.id, b!.id] })).toThrow()
  })

  it('ne tire jamais un joueur exclu', () => {
    const excluded = pool.filter((p) => p.stars >= 3 && p.position === 'MIL').map((p) => p.id)
    for (let seed = 1; seed <= 50; seed++) {
      const result = drawSquad({ pool, targetTotal: 40, seed, excludedIds: excluded })!
      expect(result.playerIds.some((id) => excluded.includes(id))).toBe(false)
    }
  })

  it('les légendes sortent aussi souvent quel que soit le club', () => {
    // Même répartition sauf le nombre de légendes : 3 fois plus de légendes dans le second club.
    const rich = makePool({
      ...BREST,
      DC: [11, 14, 11, 9, 15],
      MIL: [11, 18, 10, 18, 21],
      BU: [10, 9, 7, 21, 3],
    })
    const rate = (p: DrawPlayer[]) => {
      let withLegend = 0
      const runs = 600
      for (let seed = 1; seed <= runs; seed++) {
        const result = drawSquad({ pool: p, targetTotal: 44, seed })!
        if (result.legendIds.length > 0) withLegend++
      }
      return withLegend / runs
    }
    const [a, b] = [rate(pool), rate(rich)]
    expect(Math.abs(a - b)).toBeLessThan(0.08)
    expect(a).toBeGreaterThan(0.25)
    expect(a).toBeLessThan(0.55)
  })

  it('varie la répartition par ligne d’une semaine à l’autre', () => {
    const shapes = new Set<string>()
    for (let seed = 1; seed <= 200; seed++) {
      const result = drawSquad({ pool, targetTotal: 40, seed })!
      const counts: Record<string, number> = {}
      for (const id of result.playerIds) counts[LINE_BY_POSITION[byId.get(id)!.position]] = (counts[LINE_BY_POSITION[byId.get(id)!.position]] ?? 0) + 1
      shapes.add(JSON.stringify(counts))
    }
    expect(shapes.size).toBeGreaterThan(5)
  })

  it('renvoie null quand le total est hors d’atteinte', () => {
    expect(drawSquad({ pool, targetTotal: 5, seed: 1 })).toBeNull()
  })
})

describe('protégés exclusifs entre équipes du même club', () => {
  const req = (teamId: string, standing: number | null, playerId = 'x', clubId = 'brest') =>
    ({ teamId, clubId, playerId, line: 'attack' as const, standing })

  it('le moins bien classé l’emporte', () => {
    const { accepted, refused } = resolveProtections([req('a', 1), req('b', 5), req('c', 3)], createRng(1))
    expect(accepted.map((r) => r.teamId)).toEqual(['b'])
    expect(refused.map((r) => r.teamId).sort()).toEqual(['a', 'c'])
  })

  it('tire au sort la première semaine, de façon reproductible', () => {
    const winners = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const out = resolveProtections([req('a', null), req('b', null)], createRng(seed))
      expect(out.accepted).toHaveLength(1)
      winners.add(out.accepted[0]!.teamId)
      expect(resolveProtections([req('a', null), req('b', null)], createRng(seed))).toEqual(out)
    }
    expect(winners.size).toBe(2)
  })

  it('ne confond ni les joueurs ni les clubs', () => {
    const out = resolveProtections([req('a', 1, 'x'), req('b', 2, 'y'), req('c', 3, 'x', 'autre')], createRng(1))
    expect(out.refused).toEqual([])
  })

  it('refuse deux protégés sur la même ligne pour une équipe', () => {
    expect(() => resolveProtections([req('a', 1, 'x'), req('a', 1, 'y')], createRng(1))).toThrow()
  })

  it('exclut des autres équipes du club les protégés acceptés', () => {
    const { accepted } = resolveProtections([req('a', 1, 'x'), req('b', 2, 'y')], createRng(1))
    expect(excludedFor('a', 'brest', accepted)).toEqual(['y'])
    expect(excludedFor('c', 'brest', accepted).sort()).toEqual(['x', 'y'])
    expect(excludedFor('c', 'autre', accepted)).toEqual([])
  })
})
