// Plan de navigation (voir docs/maquettes/navigation.html) : logique pure, sans Vue ni routeur.

export type LeagueStatus = 'lobby' | 'season' | 'finished'

export interface SubTab {
  label: string
  route: string
  /** Autres pages qui laissent ce sous-menu actif (ex. le détail d'un match). */
  also?: string[]
}

export interface Section {
  key: 'home' | 'league' | 'team' | 'challenges' | 'me'
  label: string
  icon: 'home' | 'trophy' | 'shirt' | 'target' | 'user'
  subs: SubTab[]
  /** Toutes les routes qui relèvent de la section, sous-menus compris. */
  routes: string[]
  /** Route ouverte quand on touche l'onglet. */
  route: string
  /** La route attend l'identifiant de la ligue. */
  needsLeague: boolean
}

const section = (
  key: Section['key'],
  label: string,
  icon: Section['icon'],
  subs: SubTab[],
  needsLeague: boolean,
  extra: string[] = [],
): Section => ({
  key,
  label,
  icon,
  subs,
  needsLeague,
  route: subs[0]?.route ?? 'home',
  routes: [...subs.flatMap((sub) => [sub.route, ...(sub.also ?? [])]), ...extra],
})

/**
 * Onglets visibles. Sans ligue, seuls Accueil et Moi existent ; tant que la ligue est en
 * inscription, le choix du club passe par « Ma ligue » : Mon équipe et Défis attendent la saison.
 */
export function buildSections(leagueId: string | null, status: LeagueStatus | null): Section[] {
  const sections = [section('home', 'Accueil', 'home', [], false, ['home'])]
  if (leagueId) {
    sections.push(
      section('league', 'Ma ligue', 'trophy', [
        { label: 'Classement', route: 'league' },
        { label: 'Calendrier', route: 'schedule', also: ['match'] },
      ], true),
    )
    if (status && status !== 'lobby') {
      sections.push(
        section('team', 'Mon équipe', 'shirt', [
          { label: 'Groupe', route: 'squad' },
          { label: 'Composition', route: 'lineup' },
          { label: 'Entraînement', route: 'training' },
        ], true),
        section('challenges', 'Défis', 'target', [
          { label: 'Quiz du jour', route: 'quiz' },
          { label: 'Objectifs', route: 'objectives' },
        ], true),
      )
    }
  }
  sections.push(
    section('me', 'Moi', 'user', [
      { label: 'Album', route: 'album' },
      { label: 'Mes ligues', route: 'my-leagues', also: ['league-create', 'league-join'] },
    ], false),
  )
  return sections
}

export function activeSection(sections: Section[], routeName: string | null | undefined) {
  return sections.find((s) => routeName && s.routes.includes(routeName))
}

export function isSubActive(sub: SubTab, routeName: string | null | undefined) {
  return !!routeName && (sub.route === routeName || !!sub.also?.includes(routeName))
}
