-- Persistencia del modo de ajedrez por conversación.
create table if not exists public.cr_chess_games (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 conversation_id uuid not null unique references public.cr_conversations(id) on delete cascade,
 fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
 pgn text not null default '',
 moves jsonb not null default '[]'::jsonb,
 status text not null default 'active' check (status in ('active','completed','abandoned')),
 result text null check (result is null or result in ('white','black','draw','resigned')),
 time_control_seconds integer null check (time_control_seconds is null or time_control_seconds between 60 and 7200),
 white_time_ms bigint null,
 black_time_ms bigint null,
 started_at timestamptz not null default now(),
 ended_at timestamptz null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.cr_chess_games enable row level security;
drop policy if exists "Users manage own chess games" on public.cr_chess_games;
create policy "Users manage own chess games" on public.cr_chess_games
 for all to authenticated using ((select auth.uid()) = user_id)
 with check ((select auth.uid()) = user_id);
create index if not exists cr_chess_games_user_updated on public.cr_chess_games(user_id, updated_at desc);
