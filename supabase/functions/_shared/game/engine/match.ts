// Moteur de match : minute par minute, graine injectée, même graine = même résultat (conception §10, §12).
import { fitFactor, fitKind, type FitKind } from '../lineup/fit.ts'
import { FORMATIONS, STYLE_BEATS, type FormationId, type Style } from '../lineup/formations.ts'
import { LINE_BY_POSITION, type Line, type Position } from '../positions.ts'
import { createRng, pickWeighted, type Rng } from '../random.ts'
import { ENGINE } from './params.ts'

export type EnginePlayer = {
  id: string
  name: string
  position: Position
  secondary_positions?: readonly Position[]
  stars: number
  /** Effet de la forme (ex. 0,02 pour +2 %). */
  form: number
  trait?: string | null
}

export type TrainingLevels = Partial<Record<'defence' | 'midfield' | 'attack' | 'fitness', number>>

export type EngineTeam = {
  name: string
  formation: FormationId
  style: Style
  /** starters[i] occupe la place i de la formation. */
  starters: EnginePlayer[]
  training?: TrainingLevels
  /** Somme des effets du quiz de la semaine (ex. 0,015). */
  quizBonus?: number
}

export type Side = 'home' | 'away'
export type EventKind = 'goal' | 'save' | 'miss' | 'woodwork'
export type PlayerRef = { id: string; name: string }

export type MatchEvent = {
  minute: number
  side: Side
  kind: EventKind
  player: PlayerRef
  assist?: PlayerRef
  keeper: PlayerRef
  /** Situations drôles ou notables, utilisées par le catalogue de résumés. */
  tags: string[]
}

export type MatchResult = {
  homeGoals: number
  awayGoals: number
  events: MatchEvent[]
  stats: { possession: Record<Side, number>; shots: Record<Side, number>; onTarget: Record<Side, number> }
  /** Faits de composition : joueurs hors poste, gardien dans le champ, etc. */
  notes: { side: Side; player: PlayerRef; fit: FitKind; slot: Position }[]
}

type Powers = Record<Line, number>

type Prepared = {
  team: EngineTeam
  powers: Powers
  /** Pour tirer les buteurs : poids de chaque titulaire. */
  shooters: { player: EnginePlayer; weight: number; line: Line; trait: number }[]
  keeper: EnginePlayer
  fatigueRate: number
}

const traitFactor = (trait: string | null | undefined) => {
  const t = (trait ?? '').toLowerCase()
  for (const [key, factor] of Object.entries(ENGINE.traits)) if (t.includes(key)) return { key, factor }
  return null
}

function prepare(team: EngineTeam, home: boolean): Prepared {
  const slots = FORMATIONS[team.formation]
  if (team.starters.length !== 11) throw new Error('Il faut 11 titulaires')
  const byLine: Record<Line, number[]> = { goal: [], defence: [], midfield: [], attack: [] }
  const shooters: Prepared['shooters'] = []
  let all = 1

  team.starters.forEach((player, i) => {
    const slot = slots[i]!
    const line = LINE_BY_POSITION[slot]
    const eff = player.stars * fitFactor(player, slot) * (1 + player.form)
    byLine[line].push(eff)
    const trait = traitFactor(player.trait)
    if (trait?.key === 'capitaine') all *= trait.factor
    if (trait?.key === 'mur' && line === 'defence') byLine[line][byLine[line].length - 1]! *= trait.factor
    // Qui tire : surtout les attaquants, un peu les milieux, rarement les défenseurs. Peu importe la place occupée.
    const base = { attack: 3, midfield: 1.2, defence: 0.25, goal: 0.02 }[line]
    shooters.push({ player, weight: base * (eff / 3) * (trait?.key === 'buteur' ? trait.factor : 1), line, trait: trait?.key === 'buteur' ? trait.factor : 1 })
  })

  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length
  const training = team.training ?? {}
  const level = (key: 'defence' | 'midfield' | 'attack') => 1 + (ENGINE.trainingMax * (training[key] ?? 0)) / 100
  const bonus = 1 + (team.quizBonus ?? 0)
  const venue = home ? 1 + ENGINE.homeAdvantage : 1
  const tuning = ENGINE.formationTuning[team.formation]
  const shape = (line: 'defence' | 'midfield' | 'attack') =>
    (byLine[line].length / ENGINE.lineReference[line]) ** ENGINE.formationExponent * tuning[line]

  const powers: Powers = {
    goal: mean(byLine.goal) * all * bonus,
    defence: mean(byLine.defence) * shape('defence') * level('defence') * all * bonus * venue,
    midfield: mean(byLine.midfield) * shape('midfield') * level('midfield') * all * bonus * venue,
    attack: mean(byLine.attack) * shape('attack') * level('attack') * all * bonus * venue,
  }

  const relief = 1 - (ENGINE.fitnessRelief * (training.fitness ?? 0)) / 100
  const fatigueRate = ENGINE.fatigue * relief * (team.style === 'pressing' ? ENGINE.pressingFatigueMultiplier : 1)
  return { team, powers, shooters, keeper: team.starters[0]!, fatigueRate }
}

