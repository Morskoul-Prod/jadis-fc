-- Import du fichier d'un club : une seule transaction, relançable sans doublon.
-- Réservé au script d'import (clé secrète).
create function public.import_club(club_slug text, players jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  target uuid;
  item jsonb;
  stint jsonb;
  player uuid;
  kept uuid[] := '{}';
  stint_id uuid;
  created int := 0;
  updated int := 0;
  absent jsonb;
begin
  select c.id into target from public.clubs c where c.slug = club_slug;
  if not found then raise exception 'club_not_found'; end if;

  for item in select value from jsonb_array_elements(players) loop
    select p.id into player from public.players p
    where p.name = item ->> 'name' and p.birth_date = (item ->> 'birth_date')::date;
    if found then updated := updated + 1; else created := created + 1; end if;

    insert into public.players as p (
      name, birth_date, position, secondary_positions, international_caps, top_flight_appearances,
      best_level, career_appearances, career_goals, computed_stars, stars_override, trait,
      photo_url, photo_author, photo_license
    )
    select
      r.name, r.birth_date, r.position, r.secondary_positions, r.international_caps,
      r.top_flight_appearances, r.best_level, r.career_appearances, r.career_goals,
      r.computed_stars, r.stars_override, r.trait, r.photo_url, r.photo_author, r.photo_license
    from jsonb_populate_record(null::public.players, item - 'stints') r
    on conflict on constraint players_identity_unique do update set
      position = excluded.position,
      secondary_positions = excluded.secondary_positions,
      international_caps = excluded.international_caps,
      top_flight_appearances = excluded.top_flight_appearances,
      best_level = excluded.best_level,
      career_appearances = excluded.career_appearances,
      career_goals = excluded.career_goals,
      computed_stars = excluded.computed_stars,
      -- Une case vide n'efface pas ce qui a été saisi depuis un autre fichier.
      stars_override = coalesce(excluded.stars_override, p.stars_override),
      trait = coalesce(excluded.trait, p.trait),
      photo_url = coalesce(excluded.photo_url, p.photo_url),
      photo_author = case when excluded.photo_url is null then p.photo_author else excluded.photo_author end,
      photo_license = case when excluded.photo_url is null then p.photo_license else excluded.photo_license end
    returning p.id into player;

    for stint in select value from jsonb_array_elements(item -> 'stints') loop
      insert into public.club_stints (player_id, club_id, start_year, end_year, appearances, goals, division)
      values (
        player, target, (stint ->> 'start_year')::smallint, (stint ->> 'end_year')::smallint,
        (stint ->> 'appearances')::int, (stint ->> 'goals')::int, stint ->> 'division'
      )
      on conflict on constraint club_stints_unique do update set
        end_year = excluded.end_year,
        appearances = excluded.appearances,
        goals = excluded.goals,
        division = excluded.division
      returning id into stint_id;
      kept := kept || stint_id;
    end loop;
  end loop;

  -- Rien n'est supprimé : on signale les passages du club absents du fichier.
  select coalesce(jsonb_agg(p.name || ' (' || s.start_year || ')' order by p.name, s.start_year), '[]')
  into absent
  from public.club_stints s join public.players p on p.id = s.player_id
  where s.club_id = target and not (s.id = any (kept));

  return jsonb_build_object('created', created, 'updated', updated, 'stints', cardinality(kept), 'absent', absent);
end;
$$;

revoke execute on function public.import_club(text, jsonb) from public, anon, authenticated;
grant execute on function public.import_club(text, jsonb) to service_role;
