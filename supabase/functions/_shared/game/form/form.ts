// Forme : dépend du nombre de semaines de suite comme titulaire (conception §7).

/** Effet de la 1re, 2e, 3e, 4e puis 5e semaine consécutive (et au-delà). */
export const FORM_BY_WEEK = [0, 0.02, 0.03, -0.02, -0.04] as const
export const MAX_STREAK = FORM_BY_WEEK.length

/** `previousStreak` : semaines consécutives déjà jouées comme titulaire avant ce match. */
export function formModifier(previousStreak: number): number {
  const week = Math.min(previousStreak + 1, MAX_STREAK)
  return FORM_BY_WEEK[week - 1]!
}

export type Role = 'starter' | 'bench' | 'out'

/** Titulaire : +1 ; sur le banc : recule d'un cran ; sorti du groupe : repart à zéro. */
export function nextStreak(previousStreak: number, role: Role): number {
  if (role === 'starter') return Math.min(previousStreak + 1, MAX_STREAK)
  if (role === 'bench') return Math.max(previousStreak - 1, 0)
  return 0
}
