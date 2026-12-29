-- Run once in Supabase: SQL Editor -> New query -> paste -> Run
create table if not exists public.waitlist (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  email text not null,
  name text,
  avatar_url text,
  phone text,
  role text,
  sport text,
  welcome_sent_at timestamptz
);
-- safe if you already ran an older version of this file
alter table public.waitlist add column if not exists user_id uuid;
alter table public.waitlist add column if not exists avatar_url text;
alter table public.waitlist add column if not exists welcome_sent_at timestamptz;
alter table public.waitlist alter column name drop not null;
alter table public.waitlist alter column role drop not null;
create unique index if not exists waitlist_email_uq on public.waitlist (lower(email));
-- Lock the table: only the server (service role key) can read or write it. Visitors cannot.
alter table public.waitlist enable row level security;
-- Export your list: Table Editor -> waitlist -> Export to CSV.
