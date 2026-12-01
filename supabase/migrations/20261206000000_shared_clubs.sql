-- Plusieurs équipes d'une ligue peuvent avoir le même club. L'exclusivité portera
-- sur les protégés et les légendes acquises (conception §6), au tirage.
alter table public.teams drop constraint teams_club_unique;

create or replace function public.choose_club(target_league uuid, target_club uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  -- Même réponse si la ligue n'existe pas : on ne révèle rien aux non-membres.
  if not exists (select 1 from public.teams t where t.league_id = target_league and t.manager_id = me) then
    raise exception 'not_member';
  end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;
  if not exists (select 1 from public.clubs c where c.id = target_club) then
    raise exception 'club_not_found';
  end if;
  update public.teams t set club_id = target_club
  where t.league_id = target_league and t.manager_id = me;
end;
$$;

create or replace function public.start_season(target_league uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
  humans int;
  bot_club public.clubs;
  bot_name text;
  suffix int := 1;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  if league.owner_id is distinct from me then raise exception 'not_owner'; end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;

  -- Un compte supprimé avant le lancement ne laisse pas d'équipe fantôme.
  delete from public.teams t
  where t.league_id = league.id and t.manager_id is null and not t.is_bot;

  select count(*) into humans from public.teams t where t.league_id = league.id;
  if humans < 5 then raise exception 'not_enough_managers'; end if;
  if exists (select 1 from public.teams t where t.league_id = league.id and t.club_id is null) then
    raise exception 'club_missing';
  end if;

  -- Nombre pair : un bot complète, de préférence avec un club que personne n'a pris.
  if humans % 2 = 1 then
    select * into bot_club from public.clubs c
    order by exists (
      select 1 from public.teams t where t.league_id = league.id and t.club_id = c.id
    ), random()
    limit 1;

    bot_name := 'Robots ' || bot_club.name;
    while exists (
      select 1 from public.teams t
      where t.league_id = league.id and lower(t.name) = lower(bot_name)
    ) loop
      suffix := suffix + 1;
      bot_name := 'Robots ' || bot_club.name || ' ' || suffix;
    end loop;

    insert into public.teams (league_id, club_id, name, is_bot)
    values (league.id, bot_club.id, bot_name, true);
  end if;

  update public.leagues l set status = 'season' where l.id = league.id;
end;
$$;
