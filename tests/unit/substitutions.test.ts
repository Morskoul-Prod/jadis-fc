import { describe, expect, it } from 'vitest'
import { commentate } from '../../supabase/functions/_shared/game/engine/commentary.ts'
import { simulateMatch } from '../../supabase/functions/_shared/game/engine/match.ts'
import { substitutionDue, substitutionErrors, type SubstitutionRule } from '../../supabase/functions/_shared/game/lineup/substitutions.ts'
import { player, uniformTeam } from '../helpers/teams.ts'

const withBench = (subs: (team: ReturnType<typeof uniformTeam>, bench: ReturnType<typeof player>[]) => SubstitutionRule[], stars = 3) => {
  const team = uniformTeam('A', '4-4-2', 'possession')
  const bench = [player('GB', stars), player('DC', stars), player('MIL', stars), player('BU', stars), player('AIL', stars)]
  return { ...team, bench, substitutions: subs(team, bench) }
}

describe('scénarios de remplacement', () => {
  it('à la minute : exacte, quel que soit le score', () => {
    const rule: SubstitutionRule = { out: 'a', in: 'b', when: 'minute', minute: 60 }
    expect(substitutionDue(rule, 59, 0)).toBe(false)
    expect(substitutionDue(rule, 60, -3)).toBe(true)
    expect(substitutionDue(rule, 61, 0)).toBe(false)
  })
  it('selon le score : dès la minute indiquée', () => {
    expect(substitutionDue({ out: 'a', in: 'b', when: 'losing', minute: 70 }, 69, -1)).toBe(false)
    expect(substitutionDue({ out: 'a', in: 'b', when: 'losing', minute: 70 }, 75, -1)).toBe(true)
    expect(substitutionDue({ out: 'a', in: 'b', when: 'losing', minute: 70 }, 75, 0)).toBe(false)
    expect(substitutionDue({ out: 'a', in: 'b', when: 'drawing', minute: 60 }, 60, 0)).toBe(true)
    expect(substitutionDue({ out: 'a', in: 'b', when: 'winning', minute: 60 }, 60, 1)).toBe(true)
  })
})

describe('validation', () => {
  const starters = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11']
  const squad = new Set([...starters, 'b1', 'b2', 'b3', 'b4', 'b5'])
  const rule = (out: string, inn: string, minute = 60): SubstitutionRule => ({ out, in: inn, when: 'minute', minute })

  it('accepte cinq remplacements, refuse le sixième', () => {
    const five = ['1', '2', '3', '4', '5'].map((n) => rule(`s${n}`, `b${n}`))
    expect(substitutionErrors(five, starters, squad)).toEqual([])
    expect(substitutionErrors([...five, rule('s6', 'b1')], starters, squad)).toContain('5 remplacements au plus.')
  })
  it('repère sortant ou entrant invalides, doublons, minute hors limites', () => {
    expect(substitutionErrors([rule('b1', 'b2')], starters, squad)).toContain('Le joueur remplacé doit être titulaire.')
    expect(substitutionErrors([rule('s1', 's2')], starters, squad)).toContain('Le remplaçant doit être sur le banc.')
    expect(substitutionErrors([rule('s1', 'inconnu')], starters, squad)).toContain('Le remplaçant doit être sur le banc.')
    expect(substitutionErrors([rule('s1', 'b1'), rule('s1', 'b2')], starters, squad)).toContain('Un joueur est remplacé deux fois.')
    expect(substitutionErrors([rule('s1', 'b1'), rule('s2', 'b1')], starters, squad)).toContain('Un remplaçant entre deux fois.')
    expect(substitutionErrors([rule('s1', 'b1', 0)], starters, squad)).toContain('Minute invalide (1 à 89).')
    expect(substitutionErrors([rule('s1', 'b1', 90)], starters, squad)).toContain('Minute invalide (1 à 89).')
  })
})

