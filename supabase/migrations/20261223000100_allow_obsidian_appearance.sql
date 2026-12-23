-- Allow the Obsidian-inspired account theme already exposed by the settings UI.
alter table public.cr_user_settings drop constraint if exists cr_user_settings_appearance_check;
alter table public.cr_user_settings add constraint cr_user_settings_appearance_check
check (appearance in ('original','white','liquid-glass','cybercore','chess','vento-grid','obsidian'));
