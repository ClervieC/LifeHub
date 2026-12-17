-- Life Hub : les appareils de notification appartiennent à un compte (Supabase Auth).
-- Remplace le code d'inscription (LIFEHUB_ENROLL_CODE). Supprimer le compte supprime
-- ses appareils et leurs créneaux (cascade).

alter table public.push_devices
  add column if not exists user_id uuid references auth.users (id) on delete cascade;

create index if not exists push_devices_user_idx on public.push_devices (user_id);
