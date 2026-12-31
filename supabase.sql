-- Hólix members: public profiles + private details.
-- Run once: Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- (The old "waitlist" table from the first version is no longer used. You can leave it or drop it.)

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  name text,
  avatar_url text,
  role text,
  sport text,
  location text,
  bio text,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_fmt check (username ~ '^[a-z0-9_]{3,30}$'),
  constraint profiles_lengths check (
    char_length(coalesce(name, '')) <= 120 and char_length(coalesce(role, '')) <= 40 and
    char_length(coalesce(sport, '')) <= 60 and char_length(coalesce(location, '')) <= 80 and
    char_length(coalesce(bio, '')) <= 300
  ),
  constraint profiles_avatar_google check (avatar_url is null or avatar_url ~ '^https://lh[0-9]+\.googleusercontent\.com/')
);

create table if not exists public.member_private (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text check (phone is null or char_length(phone) <= 30),
  welcome_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Row level security: profiles are readable by anyone unless the member hides theirs; only the owner can write.
alter table public.profiles enable row level security;
drop policy if exists "profiles are readable" on public.profiles;
create policy "profiles are readable" on public.profiles for select to anon, authenticated
  using (is_public or (select auth.uid()) = id);
drop policy if exists "member creates own profile" on public.profiles;
create policy "member creates own profile" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
drop policy if exists "member updates own profile" on public.profiles;
create policy "member updates own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "member deletes own profile" on public.profiles;
create policy "member deletes own profile" on public.profiles for delete to authenticated
  using ((select auth.uid()) = id);

-- Private details (WhatsApp number, welcome-email flag): only the owner can touch their own row.
alter table public.member_private enable row level security;
drop policy if exists "member reads own private" on public.member_private;
create policy "member reads own private" on public.member_private for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "member creates own private" on public.member_private;
create policy "member creates own private" on public.member_private for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "member updates own private" on public.member_private;
create policy "member updates own private" on public.member_private for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "member deletes own private" on public.member_private;
create policy "member deletes own private" on public.member_private for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Visitors who are not signed in can only read profiles. Members can never change the welcome-email flag themselves
-- (only the server can), so nobody can trigger repeat emails.
revoke insert, update, delete on public.profiles from anon;
revoke all on public.member_private from anon, authenticated;
grant select (user_id, phone, welcome_sent_at) on public.member_private to authenticated;
grant insert (user_id, phone) on public.member_private to authenticated;
grant update (user_id, phone) on public.member_private to authenticated;
grant delete on public.member_private to authenticated;
