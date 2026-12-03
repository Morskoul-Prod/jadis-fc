// Matchs d'une semaine : compositions manquantes, simulation, résumés, forme (conception §3, §7, §10).
import { commentate } from '../game/engine/commentary.ts'
import { simulateMatch, type EnginePlayer, type EngineTeam } from '../game/engine/match.ts'
import { computePerformance, manOfTheMatch } from '../game/performance/performance.ts'
import { formModifier, nextStreak } from '../game/form/form.ts'
import type { FormationId, Style } from '../game/lineup/formations.ts'
import { MATCH_OBJECTIVE_KEYS, OBJECTIVES, updateAfterMatch, type Progress } from '../game/objectives/objectives.ts'
import { autoLineup, lineupErrors, randomLineup, type Lineup } from '../game/lineup/lineup.ts'
import { substitutionErrors, type SubstitutionRule } from '../game/lineup/substitutions.ts'
import type { Position } from '../game/positions.ts'
import { hashSeed, createRng, pickOne } from '../game/random.ts'
import { botQuizBonus } from '../game/quiz/quiz.ts'
import { applyTraining, TRAINING_AXES, type TrainingAxis, type TrainingLevels } from '../game/training/training.ts'
import { call, type Rpc } from './rpc.ts'

type SquadEntry = {
  player_id: string
  name: string
  position: Position
  secondary_positions: Position[]
  stars: number
  trait: string | null
  streak: number
}

type MatchInputs = {
  week: { id: string; number: number; league_id: string; played: boolean }
  matches: { id: string; home_team_id: string; away_team_id: string }[]
  teams: {
    id: string
    name: string
    is_bot: boolean
    club_id: string
    lineup: { formation: FormationId; style: Style; starters: string[]; substitutions?: SubstitutionRule[] } | null
    squad: SquadEntry[]
    training: TrainingLevels
    training_choice: TrainingAxis | null
    quiz_bonus: number
    objectives: { key: string; progress: number; completed: boolean }[]
  }[]
}

