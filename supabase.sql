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


-- =====================================================================================================
-- PART 3 (1 Jan): uploads are for PAYING members only. Paystack payments.
-- Run the whole file again in the SQL Editor (safe to repeat).
-- =====================================================================================================

-- Every video upload uses one "upload credit". A credit is created by a verified payment (or by you, below).
-- Nobody has credits by default, so nobody can upload until they pay or you unlock them.
alter table public.member_plan add column if not exists upload_credits int not null default 0;

create or replace function public.enforce_video_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; cr int; cnt int;
begin
  select video_limit, upload_credits into lim, cr from public.member_plan where user_id = new.user_id for update;
  if not found or cr <= 0 then
    raise exception 'UPLOAD_LOCKED: uploading a video needs a payment.' using errcode = 'P0001';
  end if;
  select count(*) into cnt from public.videos where user_id = new.user_id;
  if cnt >= lim then
    raise exception 'VIDEO_LIMIT: one highlight video per member. Use Change video instead.' using errcode = 'P0001';
  end if;
  update public.member_plan set upload_credits = upload_credits - 1 where user_id = new.user_id;
  return new;
end $$;

-- Storage is locked the same way: no credit, no file. (At most 3 files in a member's folder, so a paid member cannot pile up junk.)
drop policy if exists "videos own insert" on storage.objects;
create policy "videos own insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.member_plan mp where mp.user_id = (select auth.uid()) and mp.upload_credits > 0)
    and (select count(*) from storage.objects o where o.bucket_id = 'videos' and (storage.foldername(o.name))[1] = (select auth.uid())::text) < 3
  );

-- Change video (costs one credit): swaps the old video for the new one in a single step.
create or replace function public.swap_video(p_old uuid, p_path text, p_size bigint, p_dur numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); nid uuid; oldp text;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  select path into oldp from public.videos where id = p_old and user_id = uid;
  if oldp is null then raise exception 'NO_VIDEO'; end if;
  if p_path not like uid::text || '/%' then raise exception 'BAD_PATH'; end if;
  perform 1 from public.member_plan where user_id = uid and upload_credits > 0;
  if not found then raise exception 'UPLOAD_LOCKED: changing a video needs a payment.' using errcode = 'P0001'; end if;
  delete from public.videos where id = p_old;
  insert into public.videos (user_id, path, size_bytes, duration_s) values (uid, p_path, p_size, p_dur) returning id into nid;
  return nid;
end $$;
revoke execute on function public.swap_video(uuid, text, bigint, numeric) from public, anon;
grant execute on function public.swap_video(uuid, text, bigint, numeric) to authenticated;

-- Payments (only the server writes here; members cannot touch this table).
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('upload','replace','advert')),
  amount_ngn int not null,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;

-- Called by the server after Paystack confirms a payment. Safe to call twice: it only applies once.
create or replace function public.fulfil_payment(p_ref text) returns text
language plpgsql security definer set search_path = '' as $$
declare pay record;
begin
  update public.payments set status = 'paid', paid_at = now() where reference = p_ref and status = 'pending' returning * into pay;
  if not found then return 'already'; end if;
  if pay.purpose in ('upload','replace') then
    insert into public.member_plan (user_id, upload_credits) values (pay.user_id, 1)
    on conflict (user_id) do update set upload_credits = public.member_plan.upload_credits + 1;
  elsif pay.purpose = 'advert' then
    if exists (select 1 from public.adverts where user_id = pay.user_id and status = 'active') then
      update public.adverts set ends_at = greatest(ends_at, now()) + interval '30 days', paid_ref = p_ref where user_id = pay.user_id and status = 'active';
    elsif exists (select 1 from public.adverts where user_id = pay.user_id and status = 'awaiting_payment') then
      update public.adverts set status = 'active', starts_at = now(), ends_at = now() + interval '30 days', paid_ref = p_ref where user_id = pay.user_id and status = 'awaiting_payment';
    else
      insert into public.adverts (user_id, status, starts_at, ends_at, paid_ref, amount_ngn) values (pay.user_id, 'active', now(), now() + interval '30 days', p_ref, pay.amount_ngn);
    end if;
  end if;
  return 'paid:' || pay.purpose;
