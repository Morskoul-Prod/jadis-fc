import { describe, expect, it } from 'vitest'
import { leaderboards, ratingThreshold, ratingTone, type PlayerSeasonStats } from '../../src/lib/stats.ts'

const row = (id: string, team: string, extra: Partial<PlayerSeasonStats> = {}): PlayerSeasonStats => ({
  team_id: team,
  player_id: id,
  player_name: id,
  slot: 'MIL',
  matches: 4,
  starts: 4,
  minutes: 360,
  goals: 0,
  assists: 0,
  shots: 0,
  saves: 0,
  tackles: 0,
  interceptions: 0,
  blocks: 0,
  clearances: 0,
  key_passes: 0,
  goals_conceded: 0,
  clean_sheets: 0,
  average_rating: 6,
  best_rating: 7,
  mans_of_the_match: 0,
  ...extra,
})

const rows = [
  row('Ana', 't1', { goals: 5, average_rating: 7.4, slot: 'BU' }),
  row('Bob', 't2', { goals: 5, assists: 3, average_rating: 6.9, slot: 'BU' }),
  row('Cy', 't1', { assists: 4, tackles: 9, interceptions: 3, slot: 'DC', average_rating: 7.1, clean_sheets: 0 }),
  row('Dan', 't2', { slot: 'GB', clean_sheets: 3, saves: 12, average_rating: 7.8, mans_of_the_match: 2 }),
  row('Eli', 't2', { goals: 1, matches: 1, average_rating: 9.5 }),
]
const find = (list: ReturnType<typeof leaderboards>, key: string) => list.find((l) => l.key === key)

describe('classements de saison', () => {
  it('buteurs : égalité départagée par la note moyenne', () => {
    expect(find(leaderboards(rows), 'scorers')!.rows.map((r) => r.stats.player_id)).toEqual(['Ana', 'Bob', 'Eli'])
  })

  it('mieux noté : il faut avoir joué assez de matchs', () => {
    expect(ratingThreshold(rows)).toBe(3)
    expect(find(leaderboards(rows), 'rating')!.rows.map((r) => r.stats.player_id)).toEqual(['Dan', 'Ana', 'Cy', 'Bob'])
  })

  it('en début de saison, le seuil s’abaisse avec le nombre de matchs joués', () => {
    expect(ratingThreshold([row('A', 't', { matches: 1 })])).toBe(1)
    expect(ratingThreshold([])).toBe(0)
  })

  it('gardien : seulement les gardiens ; mur défensif : jamais le gardien', () => {
    const all = leaderboards(rows)
    expect(find(all, 'keepers')!.rows.map((r) => r.stats.player_id)).toEqual(['Dan'])
    expect(find(all, 'defenders')!.rows.map((r) => r.stats.player_id)).toEqual(['Cy'])
  })

  it('filtre par équipe et omet les catégories vides', () => {
    const mine = leaderboards(rows, 't1')
    expect(find(mine, 'scorers')!.rows.map((r) => r.stats.player_id)).toEqual(['Ana'])
    expect(find(mine, 'keepers')).toBeUndefined()
    expect(find(mine, 'motm')).toBeUndefined()
  })

  it('couleurs de notes', () => {
    expect([9, 7.2, 6, 5].map(ratingTone)).toEqual(['great', 'good', 'average', 'poor'])
  })
})
