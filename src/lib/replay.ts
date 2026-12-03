// Rediffusion animée d'un match (maquette : docs/maquettes/match-live.html).
// Logique pure, sans Vue : un ballon et 22 joueurs rejouent les actions enregistrées par le moteur.
// Le moteur ne garde que les tirs ; la circulation du ballon entre deux actions est du décor, tirée d'une graine
// (même match = même rediffusion). Rien n'est écrit en base.
import type { EventKind, Side } from '@game/engine/match.ts'
import { LINE_BY_POSITION, type Position } from '@game/positions.ts'

export const PITCH = { w: 105, h: 68 }
/** Minutes de match par seconde réelle à la vitesse ×1 : 90 minutes en une minute environ. */
const MIN_PER_SEC = 1.5

export type SlotInput = { id: string; name: string; position: Position }
export type ReplayEvent = {
  minute: number
  side: Side
  kind: EventKind
  /** Indices (0 à 10) dans la liste des onze de l'équipe. */
  shooter: number
  assist: number | null
  text: string
}
export type ReplayInput = {
  home: SlotInput[]
  away: SlotInput[]
  events: ReplayEvent[]
  /** Possession de l'équipe à domicile, en %. */
  possessionHome: number
  seed: number
}

export type ReplayPlayer = {
  id: string
  side: Side
  pos: Position
  name: string
  bx: number
  by: number
  x: number
  y: number
  phase: number
  /** Plongeon du gardien : position imposée jusqu'à l'instant `until`. */
  override: { x: number; y: number; until: number } | null
}
/** Note d'un joueur, affichée sur le terrain au coup de sifflet final. */
export type PitchRating = { rating: number; manOfTheMatch: boolean }
export type FeedItem = { minute: number; kind: EventKind; side: Side; text: string }
export type Mode = 'flow' | 'action' | 'hold' | 'slowmo' | 'end'

/** Ralenti d'un but : l'action est rejouée à cette fraction de la vitesse réelle, puis le match reprend. */
export const SLOW_MOTION = 0.45
/** Pause de la mi-temps (secondes de rediffusion) : les équipes changent de côté pendant ce temps. */
const HALF_TIME_BREAK = 3
/** Durée de l'action gardée pour le ralenti (secondes de rediffusion, avant le but). */
const SLOW_WINDOW = 2.4
/** Une image enregistrée pendant l'action : positions des 22 joueurs, du ballon et du porteur. */
type Frame = { t: number; xy: number[]; ball: { x: number; y: number; z: number }; carrier: number }
type SlowMotion = { frames: Frame[]; t: number; minute: number; side: Side; restore: Frame }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')