describe('moteur : remplacements', () => {
  it('sans remplacement, rien ne change', () => {
    const base = uniformTeam('A', '4-4-2', 'possession')
    const benched = { ...base, bench: [player('MIL', 5)], substitutions: [] }
    const other = uniformTeam('B', '4-3-3', 'pressing')
    expect(simulateMatch(benched, other, 7)).toEqual(simulateMatch(base, other, 7))
  })

  it('effectue le remplacement à la minute prévue, à la place du sortant', () => {
    const team = withBench((t, b) => [{ out: t.starters[9]!.id, in: b[3]!.id, when: 'minute', minute: 65 }])
    const result = simulateMatch(team, uniformTeam('B', '4-4-2', 'counter'), 11)
    expect(result.substitutions).toEqual([
      { minute: 65, side: 'home', out: { id: team.starters[9]!.id, name: team.starters[9]!.name }, in: { id: team.bench[3]!.id, name: team.bench[3]!.name }, when: 'minute' },
    ])
  })

  it('ignore les règles impossibles et ne dépasse pas cinq changements', () => {
    const team = withBench((t, b) => [
      { out: 'inconnu', in: b[0]!.id, when: 'minute', minute: 50 },
      ...[1, 2, 3, 4, 5, 6].map((i) => ({ out: t.starters[i]!.id, in: b[i % 5]!.id, when: 'minute' as const, minute: 50 + i })),
    ])
    const result = simulateMatch(team, uniformTeam('B', '4-4-2', 'counter'), 3)
    // La première règle est ignorée ; sur les 5 suivantes (limite à 5 règles lues) un remplaçant ne rentre qu'une fois.
    expect(result.substitutions.length).toBeLessThanOrEqual(5)
    expect(new Set(result.substitutions.map((s) => s.in.id)).size).toBe(result.substitutions.length)
  })

  it('« si je perds » ne se déclenche que quand l’équipe est menée', () => {
    let fired = 0
    let behind = 0
    for (let seed = 1; seed <= 300; seed++) {
      const team = withBench((t, b) => [{ out: t.starters[9]!.id, in: b[3]!.id, when: 'losing', minute: 60 }])
      const r = simulateMatch(team, uniformTeam('B', '4-4-2', 'counter'), seed)
      const sub = r.substitutions.find((x) => x.when === 'losing')
      if (!sub) continue
      fired++
      const diffAt = (r.events.filter((e) => e.kind === 'goal' && e.minute < sub.minute && e.side === 'home').length) -
        r.events.filter((e) => e.kind === 'goal' && e.minute < sub.minute && e.side === 'away').length
      expect(sub.minute).toBeGreaterThanOrEqual(60)
      expect(diffAt).toBeLessThan(0)
      behind++
    }
    expect(fired).toBeGreaterThan(0)
    expect(behind).toBe(fired)
  })

  it('des remplaçants frais compensent la fatigue de fin de match', () => {
    const fresh = (stars: number) => {
      const t = uniformTeam('A', '4-4-2', 'pressing')
      const bench = t.starters.slice(1).map((s) => player(s.position, stars))
      return { ...t, bench, substitutions: t.starters.slice(1, 6).map((s, i) => ({ out: s.id, in: bench[i]!.id, when: 'minute' as const, minute: 60 })) }
    }
    let goalsWith = 0
    let goalsWithout = 0
    for (let seed = 1; seed <= 1500; seed++) {
      const opponent = () => uniformTeam('B', '4-4-2', 'pressing')
      goalsWith += simulateMatch(fresh(3), opponent(), seed).events.filter((e) => e.kind === 'goal' && e.side === 'home' && e.minute > 75).length
      goalsWithout += simulateMatch({ ...fresh(3), substitutions: [] }, opponent(), seed).events.filter((e) => e.kind === 'goal' && e.side === 'home' && e.minute > 75).length
    }
    expect(goalsWith).toBeGreaterThan(goalsWithout)
  })

  it('le résumé raconte les remplacements', () => {
    const team = withBench((t, b) => [{ out: t.starters[9]!.id, in: b[3]!.id, when: 'minute', minute: 65 }])
    const opponent = uniformTeam('B', '4-4-2', 'counter')
    const result = simulateMatch(team, opponent, 11)
    const text = commentate(result, { home: 'A', away: 'B' }, 11).lines.filter((l) => l.minute === 65).map((l) => l.text).join(' ')
    expect(text).toContain(team.bench[3]!.name)
  })
})

describe('moteur : blessures', () => {
  const find = (build: () => ReturnType<typeof withBench>, pred: (r: ReturnType<typeof simulateMatch>) => boolean) => {
    for (let seed = 1; seed < 2000; seed++) {
      const team = build()
      const r = simulateMatch(team, uniformTeam('B', '4-4-2', 'counter'), seed)
      if (pred(r)) return { team, r }
    }
    throw new Error('aucun match trouvé')
  }

  it('une blessure sans règle fait entrer un remplaçant par défaut, hors gardien', () => {
    const { team, r } = find(() => withBench(() => []), (x) => x.injuries.some((i) => i.side === 'home'))
    const injury = r.injuries.find((i) => i.side === 'home')!
    expect(injury.replacedBy).not.toBeNull()
    expect(injury.player.id).not.toBe(team.starters[0]!.id)
    expect(r.substitutions.find((s) => s.side === 'home')).toMatchObject({ minute: injury.minute, when: 'injury', out: injury.player })
  })

  it('une règle « si le sortant se blesse » choisit l’entrant', () => {
    // On repère d'abord qui se blesse, puis on prévoit son remplaçant.
    const probe = find(() => withBench(() => []), (x) => x.injuries.some((i) => i.side === 'home'))
    const seed = (() => { for (let s = 1; s < 2000; s++) { const t = withBench(() => []); const x = simulateMatch(t, uniformTeam('B', '4-4-2', 'counter'), s); if (x.injuries.some((i) => i.side === 'home')) return s } return 0 })()
    const team = withBench(() => [])
    const hurt = simulateMatch(team, uniformTeam('B', '4-4-2', 'counter'), seed).injuries.find((i) => i.side === 'home')!.player.id
    const chosen = team.bench[2]!
    const planned = { ...team, substitutions: [{ out: hurt, in: chosen.id, when: 'injury' as const, minute: 60 }] }
    const r = simulateMatch(planned, uniformTeam('B', '4-4-2', 'counter'), seed)
    expect(r.substitutions.find((s) => s.side === 'home' && s.when === 'injury')!.in.id).toBe(chosen.id)
    expect(probe.r.injuries.length).toBeGreaterThan(0)
  })

  it('sans changement restant, le blessé reste sur le terrain', () => {
    const { r } = find(
      () => withBench((t, b) => [1, 2, 3, 4, 5].map((i) => ({ out: t.starters[i]!.id, in: b[i - 1]!.id, when: 'minute' as const, minute: 1 + i }))),
      (x) => x.injuries.some((i) => i.side === 'home' && !i.replacedBy),
    )
    expect(r.substitutions.filter((s) => s.side === 'home').length).toBeLessThanOrEqual(5)
    expect(commentate(r, { home: 'A', away: 'B' }, 1).lines.some((l) => l.text.includes('changement'))).toBe(true)
  })

  it('environ 12 % des équipes ont un blessé', () => {
    let hurt = 0
    for (let seed = 1; seed <= 1000; seed++) hurt += simulateMatch(uniformTeam('A', '4-4-2', 'possession'), uniformTeam('B', '4-4-2', 'possession'), seed).injuries.length
    expect(hurt / 2000).toBeGreaterThan(0.09)
    expect(hurt / 2000).toBeLessThan(0.15)
  })
})
