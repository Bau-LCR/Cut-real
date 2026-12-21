-- Memoria persistente y resúmenes compactos por conversación.
-- Cada registro pertenece a una única cuenta; no se mezcla memoria entre usuarios.
create table if not exists public.cr_conversation_summaries (
  conversation_id uuid primary key references public.cr_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  summary text not null default '',
  summarized_through_seq bigint not null default 0 check (summarized_through_seq >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists cr_conversation_summaries_user_updated_idx
  on public.cr_conversation_summaries (user_id, updated_at desc);

alter table public.cr_conversation_summaries enable row level security;

drop policy if exists "Users read own conversation summaries" on public.cr_conversation_summaries;
create policy "Users read own conversation summaries"
  on public.cr_conversation_summaries for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own conversation summaries" on public.cr_conversation_summaries;
create policy "Users insert own conversation summaries"
  on public.cr_conversation_summaries for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own conversation summaries" on public.cr_conversation_summaries;
create policy "Users update own conversation summaries"
  on public.cr_conversation_summaries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own conversation summaries" on public.cr_conversation_summaries;
create policy "Users delete own conversation summaries"
  on public.cr_conversation_summaries for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.cr_conversation_summaries to authenticated;
