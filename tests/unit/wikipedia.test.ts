import { describe, expect, it } from 'vitest'
import { selectSquad, type Selectable } from '../../scripts/wikidata/select.ts'
import { mapPositions, type RawPlayer, type Spell } from '../../scripts/wikidata/transform.ts'
import { infoboxPositions, mergeEntry, parseList, type WikiEntry } from '../../scripts/wikipedia/list.ts'
import { POSITIONS } from '../../supabase/functions/_shared/game/positions.ts'

// Extrait au format de la page, avec des joueurs inventés.
const page = `{| class="wikitable"
| width="200" | '''Nom'''
|- bgcolor="#EFEFEF"
|[[Jean Fictif (football)|Jean Fictif]]|| milieu ||2005-Jan. 2006<br>Jan. 2015-2017 || {{France}} || 8<br>46/16 || || 4/0<br>43/15 || 12/1
|-
|bgcolor="#73C2FB"|Paul Inventé || bgcolor="#73C2FB"|gardien || bgcolor="#73C2FB"|2024- || bgcolor="#73C2FB"|{{FRA}} || bgcolor="#73C2FB"| || bgcolor="#73C2FB"|30/0 || bgcolor="#73C2FB"| || bgcolor="#73C2FB"|
|}`

describe('liste Wikipédia', () => {
  it('lit périodes, matchs, élite et sélections', () => {
    expect(parseList(page)).toEqual([
      {
        name: 'Jean Fictif', title: 'Jean Fictif (football)', topFlight: null, caps: 12,
        spells: [
          { start: 2005, end: 2006, matches: 8, goals: null, partial: false },
          { start: 2015, end: 2017, matches: 46, goals: 16, partial: false },
        ],
      },
      {
        name: 'Paul Inventé', title: null, topFlight: 30, caps: null,
        spells: [{ start: 2024, end: null, matches: 30, goals: 0, partial: true }],
      },
    ])
  })

  it('lit les postes d’une fiche, côté compris', () => {
    const box = '| position            = [[Défenseur (football)|Arrière gauche]], [[milieu de terrain]] puis [[Entraîneur|entraîneur]]'
    const labels = infoboxPositions(box)
    expect(labels).toEqual(['arrière gauche', 'milieu de terrain', 'entraîneur'])
    expect(mapPositions(labels)).toEqual({ position: 'DG', secondary: [], sure: true })
    expect(infoboxPositions('rien')).toEqual([])
  })
})

const spell = (over: Partial<Spell> = {}): Spell => ({ team: 'CLUB', start: 2009, end: 2018, matches: null, goals: null, ...over })
const player = (spells: Spell[]): RawPlayer => ({ id: 'Q1', name: 'Jean Fictif', birthDate: '1980-01-01', positions: [], spells, photo: null })
const entry = (over: Partial<WikiEntry> = {}): WikiEntry => ({
  name: 'Jean Fictif', title: null, topFlight: 97, caps: null,
  spells: [{ start: 2009, end: 2018, matches: 300, goals: 50, partial: false }], ...over,
})