end $$;
revoke execute on function public.fulfil_payment(text) from public, anon, authenticated;

-- Unlock a member by hand (for example after a bank transfer, or for your own Hólix account). SQL Editor only.
create or replace function public.grant_upload(p_username text, p_credits int default 1) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select id into uid from public.profiles where username = lower(p_username);
  if uid is null then return 'No member with that username'; end if;
  insert into public.member_plan (user_id, upload_credits) values (uid, p_credits)
  on conflict (user_id) do update set upload_credits = public.member_plan.upload_credits + p_credits;
  return 'Gave ' || p_credits || ' upload credit(s) to ' || p_username;
end $$;
revoke execute on function public.grant_upload(text, int) from public, anon, authenticated;

-- Unlock someone:                 select public.grant_upload('their_username');
-- Unlock with 3 credits:          select public.grant_upload('their_username', 3);
-- See payments:                   select created_at, reference, purpose, amount_ngn, status from public.payments order by created_at desc;
-- Members who already uploaded a video before this lock keep it; they need a payment to change it.


-- =====================================================================================================
-- PART 4 (2 Jan): ADMIN at /sheisholix. Only people listed in public.admins can use it. The check is done
-- inside the database on every call, so a hidden address is a convenience, not the security.
-- After running this file, make yourself admin (sign in on the site once first), in the SQL Editor:
--   insert into public.admins (user_id) select id from auth.users where email = 'your-google-email@gmail.com';
-- =====================================================================================================
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Admin may remove any member's photo or video file (moderation).
drop policy if exists "admin deletes media" on storage.objects;
create policy "admin deletes media" on storage.objects for delete to authenticated
  using (bucket_id in ('videos','avatars') and public.is_admin());

create or replace function public.admin_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'public_members', (select count(*) from public.profiles where is_public),
    'videos', (select count(*) from public.videos),
    'video_mb', (select round(coalesce(sum(size_bytes),0) / 1048576.0, 1) from public.videos),
    'adverts_active', (select count(*) from public.adverts where status = 'active' and ends_at > now()),
    'adverts_waiting', (select count(*) from public.adverts where status = 'awaiting_payment'),
    'tickets_open', (select count(*) from public.support_tickets where status = 'open'),
    'reports_open', (select count(*) from public.support_tickets where status = 'open' and kind = 'report'),
    'paid_ngn', (select coalesce(sum(amount_ngn),0) from public.payments where status = 'paid'),
    'premium_waiting', (select count(*) from public.premium_requests)
  ) else null end;
$$;

