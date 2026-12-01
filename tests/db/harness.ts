// Postgres en mémoire (PGlite) avec le minimum de l'environnement Supabase :
// rôles, schéma auth et auth.uid(). Ne remplace pas les tests contre le vrai projet.
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite, type Transaction } from '@electric-sql/pglite'

const BOOTSTRAP = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- Pire cas : tout est ouvert par défaut, les migrations doivent refermer.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`

export async function createTestDb() {
  const db = new PGlite()
  await db.exec(BOOTSTRAP)
  const dir = new URL('../../supabase/migrations/', import.meta.url)
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }

  /** Exécute des requêtes comme un utilisateur connecté (ou anonyme si userId est null). */
  function as<T>(userId: string | null, run: (tx: Transaction) => Promise<T>) {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? ''])
      await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`)
      return run(tx)
    })
  }

  async function createUser(username: string) {
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (raw_user_meta_data) values (jsonb_build_object('username', $1::text)) returning id`,
      [username],
    )
    return rows[0]!.id
  }

  return { db, as, createUser }
}
