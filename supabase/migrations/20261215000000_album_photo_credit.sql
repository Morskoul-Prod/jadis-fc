-- L'album affiche la photo des joueurs : on renvoie aussi l'auteur et la licence (crédit Wikimedia Commons).
create or replace function public.my_album()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'club_id', e.club_id, 'player_id', p.id, 'name', p.name, 'position', p.position,
    'stars', r.stars, 'photo_url', p.photo_url, 'photo_author', p.photo_author,
    'photo_license', p.photo_license, 'first_seen_at', e.first_seen_at,
    'acquired', exists (
      select 1 from public.acquired_legends a
      where a.user_id = e.user_id and a.club_id = e.club_id and a.player_id = e.player_id
    )
  ) order by e.first_seen_at desc, p.name), '[]'::jsonb)
  from public.album_entries e
  join public.players p on p.id = e.player_id
  join public.club_ratings r on r.player_id = p.id and r.club_id = e.club_id
  where e.user_id = (select auth.uid());
$$;
