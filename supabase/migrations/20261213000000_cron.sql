-- Déclenchement périodique du jeu : pg_cron appelle l'Edge Function `tick` toutes les 5 minutes.
-- Le secret partagé est généré DANS la base (vault) : il n'apparaît ni dans le dépôt ni dans .env.
-- La planification se fait une fois, par `npm run cron` (qui connaît l'URL du projet).

-- Compare un secret reçu par l'Edge Function à celui du coffre.
create function public.verify_cron_secret(candidate text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  stored text;
begin
  if candidate is null or candidate = '' then return false; end if;
  select s.decrypted_secret into stored from vault.decrypted_secrets s where s.name = 'jadis_cron_secret';
  return stored is not null and stored = candidate;
exception when undefined_table or invalid_schema_name then
  return false;
end;
$$;

-- Active pg_cron/pg_net si besoin, crée le secret, et (re)planifie la tâche. Idempotent.
create function public.schedule_tick(project_url text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  command text;
begin
  if project_url !~ '^https://[a-z0-9]{20}\.supabase\.co$' then raise exception 'bad_project_url'; end if;

  create extension if not exists pg_cron;
  create extension if not exists pg_net;

  if not exists (select 1 from vault.secrets s where s.name = 'jadis_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'jadis_cron_secret', 'Secret de la tâche jadis-tick');
  end if;

  command := format(
    $cmd$select net.http_post(
      url := %L,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'jadis_cron_secret')
      ),
      body := '{}'::jsonb
    )$cmd$,
    project_url || '/functions/v1/tick'
  );

  if exists (select 1 from cron.job j where j.jobname = 'jadis-tick') then
    perform cron.unschedule('jadis-tick');
  end if;
  perform cron.schedule('jadis-tick', '*/5 * * * *', command);
  return 'jadis-tick planifié toutes les 5 minutes';
end;
$$;

revoke execute on function public.verify_cron_secret(text), public.schedule_tick(text) from public, anon, authenticated;
grant execute on function public.verify_cron_secret(text), public.schedule_tick(text) to service_role;
