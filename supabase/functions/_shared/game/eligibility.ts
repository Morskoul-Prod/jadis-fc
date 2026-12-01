export const ELIGIBILITY_YEARS = 60

/** Un passage au club donne le droit d'aligner le joueur s'il s'est terminé il y a 60 ans au plus. */
export function isEligibleStint(stint: { endYear: number | null }, currentYear: number): boolean {
  // endYear null : le joueur est toujours au club.
  return stint.endYear === null || currentYear - stint.endYear <= ELIGIBILITY_YEARS
}
