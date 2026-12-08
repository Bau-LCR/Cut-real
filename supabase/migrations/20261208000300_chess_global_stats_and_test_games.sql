-- Estadísticas globales agregadas de Moisés sin exponer partidas ni datos personales.
alter table public.cr_chess_games add column if not exists is_test boolean not null default false;
create table if not exists public.cr_chess_global_stats (
 id boolean primary key default true check (id = true),
 moises_wins bigint not null default 0,
 moises_losses bigint not null default 0,
 draws bigint not null default 0,
 updated_at timestamptz not null default now()
);
alter table public.cr_chess_global_stats enable row level security;
drop policy if exists "Authenticated read global chess totals" on public.cr_chess_global_stats;
create policy "Authenticated read global chess totals" on public.cr_chess_global_stats for select to authenticated using (true);
revoke all on public.cr_chess_global_stats from anon, public;
grant select on public.cr_chess_global_stats to authenticated;
insert into public.cr_chess_global_stats(id,moises_wins,moises_losses,draws)
select true,count(*) filter(where result in ('black','resigned')),count(*) filter(where result='white'),count(*) filter(where result='draw')
from public.cr_chess_games where status='completed' and coalesce(is_test,false)=false
on conflict(id) do update set moises_wins=excluded.moises_wins,moises_losses=excluded.moises_losses,draws=excluded.draws,updated_at=now();
create schema if not exists private;
revoke all on schema private from public,anon,authenticated;
create or replace function private.refresh_cr_chess_global_stats()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 update public.cr_chess_global_stats set
  moises_wins=(select count(*) from public.cr_chess_games where status='completed' and coalesce(is_test,false)=false and result in ('black','resigned')),
  moises_losses=(select count(*) from public.cr_chess_games where status='completed' and coalesce(is_test,false)=false and result='white'),
  draws=(select count(*) from public.cr_chess_games where status='completed' and coalesce(is_test,false)=false and result='draw'),
  updated_at=now() where id=true;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function private.refresh_cr_chess_global_stats() from public,anon,authenticated;
drop trigger if exists refresh_cr_chess_global_stats on public.cr_chess_games;
create trigger refresh_cr_chess_global_stats after insert or update of status,result,is_test or delete on public.cr_chess_games for each statement execute function private.refresh_cr_chess_global_stats();