const tired = (p: Prepared, minute: number): Powers => {
  const loss = Math.max(0, (minute - ENGINE.fatigueStart) / (ENGINE.minutes - ENGINE.fatigueStart)) * p.fatigueRate
  const k = 1 - loss
  return { goal: p.powers.goal * k, defence: p.powers.defence * k, midfield: p.powers.midfield * k, attack: p.powers.attack * k }
}

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))

function attack(
  rng: Rng,
  minute: number,
  side: Side,
  att: Prepared,
  def: Prepared,
  a: Powers,
  d: Powers,
  share: number,
  edge: number,
): MatchEvent | null {
  const quality = a.attack / Math.max(d.defence, 0.01)
  const rate = ENGINE.chanceRate * 2 * share * edge * quality ** ENGINE.chanceQualityExponent
  if (rng() >= rate) return null

  const shooter = pickWeighted(rng, att.shooters, (s) => s.weight)!
  const assistPool = att.shooters.filter((s) => s.player !== shooter.player && s.line !== 'goal')
  const assist = rng() < 0.65 ? pickWeighted(rng, assistPool, (s) => (s.line === 'defence' ? 0.4 : 2))?.player : undefined

  const keeperPower = Math.max(d.goal, 0.05) / 3
  const pGoal = clamp(
    ENGINE.baseGoalChance * quality ** ENGINE.goalQualityExponent * keeperPower ** -ENGINE.goalKeeperExponent * shooter.trait,
    ENGINE.goalChanceBounds,
  )
  const roll = rng()
  const kind: EventKind =
    roll < pGoal
      ? 'goal'
      : roll < pGoal + (1 - pGoal) * ENGINE.saveShare
        ? 'save'
        : roll < pGoal + (1 - pGoal) * (ENGINE.saveShare + ENGINE.woodworkShare)
          ? 'woodwork'
          : 'miss'

  const tags: string[] = []
  const keeperKind = fitKind(def.keeper, 'GB')
  if (kind === 'goal' && LINE_BY_POSITION[shooter.player.position] === 'goal') tags.push('keeper_scores')
  if (kind === 'goal' && shooter.line === 'defence') tags.push('defender_scores')
  if (kind === 'goal' && keeperKind === 'goalkeeper') tags.push('outfield_keeper_beaten')
  if (kind === 'goal' && minute >= 80) tags.push('late')
  if (kind === 'goal' && shooter.player.stars >= 4) tags.push('legend')
  if (kind === 'goal' && minute <= 5) tags.push('early')

  return {
    minute,
    side,
    kind,
    player: { id: shooter.player.id, name: shooter.player.name },
    assist: assist ? { id: assist.id, name: assist.name } : undefined,
    keeper: { id: def.keeper.id, name: def.keeper.name },
    tags,
  }
}

export function simulateMatch(home: EngineTeam, away: EngineTeam, seed: number): MatchResult {
  const rng = createRng(seed)
  const h = prepare(home, true)
  const a = prepare(away, false)

  const homeEdge = STYLE_BEATS[home.style] === away.style ? 1 + ENGINE.styleEdge : STYLE_BEATS[away.style] === home.style ? 1 - ENGINE.styleEdge : 1
  const awayEdge = 2 - homeEdge

  const events: MatchEvent[] = []
  let shareSum = 0
  for (let minute = 1; minute <= ENGINE.minutes; minute++) {
    const hp = tired(h, minute)
    const ap = tired(a, minute)
    const k = ENGINE.possessionExponent
    const homeShare = hp.midfield ** k / (hp.midfield ** k + ap.midfield ** k)
    shareSum += homeShare
    const first: Side = rng() < 0.5 ? 'home' : 'away'
    for (const side of first === 'home' ? (['home', 'away'] as const) : (['away', 'home'] as const)) {
      const event =
        side === 'home'
          ? attack(rng, minute, 'home', h, a, hp, ap, homeShare, homeEdge)
          : attack(rng, minute, 'away', a, h, ap, hp, 1 - homeShare, awayEdge)
      if (event) events.push(event)
    }
  }

  const count = (side: Side, pred: (e: MatchEvent) => boolean) => events.filter((e) => e.side === side && pred(e)).length
  const shots = (side: Side) => count(side, () => true)
  const onTarget = (side: Side) => count(side, (e) => e.kind === 'goal' || e.kind === 'save')
  const homePossession = Math.round((shareSum / ENGINE.minutes) * 100)

  const notes: MatchResult['notes'] = []
  for (const [side, team] of [['home', home], ['away', away]] as const) {
    team.starters.forEach((player, i) => {
      const slot = FORMATIONS[team.formation][i]!
      const fit = fitKind(player, slot)
      if (fit === 'goalkeeper' || fit === 'far' || fit === 'adjacent') notes.push({ side, player: { id: player.id, name: player.name }, fit, slot })
    })
  }

  return {
    homeGoals: count('home', (e) => e.kind === 'goal'),
    awayGoals: count('away', (e) => e.kind === 'goal'),
    events,
    stats: {
      possession: { home: homePossession, away: 100 - homePossession },
      shots: { home: shots('home'), away: shots('away') },
      onTarget: { home: onTarget('home'), away: onTarget('away') },
    },
    notes,
  }
}
