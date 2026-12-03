import { describe, expect, it } from 'vitest'
import { FORMATIONS } from '../../supabase/functions/_shared/game/lineup/formations.ts'
import { buildReplay, layoutSlots, PITCH, ReplayEngine, type ReplayInput } from '../../src/lib/replay.ts'

const slots = (formation: keyof typeof FORMATIONS, tag: string) =>
  FORMATIONS[formation].map((position, i) => ({ id: `${tag}${i}`, name: `${tag}-${i}`, position }))

const input = (overrides: Partial<ReplayInput> = {}): ReplayInput => ({
  home: slots('4-3-3', 'h'),
  away: slots('4-4-2', 'a'),
  events: [
    { minute: 8, side: 'home', kind: 'miss', shooter: 9, assist: 8, text: 'a' },
    { minute: 23, side: 'away', kind: 'goal', shooter: 9, assist: 6, text: 'b' },
    { minute: 37, side: 'home', kind: 'woodwork', shooter: 10, assist: 7, text: 'c' },
    { minute: 52, side: 'home', kind: 'goal', shooter: 8, assist: null, text: 'd' },
    { minute: 61, side: 'away', kind: 'save', shooter: 10, assist: 7, text: 'e' },
    { minute: 78, side: 'home', kind: 'goal', shooter: 9, assist: 8, text: 'f' },
  ],
  possessionHome: 54,
  seed: 42,
  ...overrides,
})

function play(engine: ReplayEngine, maxSeconds = 600) {
  for (let t = 0; t < maxSeconds * 30 && !engine.ended; t++) engine.tick(1 / 30)
}

describe('layoutSlots', () => {
  it('place les onze sur le terrain, gardien au fond', () => {
    for (const formation of Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]) {
      const spots = layoutSlots(FORMATIONS[formation])
      expect(spots).toHaveLength(11)
      for (const s of spots) {
        expect(s.x).toBeGreaterThan(0)
        expect(s.x).toBeLessThan(PITCH.w)
        expect(s.y).toBeGreaterThan(0)
        expect(s.y).toBeLessThan(PITCH.h)
      }
      expect(spots[0]!.x).toBeLessThan(10)
    }
  })

  it('arrière gauche en haut, arrière droit en bas (comme l’écran de composition)', () => {
    const positions = FORMATIONS['4-4-2']
    const spots = layoutSlots(positions)
    const y = (p: string) => spots[positions.indexOf(p as never)]!.y
    expect(y('DG')).toBeLessThan(y('DC'))
    expect(y('DC')).toBeLessThan(y('DD'))
  })
})

