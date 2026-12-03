// Classements de fin de saison, tirés des cumuls par joueur (fonction league_player_stats) : logique pure.
import type { Position } from '@game/positions.ts'

export type PlayerSeasonStats = {
  team_id: string
  player_id: string
  player_name: string
  slot: Position
  matches: number
  starts: number
  minutes: number
  goals: number
  assists: number
  shots: number
  saves: number
  tackles: number
  interceptions: number
  blocks: number
  clearances: number
  key_passes: number
  goals_conceded: number
  clean_sheets: number
  average_rating: number
  best_rating: number
  mans_of_the_match: number
}

export type Leaderboard = {
  key: string
  title: string
  /** Libellé de la valeur affichée (ex. « buts »). */
  unit: string
  rows: { stats: PlayerSeasonStats; value: number; detail?: string }[]
}

/** Matchs joués pour figurer au classement des notes : 3 au plus, moins en début de saison. */
export function ratingThreshold(rows: readonly PlayerSeasonStats[]) {
  return Math.min(3, Math.max(0, ...rows.map((r) => r.matches)))
}

const defensiveActions = (s: PlayerSeasonStats) => s.tackles + s.interceptions + s.blocks + s.clearances

type Spec = {
  key: string
  title: string
  unit: string
  value: (s: PlayerSeasonStats) => number
  eligible?: (s: PlayerSeasonStats, threshold: number) => boolean
  /** Départage à valeur égale (la note moyenne, puis moins de matchs joués pour les totaux). */
  detail?: (s: PlayerSeasonStats) => string
}

const SPECS: Spec[] = [
  { key: 'scorers', title: 'Meilleur buteur', unit: 'buts', value: (s) => s.goals, detail: (s) => `${s.matches} matchs` },
  { key: 'passers', title: 'Meilleur passeur', unit: 'passes décisives', value: (s) => s.assists, detail: (s) => `${s.key_passes} passes clés` },
  {
    key: 'rating',
    title: 'Mieux noté',
    unit: '/10',
    value: (s) => Number(s.average_rating),
    eligible: (s, threshold) => s.matches >= threshold,
    detail: (s) => `${s.matches} matchs · meilleure note ${Number(s.best_rating).toFixed(1)}`,
  },
  { key: 'motm', title: 'Homme du match', unit: 'fois', value: (s) => s.mans_of_the_match, detail: (s) => `note moyenne ${Number(s.average_rating).toFixed(1)}` },
  {
    key: 'keepers',
    title: 'Meilleur gardien',
    unit: 'matchs sans but encaissé',
    value: (s) => s.clean_sheets,
    eligible: (s) => s.slot === 'GB',
    detail: (s) => `${s.saves} arrêts`,
  },
  {
    key: 'defenders',
    title: 'Mur défensif',
    unit: 'tacles, interceptions, dégagements, tirs contrés',
    value: defensiveActions,
    eligible: (s) => s.slot !== 'GB',
    detail: (s) => `${s.tackles} tacles · ${s.interceptions} interceptions`,
  },
  { key: 'creators', title: 'Faiseur de jeu', unit: 'passes clés', value: (s) => s.key_passes, detail: (s) => `${s.assists} passes décisives` },
]

/** Classements (cinq premiers), sur toute la ligue ou, avec `teamId`, sur une seule équipe. Les catégories vides sont omises. */
export function leaderboards(all: readonly PlayerSeasonStats[], teamId?: string, size = 5): Leaderboard[] {
  const threshold = ratingThreshold(all)
  const rows = teamId ? all.filter((r) => r.team_id === teamId) : all
  const out: Leaderboard[] = []
  for (const spec of SPECS) {
    const ranked = rows
      .filter((s) => (spec.eligible ? spec.eligible(s, threshold) : true))
      .map((s) => ({ stats: s, value: spec.value(s), detail: spec.detail?.(s) }))
      .filter((r) => r.value > 0)
      .sort(
        (a, b) =>
          b.value - a.value ||
          Number(b.stats.average_rating) - Number(a.stats.average_rating) ||
          a.stats.player_name.localeCompare(b.stats.player_name, 'fr'),
      )
      .slice(0, size)
    if (ranked.length) out.push({ key: spec.key, title: spec.title, unit: spec.unit, rows: ranked })
  }
  return out
}

/** Couleur d'une note : se démarque en bien (≥ 7,5) comme en mal (< 5,5). */
export function ratingTone(rating: number): 'great' | 'good' | 'average' | 'poor' {
  if (rating >= 8) return 'great'
  if (rating >= 7) return 'good'
  if (rating < 5.5) return 'poor'
  return 'average'
}
