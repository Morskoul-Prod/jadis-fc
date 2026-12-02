-- Quiz quotidien (conception §11) : une question sur le club par jour, 20 secondes, un seul essai.
-- La bonne réponse n'est jamais lisible par le client : la table des questions est fermée et la correction se fait ici.

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id),
  -- Identifie la question pour rendre l'import relançable sans doublon.
  key text not null,
  question text not null,
  choices jsonb not null,
  correct_index smallint not null,
  source text not null default 'generated',
  constraint quiz_questions_unique unique (club_id, key),
  constraint quiz_questions_choices check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) = 4),
  constraint quiz_questions_correct check (correct_index between 0 and 3)
);

create table public.quiz_daily (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  day date not null,
  question_id uuid not null references public.quiz_questions (id),
  shown_at timestamptz,
  answered_at timestamptz,
  choice smallint,
  correct boolean,
  delta numeric(6, 4) not null default 0,
  -- Match concerné : le prochain à jouer au moment de la réponse.
  week_id uuid references public.weeks (id) on delete set null,
  constraint quiz_daily_unique unique (team_id, day)
);

create index quiz_daily_week_idx on public.quiz_daily (week_id);

alter table public.quiz_questions enable row level security;
alter table public.quiz_daily enable row level security;
revoke all on public.quiz_questions, public.quiz_daily from anon, authenticated;
grant all on public.quiz_questions, public.quiz_daily to service_role;
-- Aucune politique ni droit pour le client sur quiz_questions. quiz_daily ne contient pas la bonne réponse.
grant select (id, team_id, day, shown_at, answered_at, correct, delta, week_id) on public.quiz_daily to authenticated;
create policy "quiz_daily_select_own" on public.quiz_daily for select to authenticated using (public.is_team_manager(team_id));