describe('ReplayEngine', () => {
  it('un milieu ou un défenseur qui tire s’approche du but : jamais de frappe de plus de 28 m', () => {
    // Milieux (6, 7) et défenseurs (1, 2) tireurs, côté domicile puis extérieur.
    const shooters = [6, 7, 1, 2, 5]
    const distances: number[] = []
    for (const [i, shooter] of shooters.entries()) {
      for (const side of ['home', 'away'] as const) {
        const engine = new ReplayEngine(
          input({ events: [{ minute: 10 + i, side, kind: 'goal', shooter, assist: null, text: 'x' }], seed: 100 + i }),
        )
        play(engine)
        distances.push(engine.lastShotDistance!)
      }
    }
    expect(Math.max(...distances)).toBeLessThanOrEqual(28)
  })

  it('rejoue tous les événements dans l’ordre et finit au bon score', () => {
    const engine = new ReplayEngine(input())
    play(engine)
    expect(engine.ended).toBe(true)
    expect(engine.feed.map((f) => f.minute)).toEqual([78, 61, 52, 37, 23, 8])
    expect(engine.score).toEqual({ home: 2, away: 1 })
  })

  it('est déterministe : même graine, même déroulé', () => {
    const run = () => {
      const engine = new ReplayEngine(input())
      for (let i = 0; i < 900; i++) engine.tick(1 / 30)
      return { ball: engine.ball, clock: engine.clock, score: engine.score, p: engine.players.map((p) => [p.x, p.y]) }
    }
    expect(run()).toEqual(run())
  })

  it('garde ballon et joueurs sur le terrain', () => {
    const engine = new ReplayEngine(input())
    for (let i = 0; i < 4000 && !engine.ended; i++) {
      engine.tick(1 / 30)
      expect(Number.isFinite(engine.ball.x + engine.ball.y)).toBe(true)
      expect(engine.ball.x).toBeGreaterThan(-6)
      expect(engine.ball.x).toBeLessThan(PITCH.w + 6)
      for (const p of engine.players) {
        expect(p.x).toBeGreaterThanOrEqual(0)
        expect(p.x).toBeLessThanOrEqual(PITCH.w)
      }
    }
  })

  it('un match sans action va quand même jusqu’au coup de sifflet', () => {
    const engine = new ReplayEngine(input({ events: [] }))
    play(engine)
    expect(engine.ended).toBe(true)
    expect(engine.clock).toBe(90)
    expect(engine.score).toEqual({ home: 0, away: 0 })
  })

  it('« action suivante » saute les passes jusqu’au prochain événement', () => {
    const engine = new ReplayEngine(input())
    engine.skipToNextAction()
    expect(engine.clock).toBeGreaterThanOrEqual(7.5)
    for (let i = 0; i < 300 && engine.feed.length === 0; i++) engine.tick(1 / 30)
    expect(engine.feed[0]?.minute).toBe(8)
  })

  it('rejoue chaque but au ralenti, puis reprend le match', () => {
    const engine = new ReplayEngine(input())
    let slowMotions = 0
    let wasSlow = false
    for (let t = 0; t < 600 * 30 && !engine.ended; t++) {
      const before = engine.score.home + engine.score.away
      engine.tick(1 / 30)
      const slow = engine.mode === 'slowmo'
      if (slow && !wasSlow) {
        slowMotions++
        // Le but est déjà compté pendant le ralenti, et l'horloge ne bouge pas.
        expect(engine.score.home + engine.score.away).toBe(before)
        expect(engine.slowMotion?.progress).toBeLessThan(0.1)
      }
      wasSlow = slow
    }
    expect(slowMotions).toBe(3)
    expect(engine.score).toEqual({ home: 2, away: 1 })
  })

  it('le ralenti se passe et le match reprend à l’engagement', () => {
    const engine = new ReplayEngine(input())
    for (let i = 0; i < 600 * 30 && engine.mode !== 'slowmo'; i++) engine.tick(1 / 30)
    expect(engine.slowMotion?.minute).toBe(23)
    const clock = engine.clock
    engine.skipSlowMotion()
    expect(engine.mode).toBe('flow')
    expect(engine.slowMotion).toBeNull()
    expect(engine.clock).toBe(clock)
    expect(engine.ball.x).toBeCloseTo(PITCH.w / 2, 0)
  })

  it('sans ralentis, aucun ralenti', () => {
    const engine = new ReplayEngine(input())
    engine.slowMotionEnabled = false
    for (let t = 0; t < 600 * 30 && !engine.ended; t++) {
      engine.tick(1 / 30)
      expect(engine.mode).not.toBe('slowmo')
    }
    expect(engine.score).toEqual({ home: 2, away: 1 })
  })

  it('les équipes changent de côté à la mi-temps', () => {
    const engine = new ReplayEngine(input())
    const homeKeeper = engine.team('home')[0]!
    const awayKeeper = engine.team('away')[0]!
    expect(homeKeeper.bx).toBeLessThan(PITCH.w / 2)
    let sawHalfTime = false
    for (let t = 0; t < 600 * 30 && !engine.ended; t++) {
      engine.tick(1 / 30)
      if (engine.halfTime) {
        sawHalfTime = true
        // Toutes les actions de la première période sont jouées avant la pause.
        expect(engine.feed.map((f) => f.minute)).toEqual([37, 23, 8])
        expect(engine.clock).toBe(45)
      }
    }
    expect(sawHalfTime).toBe(true)
    expect(engine.half).toBe(2)
    expect(homeKeeper.bx).toBeGreaterThan(PITCH.w / 2)
    expect(awayKeeper.bx).toBeLessThan(PITCH.w / 2)
    expect(engine.score).toEqual({ home: 2, away: 1 })
  })

  it('en seconde période, l’équipe à domicile tire vers la gauche', () => {
    const engine = new ReplayEngine(input({ events: [{ minute: 70, side: 'home', kind: 'goal', shooter: 9, assist: null, text: 'x' }] }))
    engine.slowMotionEnabled = false
    let lastBallX = engine.ball.x
    for (let t = 0; t < 600 * 30 && engine.score.home === 0; t++) {
      lastBallX = engine.ball.x
      engine.tick(1 / 30)
    }
    expect(engine.half).toBe(2)
    expect(engine.lastShotDistance).toBeLessThanOrEqual(28)
    // Juste avant le but, le ballon est dans le but de gauche.
    expect(lastBallX).toBeLessThan(5)
  })

  it('« action suivante » s’arrête à la mi-temps', () => {
    const engine = new ReplayEngine(input({ events: [{ minute: 60, side: 'home', kind: 'miss', shooter: 9, assist: null, text: 'x' }] }))
    engine.skipToNextAction()
    for (let i = 0; i < 30 && !engine.halfTime; i++) engine.tick(1 / 30)
    expect(engine.halfTime).toBe(true)
    expect(engine.feed).toEqual([])
  })

  it('au coup de sifflet final, chacun regagne sa place (affichage des notes)', () => {
    const engine = new ReplayEngine(input())
    play(engine)
    for (let i = 0; i < 5 * 30; i++) engine.tick(1 / 30)
    expect(engine.carrier).toBeNull()
    for (const p of engine.players) {
      const spot = engine.endSpot(p)
      expect(Math.abs(p.x - spot.x)).toBeLessThan(0.5)
      expect(Math.abs(p.y - spot.y)).toBeLessThan(0.5)
      // Chaque équipe dans sa moitié de seconde période : les deux onze ne se mélangent pas.
      if (p.side === 'home') expect(p.x).toBeGreaterThan(PITCH.w / 2)
      else expect(p.x).toBeLessThan(PITCH.w / 2)
    }
  })

  it('reset repart du coup d’envoi', () => {
    const engine = new ReplayEngine(input())
    play(engine)
    engine.reset()
    expect(engine.ended).toBe(false)
    expect(engine.clock).toBe(0)
    expect(engine.feed).toEqual([])
  })
})

