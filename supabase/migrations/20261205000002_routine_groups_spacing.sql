-- Daily routine anchors, grouped reminders support, and "keep apart" rules between medicines.

-- 1) the user's daily routine (used for "before breakfast", "before sleep", …)
alter table public.profiles
  add column if not exists wake_time      text not null default '07:00' check (wake_time      ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists breakfast_time text not null default '08:00' check (breakfast_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists lunch_time     text not null default '13:30' check (lunch_time     ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists dinner_time    text not null default '20:00' check (dinner_time    ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists bed_time       text not null default '23:00' check (bed_time       ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
grant update (wake_time, breakfast_time, lunch_time, dinner_time, bed_time) on public.profiles to authenticated;

-- 2) each reminder time may be tied to a routine moment (same order as times[]; '' = fixed clock time)
alter table public.medications add column if not exists time_anchors text[] not null default '{}'
  check (cardinality(time_anchors) <= 8 and time_anchors <@ array['', 'wake', 'before_breakfast', 'after_breakfast', 'before_lunch', 'after_lunch', 'before_dinner', 'after_dinner', 'bedtime']::text[]);

-- 3) keep-apart rules between two of the user's medicines
create table public.med_separations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  med_a       uuid not null references public.medications(id) on delete cascade,
  med_b       uuid not null references public.medications(id) on delete cascade,
  min_minutes int  not null check (min_minutes between 15 and 720),
  note        text check (char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  check (med_a <> med_b),
  unique (med_a, med_b)
);
create index med_separations_user_idx on public.med_separations(user_id);

create or replace function public.med_separation_owner_check() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.medications m where m.id in (new.med_a, new.med_b) and m.user_id = new.user_id) <> 2 then
    raise exception 'medications do not belong to user';
  end if;
  if exists (select 1 from public.med_separations s where s.med_a = new.med_b and s.med_b = new.med_a and s.id <> new.id) then
    raise exception 'rule already exists';
  end if;
  if (select count(*) from public.med_separations where user_id = new.user_id) >= 100 then
    raise exception 'too many rules';
  end if;
  return new;
end $$;
create trigger med_separation_owner before insert or update on public.med_separations
  for each row execute function public.med_separation_owner_check();
revoke all on function public.med_separation_owner_check() from public, anon, authenticated;

alter table public.med_separations enable row level security;
create policy "own separations" on public.med_separations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.med_separations from anon;

-- cron needs the anchors to label grouped reminders ("قبل النوم")
drop function if exists public.cron_targets(int, int);
create function public.cron_targets(p_offset int, p_limit int)
returns table (
  med_id uuid, user_id uuid, name text, strength text, dose_amount text, with_food text, times text[], time_anchors text[],
  days_of_week smallint[], start_date date, end_date date, created_at timestamptz, timezone text, followup_minutes smallint,
  private_notifications boolean
) language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id, m.name, m.strength, m.dose_amount, m.with_food, m.times, m.time_anchors, m.days_of_week,
         m.start_date, m.end_date, m.created_at, p.timezone, p.followup_minutes, p.private_notifications
  from public.medications m
  join public.profiles p on p.id = m.user_id
  where m.active and (
    exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
    or exists (select 1 from public.telegram_links t where t.user_id = m.user_id))
  order by m.id
  offset p_offset limit least(p_limit, 1000);
$$;
revoke all on function public.cron_targets(int, int) from public, anon, authenticated;
