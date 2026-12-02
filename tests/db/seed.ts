// Données de test : clubs garnis de joueurs, et client « service » pour les traitements serveur.
import type { PGlite } from '@electric-sql/pglite'

/** Client « service » : les RPC passent par des requêtes SQL (même forme que supabase-js). */
export function serviceRpc(db: PGlite) {
  return {
    async rpc(name: string, args: Record<string, unknown> = {}) {
      const keys = Object.keys(args)
      const params = keys.map((k) => {
        const v = args[k]
        return v !== null && typeof v === 'object' ? JSON.stringify(v) : v
      })
      const named = keys.map((k, i) => `${k} => $${i + 1}`).join(', ')
      try {
        const result = await db.query<Record<string, unknown>>(`select * from public.${name}(${named})`, params)
        const single = result.fields.length === 1
        const data = single && result.rows.length === 1 ? result.rows[0]![result.fields[0]!.name] : result.rows
        return { data, error: null }
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } }
      }
    },
  }
}

export type PoolShape = Record<string, number[]>

/** Insère un club de test : `shape` donne, par poste, le nombre de joueurs à 1, 2, 3, 4 et 5 étoiles. */
export async function seedClub(db: PGlite, slug: string, shape: PoolShape, recentEnd = 2020) {
  const { rows } = await db.query<{ id: string }>('select id from clubs where slug = $1', [slug])
  const club = rows[0]!.id
  await db.query('update clubs set playable = true where id = $1', [club])
  let n = 0
  for (const [position, counts] of Object.entries(shape)) {
    for (let i = 0; i < counts.length; i++) {
      for (let k = 0; k < counts[i]!; k++) {
        n++
        const player = await db.query<{ id: string }>(
          `insert into players (name, birth_date, position, best_level) values ($1, $2, $3, 3) returning id`,
          [`${slug} ${position} ${i + 1}★ n°${n}`, `1990-01-${String((n % 27) + 1).padStart(2, '0')}`, position],
        )
        const id = player.rows[0]!.id
        await db.query('insert into club_ratings (player_id, club_id, computed_stars) values ($1, $2, $3)', [id, club, i + 1])
        await db.query(
          'insert into club_stints (player_id, club_id, start_year, end_year) values ($1, $2, $3, $4)',
          [id, club, 2010, recentEnd],
        )
      }
    }
  }
  return club
}

/** Effectif confortable : de quoi remplir tout groupe, avec quelques légendes. */
export const DEEP_SHAPE: PoolShape = {
  GB: [2, 2, 3, 1, 1],
  DD: [2, 3, 3, 1, 0],
  DC: [4, 5, 5, 2, 1],
  DG: [2, 3, 3, 1, 0],
  MIL: [4, 6, 6, 2, 2],
  AIL: [3, 3, 3, 1, 1],
  BU: [3, 4, 4, 2, 1],
}
