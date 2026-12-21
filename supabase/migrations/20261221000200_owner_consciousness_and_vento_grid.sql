-- Conciencia privada del propietario y nuevo tema Vento Grid.
create table if not exists public.cr_consciousness_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('memory','idea','concept','reflection','forgetting')),
  title text not null check (char_length(title) between 1 and 180),
  content text not null check (char_length(content) between 1 and 12000),
  origin text not null default 'user' check (origin in ('user','assistant_candidate','conversation_request','system')),
  importance smallint not null default 3 check (importance between 1 and 5),
  confidence numeric(4,3) not null default 0.8 check (confidence >= 0 and confidence <= 1),
  status text not null default 'active' check (status in ('active','archived','forgotten','pending')),
  tags text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cr_consciousness_owner_status_created_idx on public.cr_consciousness_entries (owner_id, status, created_at desc);
create index if not exists cr_consciousness_owner_kind_idx on public.cr_consciousness_entries (owner_id, kind);
alter table public.cr_consciousness_entries enable row level security;
drop policy if exists cr_consciousness_owner_select on public.cr_consciousness_entries;
create policy cr_consciousness_owner_select on public.cr_consciousness_entries for select to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.cr_user_roles r where r.user_id = (select auth.uid()) and r.role = 'owner' and r.suspended = false and r.access_status = 'approved'));
drop policy if exists cr_consciousness_owner_insert on public.cr_consciousness_entries;
create policy cr_consciousness_owner_insert on public.cr_consciousness_entries for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.cr_user_roles r where r.user_id = (select auth.uid()) and r.role = 'owner' and r.suspended = false and r.access_status = 'approved'));
drop policy if exists cr_consciousness_owner_update on public.cr_consciousness_entries;
create policy cr_consciousness_owner_update on public.cr_consciousness_entries for update to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.cr_user_roles r where r.user_id = (select auth.uid()) and r.role = 'owner' and r.suspended = false and r.access_status = 'approved'))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.cr_user_roles r where r.user_id = (select auth.uid()) and r.role = 'owner' and r.suspended = false and r.access_status = 'approved'));
drop policy if exists cr_consciousness_owner_delete on public.cr_consciousness_entries;
create policy cr_consciousness_owner_delete on public.cr_consciousness_entries for delete to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.cr_user_roles r where r.user_id = (select auth.uid()) and r.role = 'owner' and r.suspended = false and r.access_status = 'approved'));
grant select, insert, update, delete on public.cr_consciousness_entries to authenticated;
alter table public.cr_user_settings drop constraint if exists cr_user_settings_appearance_check;
alter table public.cr_user_settings add constraint cr_user_settings_appearance_check check (appearance in ('original','white','liquid-glass','cybercore','chess','vento-grid'));
