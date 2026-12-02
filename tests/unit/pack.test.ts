import { describe, expect, it } from 'vitest'
import { autoDelays, podium, revealOrder, tierOf } from '../../src/lib/pack.ts'

const card = (id: string, stars: number) => ({ player_id: id, name: id, stars })
const group = [card('a', 2), card('b', 5), card('c', 1), card('d', 3), card('e', 4), card('f', 1), card('g', 2)]

describe('pochette du tirage', () => {
  it('révèle du moins bien noté au mieux noté', () => {
    const stars = revealOrder(group, 'w1').map((c) => c.stars)
    expect(stars).toEqual([...stars].sort((x, y) => x - y))
    expect(revealOrder(group, 'w1').at(-1)!.player_id).toBe('b')
  })

  it('garde le même ordre pour la même semaine, sans modifier le groupe', () => {
    const copy = [...group]
    expect(revealOrder(group, 'w1')).toEqual(revealOrder(group, 'w1'))
    expect(group).toEqual(copy)
  })

  it('donne les trois mieux notés', () => {
    expect(podium(group, 'w1').map((c) => c.player_id)).toEqual(['b', 'e', 'd'])
  })

  it('classe les vignettes et laisse plus de temps aux légendes', () => {
    expect([1, 2, 3, 4, 5].map(tierOf)).toEqual(['standard', 'standard', 'good', 'legend', 'legend'])
    expect(autoDelays(5).hold).toBeGreaterThan(autoDelays(3).hold)
    expect(autoDelays(3).hold).toBeGreaterThan(autoDelays(1).hold)
    expect(autoDelays(4).flip).toBeGreaterThan(autoDelays(2).flip)
  })
})
