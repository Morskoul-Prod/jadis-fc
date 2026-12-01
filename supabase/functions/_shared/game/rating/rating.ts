import type { Position } from '../positions.ts'

export type Stars = 1 | 2 | 3 | 4 | 5

/** Données portant sur toute la carrière, jamais sur le seul passage au club. */
export type Career = {
  position: Position
  internationalCaps: number
  topFlightAppearances: number
  /** Meilleur niveau de club atteint, de 1 à 5. */
  bestLevel: number
  /** Matchs et buts en club, toutes divisions. */
  careerAppearances: number
  careerGoals: number
}

/** Passage au club noté. appearances à 0 : matchs inconnus. endYear null : toujours au club. */
export type ClubSpell = { startYear: number; endYear: number | null; appearances: number }

// Coefficients provisoires, à affiner après relecture des données de Brest.
export const RATING = {
  /** Part de chaque volet dans la note d'un joueur pour un club. */
  mix: { club: 0.65, level: 0.35 },
  /** Attachement : valeurs au maximum et part des matchs face à l'ancienneté. */
  fullClubAppearances: 150,
  fullClubSeasons: 6,
  appearancesShare: 0.7,
  /** Niveau : points maximum de chaque critère (total : 100). */
  weights: { caps: 30, topFlight: 25, level: 35, goals: 10 },
  /** Valeurs à partir desquelles un critère est au maximum. */
  fullCaps: 60,
  fullTopFlight: 350,
  /** Sous ce nombre de matchs, un bon ratio de buts compte moins. */
  reliableAppearances: 100,
  /** Buts par match considérés comme excellents ; 0 : critère ignoré. */
  excellentGoalRatio: { GB: 0, DD: 0.08, DC: 0.1, DG: 0.08, MIL: 0.2, AIL: 0.3, BU: 0.5 },
  /** Score minimal pour 2, 3, 4 et 5 étoiles. */
  thresholds: [20, 35, 52, 68],
} as const

export const LEGEND_STARS = 4

function assertCareer(career: Career) {
  const counts = [
    career.internationalCaps,
    career.topFlightAppearances,
    career.careerAppearances,
    career.careerGoals,
  ]
  if (counts.some((n) => !Number.isInteger(n) || n < 0)) {
    throw new RangeError('Les compteurs de carrière doivent être des entiers positifs ou nuls.')
  }
  if (!Number.isInteger(career.bestLevel) || career.bestLevel < 1 || career.bestLevel > 5) {
    throw new RangeError('Le meilleur niveau doit être un entier de 1 à 5.')
  }
}

const capped = (value: number) => Math.min(value, 1)

/** Niveau du joueur sur toute sa carrière, de 0 à 100. */
export function careerScore(career: Career): number {
  assertCareer(career)
  const { weights } = RATING

  // Racine carrée : les premières sélections distinguent plus que les dernières.
  const base =
    weights.caps * Math.sqrt(capped(career.internationalCaps / RATING.fullCaps)) +
    weights.topFlight * capped(career.topFlightAppearances / RATING.fullTopFlight) +
    weights.level * ((career.bestLevel - 1) / 4)

  const excellent = RATING.excellentGoalRatio[career.position]
  // Gardien : les buts ne comptent pas, les autres critères sont ramenés sur 100.
  if (excellent === 0) return (base * 100) / (100 - weights.goals)

  if (career.careerAppearances === 0) return base
  const ratio = career.careerGoals / career.careerAppearances
  const reliability = capped(career.careerAppearances / RATING.reliableAppearances)
  return base + weights.goals * capped(ratio / excellent) * reliability
}

/** Ce que le joueur a donné au club, de 0 à 100. */
export function attachmentScore(spells: ClubSpell[], currentYear: number): number {
  let appearances = 0
  let seasons = 0
  for (const spell of spells) {
    const end = spell.endYear ?? currentYear
    if (!Number.isInteger(spell.appearances) || spell.appearances < 0 || !(end >= spell.startYear)) {
      throw new RangeError('Passage au club incohérent.')
    }
    appearances += spell.appearances
    // Un passage dans la même année civile compte pour une saison.
    seasons += Math.max(end - spell.startYear, 1)
  }
  const matches = capped(appearances / RATING.fullClubAppearances)
  const loyalty = capped(seasons / RATING.fullClubSeasons)
  const share = RATING.appearancesShare
  // Matchs inconnus : seule l'ancienneté compte, sans dépasser la part des matchs.
  return 100 * (appearances ? share * matches + (1 - share) * loyalty : share * loyalty)
}

/** Note d'un joueur pour un club : attachement et niveau mêlés, de 0 à 100. */
export function clubScore(career: Career, spells: ClubSpell[], currentYear: number): number {
  return RATING.mix.club * attachmentScore(spells, currentYear) + RATING.mix.level * careerScore(career)
}

export function starsFromScore(score: number): Stars {
  return (1 + RATING.thresholds.filter((threshold) => score >= threshold).length) as Stars
}

export function computeStars(career: Career, spells: ClubSpell[], currentYear: number): Stars {
  return starsFromScore(clubScore(career, spells, currentYear))
}

/** La note forcée à la main remplace le calcul. */
export function effectiveStars(computed: Stars, override: Stars | null): Stars {
  return override ?? computed
}

export function isLegend(stars: Stars): boolean {
  return stars >= LEGEND_STARS
}
