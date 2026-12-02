import { describe, expect, it } from 'vitest'
import { formModifier, nextStreak } from '../../supabase/functions/_shared/game/form/form.ts'
import { fitFactor, fitKind } from '../../supabase/functions/_shared/game/lineup/fit.ts'
import { FORMATION_IDS, FORMATIONS, STYLE_BEATS, STYLES, type Style } from '../../supabase/functions/_shared/game/lineup/formations.ts'
import { autoLineup, lineupErrors, randomLineup, type SquadPlayer } from '../../supabase/functions/_shared/game/lineup/lineup.ts'
import type { Position } from '../../supabase/functions/_shared/game/positions.ts'

const squad: SquadPlayer[] = (
  ['GB', 'GB', 'DD', 'DC', 'DC', 'DC', 'DG', 'MIL', 'MIL', 'MIL', 'MIL', 'AIL', 'AIL', 'BU', 'BU', 'BU'] as Position[]
).map((position, i) => ({ id: `p${i}`, position, stars: 1 + (i % 3) }))
const ids = new Set(squad.map((p) => p.id))

describe('formations', () => {
  it('ont 11 places dont un gardien', () => {
    for (const id of FORMATION_IDS) {
      expect(FORMATIONS[id]).toHaveLength(11)
      expect(FORMATIONS[id].filter((p) => p === 'GB')).toHaveLength(1)
    }
  })
  it('les styles forment un cycle d’avantages', () => {
    const seen = new Set<string>()
    let style: Style = STYLES[0]
    for (let i = 0; i < STYLES.length; i++) {
      seen.add(style)
      style = STYLE_BEATS[style]
    }
    expect(seen.size).toBe(STYLES.length)
    expect(style).toBe(STYLES[0])
  })
})

describe('adéquation au poste', () => {
  it('pénalise de plus en plus le hors-poste', () => {
    const striker = { position: 'BU' as const, secondary_positions: ['AIL' as const] }
    expect(fitFactor(striker, 'BU')).toBe(1)
    expect(fitKind(striker, 'AIL')).toBe('secondary')
    expect(fitKind({ position: 'DD' }, 'DG')).toBe('sameLine')
    expect(fitKind({ position: 'MIL' }, 'BU')).toBe('adjacent')
    expect(fitKind({ position: 'DC' }, 'BU')).toBe('far')
    expect(fitFactor({ position: 'BU' }, 'GB')).toBeLessThan(0.2)
    expect(fitFactor({ position: 'GB' }, 'MIL')).toBeLessThan(0.2)
    expect(fitFactor({ position: 'MIL' }, 'BU')).toBeGreaterThan(fitFactor({ position: 'DC' }, 'BU'))
  })
})

describe('validation et tirage de composition', () => {
  it('repère les compositions invalides', () => {
    const ok = autoLineup(1, squad)
    expect(lineupErrors(ok, ids)).toEqual([])
    expect(lineupErrors({ ...ok, starters: ok.starters.slice(0, 10) }, ids)).toContain('Il faut 11 titulaires.')
    expect(lineupErrors({ ...ok, starters: [...ok.starters.slice(0, 10), ok.starters[0]!] }, ids)).toContain('Un joueur est placé deux fois.')
    expect(lineupErrors({ ...ok, starters: [...ok.starters.slice(0, 10), 'ailleurs'] }, ids)).toContain('Un titulaire ne fait pas partie du groupe.')
  })
  it('le tirage au hasard est valide, reproductible, et place parfois un gardien devant', () => {
    let goalkeeperAhead = 0
    for (let seed = 1; seed <= 200; seed++) {
      const a = randomLineup(seed, squad)
      expect(lineupErrors(a, ids)).toEqual([])
      expect(randomLineup(seed, squad)).toEqual(a)
      const byId = new Map(squad.map((p) => [p.id, p]))
      if (a.starters.some((id, i) => i > 0 && byId.get(id)!.position === 'GB')) goalkeeperAhead++
    }
    expect(goalkeeperAhead).toBeGreaterThan(0)
  })
  it('le choix automatique met un gardien dans les buts et respecte les postes', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const lineup = autoLineup(seed, squad)
      expect(lineupErrors(lineup, ids)).toEqual([])
      const byId = new Map(squad.map((p) => [p.id, p]))
      expect(byId.get(lineup.starters[0]!)!.position).toBe('GB')
      const slots = FORMATIONS[lineup.formation]
      const offPost = lineup.starters.filter((id, i) => byId.get(id)!.position !== slots[i]).length
      expect(offPost).toBeLessThanOrEqual(3)
    }
  })
})

describe('forme', () => {
  it('suit la table de la conception', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(formModifier)).toEqual([0, 0.02, 0.03, -0.02, -0.04, -0.04, -0.04])
  })
  it('titulaire : +1, banc : recule, hors groupe : zéro', () => {
    expect(nextStreak(0, 'starter')).toBe(1)
    expect(nextStreak(5, 'starter')).toBe(5)
    expect(nextStreak(3, 'bench')).toBe(2)
    expect(nextStreak(0, 'bench')).toBe(0)
    expect(nextStreak(4, 'out')).toBe(0)
  })
})
