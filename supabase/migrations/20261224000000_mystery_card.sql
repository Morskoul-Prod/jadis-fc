-- Carte mystère (conception §6 bis) : une fois par semaine, du mardi 0 h au coup d'envoi du samedi, le manager
-- échange un joueur de son groupe (hors protégé) contre un joueur inconnu de la même ligne.
-- Le résultat de chaque carte est tiré par le serveur au tirage du lundi (_shared/game/mystery) et gardé caché :
-- l'échange ne fait que l'appliquer, le résultat est donc connu tout de suite et ne se relance pas.

create type public.mystery_outcome as enum ('legend', 'better', 'equal', 'worse');

-- Résultats préparés : un par carte du groupe. Aucune lecture côté client.
create table public.mystery_cards (
  week_id uuid not null references public.weeks (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  out_player_id uuid not null references public.players (id),
  in_player_id uuid not null references public.players (id),
  outcome public.mystery_outcome not null,
  primary key (week_id, team_id, out_player_id)
);

-- Échanges faits : un par équipe et par semaine. Privé jusqu'au match, comme le groupe.
create table public.mystery_swaps (
  week_id uuid not null references public.weeks (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  out_player_id uuid not null references public.players (id),
  in_player_id uuid not null references public.players (id),
  outcome public.mystery_outcome not null,
  swapped_at timestamptz not null default now(),
  primary key (week_id, team_id)
);

alter table public.mystery_cards enable row level security;
alter table public.mystery_swaps enable row level security;
revoke all on public.mystery_cards, public.mystery_swaps from anon, authenticated;
grant select on public.mystery_swaps to authenticated;
grant all on public.mystery_cards, public.mystery_swaps to service_role;
create policy "mystery_swaps_select" on public.mystery_swaps
  for select to authenticated using (public.can_see_week_team(week_id, team_id));

-- Le tirage enregistre aussi les cartes mystère (payload.mystery) dans la même transaction.
alter function public.apply_draw(uuid, jsonb) rename to apply_draw_squads;

create function public.apply_draw(target_week uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.apply_draw_squads(target_week, payload) then return false; end if;
  insert into public.mystery_cards (week_id, team_id, out_player_id, in_player_id, outcome)
  select target_week, (m ->> 'team_id')::uuid, (m ->> 'out_player_id')::uuid, (m ->> 'in_player_id')::uuid,
    (m ->> 'outcome')::public.mystery_outcome
  from jsonb_array_elements(coalesce(payload -> 'mystery', '[]'::jsonb)) m;
  return true;
end;
$$;

-- Ouverture : mardi 0 h (heure de Paris) de la semaine du match, jamais avant le tirage ; dès le tirage en mode test.
create function public.mystery_opens_at(week public.weeks, test_mode boolean)
returns timestamptz language sql immutable set search_path = ''
as $$
  select case when test_mode then week.drawn_at
    else greatest(week.drawn_at, week.match_at - interval '4 days 21 hours') end;
$$;

-- Fiche d'un joueur pour l'équipe (mêmes champs qu'une carte de my_squad).
create function public.mystery_player_json(team public.teams, target_player uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'player_id', p.id,
    'name', p.name,
    'position', p.position,
    'secondary_positions', p.secondary_positions,
    'stars', r.stars,
    'trait', p.trait,
    'photo_url', p.photo_url,
    'photo_author', p.photo_author,
    'photo_license', p.photo_license,
    'is_protected', false,
    'consecutive_weeks', 1,
    'form_streak', coalesce((select f.streak from public.player_form f where f.team_id = team.id and f.player_id = p.id), 0),
    'appearances', (
      select coalesce(sum(s.appearances), 0)::int
      from public.club_stints s where s.player_id = p.id and s.club_id = team.club_id
    ),
    'years', (
      select min(s.start_year)::text || '–' || coalesce(max(s.end_year)::text, '')
      from public.club_stints s where s.player_id = p.id and s.club_id = team.club_id
    )
  )
  from public.players p
  join public.club_ratings r on r.player_id = p.id and r.club_id = team.club_id
  where p.id = target_player;
$$;

create function public.mystery_swap_json(team public.teams, swap public.mystery_swaps)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'outcome', swap.outcome,
    'swapped_at', swap.swapped_at,
    'out', public.mystery_player_json(team, swap.out_player_id),
    'in', public.mystery_player_json(team, swap.in_player_id)
  );
$$;

-- État de la carte mystère du manager pour la semaine en cours.
create function public.my_mystery(target_league uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  league public.leagues;
  week public.weeks;
  swap public.mystery_swaps;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;
  select * into league from public.leagues l where l.id = target_league;
  week := public.current_week(target_league);
  if week.id is null then return null; end if;
  select * into swap from public.mystery_swaps s where s.week_id = week.id and s.team_id = team.id;

  return jsonb_build_object(
    'week_id', week.id,
    'opens_at', public.mystery_opens_at(week, league.test_mode),
    'closes_at', week.match_at,
    'closed', week.played_at is not null or now() >= week.match_at,
    -- false pour une semaine tirée avant l'arrivée de la carte mystère.
    'available', exists (select 1 from public.mystery_cards m where m.week_id = week.id and m.team_id = team.id),
    'swap', case when swap.week_id is null then null else public.mystery_swap_json(team, swap) end
  );
end;
$$;

-- Échange un joueur du groupe contre sa carte mystère. Renvoie l'échange (joueur donné, joueur reçu, issue).
create function public.open_mystery_card(target_league uuid, target_player uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  league public.leagues;
  week public.weeks;
  card public.squad_cards;
  mystery public.mystery_cards;
  swap public.mystery_swaps;
  previous int;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;
  select * into league from public.leagues l where l.id = target_league;

  week := public.current_week(target_league);
  if week.id is null then raise exception 'no_squad'; end if;
  -- Un seul échange à la fois pour l'équipe (deux appareils, double toucher).
  perform 1 from public.team_weeks tw where tw.week_id = week.id and tw.team_id = team.id for update;

  if week.played_at is not null or now() >= week.match_at then raise exception 'mystery_closed'; end if;
  if now() < public.mystery_opens_at(week, league.test_mode) then raise exception 'mystery_not_open'; end if;
  if exists (select 1 from public.mystery_swaps s where s.week_id = week.id and s.team_id = team.id) then
    raise exception 'mystery_used';
  end if;

  select * into card from public.squad_cards c
  where c.week_id = week.id and c.team_id = team.id and c.player_id = target_player;
  if not found then raise exception 'player_not_in_squad'; end if;
  if card.is_protected then raise exception 'mystery_protected'; end if;

  select * into mystery from public.mystery_cards m
  where m.week_id = week.id and m.team_id = team.id and m.out_player_id = target_player;
  if not found then raise exception 'mystery_unavailable'; end if;

  -- Le joueur reçu prend la carte du joueur donné : même suite de semaines que s'il avait été tiré lundi.
  select c.consecutive_weeks into previous
  from public.squad_cards c join public.weeks pw on pw.id = c.week_id
  where pw.league_id = week.league_id and pw.number = week.number - 1
    and c.team_id = team.id and c.player_id = mystery.in_player_id;
  update public.squad_cards c
  set player_id = mystery.in_player_id, is_protected = false, consecutive_weeks = coalesce(previous, 0) + 1
  where c.id = card.id;

  -- Composition et remplacements : le joueur reçu prend la place du joueur donné.
  update public.lineups l
  set starters = array_replace(l.starters, target_player, mystery.in_player_id),
      substitutions = coalesce((
        select jsonb_agg(case
          when s ->> 'out' = target_player::text then jsonb_set(s, '{out}', to_jsonb(mystery.in_player_id::text))
          when s ->> 'in' = target_player::text then jsonb_set(s, '{in}', to_jsonb(mystery.in_player_id::text))
          else s end)
        from jsonb_array_elements(l.substitutions) s
      ), '[]'::jsonb),
      updated_at = now()
  where l.week_id = week.id and l.team_id = team.id;

  -- Le joueur donné ne peut plus être gardé pour le tirage suivant.
  delete from public.protections p
  where p.team_id = team.id and p.week_id = week.id and p.player_id = target_player;

  insert into public.album_entries (user_id, club_id, player_id)
  values (me, team.club_id, mystery.in_player_id)
  on conflict do nothing;

  insert into public.mystery_swaps (week_id, team_id, out_player_id, in_player_id, outcome)
  values (week.id, team.id, target_player, mystery.in_player_id, mystery.outcome)
  returning * into swap;

  return public.mystery_swap_json(team, swap);
end;
$$;

revoke execute on function public.apply_draw(uuid, jsonb), public.apply_draw_squads(uuid, jsonb),
  public.mystery_opens_at(public.weeks, boolean), public.mystery_player_json(public.teams, uuid),
  public.mystery_swap_json(public.teams, public.mystery_swaps)
  from public, anon, authenticated;
grant execute on function public.apply_draw(uuid, jsonb), public.apply_draw_squads(uuid, jsonb) to service_role;

revoke execute on function public.my_mystery(uuid), public.open_mystery_card(uuid, uuid) from public, anon;
grant execute on function public.my_mystery(uuid), public.open_mystery_card(uuid, uuid) to authenticated;
