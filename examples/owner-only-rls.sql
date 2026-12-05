create table public.vault_meta (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  kdf jsonb not null,
  check_box jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.vault_records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  box jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);

alter table public.vault_meta enable row level security;
alter table public.vault_records enable row level security;
create policy owner_all on public.vault_meta for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on public.vault_records for all using (user_id = auth.uid()) with check (user_id = auth.uid());
