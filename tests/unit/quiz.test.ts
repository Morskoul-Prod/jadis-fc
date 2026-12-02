import { describe, expect, it } from 'vitest'
import { POSITIONS, type Position } from '../../supabase/functions/_shared/game/positions.ts'
import { generateQuestions, type QuizPlayer } from '../../supabase/functions/_shared/game/quiz/generate.ts'
import { botQuizBonus, QUIZ, quizDelta } from '../../supabase/functions/_shared/game/quiz/quiz.ts'

const players: QuizPlayer[] = Array.from({ length: 120 }, (_, i) => ({
  id: `p${i}`,
  name: `Joueur ${i}`,
  position: POSITIONS[i % POSITIONS.length] as Position,
  birthYear: 1960 + (i % 35),
  startYear: 1970 + (i % 45),
}))

describe('effets du quiz', () => {
  it('bonne réponse +0,5 %, mauvaise −0,25 %', () => {
    expect(quizDelta(true)).toBe(0.005)
    expect(quizDelta(false)).toBe(-0.0025)
    expect(QUIZ.seconds).toBe(20)
  })
  it('un robot a un effet reproductible, borné par 7 questions', () => {
    expect(botQuizBonus(1)).toBe(botQuizBonus(1))
    for (let seed = 1; seed <= 200; seed++) {
      const bonus = botQuizBonus(seed)
      expect(bonus).toBeGreaterThanOrEqual(-0.0175)
      expect(bonus).toBeLessThanOrEqual(0.035)
    }
    const mean = Array.from({ length: 2000 }, (_, i) => botQuizBonus(i + 1)).reduce((s, v) => s + v, 0) / 2000
    expect(mean).toBeCloseTo((7 * (0.005 - 0.0025)) / 2, 2)
  })
})

describe('génération de questions', () => {
  const questions = generateQuestions('Brest', players, 7)
  it('en produit assez, reproductibles, avec des clés uniques', () => {
    expect(questions.length).toBeGreaterThanOrEqual(150)
    expect(generateQuestions('Brest', players, 7)).toEqual(questions)
    expect(new Set(questions.map((q) => q.key)).size).toBe(questions.length)
  })
  it('ont quatre choix distincts dont la bonne réponse', () => {
    for (const q of questions) {
      expect(q.choices).toHaveLength(4)
      expect(new Set(q.choices).size).toBe(4)
      expect(q.correct_index).toBeGreaterThanOrEqual(0)
      expect(q.correct_index).toBeLessThan(4)
      expect(q.question).toContain('?')
    }
  })
  it('les réponses sont exactes', () => {
    const byName = new Map(players.map((p) => [p.name, p]))
    for (const q of questions) {
      const answer = q.choices[q.correct_index]!
      if (q.key.startsWith('arrival:')) {
        const year = Number(/en (\d{4})/.exec(q.question)![1])
        expect(byName.get(answer)!.startYear).toBe(year)
        expect(q.choices.filter((c) => byName.get(c)!.startYear === year)).toHaveLength(1)
      }
      if (q.key.startsWith('birth:')) {
        const year = Number(/né en (\d{4})/.exec(q.question)![1])
        expect(byName.get(answer)!.birthYear).toBe(year)
        expect(q.choices.filter((c) => byName.get(c)!.birthYear === year)).toHaveLength(1)
      }
      if (q.key.startsWith('keeper:')) {
        expect(byName.get(answer)!.position).toBe('GB')
        expect(q.choices.filter((c) => byName.get(c)!.position === 'GB')).toHaveLength(1)
      }
    }
  })
  it('s’adapte à un petit effectif sans planter', () => {
    expect(() => generateQuestions('X', players.slice(0, 5), 1)).not.toThrow()
  })
})
