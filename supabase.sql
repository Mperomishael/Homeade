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


-- =====================================================================================================
-- PART 2 (31 Dec): profile photos, highlight videos, adverts, likes, customer care.
-- Run this whole file again in the SQL Editor (it is safe to repeat). Part 1 above must be in it too.
-- =====================================================================================================

-- 1) Profile photo may now also be a picture the member uploaded to this project's own "avatars" storage.
alter table public.profiles drop constraint if exists profiles_avatar_google;
alter table public.profiles drop constraint if exists profiles_avatar_ok;
alter table public.profiles add constraint profiles_avatar_ok check (
  avatar_url is null
  or avatar_url ~ '^https://lh[0-9]+\.googleusercontent\.com/'
  or avatar_url ~ '^https://dwcyjlcpjsskjmskhvya\.supabase\.co/storage/v1/object/public/avatars/'
);

-- 2) Storage buckets. avatars: small pictures. videos: one highlight clip, hard limit 20 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp']),
  ('videos',  'videos',  true, 20971520, array['video/webm','video/mp4'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Each member can only add, replace or delete files inside a folder named with their own user id.
do $$
declare b text;
begin
  foreach b in array array['avatars','videos'] loop
    execute format('drop policy if exists "%1$s own insert" on storage.objects', b);
    execute format('create policy "%1$s own insert" on storage.objects for insert to authenticated with check (bucket_id = %2$L and (storage.foldername(name))[1] = (select auth.uid())::text)', b, b);
    execute format('drop policy if exists "%1$s own select" on storage.objects', b);
    execute format('create policy "%1$s own select" on storage.objects for select to authenticated using (bucket_id = %2$L and (storage.foldername(name))[1] = (select auth.uid())::text)', b, b);
    execute format('drop policy if exists "%1$s own update" on storage.objects', b);
    execute format('create policy "%1$s own update" on storage.objects for update to authenticated using (bucket_id = %2$L and (storage.foldername(name))[1] = (select auth.uid())::text)', b, b);
    execute format('drop policy if exists "%1$s own delete" on storage.objects', b);
    execute format('create policy "%1$s own delete" on storage.objects for delete to authenticated using (bucket_id = %2$L and (storage.foldername(name))[1] = (select auth.uid())::text)', b, b);
  end loop;
end $$;

-- 3) Plan: every member is "free" (1 highlight video). Only you can change this (from the SQL Editor).
create table if not exists public.member_plan (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free',
  video_limit int not null default 1,
  created_at timestamptz not null default now()
);
alter table public.member_plan enable row level security;
drop policy if exists "member reads own plan" on public.member_plan;
create policy "member reads own plan" on public.member_plan for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.member_plan from anon, authenticated;
grant select on public.member_plan to authenticated;

-- 4) Highlight videos.
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  path text not null,
  title text,
  size_bytes bigint,
  duration_s numeric,
  like_count int not null default 0,
  created_at timestamptz not null default now(),
  constraint videos_path_own check (path like user_id::text || '/%'),
  constraint videos_title_len check (char_length(coalesce(title, '')) <= 80),
  constraint videos_size_ok check (size_bytes is null or size_bytes <= 20971520)
);
create index if not exists videos_user_idx on public.videos(user_id);
create index if not exists videos_trending_idx on public.videos(like_count desc, created_at desc);

create or replace function public.enforce_video_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; cnt int;
begin
  select coalesce((select video_limit from public.member_plan where user_id = new.user_id), 1) into lim;
  select count(*) into cnt from public.videos where user_id = new.user_id;
  if cnt >= lim then
    raise exception 'VIDEO_LIMIT: free members can upload 1 highlight video. Go Premium for more.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists videos_limit on public.videos;
create trigger videos_limit before insert on public.videos for each row execute function public.enforce_video_limit();

alter table public.videos enable row level security;
drop policy if exists "videos are readable" on public.videos;
create policy "videos are readable" on public.videos for select to anon, authenticated
  using (exists (select 1 from public.profiles p where p.id = videos.user_id));
drop policy if exists "member adds own video" on public.videos;
create policy "member adds own video" on public.videos for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "member edits own video" on public.videos;
create policy "member edits own video" on public.videos for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "member deletes own video" on public.videos;
create policy "member deletes own video" on public.videos for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.videos from anon, authenticated;
grant select on public.videos to anon, authenticated;
grant insert (user_id, path, title, size_bytes, duration_s) on public.videos to authenticated;
grant update (title) on public.videos to authenticated;
grant delete on public.videos to authenticated;

-- 5) Likes (one per member per video). The counter is kept by the database, nobody can type a number in.
create table if not exists public.video_likes (
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);
create or replace function public.bump_like() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.videos set like_count = like_count + 1 where id = new.video_id;
    return new;
  else
    update public.videos set like_count = greatest(like_count - 1, 0) where id = old.video_id;
    return old;
  end if;
end $$;
drop trigger if exists video_likes_count on public.video_likes;
create trigger video_likes_count after insert or delete on public.video_likes
  for each row execute function public.bump_like();
