-- Eventos app schema. Paste into the Supabase SQL editor. Safe to re-run.

-- ============================================================
-- profiles: one row per auth user, holds reminder preferences
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  reminder_minutes int not null default 30,
  notifications_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using (id = (select auth.uid()));

-- ============================================================
-- Trigger: create a profile automatically on signup
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- events: user-owned events (CRUD from the app)
-- ============================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  location_name text,
  latitude double precision,
  longitude double precision,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Main access path: list a user's events ordered by start date.
create index if not exists events_user_id_starts_at_idx
  on public.events (user_id, starts_at);

-- An event cannot end before it starts. Idempotent (ADD CONSTRAINT has no IF NOT EXISTS).
-- NOT VALID: enforced for every new or updated row without failing on rows that already exist.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'events_ends_after_starts' and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_ends_after_starts
      check (ends_at is null or ends_at >= starts_at) not valid;
  end if;
end $$;

-- Keep updated_at fresh on every update.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- Row Level Security: each user can only touch their own events.
alter table public.events enable row level security;

drop policy if exists "events_select_own" on public.events;
create policy "events_select_own" on public.events
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "events_insert_own" on public.events;
create policy "events_insert_own" on public.events
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "events_update_own" on public.events;
create policy "events_update_own" on public.events
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "events_delete_own" on public.events;
create policy "events_delete_own" on public.events
  for delete to authenticated using (user_id = (select auth.uid()));

-- ============================================================
-- Storage: private bucket for event images, one folder per user
-- Object path convention: <user_id>/<file name>
-- ============================================================
insert into storage.buckets (id, name, public)
values ('event-images', 'event-images', false)
on conflict (id) do nothing;

drop policy if exists "event_images_select_own" on storage.objects;
create policy "event_images_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "event_images_insert_own" on storage.objects;
create policy "event_images_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "event_images_update_own" on storage.objects;
create policy "event_images_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "event_images_delete_own" on storage.objects;
create policy "event_images_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
