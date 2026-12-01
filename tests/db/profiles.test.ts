import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb } from './harness.ts'

let t: Awaited<ReturnType<typeof createTestDb>>
let alice: string
let bob: string

beforeAll(async () => {
  t = await createTestDb()
  alice = await t.createUser('alice')
  bob = await t.createUser('bob')
})

describe('profiles', () => {
  it('ne montre que son propre profil', async () => {
    const { rows } = await t.as(alice, (tx) => tx.query('select username from profiles'))
    expect(rows).toEqual([{ username: 'alice' }])
  })

  it('ne permet pas de modifier le profil d’un autre', async () => {
    await t.as(alice, (tx) => tx.query(`update profiles set username = 'pirate' where id = $1`, [bob]))
    const { rows } = await t.db.query('select username from profiles where id = $1', [bob])
    expect(rows).toEqual([{ username: 'bob' }])
  })

  it('interdit l’insertion directe et l’accès anonyme', async () => {
    await expect(
      t.as(alice, (tx) => tx.query(`insert into profiles (id, username) values (gen_random_uuid(), 'faux')`)),
    ).rejects.toThrow(/permission denied/)
    await expect(t.as(null, (tx) => tx.query('select * from profiles'))).rejects.toThrow(/permission denied/)
  })

  it('refuse un pseudo déjà pris, quelle que soit la casse', async () => {
    await expect(t.createUser('ALICE')).rejects.toThrow(/profiles_username_unique/)
    const { rows } = await t.as(null, (tx) => tx.query(`select username_available('Alice') as ok`))
    expect(rows).toEqual([{ ok: false }])
  })
})
