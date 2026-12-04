-- Dawai v2 schema. Every user-owned row is protected by RLS: a user can only see and change their own rows.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- ── profiles ─────────────────────────────────────────────
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text check (char_length(display_name) <= 60),
  text_scale    smallint not null default 1 check (text_scale between 0 and 3),
  high_contrast boolean not null default false,
  theme         text not null default 'system' check (theme in ('system','light','dark')),
  timezone      text not null default 'Asia/Riyadh' check (char_length(timezone) <= 64),
  followup_minutes smallint not null default 30 check (followup_minutes in (0,15,30,60)),
  onboarded     boolean not null default false,
  ai_consent_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- auto-create a profile for every new auth user
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 60));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- ── medications ──────────────────────────────────────────
create table public.medications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  generic_name  text check (char_length(generic_name) <= 120),
  strength      text check (char_length(strength) <= 40),
  form          text not null default 'tablet'
                check (form in ('tablet','capsule','syrup','injection','drops','inhaler','cream','patch','other')),
  dose_amount   text check (char_length(dose_amount) <= 60),
  with_food     text not null default 'any' check (with_food in ('any','before','after','with','empty')),
  times         text[] not null default '{}'
                check (cardinality(times) <= 8 and array_to_string(times, ',') ~ '^([01][0-9]|2[0-3]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9])*$|^$'),
  days_of_week  smallint[] check (days_of_week is null or (cardinality(days_of_week) between 1 and 7)),
  start_date    date not null default current_date,
  end_date      date check (end_date is null or end_date >= start_date),
  photo_path    text check (photo_path is null or char_length(photo_path) <= 200),
  color         text not null default 'green' check (color in ('green','blue','orange','purple','pink','teal','yellow','gray')),
  notes         text check (char_length(notes) <= 300),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index medications_user_idx on public.medications(user_id) where active;

-- ── dose_logs ────────────────────────────────────────────
create table public.dose_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  medication_id  uuid not null references public.medications(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time text not null check (scheduled_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status         text not null check (status in ('taken','skipped')),
  logged_at      timestamptz not null default now(),
  unique (medication_id, scheduled_date, scheduled_time)
);
create index dose_logs_user_date_idx on public.dose_logs(user_id, scheduled_date);

-- dose_logs.user_id must match the medication's owner
create or replace function public.dose_log_owner_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.medications m where m.id = new.medication_id and m.user_id = new.user_id) then
    raise exception 'medication does not belong to user';
  end if;
  return new;
end $$;
create trigger dose_logs_owner before insert or update on public.dose_logs
  for each row execute function public.dose_log_owner_check();

-- ── push subscriptions ──────────────────────────────────
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);

-- ── server-only tables (no client policies) ─────────────
create table public.reminder_sends (
  medication_id  uuid not null references public.medications(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time text not null,
  kind           text not null check (kind in ('due','followup')),
  sent_at        timestamptz not null default now(),
  primary key (medication_id, scheduled_date, scheduled_time, kind)
);

create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  count   int  not null default 0,
  primary key (user_id, day)
);

-- atomic rate-limit counter used by the API (service role only)
create or replace function public.ai_usage_hit(p_user uuid, p_limit int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  insert into public.ai_usage (user_id, day, count) values (p_user, (now() at time zone 'Asia/Riyadh')::date, 1)
  on conflict (user_id, day) do update set count = public.ai_usage.count + 1
  returning count into c;
  return c <= p_limit;
end $$;
revoke all on function public.ai_usage_hit(uuid, int) from public, anon, authenticated;

-- ── updated_at triggers ─────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger medications_touch before update on public.medications for each row execute function public.touch_updated_at();

-- ── RLS ─────────────────────────────────────────────────
alter table public.profiles           enable row level security;
alter table public.medications        enable row level security;
alter table public.dose_logs          enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminder_sends     enable row level security;
alter table public.ai_usage           enable row level security;

create policy "own profile read"   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own meds" on public.medications for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own logs" on public.dose_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own subs" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- profiles: users may not change their own id or created_at; column privileges keep it tight
revoke update on public.profiles from authenticated;
grant update (display_name, text_scale, high_contrast, theme, timezone, followup_minutes, onboarded, ai_consent_at)
  on public.profiles to authenticated;

-- anon role gets nothing
revoke all on public.profiles, public.medications, public.dose_logs, public.push_subscriptions,
              public.reminder_sends, public.ai_usage from anon;
revoke all on public.reminder_sends, public.ai_usage from authenticated;

-- ── storage: private photo bucket, path = <user_id>/<file> ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('med-photos', 'med-photos', false, 3145728, array['image/jpeg','image/webp','image/png']);

create policy "own photos read" on storage.objects for select to authenticated
  using (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photos update" on storage.objects for update to authenticated
  using (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
