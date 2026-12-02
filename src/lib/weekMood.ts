// Message de la semaine : ce que le tirage annonce (« va falloir jouer béton ») et une formation conseillée.
import { bestPlacement } from '@game/lineup/lineup.ts'
import { FORMATION_IDS, type FormationId } from '@game/lineup/formations.ts'
import { LINE_BY_POSITION, type Position } from '@game/positions.ts'
import { createRng } from '@game/random.ts'

type MoodCard = { player_id: string; position: Position; secondary_positions?: readonly Position[]; stars: number }

export type MoodKind = 'concrete' | 'fire' | 'midfield' | 'balanced'
export type WeekMood = {
  kind: MoodKind
  icon: string
  title: string
  text: string
  /** Joueurs de champ par ligne. */
  counts: { defence: number; midfield: number; attack: number }
  formation: FormationId
}

const MOODS: Record<MoodKind, { icon: string; title: string; text: string }> = {
  concrete: { icon: '🧱', title: 'Cette semaine, va falloir jouer béton', text: 'Des défenseurs partout, peu de monde devant : on ferme la boutique et on attend le contre.' },
  fire: { icon: '🔥', title: 'Cette semaine, on lâche les chevaux', text: 'Ça déborde d’attaquants et la défense est légère : marque un but de plus qu’eux.' },
  midfield: { icon: '🎯', title: 'Cette semaine, on confisque le ballon', text: 'Le milieu est blindé : fais tourner, l’adversaire courra derrière.' },
  balanced: { icon: '⚖️', title: 'Cette semaine, tout est possible', text: 'Un groupe équilibré : à toi de choisir ton plan.' },
}

/** Formation où le groupe rend le mieux (étoiles × adéquation au poste), comme la composition automatique. */
export function bestFormation(cards: readonly MoodCard[]): FormationId {
  const squad = cards.map((c) => ({ id: c.player_id, position: c.position, secondary_positions: c.secondary_positions, stars: c.stars }))
  let best: { formation: FormationId; score: number } | undefined
  for (const formation of FORMATION_IDS) {
    const { score } = bestPlacement(formation, squad, createRng(1))
    if (!best || score > best.score) best = { formation, score }
  }
  return best!.formation
}

export function weekMood(cards: readonly MoodCard[]): WeekMood {
  const counts = { defence: 0, midfield: 0, attack: 0 }
  for (const card of cards) {
    const line = LINE_BY_POSITION[card.position]
    if (line !== 'goal') counts[line]++
  }
  const { defence: d, midfield: m, attack: a } = counts
  const kind: MoodKind =
    d >= 7 || (d >= 6 && a <= 3) ? 'concrete' : a >= 6 || (a >= 5 && d <= 4) ? 'fire' : m >= 6 ? 'midfield' : 'balanced'
  return { kind, ...MOODS[kind], counts, formation: bestFormation(cards) }
}
