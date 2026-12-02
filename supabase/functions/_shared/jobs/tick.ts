// Traitement périodique : fait tout ce qui est dû à l'instant `now` (matchs, puis tirage suivant).
// Idempotent : le relancer ne refait rien de ce qui est déjà fait.
import { drawWeek } from './draw.ts'
import { playWeek } from './matches.ts'
import { call, type Rpc } from './rpc.ts'

export type TickReport = { draws: number; matches: number; warnings: string[]; errors: string[] }

type Due = { week_id: string; league_id: string; number: number }

/** `league` : ne traiter que cette ligue (mode test). Les matchs passent avant les tirages : le classement en dépend. */
export async function tick(client: Rpc, now: Date = new Date(), league?: string): Promise<TickReport> {
  const report: TickReport = { draws: 0, matches: 0, warnings: [], errors: [] }

  // Une semaine de matchs puis le tirage suivant, tant qu'il y a quelque chose de dû (rattrapage après un arrêt).
  for (let round = 0; round < 30; round++) {
    const played = await dueMatches(client, now, league, report)
    const drawn = await dueDraws(client, now, league, report)
    if (played + drawn === 0) break
  }
  return report
}

async function dueMatches(client: Rpc, now: Date, league: string | undefined, report: TickReport) {
  const due = (await call<Due[]>(client, 'due_matches', { at: now.toISOString() })).filter((w) => !league || w.league_id === league)
  let done = 0
  for (const week of due) {
    try {
      if (await playWeek(client, week.week_id)) {
        report.matches++
        done++
      }
    } catch (e) {
      report.errors.push(`matchs ${week.league_id} semaine ${week.number} : ${(e as Error).message}`)
    }
  }
  return done
}

async function dueDraws(client: Rpc, now: Date, league: string | undefined, report: TickReport) {
  const due = (await call<Due[]>(client, 'due_draws', { at: now.toISOString() })).filter((w) => !league || w.league_id === league)
  let done = 0
  for (const week of due) {
    try {
      const { done: drawn, warnings } = await drawWeek(client, week.week_id)
      if (drawn) {
        report.draws++
        done++
      }
      report.warnings.push(...warnings)
    } catch (e) {
      report.errors.push(`tirage ${week.league_id} semaine ${week.number} : ${(e as Error).message}`)
    }
  }
  return done
}
