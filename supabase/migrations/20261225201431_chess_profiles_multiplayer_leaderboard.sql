-- Chess player profiles, public opt-in avatars, and Moises-first ranking.
alter table public.cr_chess_player_stats add column if not exists moises_wins bigint not null default 0;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('cr-chess-avatars','cr-chess-avatars',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=2097152,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists cr_chess_avatar_public_read on storage.objects;
create policy cr_chess_avatar_public_read on storage.objects for select to public using (bucket_id='cr-chess-avatars');
drop policy if exists cr_chess_avatar_owner_insert on storage.objects;
create policy cr_chess_avatar_owner_insert on storage.objects for insert to authenticated
with check (bucket_id='cr-chess-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text and not cr_is_suspended());
drop policy if exists cr_chess_avatar_owner_update on storage.objects;
create policy cr_chess_avatar_owner_update on storage.objects for update to authenticated
using (bucket_id='cr-chess-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='cr-chess-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists cr_chess_avatar_owner_delete on storage.objects;
create policy cr_chess_avatar_owner_delete on storage.objects for delete to authenticated
using (bucket_id='cr-chess-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

grant select (display_name, avatar_url, games, wins, losses, draws, moises_wins) on public.cr_chess_player_stats to authenticated;
grant insert (user_id, display_name, avatar_url) on public.cr_chess_player_stats to authenticated;
grant update (display_name, avatar_url) on public.cr_chess_player_stats to authenticated;

create or replace function private.refresh_cr_chess_player_stats()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cr_chess_player_stats (user_id,display_name,games,wins,losses,draws,moises_wins,updated_at)
  select p.user_id, coalesce(nullif(btrim(s.display_name),''),'Jugador-'||substr(md5(p.user_id::text),1,6)),
    count(g.id)::bigint,
    count(g.id) filter (where g.result='white')::bigint,
    count(g.id) filter (where g.result in ('black','resigned'))::bigint,
    count(g.id) filter (where g.result='draw')::bigint,
    count(g.id) filter (where g.result='white')::bigint,
    now()
  from public.cr_profiles p
  join public.cr_user_roles r on r.user_id=p.user_id
  left join public.cr_chess_games g on g.user_id=p.user_id and g.status='completed'
    and coalesce(g.is_test,false)=false and coalesce(g.is_admin_win,false)=false
  left join public.cr_chess_player_stats s on s.user_id=p.user_id
  where r.access_status='approved' and r.suspended=false
  group by p.user_id,s.display_name
  on conflict (user_id) do update set display_name=excluded.display_name,games=excluded.games,
    wins=excluded.wins,losses=excluded.losses,draws=excluded.draws,moises_wins=excluded.moises_wins,updated_at=now();
  delete from public.cr_chess_player_stats s where not exists (
    select 1 from public.cr_profiles p join public.cr_user_roles r on r.user_id=p.user_id
    where p.user_id=s.user_id and r.access_status='approved' and r.suspended=false
  );
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.refresh_cr_chess_player_stats() from public,anon,authenticated;

update public.cr_chess_player_stats s set moises_wins=(
  select count(*)::bigint from public.cr_chess_games g where g.user_id=s.user_id and g.status='completed'
    and g.result='white' and coalesce(g.is_test,false)=false and coalesce(g.is_admin_win,false)=false
);

create or replace view public.cr_chess_leaderboard with (security_invoker=true) as
select display_name as player_name,games,wins,losses,draws,avatar_url,
  case when games=0 then 1200 else round(1200::numeric+173.717*ln(
    greatest(0.001,least(0.999,(wins::numeric+draws::numeric*0.5)/games::numeric)) /
    (1::numeric-greatest(0.001,least(0.999,(wins::numeric+draws::numeric*0.5)/games::numeric)))
  ))::integer end as elo_rating,
  moises_wins
from public.cr_chess_player_stats
where display_name is not null and length(btrim(display_name)) between 2 and 20 and display_name not like 'Jugador-%';
revoke all on public.cr_chess_leaderboard from public,anon;
grant select on public.cr_chess_leaderboard to authenticated;
