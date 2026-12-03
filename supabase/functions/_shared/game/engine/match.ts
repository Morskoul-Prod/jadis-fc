// Moteur de match : minute par minute, graine injectée, même graine = même résultat (conception §10, §12).
import { fitFactor, fitKind, type FitKind } from '../lineup/fit.ts'
import { FORMATIONS, STYLE_BEATS, type FormationId, type Style } from '../lineup/formations.ts'
import { LINE_BY_POSITION, type Line, type Position } from '../positions.ts'
import { substitutionDue, type SubstitutionRule } from '../lineup/substitutions.ts'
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
  /** Remplaçants disponibles (le reste du groupe). */
  bench?: EnginePlayer[]
  /** Remplacements prévus avant le match (5 au plus) ; l'entrant prend la place du sortant. */
  substitutions?: SubstitutionRule[]
  training?: TrainingLevels
  /** Somme des effets du quiz de la semaine (ex. 0,015). */
  quizBonus?: number
}

export type { SubstitutionRule } from '../lineup/substitutions.ts'

export type Side = 'home' | 'away'
export type EventKind = 'goal' | 'save' | 'miss' | 'woodwork'
export type PlayerRef = { id: string; name: string }

/** Actions sans effet sur le score : elles nourrissent les notes des joueurs (milieux et défenseurs surtout). */
export type ActionKind = 'tackle' | 'interception' | 'clearance' | 'block' | 'key_pass'
export type MatchAction = { minute: number; side: Side; kind: ActionKind; player: PlayerRef }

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
  /** Tacles, interceptions, dégagements, tirs contrés, passes clés. */
  actions: MatchAction[]
  stats: { possession: Record<Side, number>; shots: Record<Side, number>; onTarget: Record<Side, number> }
  /** Remplacements réellement effectués, dans l'ordre. */
  substitutions: { minute: number; side: Side; out: PlayerRef; in: PlayerRef; when: SubstitutionRule['when'] }[]
  /** Blessures : `replacedBy` est null si plus aucun changement possible (le joueur reste, diminué). */
  injuries: { minute: number; side: Side; player: PlayerRef; replacedBy: PlayerRef | null }[]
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
  /** Minute d'entrée de chaque place (0 = titulaire) : un entrant arrive frais. */
  enteredAt: number[]
}

const traitFactor = (trait: string | null | undefined) => {
  const t = (trait ?? '').toLowerCase()
  for (const [key, factor] of Object.entries(ENGINE.traits)) if (t.includes(key)) return { key, factor }
  return null
}

