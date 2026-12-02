-- Logos des clubs : le logo actuel de chaque club, plus les anciens (Wikimedia Commons).
-- Un manager choisit, parmi les logos de son club, celui qui le représente dans la ligue.
-- Les fichiers sont servis par le front (public/logos/…) ; la base garde le chemin, la source et la licence.
create table public.club_logos (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  path text not null,
  label text not null,
  year_from integer,
  year_to integer,
  is_current boolean not null default false,
  source_url text not null,
  author text,
  license text,
  is_free boolean not null default false,
  unique (club_id, path),
  constraint club_logos_path_format check (path ~ '^/logos/[a-z0-9-]+/[A-Za-z0-9._-]+$'),
  constraint club_logos_years_order check (year_from is null or year_to is null or year_from <= year_to)
);
-- Un seul logo actuel par club.
create unique index club_logos_one_current on public.club_logos (club_id) where is_current;

alter table public.club_logos enable row level security;
revoke all on public.club_logos from anon, authenticated;
grant select on public.club_logos to authenticated;
grant all on public.club_logos to service_role;
create policy "club_logos_select_all" on public.club_logos for select to authenticated using (true);

alter table public.teams add column logo_id uuid references public.club_logos (id) on delete set null;

-- Choisir un club donne son logo actuel (le manager peut ensuite en prendre un autre).
create or replace function public.choose_club(target_league uuid, target_club uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  if not exists (select 1 from public.teams t where t.league_id = target_league and t.manager_id = me) then
    raise exception 'not_member';
  end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;
  if not exists (select 1 from public.clubs c where c.id = target_club) then
    raise exception 'club_not_found';
  end if;
  if not exists (select 1 from public.clubs c where c.id = target_club and c.playable) then
    raise exception 'club_not_playable';
  end if;
  update public.teams t
  set club_id = target_club,
      logo_id = (select l.id from public.club_logos l where l.club_id = target_club and l.is_current)
  where t.league_id = target_league and t.manager_id = me;
end;
$$;

create function public.choose_logo(target_league uuid, target_logo uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
  team public.teams;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if team.id is null then raise exception 'not_member'; end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;
  if team.club_id is null then raise exception 'club_missing'; end if;
  if not exists (select 1 from public.club_logos l where l.id = target_logo and l.club_id = team.club_id) then
    raise exception 'logo_not_found';
  end if;
  update public.teams t set logo_id = target_logo where t.id = team.id;
end;
$$;

revoke execute on function public.choose_logo(uuid, uuid) from public, anon;
grant execute on function public.choose_logo(uuid, uuid) to authenticated;
