-- Correctif de schedule_tick : création des extensions avec un search_path vide.
-- Active pg_cron/pg_net si besoin, crée le secret, et (re)planifie la tâche. Idempotent.
create or replace function public.schedule_tick(project_url text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  command text;
begin
  if project_url !~ '^https://[a-z0-9]{20}\.supabase\.co$' then raise exception 'bad_project_url'; end if;

  -- search_path vide : les schémas des extensions doivent être explicites.
  if not exists (select 1 from pg_extension e where e.extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
  if not exists (select 1 from pg_extension e where e.extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;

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

