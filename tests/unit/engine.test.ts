import { describe, expect, it } from 'vitest'
import { commentate } from '../../supabase/functions/_shared/game/engine/commentary.ts'
import { simulateMatch, type EngineTeam } from '../../supabase/functions/_shared/game/engine/match.ts'
import { FORMATION_IDS, STYLES } from '../../supabase/functions/_shared/game/lineup/formations.ts'
import { randomLineup } from '../../supabase/functions/_shared/game/lineup/lineup.ts'
import type { Position } from '../../supabase/functions/_shared/game/positions.ts'
import { player, uniformTeam } from '../helpers/teams.ts'

const RUNS = 3000

/** Probabilités de victoire et de nul de A face à B, domicile et extérieur alternés. */
function versus(a: () => EngineTeam, b: () => EngineTeam, runs = RUNS) {
  let wins = 0
  let draws = 0
  let goals = 0
  for (let i = 0; i < runs; i++) {
    const swap = i % 2 === 1
    const r = swap ? simulateMatch(b(), a(), i + 1) : simulateMatch(a(), b(), i + 1)
    const [ga, gb] = swap ? [r.awayGoals, r.homeGoals] : [r.homeGoals, r.awayGoals]
    goals += ga + gb
    if (ga > gb) wins++
    else if (ga === gb) draws++
  }
  return { win: wins / runs, points: (wins + draws / 2) / runs, goals: goals / runs }
}

const reference = () => uniformTeam('B', '4-4-2', 'possession')

describe('moteur de match', () => {
  it('même graine, même résultat ; autre graine, autre match', () => {
    const [a, b] = [uniformTeam('A', '4-3-3', 'pressing'), uniformTeam('B', '5-3-2', 'counter')]
    const run = (seed: number) => simulateMatch(a, b, seed)
    expect(run(42)).toEqual(run(42))
    expect(JSON.stringify(run(43))).not.toEqual(JSON.stringify(run(42)))
  })

  it('refuse une équipe qui n’a pas onze titulaires', () => {
    const team = uniformTeam('A', '4-4-2', 'possession')
    team.starters.pop()
    expect(() => simulateMatch(team, reference(), 1)).toThrow()
  })

  it('cohérence : score = buts des événements, tirs ≥ cadrés ≥ buts', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const r = simulateMatch(uniformTeam('A', '4-3-3', 'pressing'), uniformTeam('B', '3-5-2', 'low_block'), seed)
      expect(r.events.filter((e) => e.side === 'home' && e.kind === 'goal')).toHaveLength(r.homeGoals)
      expect(r.events.filter((e) => e.side === 'away' && e.kind === 'goal')).toHaveLength(r.awayGoals)
      expect(r.stats.shots.home).toBeGreaterThanOrEqual(r.stats.onTarget.home)
      expect(r.stats.onTarget.home).toBeGreaterThanOrEqual(r.homeGoals)
      expect(r.stats.possession.home + r.stats.possession.away).toBe(100)
    }
  })

  describe('équilibre (conception §12)', () => {
    it('donne en moyenne 2,4 à 3,0 buts par match à force égale', () => {
      const goals = FORMATION_IDS.map((f) => versus(() => uniformTeam('A', f, 'possession'), () => uniformTeam('B', f, 'possession'), 1500).goals)
      const average = goals.reduce((s, v) => s + v, 0) / goals.length
      expect(average).toBeGreaterThan(2.4)
      expect(average).toBeLessThan(3.0)
    })

    it('aucune formation ne domine à force égale', () => {
      for (const f of FORMATION_IDS) {
        const rates = FORMATION_IDS.filter((o) => o !== f).map(
          (o) => versus(() => uniformTeam('A', f, 'possession'), () => uniformTeam('B', o, 'possession'), 1500).points,
        )
        const mean = rates.reduce((s, v) => s + v, 0) / rates.length
        expect(mean, f).toBeGreaterThan(0.45)
        expect(mean, f).toBeLessThan(0.55)
      }
    })

    it('aucun style ne domine, mais chacun a un avantage sur un autre', () => {
      for (const s of STYLES) {
        const rates = STYLES.map((o) => versus(() => uniformTeam('A', '4-4-2', s), () => uniformTeam('B', '4-4-2', o), 1500).points)
        const mean = rates.reduce((x, v) => x + v, 0) / rates.length
        expect(mean, s).toBeGreaterThan(0.45)
        expect(mean, s).toBeLessThan(0.55)
      }
      const base = versus(() => uniformTeam('A', '4-4-2', 'possession'), reference).win
      const edge = versus(() => uniformTeam('A', '4-4-2', 'pressing'), reference).win
      // Un bon choix ajoute 10 à 15 points de victoire, sans garantir le résultat.
      expect(edge - base).toBeGreaterThan(0.05)
      expect(edge - base).toBeLessThan(0.15)
      expect(edge).toBeLessThan(0.6)
    })

    it('le hors-poste coûte cher mais pas tout', () => {
      const off = (n: number) => () => {
        const t = uniformTeam('A', '4-4-2', 'possession')
        for (let i = 0; i < n; i++) t.starters[5 + i] = player('BU', 3)
        return t
      }
      const sound = versus(off(0), reference).win
      const two = versus(off(2), reference).win
      expect(sound - two).toBeGreaterThan(0.04)
      expect(sound - two).toBeLessThan(0.14)
    })

    it('un gardien remplacé par un joueur de champ est très lourd', () => {
      const t = () => {
        const team = uniformTeam('A', '4-4-2', 'possession')
        team.starters[0] = player('BU', 3)
        return team
      }
      expect(versus(t, reference, 1500).points).toBeLessThan(0.22)
    })

    it('une composition tirée au hasard est nettement désavantagée', () => {
      const positions: Position[] = ['GB', 'GB', 'DD', 'DC', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'MIL', 'AIL', 'AIL', 'BU', 'BU', 'BU']
      let seed = 0
      const random = () => {
        const squad = positions.map((position, i) => player(position, 3, { id: String(i) }))
        const lineup = randomLineup(++seed, squad.map((p) => ({ id: p.id, position: p.position, stars: 3 })))
        return { name: 'R', formation: lineup.formation, style: lineup.style, starters: lineup.starters.map((id) => squad[Number(id)]!) }
      }
      expect(versus(random, reference, 1500).win).toBeLessThan(0.15)
    })

    it('la force pèse sans tout décider', () => {
      const stronger = versus(() => uniformTeam('A', '4-4-2', 'possession', 3.6), reference).win
      const much = versus(() => uniformTeam('A', '4-4-2', 'possession', 4.2), reference).win
      expect(stronger).toBeGreaterThan(0.5)
      expect(much).toBeGreaterThan(stronger)
      expect(much).toBeLessThan(0.92)
    })
  })

  describe('entraînement, quiz et forme', () => {
    it('chaque axe d’entraînement et le quiz améliorent les chances', () => {
      const base = versus(() => uniformTeam('A', '4-4-2', 'possession'), reference, 6000).win
      for (const axis of ['defence', 'midfield', 'attack'] as const) {
        const trained = versus(() => uniformTeam('A', '4-4-2', 'possession', 3, { training: { [axis]: 100 } }), reference, 6000).win
        expect(trained, axis).toBeGreaterThan(base)
      }
      expect(versus(() => uniformTeam('A', '4-4-2', 'possession', 3, { quizBonus: 0.03 }), reference, 6000).win).toBeGreaterThan(base)
      expect(versus(() => uniformTeam('A', '4-4-2', 'possession', 3, { quizBonus: -0.03 }), reference, 6000).win).toBeLessThan(base)
    })

    it('la condition physique atténue la fatigue de fin de match', () => {
      const late = (fitness: number) => {
        let goals = 0
        for (let i = 0; i < 4000; i++) {
          const r = simulateMatch(uniformTeam('A', '4-4-2', 'pressing', 3, { training: { fitness } }), reference(), i + 1)
          goals += r.events.filter((e) => e.side === 'away' && e.kind === 'goal' && e.minute > 75).length
        }
        return goals
      }
      expect(late(100)).toBeLessThan(late(0))
    })

    it('la forme compte', () => {
      const withForm = (form: number) => () => {
        const t = uniformTeam('A', '4-4-2', 'possession')
        t.starters.forEach((p) => (p.form = form))
        return t
      }
      expect(versus(withForm(0.03), reference).win).toBeGreaterThan(versus(withForm(-0.04), reference).win)
    })
  })
})

