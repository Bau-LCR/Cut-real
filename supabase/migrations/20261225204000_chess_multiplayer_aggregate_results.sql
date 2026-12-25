alter table public.cr_chess_player_stats
  add column if not exists multiplayer_games bigint not null default 0,
  add column if not exists multiplayer_wins bigint not null default 0,
  add column if not exists multiplayer_losses bigint not null default 0,
  add column if not exists multiplayer_draws bigint not null default 0,
  add column if not exists multiplayer_moises_wins bigint not null default 0;

create table if not exists private.cr_chess_multiplayer_result_receipts (
  user_id uuid not null,
  match_id text not null,
  result text not null check (result in ('win','loss','draw')),
  created_at timestamptz not null default now(),
  primary key (user_id, match_id)
);
revoke all on private.cr_chess_multiplayer_result_receipts from public, anon, authenticated;

create or replace function public.cr_record_chess_multiplayer_result(
  p_match_id text,
  p_result text,
  p_moises_present boolean default false
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text;
  v_inserted integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_match_id is null or length(p_match_id) < 6 or length(p_match_id) > 128 then
    raise exception 'Invalid match identifier';
  end if;
  if p_result not in ('win','loss','draw') then raise exception 'Invalid result'; end if;
  if not exists (
    select 1 from public.cr_user_roles r
    where r.user_id=v_user and r.access_status='approved' and r.suspended=false
  ) then raise exception 'Account is not allowed to record chess results'; end if;

  insert into private.cr_chess_multiplayer_result_receipts(user_id,match_id,result)
  values(v_user,p_match_id,p_result)
  on conflict(user_id,match_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted=0 then return false; end if;

  select s.display_name into v_name from public.cr_chess_player_stats s where s.user_id=v_user;
  insert into public.cr_chess_player_stats(
    user_id,display_name,multiplayer_games,multiplayer_wins,multiplayer_losses,multiplayer_draws,multiplayer_moises_wins,updated_at
  ) values (
    v_user,coalesce(nullif(btrim(v_name),''),'Jugador-'||substr(md5(v_user::text),1,6)),
    1,case when p_result='win' then 1 else 0 end,
    case when p_result='loss' then 1 else 0 end,
    case when p_result='draw' then 1 else 0 end,
    case when p_result='win' and p_moises_present then 1 else 0 end,
    now()
  )
  on conflict(user_id) do update set
    multiplayer_games=public.cr_chess_player_stats.multiplayer_games+1,
    multiplayer_wins=public.cr_chess_player_stats.multiplayer_wins+excluded.multiplayer_wins,
    multiplayer_losses=public.cr_chess_player_stats.multiplayer_losses+excluded.multiplayer_losses,
    multiplayer_draws=public.cr_chess_player_stats.multiplayer_draws+excluded.multiplayer_draws,
    multiplayer_moises_wins=public.cr_chess_player_stats.multiplayer_moises_wins+excluded.multiplayer_moises_wins,
    updated_at=now();
  return true;
end;
$$;
revoke all on function public.cr_record_chess_multiplayer_result(text,text,boolean) from public,anon;
grant execute on function public.cr_record_chess_multiplayer_result(text,text,boolean) to authenticated;

create or replace view public.cr_chess_leaderboard with (security_invoker=true) as
select display_name as player_name,
  games+multiplayer_games as games,
  wins+multiplayer_wins as wins,
  losses+multiplayer_losses as losses,
  draws+multiplayer_draws as draws,
  avatar_url,
  case when games+multiplayer_games=0 then 1200 else round(1200::numeric+173.717*ln(
    greatest(0.001,least(0.999,((wins+multiplayer_wins)::numeric+(draws+multiplayer_draws)::numeric*0.5)/(games+multiplayer_games)::numeric)) /
    (1::numeric-greatest(0.001,least(0.999,((wins+multiplayer_wins)::numeric+(draws+multiplayer_draws)::numeric*0.5)/(games+multiplayer_games)::numeric)))
  ))::integer end as elo_rating,
  moises_wins+multiplayer_moises_wins as moises_wins
from public.cr_chess_player_stats
where display_name is not null and length(btrim(display_name)) between 2 and 20 and display_name not like 'Jugador-%';
revoke all on public.cr_chess_leaderboard from public,anon;
grant select on public.cr_chess_leaderboard to authenticated;
