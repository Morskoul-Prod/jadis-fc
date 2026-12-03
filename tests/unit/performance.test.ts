import { describe, expect, it } from 'vitest'
import { simulateMatch } from '../../supabase/functions/_shared/game/engine/match.ts'
import { computePerformance, manOfTheMatch } from '../../supabase/functions/_shared/game/performance/performance.ts'
import { LINE_BY_POSITION } from '../../supabase/functions/_shared/game/positions.ts'
import { player, uniformTeam } from '../helpers/teams.ts'

const play = (seed: number, extra = {}) => {
  const home = uniformTeam('A', '4-3-3', 'pressing', 3, extra)
  const away = uniformTeam('B', '4-4-2', 'possession')
  const result = simulateMatch(home, away, seed)
  return { result, home, away, perf: computePerformance(result, { home, away }) }
}

describe('actions et notes des joueurs', () => {
  it('les actions ne changent pas le déroulé du match (mêmes événements, même graine)', () => {
    const home = uniformTeam('A', '4-3-3', 'pressing')
    const away = uniformTeam('B', '4-4-2', 'possession')
    expect(simulateMatch(home, away, 7)).toEqual(simulateMatch(home, away, 7))
  })

  it('buts, passes et arrêts des fiches = ceux des événements', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { result, perf } = play(seed)
      const sum = (key: 'goals' | 'assists' | 'saves') => perf.reduce((s, p) => s + p[key], 0)
      expect(sum('goals')).toBe(result.homeGoals + result.awayGoals)
      expect(sum('assists')).toBe(result.events.filter((e) => e.kind === 'goal' && e.assist).length)
      expect(sum('saves')).toBe(result.events.filter((e) => e.kind === 'save').length)
    }
  })

  it('milieux et défenseurs ont des actions, les attaquants peu, et les notes restent dans 3–10', () => {
    const byLine = { goal: 0, defence: 0, midfield: 0, attack: 0 }
    const ratings: number[] = []
    let best = 0
    for (let seed = 1; seed <= 300; seed++) {
      const { perf } = play(seed)
      for (const p of perf) {
        byLine[LINE_BY_POSITION[p.slot]] += p.tackles + p.interceptions + p.blocks + p.clearances + p.keyPasses
        ratings.push(p.rating)
      }
      best += manOfTheMatch(perf)!.rating
    }
    expect(byLine.defence).toBeGreaterThan(byLine.attack)
    expect(byLine.midfield).toBeGreaterThan(byLine.attack)
    expect(byLine.goal).toBe(0)
    expect(Math.min(...ratings)).toBeGreaterThanOrEqual(3)
    expect(Math.max(...ratings)).toBeLessThanOrEqual(10)
    const mean = ratings.reduce((s, v) => s + v, 0) / ratings.length
    expect(mean).toBeGreaterThan(6)
    expect(mean).toBeLessThan(6.8)
    // L'homme du match sort du lot.
    expect(best / 300).toBeGreaterThan(7.5)
  })

  it('un remplaçant joue depuis son entrée, un sortant jusqu’à sa sortie ; le banc inutilisé n’a pas de ligne', () => {
    const bench = [player('MIL', 3), player('BU', 3), player('GB', 3)]
    const base = uniformTeam('A', '4-3-3', 'pressing', 3, { bench })
    const out = base.starters[9]!
    const team = { ...base, substitutions: [{ out: out.id, in: bench[1]!.id, when: 'minute' as const, minute: 60 }] }
    const away = uniformTeam('B', '4-4-2', 'possession')
    const result = simulateMatch(team, away, 11)
    const perf = computePerformance(result, { home: team, away })
    const sub = result.substitutions.find((s) => s.side === 'home')!
    expect(perf.find((p) => p.playerId === out.id)!.minutes).toBe(sub.minute - 1)
    expect(perf.find((p) => p.playerId === bench[1]!.id)!.minutes).toBe(91 - sub.minute)
    expect(perf.find((p) => p.playerId === bench[0]!.id)).toBeUndefined()
    expect(perf.filter((p) => p.side === 'home').every((p) => p.minutes > 0)).toBe(true)
  })

  it('clean sheet : bonus pour le gardien et les défenseurs, jamais pour qui a joué moins d’une heure', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { perf } = play(seed)
      for (const p of perf) if (p.cleanSheet) expect(p.minutes).toBeGreaterThanOrEqual(60)
    }
  })
})
