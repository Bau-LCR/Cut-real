-- Make Token the default appearance for every account, including newly created profiles.
alter table public.cr_user_settings
  alter column appearance set default 'pirate-gold';

update public.cr_user_settings
set appearance = 'pirate-gold', updated_at = now()
where appearance is distinct from 'pirate-gold';