function prepare(team: EngineTeam, home: boolean, onPitch: EnginePlayer[] = team.starters, enteredAt: number[] = onPitch.map(() => 0)): Prepared {
  const slots = FORMATIONS[team.formation]
  if (team.starters.length !== 11) throw new Error('Il faut 11 titulaires')
  const byLine: Record<Line, number[]> = { goal: [], defence: [], midfield: [], attack: [] }
  const shooters: Prepared['shooters'] = []
  let all = 1

  onPitch.forEach((player, i) => {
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
  return { team, powers, shooters, keeper: onPitch[0]!, fatigueRate, enteredAt }
}

const tired = (p: Prepared, minute: number): Powers => {
  const span = ENGINE.minutes - ENGINE.fatigueStart
  const mean = p.enteredAt.reduce((sum, at) => sum + Math.max(0, (minute - ENGINE.fatigueStart - at) / span), 0) / p.enteredAt.length
  const loss = mean * p.fatigueRate
  const k = 1 - loss
  return { goal: p.powers.goal * k, defence: p.powers.defence * k, midfield: p.powers.midfield * k, attack: p.powers.attack * k }
}

const ref = (p: EnginePlayer): PlayerRef => ({ id: p.id, name: p.name })

/** Tir non converti : parfois une passe clé en amont, parfois un défenseur qui contre. */
function extraActions(rng: Rng, event: MatchEvent, att: Prepared, def: Prepared, out: MatchAction[]) {
  if (event.kind === 'goal') return
  if (rng() < ENGINE.actions.keyPassChance) {
    const pool = att.shooters.filter((s) => s.player.id !== event.player.id)
    const creator = pickWeighted(rng, pool, (s) => ENGINE.actions.creatorWeights[s.line] * s.player.stars)
    if (creator) out.push({ minute: event.minute, side: event.side, kind: 'key_pass', player: ref(creator.player) })
  }
  if (event.kind === 'miss' && rng() < ENGINE.actions.blockChance) {
    const blocker = pickWeighted(rng, def.shooters, (s) => (s.line === 'defence' ? 3 : s.line === 'midfield' ? 0.6 : 0) * s.player.stars)
    if (blocker) out.push({ minute: event.minute, side: event.side === 'home' ? 'away' : 'home', kind: 'block', player: ref(blocker.player) })
  }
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
  let h = prepare(home, true)
  let a = prepare(away, false)
  const bench = { home: [...(home.bench ?? [])], away: [...(away.bench ?? [])] }
  const onPitch = { home: [...home.starters], away: [...away.starters] }
  const entered = { home: onPitch.home.map(() => 0), away: onPitch.away.map(() => 0) }
  const used = { home: new Set<number>(), away: new Set<number>() }
  const substitutions: MatchResult['substitutions'] = []
  const injuries: MatchResult['injuries'] = []
  // Blessures : tirées sur un générateur à part, pour ne pas changer le déroulé du reste du match.
  const injuryRng = createRng((seed ^ 0x1abc5eed) >>> 0)
  const planned = (['home', 'away'] as const).map((side) =>
    injuryRng() < ENGINE.injuryChance
      ? { side, minute: 5 + Math.floor(injuryRng() * 81), slot: 1 + Math.floor(injuryRng() * 10) }
      : null,
  )

  const actionRng = createRng((seed ^ 0x0ac71005) >>> 0)
  const actions: MatchAction[] = []

  const homeEdge = STYLE_BEATS[home.style] === away.style ? 1 + ENGINE.styleEdge : STYLE_BEATS[away.style] === home.style ? 1 - ENGINE.styleEdge : 1
  const awayEdge = 2 - homeEdge

  const events: MatchEvent[] = []
  let shareSum = 0
  let homeGoals = 0
  let awayGoals = 0
  for (let minute = 1; minute <= ENGINE.minutes; minute++) {
    // Remplacements prévus : évalués avant la minute, d'après le score à cet instant.
    for (const side of ['home', 'away'] as const) {
      const team = side === 'home' ? home : away
      const diff = side === 'home' ? homeGoals - awayGoals : awayGoals - homeGoals
      let changed = false
      const count = () => substitutions.filter((x) => x.side === side).length
      const swap = (slot: number, incoming: number, when: MatchResult['substitutions'][number]['when']) => {
        const [entrant] = bench[side].splice(incoming, 1)
        const leaving = onPitch[side][slot]!
        substitutions.push({
          minute,
          side,
          out: { id: leaving.id, name: leaving.name },
          in: { id: entrant!.id, name: entrant!.name },
          when,
        })
        onPitch[side][slot] = entrant!
        entered[side][slot] = minute
        changed = true
        return entrant!
      }

      // Blessure à cette minute : la règle prévue pour ce joueur, sinon le meilleur remplaçant au poste.
      const injury = planned.find((p) => p?.side === side && p.minute === minute)
      if (injury) {
        const hurt = onPitch[side][injury.slot]!
        const rules = (team.substitutions ?? []).slice(0, ENGINE.maxSubstitutions)
        const ruleIndex = rules.findIndex((r, i) => !used[side].has(i) && r.out === hurt.id && r.when === 'injury' && bench[side].some((b) => b.id === r.in))
        const anyIndex = ruleIndex >= 0 ? ruleIndex : rules.findIndex((r, i) => !used[side].has(i) && r.out === hurt.id && bench[side].some((b) => b.id === r.in))
        let entrant: EnginePlayer | null = null
        if (count() < ENGINE.maxSubstitutions && bench[side].length > 0) {
          if (anyIndex >= 0) {
            used[side].add(anyIndex)
            entrant = swap(injury.slot, bench[side].findIndex((b) => b.id === rules[anyIndex]!.in), 'injury')
          } else {
            // On ménage les remplaçants que le manager a prévus ailleurs, sauf s'il n'y a plus que ceux-là.
            const reserved = new Set(rules.filter((_r, i) => !used[side].has(i)).map((r) => r.in))
            const free = bench[side].filter((b) => !reserved.has(b.id))
            const pool = free.length ? free : bench[side]
            const slotPosition = FORMATIONS[team.formation][injury.slot]!
            const best = pool.reduce((a, b) => (b.stars * fitFactor(b, slotPosition) > a.stars * fitFactor(a, slotPosition) ? b : a))
            entrant = swap(injury.slot, bench[side].indexOf(best), 'injury')
          }
        } else {
          // Plus de changement possible : le joueur reste sur le terrain, très diminué.
          onPitch[side][injury.slot] = { ...hurt, form: ENGINE.injuredForm }
          changed = true
        }
        injuries.push({ minute, side, player: { id: hurt.id, name: hurt.name }, replacedBy: entrant ? { id: entrant.id, name: entrant.name } : null })
      }
      ;(team.substitutions ?? []).slice(0, ENGINE.maxSubstitutions).forEach((rule, index) => {
        if (used[side].has(index) || count() >= ENGINE.maxSubstitutions || !substitutionDue(rule, minute, diff)) return
        const slot = onPitch[side].findIndex((p) => p.id === rule.out)
        const incoming = bench[side].findIndex((p) => p.id === rule.in)
        if (slot < 0 || incoming < 0) return
        used[side].add(index)
        swap(slot, incoming, rule.when)
      })
      if (changed) {
        if (side === 'home') h = prepare(home, true, onPitch.home, entered.home)
        else a = prepare(away, false, onPitch.away, entered.away)
      }
    }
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
      if (event) {
        events.push(event)
        if (event.kind === 'goal') event.side === 'home' ? homeGoals++ : awayGoals++
        extraActions(actionRng, event, event.side === 'home' ? h : a, event.side === 'home' ? a : h, actions)
      }
    }
    // Duels et interceptions : plus nombreux quand l'adversaire a le ballon.
    for (const side of ['home', 'away'] as const) {
      const own = side === 'home' ? h : a
      const opponentShare = side === 'home' ? 1 - homeShare : homeShare
      if (actionRng() >= ENGINE.actions.defensiveRate * 2 * opponentShare) continue
      const doer = pickWeighted(actionRng, own.shooters, (s) => ENGINE.actions.defenceWeights[s.line] * s.player.stars)
      if (!doer) continue
      const roll = actionRng()
      const kind: ActionKind = roll < 0.45 ? 'tackle' : roll < 0.8 ? 'interception' : 'clearance'
      // Un dégagement est l'affaire des défenseurs : un milieu fait un tacle à la place.
      actions.push({ minute, side, kind: kind === 'clearance' && doer.line !== 'defence' ? 'tackle' : kind, player: ref(doer.player) })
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
    actions,
    substitutions,
    injuries,
    stats: {
      possession: { home: homePossession, away: 100 - homePossession },
      shots: { home: shots('home'), away: shots('away') },
      onTarget: { home: onTarget('home'), away: onTarget('away') },
    },
    notes,
  }
}
