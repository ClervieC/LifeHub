-- Life Hub : notifications Web Push (2 créneaux par jour).
-- Le serveur ne stocke que des blobs chiffrés par l'appareil : aucun texte de rappel en clair.
-- Accès uniquement via la clé secrète depuis les fonctions Vercel : RLS activé, sans politique.

create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  token_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.push_digests (
  device_id uuid not null references public.push_devices (id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('morning', 'afternoon')),
  payload text not null check (length(payload) <= 3000),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (device_id, day, slot)
);

create index if not exists push_digests_due_idx on public.push_digests (day, slot) where sent_at is null;

alter table public.push_devices enable row level security;
alter table public.push_digests enable row level security;

revoke all on public.push_devices from anon, authenticated;
revoke all on public.push_digests from anon, authenticated;
