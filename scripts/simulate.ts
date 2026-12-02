// Vérifie l'équilibre du moteur de match (conception §12) : npm run simulate [-- --n=4000]
import { simulateMatch, type EngineTeam } from '../supabase/functions/_shared/game/engine/match.ts'
import { FORMATION_IDS, STYLES } from '../supabase/functions/_shared/game/lineup/formations.ts'
import { player, uniformTeam } from '../tests/helpers/teams.ts'

const n = Number(process.argv.find((a) => a.startsWith('--n='))?.slice(4) ?? 4000)

/** Part de victoires (nul = ½) de `a` contre `b` sur n matchs, domicile et extérieur alternés. */
function winRate(a: () => EngineTeam, b: () => EngineTeam, runs = n) {
  let points = 0
  let wins = 0
  let goals = 0
  for (let i = 0; i < runs; i++) {
    const swap = i % 2 === 1
    const r = swap ? simulateMatch(b(), a(), i + 1) : simulateMatch(a(), b(), i + 1)
    const [ga, gb] = swap ? [r.awayGoals, r.homeGoals] : [r.homeGoals, r.awayGoals]
    goals += ga + gb
    if (ga > gb) {
      wins++
      points++
    } else if (ga === gb) points += 0.5
  }
  return { points: points / runs, wins: wins / runs, goals: goals / runs }
}

const pct = (v: number) => `${(v * 100).toFixed(1)} %`

console.log('— Buts par match, forces égales —')
for (const f of FORMATION_IDS) {
  const r = winRate(() => uniformTeam('A', f, 'possession'), () => uniformTeam('B', f, 'possession'))
  console.log(`${f} contre elle-même : ${r.goals.toFixed(2)} buts`)
}

console.log('\n— Formations (forces égales, style possession, moyenne contre toutes les autres) —')
for (const f of FORMATION_IDS) {
  const others = FORMATION_IDS.filter((o) => o !== f)
  const rates = others.map((o) => winRate(() => uniformTeam('A', f, 'possession'), () => uniformTeam('B', o, 'possession'), n / 2).points)
  console.log(`${f} : ${pct(rates.reduce((s, v) => s + v, 0) / rates.length)}`)
}

console.log('\n— Styles (forces égales, 4-4-2, moyenne contre tous les styles) —')
for (const s of STYLES) {
  const rates = STYLES.map((o) => winRate(() => uniformTeam('A', '4-4-2', s), () => uniformTeam('B', '4-4-2', o), n / 2).points)
  console.log(`${s} : ${pct(rates.reduce((x, v) => x + v, 0) / rates.length)}`)
}

console.log('\n— Style qui bat l\'autre (4-4-2) —')
console.log(`pressing contre possession : ${pct(winRate(() => uniformTeam('A', '4-4-2', 'pressing'), () => uniformTeam('B', '4-4-2', 'possession')).points)}`)

console.log('\n— Réponse à la force (4-4-2, possession) —')
for (const stars of [3.15, 3.3, 3.6, 4]) {
  const r = winRate(() => uniformTeam('A', '4-4-2', 'possession', stars), () => uniformTeam('B', '4-4-2', 'possession', 3))
  console.log(`${stars} ★ contre 3 ★ : victoires ${pct(r.wins)}, points ${pct(r.points)}`)
}

console.log('\n— Hors poste —')
const misplaced = (count: number) => () => {
  const t = uniformTeam('A', '4-4-2', 'possession')
  for (let i = 0; i < count; i++) t.starters[5 + i] = player('BU', 3) // des attaquants au milieu
  return t
}
for (const count of [0, 2, 4]) {
  console.log(`${count} hors poste : ${pct(winRate(misplaced(count), () => uniformTeam('B', '4-4-2', 'possession')).points)}`)
}
const keeperAhead = () => {
  const t = uniformTeam('A', '4-4-2', 'possession')
  t.starters[0] = player('BU', 3)
  return t
}
console.log(`gardien remplacé par un joueur de champ : ${pct(winRate(keeperAhead, () => uniformTeam('B', '4-4-2', 'possession')).points)}`)
