// Statistiques et note de chaque joueur pour un match, déduites des événements du moteur (conception §10).
import type { EngineTeam, MatchResult, Side } from '../engine/match.ts'
import { FORMATIONS } from '../lineup/formations.ts'
import { LINE_BY_POSITION, type Line, type Position } from '../positions.ts'

/** Barème des notes (base 5,8 ; bornée entre 3 et 10). Provisoire, à régler d'après `npm run simulate`. */
export const RATING = {
  base: 5.8,
  min: 3,
  max: 10,
  goal: 1.1,
  /** Bonus de but selon la ligne : un défenseur ou un milieu qui marque est plus rare. */
  goalByLine: { goal: 0.6, defence: 0.4, midfield: 0.2, attack: 0 },
  assist: 0.7,
  keyPass: 0.3,
  shotOnTarget: 0.1,
  woodwork: 0.15,
  shotMissed: -0.1,
  save: 0.35,
  tackle: 0.2,
  interception: 0.2,
  block: 0.25,
  clearance: 0.15,
  goalConceded: { goal: -0.4, defence: -0.3, midfield: -0.1, attack: 0 },
  cleanSheet: { goal: 0.9, defence: 0.7, midfield: 0.25, attack: 0 },
  cleanSheetMinutes: 60,
  win: 0.2,
  loss: -0.2,
} as const

export type PlayerPerformance = {
  playerId: string
  name: string
  side: Side
  /** Place occupée (poste de la formation) : celle du sortant pour un remplaçant. */
  slot: Position
  starter: boolean
  minutes: number
  goals: number
  assists: number
  shots: number
  saves: number
  tackles: number
  interceptions: number
  blocks: number
  clearances: number
  keyPasses: number
  goalsConceded: number
  cleanSheet: boolean
  rating: number
}

const round1 = (v: number) => Math.round(v * 10) / 10

export function computePerformance(result: MatchResult, teams: Record<Side, EngineTeam>): PlayerPerformance[] {
  const out: PlayerPerformance[] = []
  for (const side of ['home', 'away'] as const) {
    const team = teams[side]
    const opponent: Side = side === 'home' ? 'away' : 'home'
    const slots = FORMATIONS[team.formation]
    const goalsFor = side === 'home' ? result.homeGoals : result.awayGoals
    const goalsAgainst = side === 'home' ? result.awayGoals : result.homeGoals

    // Qui occupe quelle place, de quelle minute à quelle minute (sortie exclue).
    const stints = new Map<string, { name: string; slot: number; start: number; end: number; starter: boolean }>()
    team.starters.forEach((p, i) => stints.set(p.id, { name: p.name, slot: i, start: 0, end: 91, starter: true }))
    for (const sub of result.substitutions.filter((s) => s.side === side)) {
      const leaving = stints.get(sub.out.id)
      if (!leaving) continue
      leaving.end = sub.minute
      stints.set(sub.in.id, { name: sub.in.name, slot: leaving.slot, start: sub.minute, end: 91, starter: false })
    }

    for (const [playerId, stint] of stints) {
      const mine = <T extends { side: Side; minute: number }>(items: T[]) => items.filter((i) => i.side === side)
      const events = mine(result.events).filter((e) => e.player.id === playerId)
      const actions = mine(result.actions).filter((a) => a.player.id === playerId)
      const count = (kind: string) => actions.filter((a) => a.kind === kind).length
      const onPitch = (minute: number) => minute >= Math.max(stint.start, 1) && minute < stint.end
      const minutes = Math.max(0, Math.min(stint.end, 91) - Math.max(stint.start, 1))
      const slot = slots[stint.slot]!
      const line: Line = LINE_BY_POSITION[slot]

      const goals = events.filter((e) => e.kind === 'goal').length
      const missed = events.filter((e) => e.kind === 'miss').length
      const onTarget = events.filter((e) => e.kind === 'save').length
      const woodwork = events.filter((e) => e.kind === 'woodwork').length
      const assists = result.events.filter((e) => e.side === side && e.kind === 'goal' && e.assist?.id === playerId).length
      // Arrêts : tirs cadrés non convertis de l'adversaire, quand ce joueur est le gardien.
      const saves = result.events.filter((e) => e.side === opponent && e.kind === 'save' && e.keeper.id === playerId).length
      const conceded = result.events.filter((e) => e.side === opponent && e.kind === 'goal' && onPitch(e.minute)).length
      const cleanSheet = goalsAgainst === 0 && minutes >= RATING.cleanSheetMinutes

      let rating: number = RATING.base
      rating += goals * (RATING.goal + RATING.goalByLine[line])
      rating += assists * RATING.assist + count('key_pass') * RATING.keyPass
      rating += onTarget * RATING.shotOnTarget + woodwork * RATING.woodwork + missed * RATING.shotMissed
      rating += saves * RATING.save
      rating += count('tackle') * RATING.tackle + count('interception') * RATING.interception
      rating += count('block') * RATING.block + count('clearance') * RATING.clearance
      rating += conceded * RATING.goalConceded[line]
      if (cleanSheet) rating += RATING.cleanSheet[line]
      if (minutes > 0) rating += goalsFor > goalsAgainst ? RATING.win : goalsFor < goalsAgainst ? RATING.loss : 0

      out.push({
        playerId,
        name: stint.name,
        side,
        slot,
        starter: stint.starter,
        minutes,
        goals,
        assists,
        shots: goals + missed + onTarget + woodwork,
        saves,
        tackles: count('tackle'),
        interceptions: count('interception'),
        blocks: count('block'),
        clearances: count('clearance'),
        keyPasses: count('key_pass'),
        goalsConceded: conceded,
        cleanSheet,
        rating: Math.min(RATING.max, Math.max(RATING.min, round1(rating))),
      })
    }
  }
  // Un joueur resté sur le banc n'a pas de ligne.
  return out.filter((p) => p.minutes > 0)
}

/** Homme du match : meilleure note, puis buts, puis passes décisives. */
export function manOfTheMatch(performances: readonly PlayerPerformance[]): PlayerPerformance | null {
  return performances.reduce<PlayerPerformance | null>(
    (best, p) =>
      !best || p.rating > best.rating || (p.rating === best.rating && (p.goals + p.assists * 0.5 > best.goals + best.assists * 0.5)) ? p : best,
    null,
  )
}
