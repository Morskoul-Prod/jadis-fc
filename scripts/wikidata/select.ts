// Limite un effectif aux joueurs les mieux renseignés, en gardant des postes et des notes variés.
import type { Position } from '../../supabase/functions/_shared/game/positions.ts'

export type Selectable = { position: Position; stars: number; clubMatches: number; score: number; level: number }

// Au-delà de ce niveau de carrière, un joueur connu est gardé même s'il n'a fait que passer.
const NOTABLE_LEVEL = 70

// Répartition visée hors légendes, pour que les totaux hebdomadaires restent atteignables.
const SHARES: [stars: number, share: number][] = [[1, 0.3], [2, 0.4], [3, 0.3]]
const POSITION_MINIMUMS: Record<Position, number> = { GB: 10, DD: 10, DC: 20, DG: 10, MIL: 30, AIL: 10, BU: 20 }

const best = (a: Selectable, b: Selectable) => b.score - a.score || b.clubMatches - a.clubMatches

export function selectSquad<T extends Selectable>(players: T[], max: number): { kept: T[]; dropped: T[] } {
  if (players.length <= max) return { kept: [...players], dropped: [] }
  const ranked = [...players].sort(best)
  // Les joueurs connus de moins de 4★ ne prennent que la moitié des places restantes : sans cette limite,
  // un club très fourni (Marseille) les garde tous et il ne reste aucun 1★ pour atteindre les petits totaux.
  const legends = ranked.filter((p) => p.stars >= 4).slice(0, max)
  const notable = ranked.filter((p) => p.stars < 4 && p.level >= NOTABLE_LEVEL).slice(0, Math.floor((max - legends.length) / 2))
  const kept = new Set<T>([...legends, ...notable])

  // Par note, les meilleurs scores d'abord : fidèles du club et joueurs connus restés peu de temps.
  const queues = SHARES.map(([stars]) => ranked.filter((p) => p.stars === stars))
  // Alternance 1★, 2★, 3★ : les postes ne sont pas remplis avec les seuls meilleurs.
  const mixed = ranked
    .filter((p) => p.stars < 4)
    .map((player) => {
      const share = SHARES.findIndex(([stars]) => stars === player.stars)
      return { player, turn: queues[share]!.indexOf(player) / SHARES[share]![1] }
    })
    .sort((a, b) => a.turn - b.turn)
    .map((entry) => entry.player)

  // D'abord les postes, légendes comprises.
  for (const [position, minimum] of Object.entries(POSITION_MINIMUMS)) {
    let have = [...kept].filter((p) => p.position === position).length
    for (const player of mixed) {
      if (have >= minimum || kept.size >= max) break
      if (player.position === position && !kept.has(player)) {
        kept.add(player)
        have++
      }
    }
  }

  const room = max - [...kept].filter((p) => p.stars >= 4).length
  for (const [index, [stars, share]] of SHARES.entries()) {
    let have = [...kept].filter((p) => p.stars === stars).length
    for (const player of queues[index]!) {
      if (have >= Math.round(room * share) || kept.size >= max) break
      if (!kept.has(player)) {
        kept.add(player)
        have++
      }
    }
  }
  // Places restantes : une catégorie manquait de joueurs.
  for (const player of ranked) {
    if (kept.size >= max) break
    kept.add(player)
  }
  return { kept: ranked.filter((p) => kept.has(p)), dropped: ranked.filter((p) => !kept.has(p)) }
}
