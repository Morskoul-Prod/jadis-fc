// Ouverture de la pochette du tirage : ordre de révélation, podium et rythme du mode auto.
import { LEGEND_STARS } from './squad.ts'

type PackCard = { player_id: string; name: string; stars: number }

export type PackTier = 'standard' | 'good' | 'legend'

export const tierOf = (stars: number): PackTier => (stars >= LEGEND_STARS ? 'legend' : stars === 3 ? 'good' : 'standard')

/** Petit hachage stable : mélange les joueurs d'un même nombre d'étoiles sans changer d'un rechargement à l'autre. */
function mix(id: string, salt: string): number {
  let h = 2166136261
  for (const ch of salt + id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}

/** Du moins bien noté au mieux noté : les légendes arrivent en dernier. */
export function revealOrder<T extends PackCard>(cards: readonly T[], salt = ''): T[] {
  return [...cards].sort((a, b) => a.stars - b.stars || mix(a.player_id, salt) - mix(b.player_id, salt))
}

/** Les trois mieux notés, du meilleur au troisième. */
export function podium<T extends PackCard>(cards: readonly T[], salt = ''): T[] {
  return revealOrder(cards, salt).reverse().slice(0, 3)
}

/** Mode auto (ms) : temps avant de retourner la carte, puis temps où elle reste affichée. */
export function autoDelays(stars: number): { flip: number; hold: number } {
  const tier = tierOf(stars)
  if (tier === 'legend') return { flip: 2200, hold: 4000 }
  return { flip: 1000, hold: tier === 'good' ? 2600 : 1900 }
}
