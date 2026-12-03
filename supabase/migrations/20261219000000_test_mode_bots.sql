-- Mode test : une ligue dont le créateur a activé le mode test (dans le salon) peut être
-- lancée avec un seul manager. Des bots complètent jusqu'à 6 équipes (ou au nombre pair
-- suivant si les managers sont plus nombreux). Hors mode test, les règles ne changent pas.
create or replace function public.start_season(target_league uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
  humans int;
  minimum int;
  wanted int;
  bot_club public.clubs;
  bot_name text;
  suffix int;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  if league.owner_id is distinct from me then raise exception 'not_owner'; end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;

  delete from public.teams t
  where t.league_id = league.id and t.manager_id is null and not t.is_bot;

  select count(*) into humans from public.teams t where t.league_id = league.id;
  minimum := 5;
  if league.test_mode then minimum := 1; end if;
  if humans < minimum then raise exception 'not_enough_managers'; end if;
  if exists (select 1 from public.teams t where t.league_id = league.id and t.club_id is null) then
    raise exception 'club_missing';
  end if;

  -- Équipes voulues : nombre pair, 6 au minimum en mode test.
  wanted := humans + humans % 2;
  if league.test_mode then wanted := greatest(wanted, 6); end if;

  while humans < wanted loop
    select * into bot_club from public.clubs c
    where c.playable
    order by exists (
      select 1 from public.teams t where t.league_id = league.id and t.club_id = c.id
    ), random()
    limit 1;

    if bot_club.id is null then raise exception 'no_playable_club'; end if;

    suffix := 1;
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
    humans := humans + 1;
  end loop;

  update public.leagues l set status = 'season' where l.id = league.id;
  perform public.create_weeks(league.id);
end;
$$;
