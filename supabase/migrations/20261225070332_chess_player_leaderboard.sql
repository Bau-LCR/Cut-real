-- Leaderboard agregado de ajedrez: solo nombres públicos y resultados, nunca correos, IDs ni partidas.
create or replace view public.cr_chess_leaderboard
with (security_invoker = false)
as
select
  coalesce(nullif(btrim(p.display_name), ''), 'Jugador') as player_name,
  count(g.id)::bigint as games,
  count(g.id) filter (where g.result = 'white')::bigint as wins,
  count(g.id) filter (where g.result in ('black', 'resigned'))::bigint as losses,
  count(g.id) filter (where g.result = 'draw')::bigint as draws
from public.cr_profiles p
join public.cr_user_roles r on r.user_id = p.user_id
left join public.cr_chess_games g
  on g.user_id = p.user_id
 and g.status = 'completed'
 and coalesce(g.is_test, false) = false
 and coalesce(g.is_admin_win, false) = false
where r.access_status = 'approved'
  and r.suspended = false
group by p.user_id, p.display_name;

revoke all on public.cr_chess_leaderboard from public, anon;
grant select on public.cr_chess_leaderboard to authenticated;
