// Questions générées depuis les données d'un club : poste, arrivée, naissance, gardien.
import { POSITION_NAMES, type Position } from '../positions.ts'
import { createRng, shuffle, type Rng } from '../random.ts'

export type QuizPlayer = { id: string; name: string; position: Position; birthYear: number; startYear: number }

export type QuizQuestion = {
  key: string
  question: string
  choices: string[]
  correct_index: number
  source: 'generated'
}

function build(rng: Rng, key: string, question: string, correct: string, wrong: string[]): QuizQuestion {
  const choices = shuffle(rng, [correct, ...wrong])
  return { key, question, choices, correct_index: choices.indexOf(correct), source: 'generated' }
}

export function generateQuestions(
  club: string,
  players: QuizPlayer[],
  seed: number,
  counts = { position: 70, arrival: 40, birth: 40, keeper: 20 },
): QuizQuestion[] {
  const rng = createRng(seed)
  const questions: QuizQuestion[] = []

  // À quel poste jouait X ?
  for (const p of shuffle(rng, players).slice(0, counts.position)) {
    const others = (Object.keys(POSITION_NAMES) as Position[]).filter((pos) => pos !== p.position)
    questions.push(
      build(rng, `position:${p.id}`, `À quel poste jouait ${p.name} à ${club} ?`, POSITION_NAMES[p.position], shuffle(rng, others).slice(0, 3).map((o) => POSITION_NAMES[o])),
    )
  }

  // Lequel est arrivé / né en … ? Les mauvaises réponses n'ont pas la même année.
  const byYear = (label: string, year: (p: QuizPlayer) => number, prefix: string, count: number) => {
    for (const p of shuffle(rng, players).slice(0, count * 3)) {
      if (questions.filter((q) => q.key.startsWith(prefix)).length >= count) break
      const distractors = shuffle(rng, players.filter((o) => year(o) !== year(p)))
      const picked: QuizPlayer[] = []
      for (const o of distractors) {
        if (picked.length === 3) break
        // Trois années différentes, pour qu'une seule réponse soit juste sans ambiguïté.
        if (!picked.some((x) => year(x) === year(o))) picked.push(o)
      }
      if (picked.length < 3) continue
      questions.push(build(rng, `${prefix}${p.id}`, label.replace('{year}', String(year(p))).replace('{club}', club), p.name, picked.map((o) => o.name)))
    }
  }
  byYear('Lequel de ces joueurs est arrivé à {club} en {year} ?', (p) => p.startYear, 'arrival:', counts.arrival)
  byYear('Lequel de ces joueurs est né en {year} ?', (p) => p.birthYear, 'birth:', counts.birth)

  // Lequel jouait gardien ?
  const keepers = shuffle(rng, players.filter((p) => p.position === 'GB')).slice(0, counts.keeper)
  const field = players.filter((p) => p.position !== 'GB')
  for (const k of keepers) {
    if (field.length < 3) break
    questions.push(
      build(rng, `keeper:${k.id}`, `Parmi ces joueurs de ${club}, lequel jouait gardien de but ?`, k.name, shuffle(rng, field).slice(0, 3).map((p) => p.name)),
    )
  }
  return questions
}
