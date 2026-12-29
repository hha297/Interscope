-- Interscope declarative schema (local-first; review before pushing to hosted project)

-- 1. Developer API Keys (stores ONLY HMAC-SHA256 hash + short prefix, never raw key)
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  key_prefix text not null,
  key_hash text not null unique,
  tier text not null default 'sandbox' check (tier in ('sandbox', 'pro', 'business')),
  rate_limit_per_min integer not null default 60 check (rate_limit_per_min > 0),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists api_keys_user_id_idx on public.api_keys(user_id);

alter table public.api_keys enable row level security;

create policy "Users can view their own API keys"
  on public.api_keys for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can create their own API keys"
  on public.api_keys for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own API keys"
  on public.api_keys for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own API keys"
  on public.api_keys for delete
  to authenticated
  using (auth.uid() = user_id);

-- 2. User Favorite Stops (synced via Supabase Realtime across web & mobile)
create table if not exists public.favorite_stops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  region text not null,
  stop_id text not null,
  stop_name text not null,
  stop_code text,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  created_at timestamptz not null default now(),
  unique (user_id, region, stop_id)
);

create index if not exists favorite_stops_user_id_idx on public.favorite_stops(user_id);

alter table public.favorite_stops enable row level security;

create policy "Users can view their own favorite stops"
  on public.favorite_stops for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert their own favorite stops"
  on public.favorite_stops for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can delete their own favorite stops"
  on public.favorite_stops for delete
  to authenticated
  using (auth.uid() = user_id);

-- Enable Realtime changes for favorite stops
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'favorite_stops'
  ) then
    alter publication supabase_realtime add table public.favorite_stops;
  end if;
end $$;

-- 3. Storage bucket for community livery JSON/images (public read, owner write)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'liveries',
  'liveries',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/json']
)
on conflict (id) do nothing;

create policy "Public read access for liveries bucket"
  on storage.objects for select
  using (bucket_id = 'liveries');

create policy "Authenticated users can upload into their own folder in liveries"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'liveries'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Authenticated users can delete their own files in liveries"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'liveries'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