describe('résumés humoristiques', () => {
  const names = { home: 'Les Rouges', away: 'Les Bleus' }

  it('sont reproductibles et mentionnent les buteurs', () => {
    const r = simulateMatch(uniformTeam('A', '4-3-3', 'pressing'), uniformTeam('B', '4-4-2', 'counter'), 7)
    const a = commentate(r, names, 7)
    expect(commentate(r, names, 7)).toEqual(a)
    expect(a.headline).not.toBe('')
    for (const e of r.events.filter((e) => e.kind === 'goal')) {
      expect(a.lines.some((l) => l.minute === e.minute && l.text.includes(e.player.name))).toBe(true)
    }
  })

  it('ne laissent aucune variable non remplie', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = simulateMatch(uniformTeam('A', '4-3-3', 'pressing'), uniformTeam('B', '3-5-2', 'counter'), seed)
      const c = commentate(r, names, seed)
      for (const text of [c.headline, ...c.lines.map((l) => l.text)]) {
        expect(text).not.toMatch(/[{}]|undefined/)
      }
    }
  })

  it('signalent un gardien placé dans le champ', () => {
    const team = uniformTeam('A', '4-4-2', 'possession')
    const keeper = player('GB', 3, { name: 'Gaston Gants' })
    team.starters[9] = keeper
    const r = simulateMatch(team, uniformTeam('B', '4-4-2', 'possession'), 3)
    const c = commentate(r, names, 3)
    expect(c.lines.some((l) => l.minute === 0 && l.text.includes('Gaston Gants'))).toBe(true)
  })
})
