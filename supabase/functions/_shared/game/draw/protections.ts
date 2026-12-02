// Protégés : un par ligne, exclusifs entre équipes du même club (docs/conception.md §6).
import type { Line } from '../positions.ts'
import { pickOne, type Rng } from '../random.ts'

export type ProtectionRequest = {
  teamId: string
  clubId: string
  playerId: string
  line: Line
  /** Rang au classement (1 = premier). null : pas de classement, première semaine. */
  standing: number | null
}

export type ProtectionOutcome = { accepted: ProtectionRequest[]; refused: ProtectionRequest[] }

/**
 * Quand plusieurs équipes du même club veulent le même joueur, le moins bien classé l'emporte ;
 * à égalité, ou sans classement, tirage au sort. Les perdants n'ont pas de protégé sur cette ligne.
 */
export function resolveProtections(requests: ProtectionRequest[], rng: Rng): ProtectionOutcome {
  const seen = new Set<string>()
  for (const r of requests) {
    const key = `${r.teamId}:${r.line}`
    if (seen.has(key)) throw new Error(`Une équipe ne protège qu'un joueur par ligne (${key})`)
    seen.add(key)
  }

  const groups = new Map<string, ProtectionRequest[]>()
  for (const r of requests) {
    const key = `${r.clubId}:${r.playerId}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }

  const accepted: ProtectionRequest[] = []
  const refused: ProtectionRequest[] = []
  for (const group of groups.values()) {
    const ranked = group.every((r) => r.standing !== null)
    const worst = ranked ? Math.max(...group.map((r) => r.standing!)) : null
    const contenders = ranked ? group.filter((r) => r.standing === worst) : group
    const winner = group.length === 1 ? group[0]! : pickOne(rng, contenders)!
    for (const r of group) (r === winner ? accepted : refused).push(r)
  }
  return { accepted, refused }
}

/** Joueurs qu'une équipe ne peut pas tirer : protégés acceptés des autres équipes de son club. */
export function excludedFor(teamId: string, clubId: string, accepted: ProtectionRequest[]): string[] {
  return accepted.filter((r) => r.clubId === clubId && r.teamId !== teamId).map((r) => r.playerId)
}