export function seededRandom(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashSeed(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

const SIDE_RANK: Partial<Record<Position, number>> = { DG: 0, DC: 1, DD: 2 }
const LINE_X = { goal: 5, defence: 22, midfield: 44, attack: 70 } as const
/** Distance au but de chaque ligne au coup de sifflet final : chaque équipe tient dans sa moitié, lignes bien espacées pour les noms. */
const END_LINE_X = { goal: 4, defence: 16, midfield: 31, attack: 44 } as const

/**
 * Place les onze d'une équipe qui attaque vers la droite (x croissant). Vue du dessus, l'arrière gauche est en haut :
 * même convention que l'écran de composition. Les places gardent l'ordre de la formation.
 */
export function layoutSlots(positions: Position[]): { x: number; y: number }[] {
  const out = positions.map(() => ({ x: 0, y: 0 }))
  const byLine = new Map<string, number[]>()
  positions.forEach((position, i) => {
    const line = LINE_BY_POSITION[position]
    byLine.set(line, [...(byLine.get(line) ?? []), i])
  })
  for (const [line, indices] of byLine) {
    const ordered = [...indices].sort((a, b) => (SIDE_RANK[positions[a]!] ?? 0) - (SIDE_RANK[positions[b]!] ?? 0))
    ordered.forEach((slot, rank) => {
      const y = ((rank + 1) / (ordered.length + 1)) * PITCH.h
      let x = LINE_X[line as keyof typeof LINE_X]
      if (line === 'attack' && ordered.length === 3 && positions[slot] === 'BU') x += 6
      if (line === 'defence' && (positions[slot] === 'DD' || positions[slot] === 'DG')) x += 2
      out[slot] = { x, y: ordered.length === 1 ? PITCH.h / 2 : y }
    })
  }
  return out
}

type Move = {
  to: { x: number; y: number }
  dur: number
  arc: number
  who: ReplayPlayer | null
  ease?: boolean
  start?: () => void
  done?: () => void
}
type ActiveMove = Move & { from: { x: number; y: number }; t: number }

export class ReplayEngine {
  players: ReplayPlayer[] = []
  ball = { x: PITCH.w / 2, y: PITCH.h / 2, z: 0 }
  /** Distance au but (m) du dernier tir, mesurée au moment de la frappe. */
  lastShotDistance: number | null = null
  carrier: ReplayPlayer | null = null
  clock = 0
  mode: Mode = 'flow'
  score = { home: 0, away: 0 }
  feed: FeedItem[] = []
  caption = "Coup d'envoi."
  /** « BUT ! » à l'écran tant que > 0. */
  flash = 0
  time = 0
  /** Ralentis activés (rediffusion des buts). */
  slowMotionEnabled = true
  /** Période en cours : en seconde période, les équipes ont changé de côté. */
  half: 1 | 2 = 1
  /** Pause de la mi-temps en cours. */
  halfTime = false

  private rand: () => number
  private queue: Move[] = []
  private cur: ActiveMove | null = null
  private poss: Side = 'home'
  private idle = 0
  private holdLeft = 0
  private nextEvent = 0
  private input: ReplayInput
  /** Images de l'action en cours quand elle finit en but ; ralenti prêt à être joué après la célébration. */
  private recording: Frame[] | null = null
  private recordT = 0
  private pendingSlow: SlowMotion | null = null
  private slow: SlowMotion | null = null

  constructor(input: ReplayInput) {
    this.input = input
    this.rand = seededRandom(input.seed)
    this.reset()
  }

  /** Sens d'attaque (x croissant = 1) : l'équipe à domicile attaque vers la droite en première période. */
  private dirOf(side: Side) {
    return (side === 'home' ? 1 : -1) * (this.half === 1 ? 1 : -1)
  }

  /** Abscisse du but attaqué par `side`. */
  private goalXOf(side: Side) {
    return this.dirOf(side) > 0 ? PITCH.w : 0
  }

  get ended() {
    return this.mode === 'end'
  }

  /** Ralenti en cours : avancement de 0 à 1, minute et équipe du but ; null sinon. */
  get slowMotion() {
    const s = this.slow
    if (!s) return null
    const total = s.frames.at(-1)!.t || 1
    return { progress: Math.min(1, s.t / total), minute: s.minute, side: s.side }
  }

  /** Coupe le ralenti en cours et reprend le match. */
  skipSlowMotion() {
    if (this.slow) this.endSlowMotion()
  }

  reset() {
    this.rand = seededRandom(this.input.seed)
    const make = (side: Side, slots: SlotInput[]) => {
      const spots = layoutSlots(slots.map((s) => s.position))
      return slots.map((slot, i): ReplayPlayer => {
        const home = side === 'home'
        const bx = home ? spots[i]!.x : PITCH.w - spots[i]!.x
        const by = home ? spots[i]!.y : PITCH.h - spots[i]!.y
        return { id: slot.id, side, pos: slot.position, name: slot.name, bx, by, x: bx, y: by, phase: this.rand() * 6.28, override: null }
      })
    }
    this.players = [...make('home', this.input.home), ...make('away', this.input.away)]
    this.ball = { x: PITCH.w / 2, y: PITCH.h / 2, z: 0 }
    this.carrier = this.team('home').find((p) => p.pos === 'MIL') ?? this.players[0] ?? null
    this.queue = []
    this.cur = null
    this.clock = 0
    this.mode = 'flow'
    this.score = { home: 0, away: 0 }
    this.feed = []
    this.caption = "Coup d'envoi."
    this.flash = 0
    this.time = 0
    this.poss = 'home'
    this.idle = 0
    this.holdLeft = 0
    this.nextEvent = 0
    this.recording = null
    this.recordT = 0
    this.pendingSlow = null
    this.slow = null
    this.half = 1
    this.halfTime = false
  }

  team(side: Side) {
    return this.players.filter((p) => p.side === side)
  }

  /** Avance la simulation de `dt` secondes (déjà multipliées par la vitesse) et déplace les joueurs. */
  tick(dt: number) {
    if (this.mode === 'slowmo') return this.playSlowMotion(dt)
    if (this.mode !== 'end') this.advance(dt)
    this.movePlayers(dt)
    if (this.recording) this.record(dt)
  }

  private capture(t: number): Frame {
    return {
      t,
      xy: this.players.flatMap((p) => [p.x, p.y]),
      ball: { ...this.ball },
      carrier: this.carrier ? this.players.indexOf(this.carrier) : -1,
    }
  }

  private record(dt: number) {
    this.recordT += dt
    this.recording!.push(this.capture(this.recordT))
  }

  private apply(f: Frame) {
    this.players.forEach((p, i) => {
      p.x = f.xy[i * 2]!
      p.y = f.xy[i * 2 + 1]!
    })
    this.ball = { ...f.ball }
    this.carrier = f.carrier >= 0 ? (this.players[f.carrier] ?? null) : null
  }

  /** Rejoue les images enregistrées, interpolées, à vitesse réduite. `dt` est le temps réel (sans le ×2, ×4). */
  private playSlowMotion(dt: number) {
    const s = this.slow!
    s.t += dt * SLOW_MOTION
    const frames = s.frames
    const end = frames.at(-1)!
    if (s.t >= end.t) return this.endSlowMotion()
    let i = 0
    while (i < frames.length - 2 && frames[i + 1]!.t < s.t) i++
    const a = frames[i]!
    const b = frames[i + 1] ?? a
    const k = b.t > a.t ? Math.min(1, Math.max(0, (s.t - a.t) / (b.t - a.t))) : 1
    const mix = (u: number, v: number) => u + (v - u) * k
    this.players.forEach((p, j) => {
      p.x = mix(a.xy[j * 2]!, b.xy[j * 2]!)
      p.y = mix(a.xy[j * 2 + 1]!, b.xy[j * 2 + 1]!)
    })
    this.ball = { x: mix(a.ball.x, b.ball.x), y: mix(a.ball.y, b.ball.y), z: mix(a.ball.z, b.ball.z) }
    this.carrier = (k < 0.5 ? a : b).carrier >= 0 ? (this.players[(k < 0.5 ? a : b).carrier] ?? null) : null
  }

  private endSlowMotion() {
    const s = this.slow!
    this.apply(s.restore)
    this.slow = null
    this.mode = 'flow'
    this.idle = 0
  }

  /** Saute jusqu'à juste avant la prochaine action marquante. */
  skipToNextAction() {
    const ev = this.input.events[this.nextEvent]
    if (this.mode !== 'flow') return
    // En première période, on s'arrête à la mi-temps si la prochaine action est après la pause.
    if (this.half === 1 && (!ev || ev.minute > 45)) this.clock = Math.max(this.clock, 45)
    else if (ev) this.clock = Math.max(this.clock, ev.minute - 0.3)
    else return
    this.queue = []
    this.cur = null
  }

  private startMove(m: Move) {
    this.cur = { ...m, from: { x: this.ball.x, y: this.ball.y }, t: 0 }
    m.start?.()
  }

  private pass(who: ReplayPlayer, dur: number, arc = 0.8) {
    this.queue.push({ to: { x: who.x + this.dirOf(who.side) * 1.3, y: who.y }, dur, arc, who, ease: true })
  }

  private nextPass() {
    const carrier = this.carrier
    if (!carrier) return
    if (this.rand() < 0.1) {
      const side: Side = this.rand() * 100 < this.input.possessionHome ? 'home' : 'away'
      if (side !== carrier.side) {
        this.poss = side
        const near = this.team(side)
          .filter((p) => p.pos !== 'GB')
          .sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0]
        if (near) this.pass(near, 0.55)
        return
      }
    }
    this.poss = carrier.side
    const dir = this.dirOf(carrier.side)
    const candidates = this.team(carrier.side)
      .filter((p) => p !== carrier)
      .map((p) => {
        let w = (1 / (dist(p, carrier) + 6)) * ((p.x - carrier.x) * dir > 0 ? 1.5 : 0.8)
        if (p.pos === 'GB') w *= LINE_BY_POSITION[carrier.pos] === 'defence' ? 0.25 : 0.02
        return { p, w }
      })
    if (!candidates.length) return
    let roll = this.rand() * candidates.reduce((s, c) => s + c.w, 0)
    let pick = candidates[0]!.p
    for (const c of candidates) {
      roll -= c.w
      if (roll <= 0) {
        pick = c.p
        break
      }
    }
    this.pass(pick, clamp(dist(pick, carrier) / 24, 0.45, 1.2))
  }

  private startAction(ev: ReplayEvent) {
    this.mode = 'action'
    this.clock = ev.minute
    const att = this.team(ev.side)
    const def = this.team(other(ev.side))
    const dir = this.dirOf(ev.side)
    const goalX = this.goalXOf(ev.side)
    const shooter = att[ev.shooter] ?? att.find((p) => LINE_BY_POSITION[p.pos] === 'attack') ?? att[att.length - 1]!
    const assist = ev.assist != null ? (att[ev.assist] ?? null) : null
    const keeper = def[0]!
    this.queue = []
    this.cur = null
    this.caption = `${ev.minute}' · ${shooter.name} se met en action…`
    if (ev.kind === 'goal' && this.slowMotionEnabled) {
      this.recordT = 0
      this.recording = [this.capture(0)]
    }

    const defenders = att.filter((p) => p.pos === 'DC' || LINE_BY_POSITION[p.pos] === 'defence')
    const mids = att.filter((p) => p.pos === 'MIL' && p !== shooter && p !== assist)
    const chain: ReplayPlayer[] = []
    if (defenders.length) chain.push(defenders[this.rand() < 0.5 ? 0 : defenders.length - 1]!)
    if (mids.length) chain.push(mids[Math.floor(this.rand() * mids.length)]!)
    if (assist && assist !== shooter && !chain.includes(assist)) chain.push(assist)
    chain.push(shooter)
    if (this.carrier && this.carrier.side !== ev.side && chain[0]) this.pass(chain[0], 0.5)
    chain.forEach((p, i) => {
      if (!(i === 0 && p === this.carrier)) this.pass(p, 0.65)
    })

    // Le tireur avance jusqu'à une zone de frappe selon son rôle : un milieu ou un défenseur ne tire pas depuis sa place.
    const reach = { goal: 8, defence: 10, midfield: 22, attack: 16 }[LINE_BY_POSITION[shooter.pos]]
    const spotDistance = Math.min(Math.abs(goalX - shooter.x), reach - this.rand() * 5)
    if (spotDistance < Math.abs(goalX - shooter.x) - 0.5) {
      const spot = { x: goalX - dir * spotDistance, y: clamp(shooter.y + (34 - shooter.y) * 0.5 + (this.rand() - 0.5) * 8, 8, 60) }
      this.queue.push({
        to: { x: spot.x + dir * 1.3, y: spot.y },
        dur: clamp(dist(shooter, spot) / 22, 0.5, 1.8),
        arc: 0.2,
        who: shooter,
        ease: true,
        start: () => {
          shooter.override = { x: spot.x, y: spot.y, until: this.time + 2 }
        },
      })
    }

    const dive = (y: number) => {
      keeper.override = {
        x: keeper.bx,
        y: clamp(ev.kind === 'goal' ? 34 - (y - 34) * 0.9 : y, 28, 40),
        until: this.time + 1.6,
      }
    }
    const shot = (to: { x: number; y: number }, extra: Partial<Move> = {}) =>
      this.queue.push({
        to,
        dur: 0.55,
        arc: 2.2,
        who: null,
        start: () => {
          this.lastShotDistance = Math.abs(goalX - this.ball.x)
          this.carrier = null
          if (ev.kind !== 'miss') dive(to.y)
        },
        ...extra,
      })
    const sign = this.rand() < 0.5 ? -1 : 1
    if (ev.kind === 'goal') {
      shot({ x: goalX + dir * 2, y: 34 + sign * (1.2 + this.rand() * 2.4) }, { done: () => this.finish(ev) })
    } else if (ev.kind === 'save') {
      shot({ x: goalX - dir * 1.2, y: 34 + sign * (1.2 + this.rand() * 2.4) }, { who: keeper, done: () => this.finish(ev) })
    } else if (ev.kind === 'miss') {
      shot({ x: goalX + dir * 3, y: 34 + sign * (6 + this.rand() * 3.5) }, { done: () => this.finish(ev) })
    } else {
      shot(
        { x: goalX - dir * 0.3, y: 34 + sign * 3.66 },
        {
          done: () =>
            this.queue.push({ to: { x: goalX - dir * 10, y: 34 + sign * 10 }, dur: 0.6, arc: 1.5, who: null, done: () => this.finish(ev) }),
        },
      )
    }
  }

  private finish(ev: ReplayEvent) {
    this.mode = 'hold'
    this.holdLeft = 1.6
    this.feed = [{ minute: ev.minute, kind: ev.kind, side: ev.side, text: ev.text }, ...this.feed]
    this.caption = `${ev.minute}' · ${ev.text}`
    const defending = this.team(other(ev.side))
    if (ev.kind === 'goal') {
      this.score[ev.side]++
      this.flash = 1.4
      // Le ralenti part du début de l'action et s'attarde sur le ballon au fond des filets.
      if (this.recording && this.recording.length > 1) {
        const last = this.capture(this.recordT)
        const from = Math.max(0, last.t - SLOW_WINDOW)
        const frames = [...this.recording.filter((f) => f.t >= from), last, { ...last, t: last.t + 0.5 }].map((f) => ({ ...f, t: f.t - from }))
        this.pendingSlow = { frames, t: 0, minute: ev.minute, side: ev.side, restore: last }
      }
      this.recording = null
      // Coup d'envoi de l'équipe qui a encaissé.
      this.ball = { x: PITCH.w / 2, y: PITCH.h / 2, z: 0 }
      this.carrier = defending.filter((p) => p.pos === 'MIL')[1] ?? defending[1] ?? null
    } else {
      this.queue = []
      this.cur = null
      this.carrier = defending[0] ?? null
    }
    if (this.carrier) this.poss = this.carrier.side
  }

  /** Coup de sifflet de la mi-temps : les deux équipes rejoignent l'autre moitié de terrain pendant la pause. */
  private startHalfTime() {
    this.half = 2
    this.halfTime = true
    this.clock = 45
    this.mode = 'hold'
    this.holdLeft = HALF_TIME_BREAK
    this.queue = []
    this.cur = null
    this.carrier = null
    this.ball = { x: PITCH.w / 2, y: PITCH.h / 2, z: 0 }
    this.caption = `Mi-temps : ${this.score.home} - ${this.score.away}. Les équipes changent de côté.`
    for (const p of this.players) {
      p.bx = PITCH.w - p.bx
      p.by = PITCH.h - p.by
      p.override = null
    }
  }

  /** Reprise : l'équipe à l'extérieur donne le coup d'envoi de la seconde période. */
  private endHalfTime() {
    this.halfTime = false
    const away = this.team('away')
    this.carrier = away.find((p) => p.pos === 'MIL') ?? away[1] ?? null
    if (this.carrier) this.poss = this.carrier.side
    this.caption = 'Reprise de la seconde période.'
  }

  private advance(dt: number) {
    this.time += dt
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt)
    if (this.mode === 'hold') {
      this.holdLeft -= dt
      if (this.holdLeft <= 0) {
        if (this.halfTime) this.endHalfTime()
        const slow = this.pendingSlow
        this.pendingSlow = null
        if (slow && this.slowMotionEnabled) {
          // Après le ralenti, le match reprend là où la célébration l'avait laissé (engagement).
          this.slow = { ...slow, restore: this.capture(0) }
          this.mode = 'slowmo'
          return
        }
        this.mode = 'flow'
        this.idle = 0
      }
      return
    }
    if (this.mode === 'flow') {
      this.clock += dt * MIN_PER_SEC
      const ev = this.input.events[this.nextEvent]
      // Les actions de la 45e (temps additionnel compris) se jouent avant la pause.
      if (this.half === 1 && this.clock >= 45 && (!ev || ev.minute > 45) && !this.cur && !this.queue.length) {
        this.startHalfTime()
        return
      }
      if (ev && this.clock >= ev.minute - 0.2 && !this.cur && !this.queue.length) {
        this.nextEvent++
        this.startAction(ev)
      } else if (this.clock >= 90 && !this.cur && !ev) {
        this.mode = 'end'
        this.clock = 90
        // Coup de sifflet final : ballon au centre, chacun regagne sa place pour l'affichage des notes.
        this.carrier = null
        this.ball = { x: PITCH.w / 2, y: PITCH.h / 2, z: 0 }
        this.caption = `Coup de sifflet final : ${this.score.home} - ${this.score.away}.`
        return
      }
    }
    if (!this.cur && this.queue.length) this.startMove(this.queue.shift()!)
    if (this.cur) {
      const m = this.cur
      m.t += dt / m.dur
      const t = Math.min(1, m.t)
      const e = m.ease ? 1 - (1 - t) * (1 - t) : t
      this.ball.x = m.from.x + (m.to.x - m.from.x) * e
      this.ball.y = m.from.y + (m.to.y - m.from.y) * e
      this.ball.z = m.arc * 4 * t * (1 - t)
      if (t >= 1) {
        this.ball.z = 0
        this.cur = null
        if (m.who) {
          this.carrier = m.who
          this.poss = m.who.side
        }
        m.done?.()
      }
    } else {
      this.ball.z = 0
      if (this.carrier) {
        const k = Math.min(1, dt * 8)
        this.ball.x += (this.carrier.x + this.dirOf(this.carrier.side) * 1.3 - this.ball.x) * k
        this.ball.y += (this.carrier.y - this.ball.y) * k
      }
      if (this.mode === 'flow' && !this.queue.length) {
        this.idle += dt
        if (this.idle > 0.3) {
          this.idle = 0
          this.nextPass()
        }
      }
    }
  }

  /**
   * Place d'un joueur au coup de sifflet final : sa place dans la formation, ramenée dans la moitié de son équipe
   * (côté de son gardien) pour que les deux onze ne se mélangent pas quand les notes s'affichent.
   */
  endSpot(p: ReplayPlayer) {
    const keeper = this.team(p.side)[0]
    const left = (keeper?.bx ?? (p.side === 'home' ? 0 : PITCH.w)) < PITCH.w / 2
    const line = LINE_BY_POSITION[p.pos] as keyof typeof LINE_X
    // On garde, réduit de moitié, le décalage du joueur dans sa ligne (latéraux, avant-centre d'un trio).
    const fromGoal = END_LINE_X[line] + ((left ? p.bx : PITCH.w - p.bx) - LINE_X[line]) * 0.5
    return { x: left ? fromGoal : PITCH.w - fromGoal, y: p.by }
  }

  private movePlayers(dt: number) {
    for (const p of this.players) {
      const dir = this.dirOf(p.side)
      const keeper = p.pos === 'GB'
      let tx: number
      let ty: number
      if (this.mode === 'end') {
        ;({ x: tx, y: ty } = this.endSpot(p))
      } else if (p.override && this.time < p.override.until) {
        tx = p.override.x
        ty = p.override.y
      } else {
        const k = keeper ? 0.04 : 0.2
        tx = p.bx + (this.poss === p.side ? 6 : -2) * dir * (keeper ? 0.1 : 1) + (this.ball.x - p.bx) * k + Math.sin(this.time * 0.9 + p.phase) * 1.1
        ty = p.by + (this.ball.y - p.by) * k * 0.8 + Math.cos(this.time * 0.7 + p.phase * 1.3) * 1.1
      }
      if (p === this.carrier && !this.cur) {
        tx = p.x
        ty = p.y
      }
      const f = Math.min(1, dt * (p.override && this.time < p.override.until ? 7 : 2.4))
      p.x += (clamp(tx, 2, PITCH.w - 2) - p.x) * f
      p.y += (clamp(ty, 2, PITCH.h - 2) - p.y) * f
    }
  }
}

