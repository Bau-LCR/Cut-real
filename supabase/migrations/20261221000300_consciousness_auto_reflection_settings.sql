-- Configuración del ciclo de reflexión autónoma y acotada.
alter table public.cr_user_settings
  add column if not exists consciousness_auto_reflection boolean not null default false,
  add column if not exists consciousness_last_reflected_at timestamptz;
grant update (consciousness_auto_reflection, consciousness_last_reflected_at)
  on public.cr_user_settings to authenticated;
