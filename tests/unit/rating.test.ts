import { describe, expect, it } from 'vitest'
import { isEligibleStint } from '../../supabase/functions/_shared/game/eligibility.ts'
import { LINE_BY_POSITION, POSITIONS } from '../../supabase/functions/_shared/game/positions.ts'
import {
  careerScore,
  computeStars,
  effectiveStars,
  isLegend,
  RATING,
  starsFromScore,
  type Career,
} from '../../supabase/functions/_shared/game/rating/rating.ts'

const career = (over: Partial<Career> = {}): Career => ({
  position: 'MIL',
  internationalCaps: 0,
  topFlightAppearances: 0,
  bestLevel: 1,
  careerAppearances: 0,
  careerGoals: 0,
  ...over,
})

// Profils types, pas des joueurs réels.
const profiles: [string, Career, number][] = [
  ['amateur passé en réserve', career({ careerAppearances: 40, careerGoals: 2 }), 1],
  ['pilier de deuxième division', career({ bestLevel: 2, topFlightAppearances: 15, careerAppearances: 250, careerGoals: 15 }), 1],
  ['remplaçant d’élite', career({ bestLevel: 3, topFlightAppearances: 80, careerAppearances: 180, careerGoals: 12 }), 2],
  ['titulaire d’élite', career({ bestLevel: 3, topFlightAppearances: 300, careerAppearances: 380, careerGoals: 40 }), 3],
  ['international d’un grand club', career({ bestLevel: 4, internationalCaps: 20, topFlightAppearances: 300, careerAppearances: 400, careerGoals: 40 }), 4],
  ['star mondiale', career({ position: 'BU', bestLevel: 5, internationalCaps: 90, topFlightAppearances: 450, careerAppearances: 600, careerGoals: 320 }), 5],
  ['grand gardien', career({ position: 'GB', bestLevel: 5, internationalCaps: 80, topFlightAppearances: 500, careerAppearances: 600 }), 5],
]

describe('note de carrière', () => {
  it.each(profiles)('%s', (_, input, stars) => {
    expect(computeStars(input)).toBe(stars)
  })

  it('reste entre 0 et 100, même au-delà des plafonds', () => {
    for (const position of POSITIONS) {
      expect(careerScore(career({ position }))).toBe(0)
      const max = career({ position, bestLevel: 5, internationalCaps: 200, topFlightAppearances: 900, careerAppearances: 900, careerGoals: 900 })
      expect(careerScore(max)).toBeCloseTo(100)
    }
  })

  it.each(['internationalCaps', 'topFlightAppearances', 'bestLevel', 'careerGoals'] as const)(
    'ne baisse jamais quand %s augmente',
    (field) => {
      const low = career({ bestLevel: 2, internationalCaps: 5, topFlightAppearances: 50, careerAppearances: 200, careerGoals: 10 })
      expect(careerScore({ ...low, [field]: low[field] + 1 })).toBeGreaterThan(careerScore(low))
    },
  )

  it('rapporte les buts au poste', () => {
    const scorer = { careerAppearances: 300, careerGoals: 30 }
    expect(careerScore(career({ position: 'DC', ...scorer }))).toBeGreaterThan(careerScore(career({ position: 'BU', ...scorer })))
  })

  it('ne pénalise pas un gardien qui ne marque pas', () => {
    const keeper = career({ position: 'GB', bestLevel: 5, internationalCaps: 60, topFlightAppearances: 350 })
    expect(careerScore(keeper)).toBeCloseTo(100)
  })

  it('se méfie d’un ratio de buts sur très peu de matchs', () => {
    const fluke = career({ position: 'BU', careerAppearances: 2, careerGoals: 2 })
    expect(careerScore(fluke)).toBeLessThan(1)
  })

  it('change d’étoile exactement au seuil', () => {
    RATING.thresholds.forEach((threshold, i) => {
      expect(starsFromScore(threshold - 0.01)).toBe(i + 1)
      expect(starsFromScore(threshold)).toBe(i + 2)
    })
  })

  it('refuse des données incohérentes', () => {
    expect(() => careerScore(career({ bestLevel: 6 }))).toThrow(RangeError)
    expect(() => careerScore(career({ internationalCaps: -1 }))).toThrow(RangeError)
    expect(() => careerScore(career({ careerGoals: 1.5 }))).toThrow(RangeError)
    expect(() => careerScore(career({ topFlightAppearances: Number.NaN }))).toThrow(RangeError)
  })
})

describe('surcharge et légendes', () => {
  it('fait passer la note forcée avant le calcul', () => {
    expect(effectiveStars(2, null)).toBe(2)
    expect(effectiveStars(2, 5)).toBe(5)
    expect(effectiveStars(5, 1)).toBe(1)
  })

  it('considère 4 et 5 étoiles comme des légendes', () => {
    expect(([1, 2, 3, 4, 5] as const).filter(isLegend)).toEqual([4, 5])
  })
})

describe('éligibilité', () => {
  it('accepte un passage terminé il y a 60 ans au plus', () => {
    expect(isEligibleStint({ endYear: 1966 }, 2026)).toBe(true)
    expect(isEligibleStint({ endYear: 1965 }, 2026)).toBe(false)
    expect(isEligibleStint({ endYear: null }, 2026)).toBe(true)
  })
})

describe('postes', () => {
  it('rattache chaque poste à une ligne', () => {
    expect(POSITIONS.map((p) => LINE_BY_POSITION[p])).toEqual(['goal', 'defence', 'defence', 'defence', 'midfield', 'attack', 'attack'])
  })
})
