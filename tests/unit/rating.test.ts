import { describe, expect, it } from 'vitest'
import { isEligibleStint } from '../../supabase/functions/_shared/game/eligibility.ts'
import { LINE_BY_POSITION, POSITIONS } from '../../supabase/functions/_shared/game/positions.ts'
import {
  attachmentScore,
  careerScore,
  clubScore,
  computeStars,
  effectiveStars,
  isLegend,
  RATING,
  starsFromScore,
  type Career,
  type ClubSpell,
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

const spell = (startYear: number, endYear: number | null, appearances: number): ClubSpell => ({ startYear, endYear, appearances })
// Profils types, pas des joueurs réels.
const star = career({ position: 'BU', bestLevel: 5, internationalCaps: 90, topFlightAppearances: 450, careerAppearances: 600, careerGoals: 320 })
const modest = career({ bestLevel: 2, careerAppearances: 250, careerGoals: 10 })

describe('attachement au club', () => {
  it('est maximal pour un long passage et nul sans passage', () => {
    expect(attachmentScore([spell(1980, 1990, 300)], 2026)).toBeCloseTo(100)
    expect(attachmentScore([], 2026)).toBe(0)
  })

  it('additionne les passages', () => {
    expect(attachmentScore([spell(1980, 1983, 75), spell(1990, 1993, 75)], 2026)).toBeCloseTo(100)
  })

  it('compte une saison au minimum et le temps écoulé pour un joueur encore au club', () => {
    expect(attachmentScore([spell(2000, 2000, 0)], 2026)).toBeCloseTo(attachmentScore([spell(2000, 2001, 0)], 2026))
    expect(attachmentScore([spell(2020, null, 150)], 2026)).toBeCloseTo(100)
  })

  it('ne retient que l’ancienneté quand les matchs sont inconnus', () => {
    expect(attachmentScore([spell(1980, 1986, 0)], 2026)).toBeCloseTo(70)
  })

  it('refuse un passage incohérent', () => {
    expect(() => attachmentScore([spell(1990, 1989, 1)], 2026)).toThrow(RangeError)
    expect(() => attachmentScore([spell(1990, 1991, -1)], 2026)).toThrow(RangeError)
  })
})

describe('note pour un club', () => {
  it('place un fidèle modeste devant une star de passage', () => {
    expect(computeStars(modest, [spell(1980, 1988, 230)], 2026)).toBeGreaterThan(computeStars(star, [spell(2022, 2023, 16)], 2026))
  })

  it('va de l’inconnu de passage à la star restée longtemps', () => {
    expect(computeStars(star, [spell(2000, 2006, 160)], 2026)).toBe(5)
    expect(computeStars(career(), [spell(2000, 2001, 3)], 2026)).toBe(1)
  })

  it('tient compte du niveau à passage égal', () => {
    const same = [spell(2000, 2002, 60)]
    expect(clubScore(star, same, 2026)).toBeGreaterThan(clubScore(modest, same, 2026))
  })
})

describe('niveau de carrière', () => {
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