/** Joue tous les matchs de la semaine. Renvoie false si elle l'était déjà (traitement idempotent). */
export async function playWeek(client: Rpc, weekId: string): Promise<boolean> {
  const input = await call<MatchInputs>(client, 'match_inputs', { target_week: weekId })
  if (input.week.played) return false

  const prepared = new Map<
    string,
    {
      engine: EngineTeam
      lineup: Lineup & { is_random: boolean; substitutions: SubstitutionRule[] }
      persist: boolean
      streaks: { player_id: string; streak: number }[]
      training: TrainingLevels | null
    }
  >()

  for (const team of input.teams) {
    const squad = team.squad.map((c) => ({ id: c.player_id, position: c.position, secondary_positions: c.secondary_positions, stars: c.stars }))
    const ids = new Set(squad.map((p) => p.id))
    const seed = hashSeed(`${input.week.id}:${team.id}:lineup`)

    let lineup: Lineup & { is_random: boolean; substitutions: SubstitutionRule[] }
    let persist = false
    if (team.lineup && lineupErrors(team.lineup, ids).length === 0) {
      // Des remplacements invalides sont ignorés, la composition reste jouée.
      const subs = team.lineup.substitutions ?? []
      lineup = {
        ...team.lineup,
        is_random: false,
        substitutions: substitutionErrors(subs, team.lineup.starters, ids).length === 0 ? subs : [],
      }
    } else if (team.is_bot) {
      // Les robots composent une équipe raisonnable ; les managers sans composition la reçoivent au hasard.
      lineup = { ...autoLineup(seed, squad), is_random: false, substitutions: [] }
      persist = true
    } else {
      lineup = { ...randomLineup(seed, squad), is_random: true, substitutions: [] }
      persist = true
    }

    const byId = new Map(team.squad.map((c) => [c.player_id, c]))
    const starters: EnginePlayer[] = lineup.starters.map((id) => {
      const c = byId.get(id)!
      return {
        id: c.player_id,
        name: c.name,
        position: c.position,
        secondary_positions: c.secondary_positions,
        stars: c.stars,
        form: formModifier(c.streak),
        trait: c.trait,
      }
    })

    const bench: EnginePlayer[] = team.squad
      .filter((c) => !lineup.starters.includes(c.player_id))
      .map((c) => ({
        id: c.player_id,
        name: c.name,
        position: c.position,
        secondary_positions: c.secondary_positions,
        stars: c.stars,
        form: formModifier(c.streak),
        trait: c.trait,
      }))

    // Seuls les titulaires de départ comptent pour la forme (un remplaçant reste « sur le banc »).
    const playing = new Set(lineup.starters)
    const streaks = team.squad.map((c) => ({
      player_id: c.player_id,
      streak: nextStreak(c.streak, playing.has(c.player_id) ? 'starter' : 'bench'),
    }))

    // Le choix d'entraînement de la semaine pèse dans ce match ; les robots choisissent un axe au hasard.
    const choice = team.is_bot ? pickOne(createRng(hashSeed(`${input.week.id}:${team.id}:training`)), TRAINING_AXES)! : team.training_choice
    const training = choice ? applyTraining(team.training, choice) : null

    prepared.set(team.id, {
      engine: {
        name: team.name,
        formation: lineup.formation,
        style: lineup.style,
        starters,
        bench,
        substitutions: lineup.substitutions,
        training: training ?? team.training,
        // Les robots répondent au hasard avec un taux de réussite fixé.
        quizBonus: team.is_bot ? botQuizBonus(hashSeed(`${input.week.id}:${team.id}:quiz`)) : Number(team.quiz_bonus),
      },
      lineup,
      persist,
      streaks,
      training,
    })
  }

  const matches = input.matches.map((m) => {
    const home = prepared.get(m.home_team_id)!
    const away = prepared.get(m.away_team_id)!
    const seed = hashSeed(m.id)
    const result = simulateMatch(home.engine, away.engine, seed)
    const commentary = commentate(result, { home: home.engine.name, away: away.engine.name }, seed)
    const performances = computePerformance(result, { home: home.engine, away: away.engine })
    const best = manOfTheMatch(performances)
    const teamOf = { home: m.home_team_id, away: m.away_team_id }
    return {
      id: m.id,
      seed,
      home_goals: result.homeGoals,
      away_goals: result.awayGoals,
      // Les remplacements voyagent avec les statistiques (pas de colonne dédiée).
      stats: { ...result.stats, substitutions: result.substitutions },
      events: result.events,
      commentary,
      player_stats: performances.map((p) => ({
        player_id: p.playerId,
        team_id: teamOf[p.side],
        player_name: p.name,
        slot: p.slot,
        starter: p.starter,
        minutes: p.minutes,
        goals: p.goals,
        assists: p.assists,
        shots: p.shots,
        saves: p.saves,
        tackles: p.tackles,
        interceptions: p.interceptions,
        blocks: p.blocks,
        clearances: p.clearances,
        key_passes: p.keyPasses,
        goals_conceded: p.goalsConceded,
        clean_sheet: p.cleanSheet,
        rating: p.rating,
        man_of_the_match: p === best,
      })),
    }
  })

  // Objectifs : seules les équipes de managers y gagnent des bonus de légende.
  const objectives = input.teams
    .filter((team) => !team.is_bot)
    .flatMap((team) => {
      let progress: Progress = Object.fromEntries(team.objectives.map((o) => [o.key, o.progress]))
      for (const match of matches) {
        const row = input.matches.find((m) => m.id === match.id)!
        if (row.home_team_id === team.id) progress = updateAfterMatch(progress, { goalsFor: match.home_goals, goalsAgainst: match.away_goals })
        if (row.away_team_id === team.id) progress = updateAfterMatch(progress, { goalsFor: match.away_goals, goalsAgainst: match.home_goals })
      }
      return OBJECTIVES.filter((o) => MATCH_OBJECTIVE_KEYS.includes(o.key)).map((o) => ({
        team_id: team.id,
        key: o.key,
        line: o.line,
        target: o.target,
        progress: progress[o.key] ?? 0,
      }))
    })

  const teams = [...prepared.entries()].map(([teamId, p]) => ({
    team_id: teamId,
    lineup: p.persist ? p.lineup : null,
    streaks: p.streaks,
    training: p.training,
  }))

  return call<boolean>(client, 'apply_results', { target_week: weekId, payload: { teams, matches, objectives } })
}
