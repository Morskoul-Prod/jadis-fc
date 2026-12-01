import type { Database } from '../types/database.ts'

// Mêmes bornes que la migration leagues.
export const LEAGUE_NAME = { min: 3, max: 40 }
export const TEAM_NAME = { min: 3, max: 30 }
export const LEAGUE_SIZE = { minManagers: 5, maxTeams: 12 }
export const INVITE_CODE_LENGTH = 8

export const LEAGUE_STATUS_LABELS: Record<Database['public']['Enums']['league_status'], string> = {
  lobby: 'Inscriptions ouvertes',
  season: 'Saison en cours',
  finished: 'Terminée',
}

const MESSAGES: Record<string, string> = {
  league_not_found: 'Aucune ligue ne correspond à ce code.',
  already_member: 'Tu fais déjà partie de cette ligue.',
  league_closed: 'La saison est lancée : plus de changement possible.',
  league_full: 'Cette ligue est complète.',
  team_name_taken: 'Ce nom d’équipe est déjà pris dans la ligue.',
  not_member: 'Tu ne fais pas partie de cette ligue.',
  club_not_found: 'Ce club n’existe pas.',
  club_taken: 'Ce club vient d’être pris. Choisis-en un autre.',
  not_owner: 'Seul le créateur peut lancer la saison.',
  not_enough_managers: `Il faut au moins ${LEAGUE_SIZE.minManagers} managers.`,
  club_missing: 'Chaque manager doit avoir choisi un club.',
  no_free_club: 'Aucun club libre pour le bot.',
}

export function nameError(label: string, value: string, bounds: { min: number; max: number }) {
  const length = value.trim().length
  return length >= bounds.min && length <= bounds.max
    ? null
    : `${label} : ${bounds.min} à ${bounds.max} caractères.`
}

export function leagueErrorMessage(error: unknown): string {
  const message = (error as { message?: string } | null)?.message
  return (message && MESSAGES[message]) || 'Une erreur est survenue. Réessaie.'
}

/** Ce qui empêche encore de lancer la saison, ou null. La base refait la vérification. */
export function startBlocker(teams: { manager_id: string | null; club_id: string | null }[]): string | null {
  const managed = teams.filter((team) => team.manager_id !== null)
  const missing = LEAGUE_SIZE.minManagers - managed.length
  if (missing > 0) return `Encore ${missing} manager${missing > 1 ? 's' : ''} à inviter.`
  const undecided = managed.filter((team) => team.club_id === null).length
  if (undecided > 0) return `${undecided} manager${undecided > 1 ? 's n’ont' : ' n’a'} pas choisi de club.`
  return null
}