describe('recoupement', () => {
  it('remplit les trous et le signale', () => {
    const { player: merged, disagreements } = mergeEntry(player([spell()]), entry({ caps: 3 }), 'CLUB', 0)
    expect(merged.spells).toEqual([spell({ matches: 300, goals: 50 })])
    expect(merged).toMatchObject({ caps: 3, clubTopFlight: 97 })
    expect(merged.wikipedia).toEqual(['matchs', 'buts', 'sélections', 'élite'])
    expect(disagreements).toEqual([])
  })

  it('garde la valeur existante et relève l’écart', () => {
    const { player: merged, disagreements } = mergeEntry(player([spell({ matches: 250, goals: 50 })]), entry({ caps: 20 }), 'CLUB', 5)
    expect(merged.spells[0]!.matches).toBe(250)
    expect(disagreements.map((d) => d.field)).toEqual(['matchs au club', 'sélections'])
  })

  it('préfère Wikipédia quand son compte est bien plus élevé', () => {
    const { player: merged, disagreements } = mergeEntry(player([spell({ matches: 24, goals: 0 })]), entry(), 'CLUB', 0)
    expect(merged.spells[0]).toMatchObject({ matches: 300, goals: 50 })
    expect(disagreements.map((d) => d.kept)).toEqual(['wikipedia', 'wikipedia'])
  })

  it('rattache une période à l’arrivée la plus proche et retient un joueur toujours au club', () => {
    const spells = [spell({ start: 2013, end: 2015 }), spell({ start: 2012, end: null })]
    const open = { start: 2012, end: null, matches: 200, goals: 5, partial: false }
    const { player: merged } = mergeEntry(player(spells), entry({ spells: [open] }), 'CLUB', 0)
    expect(merged.spells).toEqual([expect.objectContaining({ start: 2012, matches: 200 })])
  })

  it('n’attribue pas deux fois le total quand Wikidata découpe une période', () => {
    const spells = [spell({ start: 1983, end: 1984 }), spell({ start: 1984, end: 1989, matches: 154, goals: 6 })]
    const one = { start: 1983, end: 1989, matches: 154, goals: 6, partial: false }
    const { player: merged, disagreements } = mergeEntry(player(spells), entry({ spells: [one] }), 'CLUB', 0)
    expect(merged.spells).toEqual([spell({ start: 1983, end: 1989, matches: 154, goals: 6 })])
    expect(disagreements).toEqual([])
  })

  it('additionne les périodes couvertes par un seul passage, sans le dupliquer', () => {
    const two = [
      { start: 2009, end: 2012, matches: 100, goals: 10, partial: false },
      { start: 2014, end: 2018, matches: 80, goals: 5, partial: false },
    ]
    const { player: merged } = mergeEntry(player([spell()]), entry({ spells: two }), 'CLUB', 0)
    expect(merged.spells).toEqual([spell({ matches: 180, goals: 15 })])
  })

  it('ajoute un passage inconnu et remplace un passage non daté', () => {
    const { player: merged } = mergeEntry(player([spell({ start: null, end: null }), spell({ team: 'AUTRE' })]), entry(), 'CLUB', 0)
    expect(merged.spells).toEqual([spell({ team: 'AUTRE' }), spell({ matches: 300, goals: 50 })])
  })
})

describe('sélection de l’effectif', () => {
  const squad: Selectable[] = Array.from({ length: 400 }, (_, i) => {
    const stars = i % 20 === 0 ? 5 : 1 + (i % 3)
    return { position: POSITIONS[i % POSITIONS.length]!, stars, clubMatches: i, score: stars * 100 + i / 10, level: 10 }
  })

  it('respecte la limite, garde les légendes, les postes et des notes variées', () => {
    const { kept, dropped } = selectSquad(squad, 180)
    expect(kept).toHaveLength(180)
    expect(dropped).toHaveLength(220)
    expect(kept.filter((p) => p.stars === 5)).toHaveLength(20)
    for (const position of POSITIONS) expect(kept.filter((p) => p.position === position).length).toBeGreaterThanOrEqual(10)
    for (const stars of [1, 2, 3]) expect(kept.filter((p) => p.stars === stars).length).toBeGreaterThanOrEqual(40)
  })

  it('retient les joueurs connus et les meilleurs scores, même avec peu de matchs au club', () => {
    const famous: Selectable = { position: 'MIL', stars: 3, clubMatches: 0, score: 300, level: 90 }
    const loyal: Selectable = { position: 'MIL', stars: 3, clubMatches: 0, score: 399, level: 10 }
    const { kept } = selectSquad([...squad, famous, loyal], 180)
    expect(kept).toContain(famous)
    expect(kept).toContain(loyal)
  })

  it('garde tout le monde sous la limite et complète quand une note manque', () => {
    expect(selectSquad(squad.slice(0, 50), 180).kept).toHaveLength(50)
    expect(selectSquad(squad.filter((p) => p.stars !== 1), 180).kept).toHaveLength(180)
  })
})
