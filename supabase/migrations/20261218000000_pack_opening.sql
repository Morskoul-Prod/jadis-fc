-- Ouverture de la pochette du tirage (animation de l'accueil).
-- On retient en base, par équipe et par semaine, le moment où le manager a ouvert sa pochette :
-- l'animation ne se rejoue pas d'un appareil à l'autre.
alter table public.team_weeks add column pack_opened_at timestamptz;

-- my_squad renvoie en plus pack_opened_at (null tant que la pochette n'est pas ouverte).
create or replace function public.my_squad(target_league uuid, target_number int default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  week public.weeks;
  result jsonb;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;

  if target_number is null then
    week := public.current_week(target_league);
  else
    select * into week from public.weeks w
    where w.league_id = target_league and w.number = target_number and w.drawn_at is not null;
  end if;
  if week.id is null then return null; end if;

  select jsonb_build_object(
    'week', jsonb_build_object(
      'id', week.id, 'number', week.number, 'star_total', week.star_total,
      'match_at', week.match_at, 'draw_at', week.draw_at, 'played', week.played_at is not null
    ),
    'team_id', team.id,
    'profile', (select tw.profile from public.team_weeks tw where tw.week_id = week.id and tw.team_id = team.id),
    'pack_opened_at', (select tw.pack_opened_at from public.team_weeks tw where tw.week_id = week.id and tw.team_id = team.id),
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player_id', p.id,
        'name', p.name,
        'position', p.position,
        'secondary_positions', p.secondary_positions,
        'stars', r.stars,
        'trait', p.trait,
        'photo_url', p.photo_url,
        'photo_author', p.photo_author,
        'photo_license', p.photo_license,
        'is_protected', c.is_protected,
        'consecutive_weeks', c.consecutive_weeks,
        'form_streak', coalesce((select f.streak from public.player_form f where f.team_id = team.id and f.player_id = p.id), 0),
        'years', (
          select min(s.start_year)::text || '–' || coalesce(max(s.end_year)::text, '')
          from public.club_stints s where s.player_id = p.id and s.club_id = team.club_id
        )
      ) order by public.line_of(p.position), p.position, r.stars desc, p.name)
      from public.squad_cards c
      join public.players p on p.id = c.player_id
      join public.club_ratings r on r.player_id = p.id and r.club_id = team.club_id
      where c.week_id = week.id and c.team_id = team.id
    ), '[]'::jsonb),
    'lineup', (
      select jsonb_build_object('formation', l.formation, 'style', l.style, 'starters', to_jsonb(l.starters))
      from public.lineups l where l.week_id = week.id and l.team_id = team.id
    ),
    'protections', coalesce((
      select jsonb_agg(jsonb_build_object('line', pr.line, 'player_id', pr.player_id))
      from public.protections pr where pr.team_id = team.id and pr.week_id = week.id
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

-- Marque la pochette de la semaine comme ouverte (sans effet si elle l'est déjà).
create function public.open_pack(target_league uuid, target_week uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;
  if not exists (
    select 1 from public.team_weeks tw
    join public.weeks w on w.id = tw.week_id
    where tw.week_id = target_week and tw.team_id = team.id and w.league_id = target_league
  ) then
    raise exception 'week_not_found';
  end if;
  update public.team_weeks tw set pack_opened_at = now()
  where tw.week_id = target_week and tw.team_id = team.id and tw.pack_opened_at is null;
end;
$$;

revoke execute on function public.open_pack(uuid, uuid) from public, anon;
grant execute on function public.open_pack(uuid, uuid) to authenticated;
