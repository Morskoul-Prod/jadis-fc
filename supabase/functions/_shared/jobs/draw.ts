// Tirage hebdomadaire d'une ligue : total commun, groupes de chaque équipe, protégés (conception §5-6).
import { drawSquad, type DrawPlayer, type DrawResult } from '../game/draw/draw.ts'
import { starRange } from '../game/draw/gaps.ts'
import { excludedFor, resolveProtections, type ProtectionRequest } from '../game/draw/protections.ts'
import { SQUAD } from '../game/draw/rules.ts'
import { drawMystery } from '../game/mystery/mystery.ts'
import type { Line } from '../game/positions.ts'
import { createRng, hashSeed } from '../game/random.ts'
import { call, type Rpc } from './rpc.ts'

type DrawInputs = {
  week: { id: string; number: number; league_id: string; drawn: boolean }
  pools: Record<string, DrawPlayer[]>
  teams: {
    id: string
    club_id: string
    is_bot: boolean
    standing: number | null
    legend_boosts: Line[]
    protections: { player_id: string; line: Line }[]
  }[]
  played_any: boolean
}

/** Total commun à la ligue : dans la fourchette 34-46 que tous les clubs en jeu peuvent atteindre. */
export function leagueTotal(seed: number, pools: DrawPlayer[][]): number {
  let low: number = SQUAD.minTotalStars
  let high: number = SQUAD.maxTotalStars
  for (const pool of pools) {
    const range = starRange(pool)
    if (!range) continue
    low = Math.max(low, range.min)
    high = Math.min(high, range.max)
  }
  if (low > high) return Math.round((low + high) / 2)
  return low + Math.floor(createRng(seed)() * (high - low + 1))
}

/** Tire et enregistre la semaine. Renvoie false si elle l'était déjà (traitement idempotent). */
export async function drawWeek(client: Rpc, weekId: string): Promise<{ done: boolean; warnings: string[] }> {
  const input = await call<DrawInputs>(client, 'draw_inputs', { target_week: weekId })
  if (input.week.drawn) return { done: false, warnings: [] }

  const seed = hashSeed(`${input.week.league_id}:${input.week.number}`)
  const total = leagueTotal(seed, Object.values(input.pools))
  const warnings: string[] = []

  // Protégés : les conflits entre équipes du même club se règlent au classement (§6).
  const requests: ProtectionRequest[] = input.teams.flatMap((team) =>
    team.protections.map((p) => ({
      teamId: team.id,
      clubId: team.club_id,
      playerId: p.player_id,
      line: p.line,
      standing: input.played_any ? team.standing : null,
    })),
  )
  const { accepted } = resolveProtections(requests, createRng(hashSeed(`${seed}:protections`)))

  const mystery: { team_id: string; out_player_id: string; in_player_id: string; outcome: string }[] = []
  const teams = input.teams.map((team) => {
    const pool = input.pools[team.club_id] ?? []
    const teamSeed = hashSeed(`${seed}:${team.id}`)
    const protectedIds = accepted.filter((r) => r.teamId === team.id).map((r) => r.playerId)
    const excludedIds = excludedFor(team.id, team.club_id, accepted)

    let result: DrawResult | null = null
    try {
      result = drawSquad({ pool, targetTotal: total, seed: teamSeed, protectedIds, excludedIds, legendBoostLines: team.legend_boosts })
    } catch {
      // Protégé devenu invalide (hors du club…) : on retombe sur un tirage sans protégé.
    }
    if (!result && protectedIds.length) {
      warnings.push(`${team.id} : protégés incompatibles avec le total ${total}, tirage sans protégé`)
      result = drawSquad({ pool, targetTotal: total, seed: teamSeed, excludedIds, legendBoostLines: team.legend_boosts })
    }
    if (!result) throw new Error(`Tirage impossible pour l'équipe ${team.id} (total ${total})`)

    // Carte mystère (§6 bis) : le résultat de chaque carte non protégée est tiré maintenant et reste caché.
    // Les bots ne s'en servent pas.
    if (!team.is_bot) {
      const squadIds = new Set(result.playerIds)
      const byId = new Map(pool.map((p) => [p.id, p]))
      for (const id of result.playerIds) {
        const out = byId.get(id)
        if (!out || result.protectedIds.includes(id)) continue
        const swap = drawMystery({ out, pool, excludedIds: [...squadIds, ...excludedIds], seed: hashSeed(`${teamSeed}:mystery:${id}`) })
        if (swap) mystery.push({ team_id: team.id, out_player_id: id, in_player_id: swap.playerId, outcome: swap.outcome })
      }
    }

    const kept = new Set(result.protectedIds)
    return {
      team_id: team.id,
      profile: result.profile,
      players: result.playerIds.map((id) => ({ player_id: id, protected: kept.has(id) })),
    }
  })

  const done = await call<boolean>(client, 'apply_draw', {
    target_week: weekId,
    payload: { seed, star_total: total, teams, mystery },
  })
  return { done, warnings }
}