create or replace function public.admin_members(p_q text default '', p_limit int default 60)
returns table (id uuid, username text, name text, email text, role text, sport text, is_public boolean, created_at timestamptz, credits int, video_limit int, videos int, advert text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.name, u.email::text, p.role, p.sport, p.is_public, p.created_at,
         coalesce(mp.upload_credits, 0), coalesce(mp.video_limit, 1),
         (select count(*)::int from public.videos v where v.user_id = p.id),
         (select a.status from public.adverts a where a.user_id = p.id and a.status in ('awaiting_payment','active') limit 1)
  from public.profiles p join auth.users u on u.id = p.id left join public.member_plan mp on mp.user_id = p.id
  where public.is_admin()
    and (coalesce(p_q, '') = '' or p.username ilike '%' || p_q || '%' or p.name ilike '%' || p_q || '%' or u.email ilike '%' || p_q || '%')
  order by p.created_at desc limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.admin_adverts()
returns table (id uuid, user_id uuid, status text, created_at timestamptz, starts_at timestamptz, ends_at timestamptz, paid_ref text, username text, name text, email text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.user_id, a.status, a.created_at, a.starts_at, a.ends_at, a.paid_ref, p.username, p.name, u.email::text
  from public.adverts a join public.profiles p on p.id = a.user_id join auth.users u on u.id = a.user_id
  where public.is_admin() order by (a.status = 'awaiting_payment') desc, (a.status = 'active') desc, a.created_at desc limit 200;
$$;

create or replace function public.admin_videos(p_limit int default 60)
returns table (id uuid, user_id uuid, path text, like_count int, size_bytes bigint, created_at timestamptz, username text, name text)
language sql stable security definer set search_path = '' as $$
  select v.id, v.user_id, v.path, v.like_count, v.size_bytes, v.created_at, p.username, p.name
  from public.videos v join public.profiles p on p.id = v.user_id
  where public.is_admin() order by v.created_at desc limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.admin_payments(p_limit int default 60)
returns table (id uuid, reference text, purpose text, amount_ngn int, status text, created_at timestamptz, paid_at timestamptz, username text, email text)
language sql stable security definer set search_path = '' as $$
  select y.id, y.reference, y.purpose, y.amount_ngn, y.status, y.created_at, y.paid_at, p.username, u.email::text
  from public.payments y left join public.profiles p on p.id = y.user_id left join auth.users u on u.id = y.user_id
  where public.is_admin() order by y.created_at desc limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.admin_tickets(p_status text default null)
returns table (id uuid, kind text, subject text, message text, status text, video_id uuid, created_at timestamptz, username text, email text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.kind, t.subject, t.message, t.status, t.video_id, t.created_at, p.username, u.email::text
  from public.support_tickets t left join public.profiles p on p.id = t.user_id left join auth.users u on u.id = t.user_id
  where public.is_admin() and (p_status is null or t.status = p_status)
  order by (t.status = 'open') desc, t.created_at desc limit 200;
$$;

-- Actions (each one refuses anyone who is not an admin)
create or replace function public.admin_grant_upload(p_user uuid, p_credits int default 1) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  insert into public.member_plan (user_id, upload_credits) values (p_user, p_credits)
  on conflict (user_id) do update set upload_credits = greatest(public.member_plan.upload_credits + p_credits, 0);
  return 'ok';
end $$;

create or replace function public.admin_set_video_limit(p_user uuid, p_limit int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  insert into public.member_plan (user_id, video_limit, plan) values (p_user, greatest(p_limit, 1), case when p_limit > 1 then 'premium' else 'free' end)
  on conflict (user_id) do update set video_limit = greatest(p_limit, 1), plan = case when p_limit > 1 then 'premium' else 'free' end;
  return 'ok';
end $$;

create or replace function public.admin_activate_advert(p_user uuid, p_days int default 30, p_ref text default 'admin') returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if exists (select 1 from public.adverts where user_id = p_user and status = 'active') then
    update public.adverts set ends_at = greatest(ends_at, now()) + make_interval(days => p_days), paid_ref = p_ref where user_id = p_user and status = 'active';
  elsif exists (select 1 from public.adverts where user_id = p_user and status = 'awaiting_payment') then
    update public.adverts set status = 'active', starts_at = now(), ends_at = now() + make_interval(days => p_days), paid_ref = p_ref where user_id = p_user and status = 'awaiting_payment';
  else
    insert into public.adverts (user_id, status, starts_at, ends_at, paid_ref) values (p_user, 'active', now(), now() + make_interval(days => p_days), p_ref);
  end if;
  return 'ok';
end $$;

create or replace function public.admin_end_advert(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.adverts set status = case when status = 'awaiting_payment' then 'cancelled' else 'expired' end, ends_at = least(coalesce(ends_at, now()), now()) where id = p_id and status in ('awaiting_payment','active');
  return 'ok';
end $$;

create or replace function public.admin_set_public(p_user uuid, p_public boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.profiles set is_public = p_public where id = p_user;
  return 'ok';
end $$;

create or replace function public.admin_delete_video(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare pth text;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  delete from public.videos where id = p_id returning path into pth;
  return pth;
end $$;

create or replace function public.admin_set_ticket(p_id uuid, p_status text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_status not in ('open','answered','closed') then raise exception 'BAD_STATUS'; end if;
  update public.support_tickets set status = p_status where id = p_id;
  return 'ok';
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_stats()','admin_members(text,int)','admin_adverts()','admin_videos(int)','admin_payments(int)','admin_tickets(text)',
    'admin_grant_upload(uuid,int)','admin_set_video_limit(uuid,int)','admin_activate_advert(uuid,int,text)','admin_end_advert(uuid)',
    'admin_set_public(uuid,boolean)','admin_delete_video(uuid)','admin_set_ticket(uuid,text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
