// Hasard reproductible : toute la logique du jeu reçoit une graine, jamais Math.random().
export type Rng = () => number

/** mulberry32 : petit générateur à graine entière, valeurs dans [0, 1[. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Élément tiré avec une probabilité proportionnelle à son poids ; undefined si aucun poids positif. */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (item: T) => number): T | undefined {
  const weights = items.map((item) => Math.max(0, weight(item)))
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (total <= 0) return undefined
  let cursor = rng() * total
  for (let i = 0; i < items.length; i++) {
    cursor -= weights[i]!
    if (cursor < 0) return items[i]
  }
  return items[items.length - 1]
}

export function pickOne<T>(rng: Rng, items: readonly T[]): T | undefined {
  return items.length ? items[Math.floor(rng() * items.length)] : undefined
}

/** Copie mélangée (Fisher-Yates). */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy
}

/** Graine entière stable déduite d'un texte (FNV-1a). */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}
