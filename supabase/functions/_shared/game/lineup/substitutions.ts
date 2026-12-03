// Remplacements programmés avant le match (conception §10) : un sortant, un entrant, un scénario.
// L'entrant prend la place du sortant ; le scénario est évalué à chaque minute depuis `minute`.

export const SUBSTITUTION_MAX = 5
export const SUBSTITUTION_WHEN = ['minute', 'losing', 'drawing', 'winning', 'injury'] as const
export type SubstitutionWhen = (typeof SUBSTITUTION_WHEN)[number]

export const SUBSTITUTION_LABELS: Record<SubstitutionWhen, string> = {
  minute: 'À la minute',
  losing: 'Si je perds, dès la',
  drawing: 'Si c’est nul, dès la',
  winning: 'Si je mène, dès la',
  injury: 'Si le joueur sorti se blesse',
}

/**
 * - minute : à la minute exacte, quel que soit le score ;
 * - injury : entre dès que le sortant se blesse (la minute est ignorée) ;
 * - losing / drawing / winning : à la première minute ≥ `minute` où l'équipe perd / est à égalité / mène.
 */
export type SubstitutionRule = { out: string; in: string; when: SubstitutionWhen; minute: number }

/** `diff` : buts de l'équipe moins buts de l'adversaire. */
export function substitutionDue(rule: SubstitutionRule, minute: number, diff: number): boolean {
  switch (rule.when) {
    case 'minute':
      return minute === rule.minute
    case 'losing':
      return minute >= rule.minute && diff < 0
    case 'drawing':
      return minute >= rule.minute && diff === 0
    case 'winning':
      return minute >= rule.minute && diff > 0
    case 'injury':
      return false // déclenché par la blessure elle-même, pas par le temps
  }
}

/** Erreurs en français ; liste vide si valide. `starters` : onze titulaires ; `squadIds` : tout le groupe. */
export function substitutionErrors(rules: readonly SubstitutionRule[], starters: readonly string[], squadIds: ReadonlySet<string>): string[] {
  const errors: string[] = []
  if (rules.length > SUBSTITUTION_MAX) errors.push(`${SUBSTITUTION_MAX} remplacements au plus.`)
  const starting = new Set(starters)
  if (new Set(rules.map((r) => r.out)).size !== rules.length) errors.push('Un joueur est remplacé deux fois.')
  if (new Set(rules.map((r) => r.in)).size !== rules.length) errors.push('Un remplaçant entre deux fois.')
  for (const r of rules) {
    if (!starting.has(r.out)) errors.push('Le joueur remplacé doit être titulaire.')
    if (!squadIds.has(r.in) || starting.has(r.in)) errors.push('Le remplaçant doit être sur le banc.')
    if (!SUBSTITUTION_WHEN.includes(r.when)) errors.push('Scénario inconnu.')
    if (!Number.isInteger(r.minute) || r.minute < 1 || r.minute > 89) errors.push('Minute invalide (1 à 89).')
  }
  return [...new Set(errors)]
}
