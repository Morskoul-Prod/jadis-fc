import { describe, expect, it } from 'vitest'
import { findGaps, starRange, type Candidate } from '../../supabase/functions/_shared/game/draw/gaps.ts'
import { SQUAD, SQUAD_MINIMUMS } from '../../supabase/functions/_shared/game/draw/rules.ts'
import { POSITIONS } from '../../supabase/functions/_shared/game/positions.ts'
import type { Stars } from '../../supabase/functions/_shared/game/rating/rating.ts'

const many = (position: Candidate['position'], stars: Stars, count: number) =>
  Array.from({ length: count }, () => ({ position, stars }))

/** Effectif large : toutes les notes de 1 à 3 à chaque poste. */
const deep = POSITIONS.flatMap((p) => [...many(p, 1, 5), ...many(p, 2, 5), ...many(p, 3, 5)])

/** Référence exhaustive pour de petits effectifs. */
function bruteForce(players: Candidate[]) {
  const totals: number[] = []
  const size = SQUAD.goalkeepers + SQUAD.outfield
  const visit = (start: number, picked: Candidate[]) => {
    if (picked.length === size) {
      const count = (f: (p: Candidate) => boolean) => picked.filter(f).length
      if (
        count((p) => p.position === 'GB') === SQUAD.goalkeepers &&
        count((p) => p.stars >= 4) <= SQUAD.maxLegends &&
        SQUAD_MINIMUMS.every((m) => count((p) => m.positions.includes(p.position)) >= m.count)
      ) totals.push(picked.reduce((sum, p) => sum + p.stars, 0))
      return
    }
    for (let i = start; i <= players.length - (size - picked.length); i++) visit(i + 1, [...picked, players[i]!])
  }
  visit(0, [])
  return totals.length ? { min: Math.min(...totals), max: Math.max(...totals) } : null
}

describe('manques d’un club', () => {
  it('ne signale rien pour un effectif complet', () => {
    expect(findGaps(deep)).toEqual([])
    expect(starRange(deep)).toEqual({ min: 16, max: 48 })
  })

  it('donne le même résultat qu’une recherche exhaustive', () => {
    let seed = 1
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const required = ['GB', 'GB', 'DD', 'DG', 'DC', 'DC', 'MIL', 'MIL', 'MIL', 'BU', 'AIL'] as const
    for (let run = 0; run < 40; run++) {
      const players: Candidate[] = Array.from({ length: 20 }, (_, i) => ({
        position: i < required.length ? required[i]! : POSITIONS[random(POSITIONS.length)]!,
        stars: (1 + random(5)) as Stars,
      }))
      expect(starRange(players)).toEqual(bruteForce(players))
    }
  })

  it('signale un poste manquant', () => {
    const gaps = findGaps(deep.filter((p) => p.position !== 'DG'))
    expect(gaps).toEqual(['arrière gauche (DG) : 0 sur 1 nécessaires'])
  })

  it('signale un effectif trop faible ou trop fort', () => {
    expect(findGaps(deep.filter((p) => p.stars === 1)).join()).toContain('le meilleur groupe atteint 16')
    expect(findGaps(deep.filter((p) => p.stars === 3)).join()).toContain('le groupe le plus faible vaut 48')
  })

  it('ne compte que deux légendes', () => {
    const gaps = findGaps([...deep.filter((p) => p.position !== 'GB'), ...many('GB', 5, 4), ...many('DD', 5, 1)])
    expect(gaps).toEqual([])
    expect(findGaps([...many('DD', 5, 3), ...many('MIL', 4, 3)]).join()).toContain('milieu (MIL) : 2 sur 3')
  })

  it('signale des légendes obligatoires trop nombreuses', () => {
    const players = [...deep.filter((p) => !['GB', 'DD'].includes(p.position)), ...many('GB', 5, 2), ...many('DD', 4, 1)]
    expect(findGaps(players)).toEqual([expect.stringContaining('aucun groupe valide')])
  })
})
