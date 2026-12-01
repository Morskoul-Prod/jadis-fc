-- Histoire des clubs : joueurs, coachs et leurs passages. Lecture seule pour le client.

create type public.player_position as enum ('GB', 'DD', 'DC', 'DG', 'MIL', 'AIL', 'BU');
create type public.play_style as enum ('pressing', 'possession', 'low_block', 'counter');

create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  birth_date date not null,
  position public.player_position not null,
  secondary_positions public.player_position[] not null default '{}',

  -- Toute la carrière : base de la note.
  international_caps integer not null default 0,
  top_flight_appearances integer not null default 0,
  best_level smallint not null,
  career_appearances integer not null default 0,
  career_goals integer not null default 0,

  -- Calculée par _shared/game/rating à l'import ; la note forcée la remplace.
  computed_stars smallint not null,
  stars_override smallint,
  stars smallint not null generated always as (coalesce(stars_override, computed_stars)) stored,

  trait text,
  photo_url text,
  photo_author text,
  photo_license text,
  created_at timestamptz not null default now(),

  -- Une même personne passée par plusieurs clubs est une seule fiche.
  constraint players_identity_unique unique (name, birth_date),
  constraint players_name_format check (name = btrim(name) and name <> ''),
  constraint players_secondary_positions check (
    not (position = any (secondary_positions)) and array_position(secondary_positions, null) is null
  ),
  constraint players_career_counts check (
    international_caps >= 0 and top_flight_appearances >= 0
    and career_appearances >= 0 and career_goals >= 0
  ),
  constraint players_best_level check (best_level between 1 and 5),
  constraint players_computed_stars check (computed_stars between 1 and 5),
  constraint players_stars_override check (stars_override between 1 and 5),
  constraint players_photo_credit check (
    photo_url is null or (photo_author is not null and photo_license is not null)
  )
);

-- Passage d'un joueur dans un club : droit de l'aligner, quiz, traits et objectifs.
create table public.club_stints (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  club_id uuid not null references public.clubs (id),
  start_year smallint not null,
  end_year smallint,
  appearances integer not null default 0,
  goals integer not null default 0,
  division text,
  -- Rend l'import relançable sans doublon.
  constraint club_stints_unique unique (player_id, club_id, start_year),
  constraint club_stints_years check (start_year between 1850 and 2200 and end_year >= start_year),
  constraint club_stints_counts check (appearances >= 0 and goals >= 0)
);

create index club_stints_club_idx on public.club_stints (club_id);

create table public.coaches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  birth_date date not null,
  preferred_style public.play_style not null,
  photo_url text,
  photo_author text,
  photo_license text,
  constraint coaches_identity_unique unique (name, birth_date),
  constraint coaches_name_format check (name = btrim(name) and name <> ''),
  constraint coaches_photo_credit check (
    photo_url is null or (photo_author is not null and photo_license is not null)
  )
);

create table public.coach_stints (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  club_id uuid not null references public.clubs (id),
  start_year smallint not null,
  end_year smallint,
  constraint coach_stints_unique unique (coach_id, club_id, start_year),
  constraint coach_stints_years check (start_year between 1850 and 2200 and end_year >= start_year)
);

create index coach_stints_club_idx on public.coach_stints (club_id);

alter table public.players enable row level security;
alter table public.club_stints enable row level security;
alter table public.coaches enable row level security;
alter table public.coach_stints enable row level security;

revoke all on public.players, public.club_stints, public.coaches, public.coach_stints from anon, authenticated;
grant select on public.players, public.club_stints, public.coaches, public.coach_stints to authenticated;
grant all on public.players, public.club_stints, public.coaches, public.coach_stints to service_role;

create policy "players_select_all" on public.players for select to authenticated using (true);
create policy "club_stints_select_all" on public.club_stints for select to authenticated using (true);
create policy "coaches_select_all" on public.coaches for select to authenticated using (true);
create policy "coach_stints_select_all" on public.coach_stints for select to authenticated using (true);
