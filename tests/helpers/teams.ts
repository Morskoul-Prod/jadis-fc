// Équipes synthétiques pour régler et vérifier le moteur.
import type { EnginePlayer, EngineTeam } from '../../supabase/functions/_shared/game/engine/match.ts'
import { FORMATIONS, type FormationId, type Style } from '../../supabase/functions/_shared/game/lineup/formations.ts'
import type { Position } from '../../supabase/functions/_shared/game/positions.ts'

let serial = 0
export const player = (position: Position, stars: number, extra: Partial<EnginePlayer> = {}): EnginePlayer => ({
  id: `j${++serial}`,
  name: `Joueur ${serial}`,
  position,
  stars,
  form: 0,
  ...extra,
})

/** Onze joueurs à leur poste naturel, tous à `stars` étoiles. */
export function uniformTeam(
  name: string,
  formation: FormationId,
  style: Style,
  stars = 3,
  extra: Partial<EngineTeam> = {},
): EngineTeam {
  return { name, formation, style, starters: FORMATIONS[formation].map((slot) => player(slot, stars)), ...extra }
}