alter table public.video_likes enable row level security;
drop policy if exists "member reads own likes" on public.video_likes;
create policy "member reads own likes" on public.video_likes for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "member likes" on public.video_likes;
create policy "member likes" on public.video_likes for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "member unlikes" on public.video_likes;
create policy "member unlikes" on public.video_likes for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.video_likes from anon, authenticated;
grant select, delete on public.video_likes to authenticated;
grant insert (video_id, user_id) on public.video_likes to authenticated;

-- 6) Adverts (N2,000 one-time). A member can only ASK. You switch it on after you receive the money
--    (until the payment gateway is added): see "How to switch an advert on" at the end of this file.
create table if not exists public.adverts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment','active','expired','cancelled')),
  amount_ngn int not null default 2000,
  created_at timestamptz not null default now(),
  starts_at timestamptz,
  ends_at timestamptz,
  paid_ref text
);
create unique index if not exists adverts_one_open_per_member on public.adverts(user_id)
  where status in ('awaiting_payment','active');
alter table public.adverts enable row level security;
drop policy if exists "active adverts are public, owner sees own" on public.adverts;
create policy "active adverts are public, owner sees own" on public.adverts for select to anon, authenticated
  using ((status = 'active' and ends_at > now()) or (select auth.uid()) = user_id);
drop policy if exists "member requests advert" on public.adverts;
create policy "member requests advert" on public.adverts for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'awaiting_payment');
drop policy if exists "member cancels unpaid advert" on public.adverts;
create policy "member cancels unpaid advert" on public.adverts for delete to authenticated
  using ((select auth.uid()) = user_id and status = 'awaiting_payment');
revoke all on public.adverts from anon, authenticated;
grant select on public.adverts to anon, authenticated;
grant insert (user_id) on public.adverts to authenticated;
grant delete on public.adverts to authenticated;

-- 7) Customer care: help messages, video reports, feedback. Members can write and read their own only.
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'help' check (kind in ('help','report','feedback','payment')),
  subject text check (char_length(coalesce(subject, '')) <= 120),
  message text not null check (char_length(message) between 3 and 2000),
  video_id uuid references public.videos(id) on delete set null,
  status text not null default 'open' check (status in ('open','answered','closed')),
  created_at timestamptz not null default now()
);
alter table public.support_tickets enable row level security;
drop policy if exists "member reads own tickets" on public.support_tickets;
create policy "member reads own tickets" on public.support_tickets for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "member opens ticket" on public.support_tickets;
create policy "member opens ticket" on public.support_tickets for insert to authenticated
  with check ((select auth.uid()) = user_id);
revoke all on public.support_tickets from anon, authenticated;
grant select on public.support_tickets to authenticated;
grant insert (user_id, kind, subject, message, video_id) on public.support_tickets to authenticated;

-- 8) "Tell me when Premium opens".
create table if not exists public.premium_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.premium_requests enable row level security;
drop policy if exists "member reads own premium request" on public.premium_requests;
create policy "member reads own premium request" on public.premium_requests for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "member asks premium" on public.premium_requests;
create policy "member asks premium" on public.premium_requests for insert to authenticated
  with check ((select auth.uid()) = user_id);
revoke all on public.premium_requests from anon, authenticated;
grant select on public.premium_requests to authenticated;
grant insert (user_id) on public.premium_requests to authenticated;

-- 9) Admin helpers. These only work from the SQL Editor (you), never from the website.
create or replace function public.activate_advert(p_username text, p_days int default 30, p_ref text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select id into uid from public.profiles where username = lower(p_username);
  if uid is null then return 'No member with that username'; end if;
  update public.adverts set status = 'active', starts_at = now(), ends_at = now() + make_interval(days => p_days), paid_ref = p_ref
    where user_id = uid and status = 'awaiting_payment';
  if not found then return 'That member has no advert request waiting'; end if;
  return 'Advert is live for ' || p_days || ' days';
end $$;
revoke execute on function public.activate_advert(text, int, text) from public, anon, authenticated;

create or replace function public.expire_adverts() returns int
language sql security definer set search_path = '' as $$
  with u as (update public.adverts set status = 'expired' where status = 'active' and ends_at <= now() returning 1)
  select count(*)::int from u;
$$;
revoke execute on function public.expire_adverts() from public, anon, authenticated;

-- How to switch an advert on (after the member pays you), in the SQL Editor:
--   select public.activate_advert('their_username', 30, 'transfer ref or note');
-- To see who is waiting:
--   select a.created_at, p.username, p.name from public.adverts a join public.profiles p on p.id = a.user_id where a.status = 'awaiting_payment';
-- To give someone Premium (more videos):
--   insert into public.member_plan (user_id, plan, video_limit) select id, 'premium', 10 from public.profiles where username = 'their_username'
--   on conflict (user_id) do update set plan = 'premium', video_limit = 10;
-- To read help messages:
--   select created_at, kind, subject, message from public.support_tickets order by created_at desc;