create function public.import_quiz(club_slug text, questions jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  target uuid;
  item jsonb;
  total int := 0;
begin
  select c.id into target from public.clubs c where c.slug = club_slug;
  if not found then raise exception 'club_not_found'; end if;
  for item in select value from jsonb_array_elements(questions) loop
    insert into public.quiz_questions (club_id, key, question, choices, correct_index, source)
    values (target, item ->> 'key', item ->> 'question', item -> 'choices', (item ->> 'correct_index')::smallint,
      coalesce(item ->> 'source', 'generated'))
    on conflict (club_id, key) do update set
      question = excluded.question, choices = excluded.choices,
      correct_index = excluded.correct_index, source = excluded.source;
    total := total + 1;
  end loop;
  return total;
end;
$$;

-- Prochain match à jouer : l'effet du quiz s'y applique (question du samedi après 21 h : match suivant).
create function public.next_match_week(target_league uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select w.id from public.weeks w
  where w.league_id = target_league and w.played_at is null and w.match_at > now()
  order by w.number limit 1;
$$;

-- État du quiz du jour, sans jamais révéler la bonne réponse avant que le joueur ait répondu.
create function public.quiz_payload(daily public.quiz_daily, target_league uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  question public.quiz_questions;
  state text;
  bonus numeric;
  remaining int;
begin
  select * into question from public.quiz_questions q where q.id = daily.question_id;
  select coalesce(sum(d.delta), 0) into bonus
  from public.quiz_daily d where d.team_id = daily.team_id and d.week_id = public.next_match_week(target_league);

  if daily.answered_at is not null then
    state := case when daily.correct is null then 'expired' else 'answered' end;
  elsif daily.shown_at is null then
    state := 'ready';
  elsif now() > daily.shown_at + interval '20 seconds' then
    state := 'expired';
  else
    state := 'running';
  end if;

  remaining := case when state = 'running'
    then greatest(0, (extract(epoch from (daily.shown_at + interval '20 seconds' - now())) * 1000)::int) end;

  return jsonb_build_object(
    'status', state,
    'day', daily.day,
    'week_bonus', bonus,
    'remaining_ms', remaining,
    'question', case when state = 'running' then question.question end,
    'choices', case when state = 'running' then question.choices end,
    'result', case when state = 'answered' then jsonb_build_object(
      'correct', daily.correct, 'choice', daily.choice, 'correct_index', question.correct_index,
      'correct_answer', question.choices ->> question.correct_index::int, 'delta', daily.delta
    ) end
  );
end;
$$;

create function public.quiz_today(target_league uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  today date := (now() at time zone 'Europe/Paris')::date;
  daily public.quiz_daily;
  picked uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;

  select * into daily from public.quiz_daily d where d.team_id = team.id and d.day = today;
  if not found then
    -- Une question encore jamais posée à cette équipe ; si toutes l'ont été, on recommence.
    select q.id into picked from public.quiz_questions q
    where q.club_id = team.club_id
    order by exists (select 1 from public.quiz_daily d where d.team_id = team.id and d.question_id = q.id), random()
    limit 1;
    if picked is null then return jsonb_build_object('status', 'none'); end if;
    insert into public.quiz_daily (team_id, day, question_id) values (team.id, today, picked) returning * into daily;
  end if;
  return public.quiz_payload(daily, target_league);
end;
$$;

-- Le chrono de 20 secondes démarre ici, côté serveur.
create function public.quiz_start(target_league uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  daily public.quiz_daily;
  my_team uuid;
  today date := (now() at time zone 'Europe/Paris')::date;
begin
  perform public.quiz_today(target_league);
  select t.id into my_team from public.teams t where t.league_id = target_league and t.manager_id = auth.uid();
  select * into daily from public.quiz_daily d where d.team_id = my_team and d.day = today for update;
  if not found then return jsonb_build_object('status', 'none'); end if;
  if daily.shown_at is null then
    update public.quiz_daily d set shown_at = now() where d.id = daily.id returning * into daily;
  end if;
  return public.quiz_payload(daily, target_league);
end;
$$;

create function public.quiz_answer(target_league uuid, target_choice smallint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  daily public.quiz_daily;
  question public.quiz_questions;
  today date := (now() at time zone 'Europe/Paris')::date;
  is_correct boolean;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if target_choice is null or target_choice not between 0 and 3 then raise exception 'bad_choice'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;

  select * into daily from public.quiz_daily d where d.team_id = team.id and d.day = today for update;
  if not found then raise exception 'quiz_not_started'; end if;
  if daily.answered_at is not null then raise exception 'already_answered'; end if;
  if daily.shown_at is null then raise exception 'quiz_not_started'; end if;

  -- Hors délai (20 s plus une marge réseau) : pas de réponse, aucun effet.
  if now() > daily.shown_at + interval '22 seconds' then
    update public.quiz_daily d set answered_at = now() where d.id = daily.id returning * into daily;
    return public.quiz_payload(daily, target_league);
  end if;

  select * into question from public.quiz_questions q where q.id = daily.question_id;
  is_correct := question.correct_index = target_choice;

  update public.quiz_daily d
  set answered_at = now(), choice = target_choice, correct = is_correct,
      delta = case when is_correct then 0.005 else -0.0025 end,
      week_id = public.next_match_week(target_league)
  where d.id = daily.id returning * into daily;

  if is_correct then
    insert into public.objective_progress as o (team_id, key, line, progress, target)
    values (team.id, 'quiz_correct', 'midfield', 1, 10)
    on conflict (team_id, key) do update set
      progress = least(o.target, o.progress + 1),
      completed_at = case when o.progress + 1 >= o.target then coalesce(o.completed_at, now()) else o.completed_at end;
  end if;
  return public.quiz_payload(daily, target_league);
end;
$$;

create or replace function public.match_inputs(target_week uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  week public.weeks;
begin
  select * into week from public.weeks w where w.id = target_week;
  if not found then raise exception 'week_not_found'; end if;

  return jsonb_build_object(
    'week', jsonb_build_object(
      'id', week.id, 'number', week.number, 'league_id', week.league_id, 'played', week.played_at is not null
    ),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id) order by m.id)
      from public.matches m where m.week_id = week.id
    ), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'is_bot', t.is_bot, 'club_id', t.club_id,
        'lineup', (
          select jsonb_build_object('formation', l.formation, 'style', l.style, 'starters', to_jsonb(l.starters))
          from public.lineups l where l.week_id = week.id and l.team_id = t.id
        ),
        'squad', coalesce((
          select jsonb_agg(jsonb_build_object(
            'player_id', p.id, 'name', p.name, 'position', p.position,
            'secondary_positions', p.secondary_positions, 'stars', r.stars, 'trait', p.trait,
            'streak', coalesce((select f.streak from public.player_form f where f.team_id = t.id and f.player_id = p.id), 0)
          ) order by p.id)
          from public.squad_cards c
          join public.players p on p.id = c.player_id
          join public.club_ratings r on r.player_id = p.id and r.club_id = t.club_id
          where c.week_id = week.id and c.team_id = t.id
        ), '[]'::jsonb),
        'training', jsonb_build_object(
          'defence', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'defence'), 0),
          'midfield', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'midfield'), 0),
          'attack', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'attack'), 0),
          'fitness', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'fitness'), 0)
        ),
        'training_choice', (select tr.axis from public.trainings tr where tr.team_id = t.id and tr.week_id = week.id),
        'quiz_bonus', coalesce((
          select sum(q.delta) from public.quiz_daily q where q.team_id = t.id and q.week_id = week.id
        ), 0),
        'objectives', coalesce((
          select jsonb_agg(jsonb_build_object('key', o.key, 'progress', o.progress, 'completed', o.completed_at is not null))
          from public.objective_progress o where o.team_id = t.id
        ), '[]'::jsonb)
      ) order by t.id)
      from public.teams t where t.league_id = week.league_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.quiz_today(uuid), public.quiz_start(uuid), public.quiz_answer(uuid, smallint)
  from public, anon;
grant execute on function public.quiz_today(uuid), public.quiz_start(uuid), public.quiz_answer(uuid, smallint) to authenticated;
revoke execute on function public.import_quiz(text, jsonb), public.next_match_week(uuid),
  public.quiz_payload(public.quiz_daily, uuid) from public, anon, authenticated;
grant execute on function public.import_quiz(text, jsonb), public.next_match_week(uuid),
  public.quiz_payload(public.quiz_daily, uuid) to service_role;
