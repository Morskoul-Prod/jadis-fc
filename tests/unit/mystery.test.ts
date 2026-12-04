import { describe, expect, it } from 'vitest'
import type { DrawPlayer } from '../../supabase/functions/_shared/game/draw/draw.ts'
import { drawMystery, MYSTERY_ODDS, outcomeOf, type MysteryOutcome } from '../../supabase/functions/_shared/game/mystery/mystery.ts'
import { LINE_BY_POSITION, type Position } from '../../supabase/functions/_shared/game/positions.ts'
import type { Stars } from '../../supabase/functions/_shared/game/rating/rating.ts'
import { mysteryState } from '../../src/lib/mystery.ts'

/** Un joueur par poste et par nombre d'étoiles, de chaque côté (n copies). */
function pool(n = 2): DrawPlayer[] {
  const players: DrawPlayer[] = []
  for (const position of ['GB', 'DD', 'DC', 'DG', 'MIL', 'AIL', 'BU'] as Position[])
    for (const stars of [1, 2, 3, 4, 5] as Stars[]) for (let k = 0; k < n; k++) players.push({ id: `${position}-${stars}-${k}`, position, stars })
  return players
}
const player = (id: string, position: Position, stars: Stars): DrawPlayer => ({ id, position, stars })

describe('carte mystère', () => {
  it('donne un joueur de la même ligne, hors joueurs écartés et hors joueur échangé', () => {
    const all = pool()
    const out = all.find((p) => p.id === 'DC-2-0')!
    const excludedIds = all.filter((p) => p.position === 'DD').map((p) => p.id)
    for (let seed = 0; seed < 300; seed++) {
      const r = drawMystery({ out, pool: all, excludedIds, seed })!
      const got = all.find((p) => p.id === r.playerId)!
      expect(LINE_BY_POSITION[got.position]).toBe('defence')
      expect(got.position).not.toBe('DD')
      expect(got.id).not.toBe(out.id)
      expect(r.outcome).toBe(outcomeOf(out, got))
    }
  })

  it('suit les chances annoncées quand toutes les issues sont possibles', () => {
    const all = pool()
    const out = player('x', 'MIL', 2)
    const counts: Record<MysteryOutcome, number> = { legend: 0, better: 0, equal: 0, worse: 0 }
    const n = 20000
    for (let seed = 0; seed < n; seed++) counts[drawMystery({ out, pool: all, excludedIds: [], seed })!.outcome]++
    expect((counts.better + counts.legend) / n).toBeCloseTo(MYSTERY_ODDS.better, 1)
    expect(counts.equal / n).toBeCloseTo(MYSTERY_ODDS.equal, 1)
    expect(counts.worse / n).toBeCloseTo(MYSTERY_ODDS.worse, 1)
    // « Mieux » : 3, 4 ou 5 ★ à parts égales ici, donc deux fois sur trois une légende.
    expect(counts.legend / (counts.better + counts.legend)).toBeCloseTo(2 / 3, 1)
  })

  it('retire une issue impossible sans changer les proportions des autres', () => {
    // Un 1★ ne peut pas tomber plus bas : pas de « moins bien ».
    const all = pool()
    const out = player('x', 'BU', 1)
    const counts: Record<MysteryOutcome, number> = { legend: 0, better: 0, equal: 0, worse: 0 }
    const n = 20000
    for (let seed = 0; seed < n; seed++) counts[drawMystery({ out, pool: all, excludedIds: [], seed })!.outcome]++
    expect(counts.worse).toBe(0)
    const rest = 1 - MYSTERY_ODDS.worse
    expect(counts.equal / n).toBeCloseTo(MYSTERY_ODDS.equal / rest, 1)
    expect((counts.better + counts.legend) / n).toBeCloseTo(MYSTERY_ODDS.better / rest, 1)
  })

  it('compte une légende moins bien notée comme « moins bien » et une égale comme « pareil »', () => {
    expect(outcomeOf(player('a', 'GB', 5), player('b', 'GB', 4))).toBe('worse')
    expect(outcomeOf(player('a', 'GB', 4), player('b', 'GB', 4))).toBe('equal')
    expect(outcomeOf(player('a', 'GB', 3), player('b', 'GB', 4))).toBe('legend')
    expect(outcomeOf(player('a', 'GB', 2), player('b', 'GB', 3))).toBe('better')
  })

  it('préfère un joueur du même poste', () => {
    const all = pool()
    const out = player('x', 'DD', 2)
    let same = 0
    for (let seed = 0; seed < 3000; seed++) {
      const got = all.find((p) => p.id === drawMystery({ out, pool: all, excludedIds: [], seed })!.playerId)!
      if (got.position === 'DD') same++
    }
    // DD : 3 / (3 + 1 + 1) de chaque palier.
    expect(same / 3000).toBeCloseTo(0.6, 1)
  })

  it('est reproductible et renvoie null sans candidat', () => {
    const all = pool()
    const out = all.find((p) => p.id === 'GB-3-0')!
    expect(drawMystery({ out, pool: all, excludedIds: [], seed: 42 })).toEqual(drawMystery({ out, pool: all, excludedIds: [], seed: 42 }))
    const keepers = all.filter((p) => p.position === 'GB').map((p) => p.id)
    expect(drawMystery({ out, pool: all, excludedIds: keepers, seed: 1 })).toBeNull()
  })
})

describe('état de la carte mystère dans l’appli', () => {
  const base = { week_id: 'w', opens_at: '2026-12-08T00:00:00+01:00', closes_at: '2026-12-12T21:00:00+01:00', closed: false, available: true, swap: null }
  const at = (iso: string) => new Date(iso).getTime()

  it('suit la semaine : avant mardi, ouverte, utilisée, puis cachée après le match', () => {
    expect(mysteryState(null)).toBe('hidden')
    expect(mysteryState(base, at('2026-12-07T10:00:00+01:00'))).toBe('soon')
    expect(mysteryState(base, at('2026-12-08T00:00:00+01:00'))).toBe('open')
    expect(mysteryState(base, at('2026-12-12T21:00:00+01:00'))).toBe('hidden')
    expect(mysteryState({ ...base, available: false }, at('2026-12-09T10:00:00+01:00'))).toBe('hidden')
    const swap = { outcome: 'equal' as const, swapped_at: '', out: {} as never, in: {} as never }
    expect(mysteryState({ ...base, swap }, at('2026-12-13T10:00:00+01:00'))).toBe('used')
  })
})
