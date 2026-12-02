-- Le logo est purement décoratif : on peut le changer à tout moment, saison lancée comprise.
-- (Le choix du club, lui, reste verrouillé au lancement.)
create or replace function public.choose_logo(target_league uuid, target_logo uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if team.id is null then raise exception 'not_member'; end if;
  if team.club_id is null then raise exception 'club_missing'; end if;
  if not exists (select 1 from public.club_logos l where l.id = target_logo and l.club_id = team.club_id) then
    raise exception 'logo_not_found';
  end if;
  update public.teams t set logo_id = target_logo where t.id = team.id;
end;
$$;
