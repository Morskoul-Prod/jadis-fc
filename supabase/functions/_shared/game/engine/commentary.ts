// Résumés de match : textes tirés d'un catalogue selon les événements, choisis par la graine du match.
// Ton humoristique, mais on se moque des situations de jeu, jamais de la personne des joueurs (réels).
import { createRng, shuffle, type Rng } from '../random.ts'
import type { MatchEvent, MatchResult, Side } from './match.ts'

export type Commentary = { headline: string; lines: { minute: number; text: string }[] }

type Names = { home: string; away: string }

const GOAL = [
  '{player} conclut proprement pour {team}. Le gardien a vu le ballon passer, c’est déjà ça.',
  'But de {player} ! {team} ouvre une fenêtre dans le filet adverse.',
  '{player} la pousse au fond. {team} fait chauffer le tableau d’affichage.',
  'Ça fait mal : {player} trompe {keeper} pour {team}.',
  '{player} frappe, le ballon fait le reste. {team} score.',
]
const GOAL_ASSIST = [
  '{assist} sert {player} sur un plateau, et {player} ne fait pas la fine bouche.',
  'Belle combinaison : {assist} délivre, {player} finit. {team} applaudit.',
  '{assist} lève la tête, {player} lève les bras. But pour {team}.',
]
const KEEPER_SCORES = [
  '{player}, pourtant gardien de métier, s’offre un but. Le staff jure que c’était prévu.',
  'Un gardien buteur ! {player} a visiblement mal lu la feuille de match.',
]
const DEFENDER_SCORES = [
  '{player} était juste monté pour voir, et il a marqué. Les statistiques adorent.',
  'Un défenseur dans la surface adverse, un but : {player} dit merci à la fatigue des attaquants.',
]
const OUTFIELD_KEEPER = [
  '{keeper} garde les buts sans y être habitué : le ballon l’a bien remarqué.',
  'Dans les buts, {keeper} fait de son mieux. Ce n’est pas son rayon, et ça se voit sur ce coup.',
]
const LATE = ['Dans les arrêts de jeu, {player} ose encore : quel cœur à l’ouvrage.', 'À la fin, {player} joue le meilleur moment : un but tardif !']
const EARLY = ['À peine le temps de s’installer : {player} frappe dès l’entame.']
const LEGEND = ['Une légende ne vieillit jamais : {player} rappelle d’où il vient.']
const WOODWORK = [
  'Le poteau ! {player} a fait trembler le cadre, et le cadre tremble encore.',
  '{player} touche la barre. Les montants de {team} disent : « pas aujourd’hui ».',
]
const SAVE = [
  '{keeper} détourne la frappe de {player} : mur, rideau, porte blindée.',
  'Parade de {keeper} devant {player} ! Les gants ont bien travaillé.',
]
const MISS = ['{player} cadre à côté de la cible. Le ballon visite la tribune.', '{player} manque le cadre ; le public s’en souviendra, ou pas.']

const OFF_POST = [
  '{player} dépanne à un poste inhabituel. Le staff appelle ça de la polyvalence.',
  '{player} joue hors de son poste : on lui a promis que le terrain était pareil partout.',
]
const KEEPER_IN_FIELD = [
  '{player} commence dans le champ, loin de ses gants. L’entraîneur assume : « c’est tactique ».',
]
const OUTFIELD_IN_GOAL = [
  '{player} enfile les gants. L’échauffement des tirs au but a été… rapide.',
]

const SUB = [
  '{in} remplace {out} pour {team} : le plan du banc était écrit d’avance.',
  'Changement chez {team} : {out} sort, {in} entre. Le carnet de notes de l’entraîneur sert enfin.',
  '{in} entre à la place de {out}. {team} sort le plan B de la poche.',
]
const INJURY_SUB = [
  '{out} se tient la cuisse : {in} entre pour {team}. Le staff médical a couru plus vite que le ballon.',
  'Alerte chez {team} : {out} ne peut pas continuer, {in} prend le relais.',
  '{out} sort sur blessure, {in} entre. Le banc de {team} n’avait pas prévu cette minute-là.',
]
const INJURY_NONE = [
  '{player} est touché, mais {team} a déjà utilisé tous ses changements : il reste, en serrant les dents.',
  'Plus aucun changement pour {team} : {player} termine le match comme il peut.',
]
const SUB_LOSING = ['{team} est mené et lance {in} à la place de {out} : le plan « on change tout » est activé.']
const SUB_WINNING = ['{team} mène, alors {in} remplace {out} : on gère, on soigne, on respire.']
const SUB_DRAWING = ['Égalité : {team} sort {out} et lance {in}. Le banc a l’air d’y croire.']

