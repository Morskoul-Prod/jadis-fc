// Traitement périodique : fait tout ce qui est dû à l'instant `now` (tirages, puis matchs).
// Idempotent : le relancer ne refait rien de ce qui est déjà fait.
import { drawWeek } from './draw.ts'
import { call, type Rpc } from './rpc.ts'

export type TickReport = { draws: number; warnings: string[]; errors: string[] }

export async function tick(client: Rpc, now: Date = new Date()): Promise<TickReport> {
  const report: TickReport = { draws: 0, warnings: [], errors: [] }

  const due = await call<{ week_id: string; league_id: string; number: number }[]>(client, 'due_draws', {
    at: now.toISOString(),
  })
  for (const week of due) {
    try {
      const { done, warnings } = await drawWeek(client, week.week_id)
      if (done) report.draws++
      report.warnings.push(...warnings)
    } catch (e) {
      report.errors.push(`tirage ${week.league_id} semaine ${week.number} : ${(e as Error).message}`)
    }
  }
  return report
}