describe('buildReplay', () => {
  const lineup = (tag: string, formation: keyof typeof FORMATIONS) => ({
    formationSlots: FORMATIONS[formation],
    starters: FORMATIONS[formation].map((_, i) => `${tag}${i}`),
  })
  const players = new Map(Array.from({ length: 11 }, (_, i) => [`h${i}`, { name: `H${i}` }]).concat(Array.from({ length: 11 }, (_, i) => [`a${i}`, { name: `A${i}` }])) as [string, { name: string }][])

  it('relie tireur et passeur à leur place et reprend le résumé de la minute', () => {
    const replay = buildReplay({
      matchId: 'm1',
      home: lineup('h', '4-3-3'),
      away: lineup('a', '4-4-2'),
      players,
      events: [{ minute: 12, side: 'away', kind: 'goal', player: { id: 'a9', name: 'A9' }, assist: { id: 'a6', name: 'A6' }, keeper: { name: 'H0' } }],
      commentary: [{ minute: 0, text: 'intro' }, { minute: 12, text: 'Quel but !' }],
      possessionHome: 50,
    })!
    expect(replay.events[0]).toMatchObject({ shooter: 9, assist: 6, text: 'Quel but !' })
    expect(replay.home[0]!.name).toBe('H0')
  })

  it('sans résumé pour la minute, écrit une phrase de repli', () => {
    const replay = buildReplay({
      matchId: 'm1',
      home: lineup('h', '4-3-3'),
      away: lineup('a', '4-4-2'),
      players,
      events: [{ minute: 5, side: 'home', kind: 'save', player: { id: 'h9', name: 'H9' }, keeper: { name: 'A0' } }],
      commentary: [],
      possessionHome: 50,
    })!
    expect(replay.events[0]!.text).toContain('A0')
  })

  it('refuse une composition incomplète', () => {
    const bad = { formationSlots: FORMATIONS['4-3-3'], starters: ['h0'] }
    expect(buildReplay({ matchId: 'm', home: bad, away: lineup('a', '4-4-2'), players, events: [], commentary: [], possessionHome: 50 })).toBeNull()
  })
})
