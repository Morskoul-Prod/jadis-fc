-- Clubs de Ligue 1 2026-2027 absents de la liste d'origine (couleurs génériques, charte sans rouge).
insert into public.clubs (slug, name, primary_color, secondary_color) values
  ('angers', 'Angers', '#111111', '#ffffff'),
  ('le-havre', 'Le Havre', '#49b8e8', '#1b2a5e'),
  ('lorient', 'Lorient', '#f26b1d', '#111111'),
  ('paris-fc', 'Paris FC', '#1f5fbf', '#ffffff'),
  ('troyes', 'Troyes', '#1f5fbf', '#ffffff'),
  ('le-mans', 'Le Mans', '#ffd800', '#f26b1d')
on conflict (slug) do nothing;