type LineupInput = { formationSlots: Position[]; starters: string[] }

/** Adapte un match enregistré (événements, compositions, résumé) à la rediffusion. */
export function buildReplay(args: {
  matchId: string
  home: LineupInput
  away: LineupInput
  players: Map<string, { name: string }>
  events: { minute: number; side: Side; kind: EventKind; player: { id: string; name: string }; assist?: { id: string; name: string }; keeper: { name: string } }[]
  commentary: { minute: number; text: string }[]
  possessionHome: number
}): ReplayInput | null {
  const toSlots = (l: LineupInput): SlotInput[] | null => {
    if (l.starters.length !== 11 || l.formationSlots.length !== 11) return null
    return l.starters.map((id, i) => ({ id, name: args.players.get(id)?.name ?? '?', position: l.formationSlots[i]! }))
  }
  const home = toSlots(args.home)
  const away = toSlots(args.away)
  if (!home || !away) return null

  const lines = new Map<number, string[]>()
  for (const line of args.commentary) if (line.minute > 0) lines.set(line.minute, [...(lines.get(line.minute) ?? []), line.text])

  const events = [...args.events]
    .sort((a, b) => a.minute - b.minute)
    .map((e): ReplayEvent => {
      const slots = e.side === 'home' ? args.home : args.away
      const shooter = slots.starters.indexOf(e.player.id)
      const assist = e.assist ? slots.starters.indexOf(e.assist.id) : -1
      const text =
        lines.get(e.minute)?.shift() ??
        {
          goal: `But de ${e.player.name}${e.assist ? ` (passe de ${e.assist.name})` : ''}.`,
          save: `${e.keeper.name} repousse la frappe de ${e.player.name}.`,
          miss: `${e.player.name} tire à côté.`,
          woodwork: `Poteau de ${e.player.name} !`,
        }[e.kind]
      return { minute: e.minute, side: e.side, kind: e.kind, shooter: Math.max(0, shooter), assist: assist >= 0 ? assist : null, text }
    })
  return { home, away, events, possessionHome: args.possessionHome, seed: hashSeed(args.matchId) }
}
