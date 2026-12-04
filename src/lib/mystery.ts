// Carte mystère (conception §6 bis) : état de la semaine (réponse de my_mystery) et libellés de l'échange.
import type { MysteryOutcome } from '@game/mystery/mystery.ts'
import type { SquadCard } from './squad.ts'

export type { MysteryOutcome }

export type MysterySwap = { outcome: MysteryOutcome; swapped_at: string; out: SquadCard; in: SquadCard }

export type MyMystery = {
  week_id: string
  opens_at: string
  closes_at: string
  closed: boolean
  /** false pour une semaine tirée avant l'arrivée de la carte mystère. */
  available: boolean
  swap: MysterySwap | null
}

/**
 * - hidden : rien à montrer (semaine sans carte mystère, ou match joué sans échange) ;
 * - soon : pas encore ouverte (avant mardi) ;
 * - open : échange possible ;
 * - used : échange fait cette semaine.
 */
export type MysteryState = 'hidden' | 'soon' | 'open' | 'used'

export function mysteryState(m: MyMystery | null, now = Date.now()): MysteryState {
  if (!m) return 'hidden'
  if (m.swap) return 'used'
  if (!m.available || m.closed || now >= new Date(m.closes_at).getTime()) return 'hidden'
  return now < new Date(m.opens_at).getTime() ? 'soon' : 'open'
}

export const OUTCOME_TEXT: Record<MysteryOutcome, { title: string; text: string }> = {
  legend: { title: 'Légende !', text: 'Le gros lot : une légende du club rejoint ton groupe.' },
  better: { title: 'Bonne pioche !', text: 'Mieux noté que celui que tu as donné.' },
  equal: { title: 'Même niveau', text: 'Autant d’étoiles : un nouveau visage, sans perte.' },
  worse: { title: 'Pas de chance…', text: 'Moins bien noté. Ça arrive aux meilleurs managers.' },
}

/** Jour d'ouverture lisible : « mardi 0 h ». */
export function formatOpening(iso: string): string {
  const date = new Date(iso)
  const day = date.toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'Europe/Paris' })
  const time = date.toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':00', ' h').replace(':', ' h ')
  return `${day} ${time}`
}
