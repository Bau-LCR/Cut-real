create table public.cr_lastzone_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  coins integer not null default 500 check (coins >= 0),
  unlocked_items text[] not null default array['scout']::text[],
  equipped_skin text not null default 'scout',
  updated_at timestamptz not null default now(),
  constraint cr_lastzone_equipped_owned check (equipped_skin = any(unlocked_items))
);

alter table public.cr_lastzone_profiles enable row level security;

create policy "Users can read own Last Zone profile"
  on public.cr_lastzone_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create own Last Zone profile"
  on public.cr_lastzone_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own Last Zone profile"
  on public.cr_lastzone_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.cr_lastzone_profiles to authenticated;
