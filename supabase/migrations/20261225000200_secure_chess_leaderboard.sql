-- Mantiene el ranking público agregado sin exponer IDs ni habilitar una vista SECURITY DEFINER.
create table if not exists public.cr_chess_player_stats (
  user_id uuid primary key references public.cr_profiles(user_id) on delete cascade,
  display_name text not null,
  games bigint not null default 0,
  wins bigint not null default 0,
  losses bigint not null default 0,
  draws bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.cr_chess_player_stats enable row level security;
drop policy if exists "Authenticated read chess player aggregates" on public.cr_chess_player_stats;
create policy "Authenticated read chess player aggregates"
  on public.cr_chess_player_stats for select to authenticated using (true);
revoke all on public.cr_chess_player_stats from public, anon, authenticated;
grant select (display_name, games, wins, losses, draws)
  on public.cr_chess_player_stats to authenticated;

create or replace view public.cr_chess_leaderboard
with (security_invoker = true)
as
select display_name as player_name, games, wins, losses, draws
from public.cr_chess_player_stats;
revoke all on public.cr_chess_leaderboard from public, anon;
grant select on public.cr_chess_leaderboard to authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create or replace function private.refresh_cr_chess_player_stats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cr_chess_player_stats(user_id, display_name, games, wins, losses, draws, updated_at)
  select
    p.user_id,
    coalesce(nullif(btrim(p.display_name), ''), 'Jugador'),
    count(g.id)::bigint,
    count(g.id) filter (where g.result = 'white')::bigint,
    count(g.id) filter (where g.result in ('black', 'resigned'))::bigint,
    count(g.id) filter (where g.result = 'draw')::bigint,
    now()
  from public.cr_profiles p
  join public.cr_user_roles r on r.user_id = p.user_id
  left join public.cr_chess_games g
    on g.user_id = p.user_id
   and g.status = 'completed'
   and coalesce(g.is_test, false) = false
   and coalesce(g.is_admin_win, false) = false
  where r.access_status = 'approved' and r.suspended = false
  group by p.user_id, p.display_name
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    games = excluded.games,
    wins = excluded.wins,
    losses = excluded.losses,
    draws = excluded.draws,
    updated_at = now();

  delete from public.cr_chess_player_stats s
  where not exists (
    select 1
    from public.cr_profiles p
    join public.cr_user_roles r on r.user_id = p.user_id
    where p.user_id = s.user_id
      and r.access_status = 'approved'
      and r.suspended = false
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.refresh_cr_chess_player_stats() from public, anon, authenticated;

drop trigger if exists refresh_cr_chess_player_stats_games on public.cr_chess_games;
create trigger refresh_cr_chess_player_stats_games
after insert or update of status, result, is_test, is_admin_win, user_id or delete
on public.cr_chess_games
for each statement execute function private.refresh_cr_chess_player_stats();

drop trigger if exists refresh_cr_chess_player_stats_profiles on public.cr_profiles;
create trigger refresh_cr_chess_player_stats_profiles
after insert or update of display_name or delete
on public.cr_profiles
for each statement execute function private.refresh_cr_chess_player_stats();

drop trigger if exists refresh_cr_chess_player_stats_roles on public.cr_user_roles;
create trigger refresh_cr_chess_player_stats_roles
after insert or update of access_status, suspended or delete
on public.cr_user_roles
for each statement execute function private.refresh_cr_chess_player_stats();

-- Poblar el agregado inicial.
insert into public.cr_chess_player_stats(user_id, display_name, games, wins, losses, draws, updated_at)
select
  p.user_id,
  coalesce(nullif(btrim(p.display_name), ''), 'Jugador'),
  count(g.id)::bigint,
  count(g.id) filter (where g.result = 'white')::bigint,
  count(g.id) filter (where g.result in ('black', 'resigned'))::bigint,
  count(g.id) filter (where g.result = 'draw')::bigint,
  now()
from public.cr_profiles p
join public.cr_user_roles r on r.user_id = p.user_id
left join public.cr_chess_games g
  on g.user_id = p.user_id
 and g.status = 'completed'
 and coalesce(g.is_test, false) = false
 and coalesce(g.is_admin_win, false) = false
where r.access_status = 'approved' and r.suspended = false
group by p.user_id, p.display_name
on conflict (user_id) do update set
  display_name = excluded.display_name,
  games = excluded.games,
  wins = excluded.wins,
  losses = excluded.losses,
  draws = excluded.draws,
  updated_at = now();
