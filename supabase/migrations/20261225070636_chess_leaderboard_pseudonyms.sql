-- El ranking es visible a todos los usuarios autenticados: usar alias estables evita publicar nombres reales.
update public.cr_chess_player_stats
set display_name = 'Jugador-' || substr(md5(user_id::text), 1, 6),
    updated_at = now();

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
    'Jugador-' || substr(md5(p.user_id::text), 1, 6),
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
  group by p.user_id
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    games = excluded.games,
    wins = excluded.wins,
    losses = excluded.losses,
    draws = excluded.draws,
    updated_at = now();

  delete from public.cr_chess_player_stats s
  where not exists (
    select 1 from public.cr_profiles p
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