const DRAW_ZERO = ['0-0 : un match propre, pour ceux qui aiment le silence.', 'Aucun but : les deux gardiens repartent avec les honneurs.']
const DRAW = ['Match nul : tout le monde est content, ou personne, c’est selon.', 'Les points sont partagés ; les débats, eux, ne le seront pas.']
const NARROW = ['Victoire de {winner}, à l’arraché. Le chrono a fait sa part.', '{winner} gagne d’un fil. Rien de tel qu’une fin de match tendue.']
const BIG = ['{winner} déroule : {loser} a surtout fait de la figuration.', 'Large victoire de {winner}. {loser} cherche encore le fil du match.']
const SHOWER = ['Match fou : {total} buts. Les gardiens demandent une médiation.']

function pick(rng: Rng, templates: string[], used: Set<string>): string {
  const free = templates.filter((t) => !used.has(t))
  const chosen = shuffle(rng, free.length ? free : templates)[0]!
  used.add(chosen)
  return chosen
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')

export function commentate(result: MatchResult, names: Names, seed: number): Commentary {
  const rng = createRng((seed ^ 0x9e3779b9) >>> 0)
  const used = new Set<string>()
  const team = (side: Side) => names[side]
  const lines: Commentary['lines'] = []

  for (const note of result.notes) {
    const values = { player: note.player.name, team: team(note.side) }
    const template =
      note.fit === 'goalkeeper'
        ? pick(rng, note.slot === 'GB' ? OUTFIELD_IN_GOAL : KEEPER_IN_FIELD, used)
        : pick(rng, OFF_POST, used)
    lines.push({ minute: 0, text: fill(template, values) })
  }

  const narrate = (event: MatchEvent): string | null => {
    const values = {
      player: event.player.name,
      assist: event.assist?.name ?? '',
      keeper: event.keeper.name,
      team: team(event.side),
    }
    if (event.kind === 'goal') {
      const special = event.tags.includes('keeper_scores')
        ? KEEPER_SCORES
        : event.tags.includes('defender_scores')
          ? DEFENDER_SCORES
          : event.tags.includes('outfield_keeper_beaten') && rng() < 0.5
            ? OUTFIELD_KEEPER
            : event.tags.includes('late') && rng() < 0.5
              ? LATE
              : event.tags.includes('early') && rng() < 0.5
                ? EARLY
                : event.tags.includes('legend') && rng() < 0.5
                  ? LEGEND
                  : event.assist
                    ? GOAL_ASSIST
                    : GOAL
      return fill(pick(rng, special, used), values)
    }
    if (event.kind === 'woodwork') return fill(pick(rng, WOODWORK, used), values)
    return null
  }

  for (const event of result.events) {
    const text = narrate(event)
    if (text) lines.push({ minute: event.minute, text })
  }
  // Quelques arrêts et occasions manquées pour donner du rythme, sans noyer les buts.
  const near = result.events.filter((e) => e.kind === 'save' || e.kind === 'miss')
  for (const event of shuffle(rng, near).slice(0, 3)) {
    const values = { player: event.player.name, keeper: event.keeper.name, team: team(event.side), assist: '' }
    lines.push({ minute: event.minute, text: fill(pick(rng, event.kind === 'save' ? SAVE : MISS, used), values) })
  }
  for (const injury of result.injuries.filter((i) => !i.replacedBy)) {
    lines.push({ minute: injury.minute, text: fill(pick(rng, INJURY_NONE, used), { player: injury.player.name, team: team(injury.side) }) })
  }
  for (const sub of result.substitutions) {
    const pool = sub.when === 'injury' ? INJURY_SUB : sub.when === 'losing' ? SUB_LOSING : sub.when === 'winning' ? SUB_WINNING : sub.when === 'drawing' ? SUB_DRAWING : SUB
    lines.push({ minute: sub.minute, text: fill(pick(rng, pool, used), { out: sub.out.name, in: sub.in.name, team: team(sub.side) }) })
  }
  lines.sort((a, b) => a.minute - b.minute)

  const { homeGoals, awayGoals } = result
  const total = homeGoals + awayGoals
  let headline: string
  if (homeGoals === awayGoals) headline = pick(rng, total === 0 ? DRAW_ZERO : DRAW, used)
  else {
    const homeWins = homeGoals > awayGoals
    const values = { winner: homeWins ? names.home : names.away, loser: homeWins ? names.away : names.home, total: String(total) }
    const gap = Math.abs(homeGoals - awayGoals)
    headline = fill(pick(rng, total >= 6 ? SHOWER : gap >= 3 ? BIG : NARROW, used), values)
  }
  return { headline, lines }
}
