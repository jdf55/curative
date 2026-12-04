-- Telegram reminder channel.
create table public.telegram_links (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  chat_id   bigint not null unique,
  username  text check (char_length(username) <= 64),
  linked_at timestamptz not null default now()
);

create table public.telegram_link_codes (
  code       text primary key check (char_length(code) between 16 and 64),
  user_id    uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create index telegram_link_codes_user_idx on public.telegram_link_codes(user_id);

alter table public.telegram_links enable row level security;
alter table public.telegram_link_codes enable row level security;

-- users can see whether they are linked and unlink; linking itself happens server-side
create policy "own telegram read" on public.telegram_links for select to authenticated using (user_id = (select auth.uid()));
create policy "own telegram delete" on public.telegram_links for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.telegram_links from anon;
revoke insert, update on public.telegram_links from authenticated;
revoke all on public.telegram_link_codes from anon, authenticated;

-- cron sees users who have any reminder channel
create or replace function public.cron_targets(p_offset int, p_limit int)
returns table (
  med_id uuid, user_id uuid, name text, dose_amount text, with_food text, times text[], days_of_week smallint[],
  start_date date, end_date date, created_at timestamptz, timezone text, followup_minutes smallint, private_notifications boolean
) language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id, m.name, m.dose_amount, m.with_food, m.times, m.days_of_week, m.start_date, m.end_date, m.created_at,
         p.timezone, p.followup_minutes, p.private_notifications
  from public.medications m
  join public.profiles p on p.id = m.user_id
  where m.active and (
    exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
    or exists (select 1 from public.telegram_links t where t.user_id = m.user_id))
  order by m.id
  offset p_offset limit least(p_limit, 1000);
$$;

create or replace function public.cron_logs(p_from date, p_to date, p_offset int, p_limit int)
returns table (medication_id uuid, scheduled_date date, scheduled_time text, status text)
language sql stable security definer set search_path = '' as $$
  select l.medication_id, l.scheduled_date, l.scheduled_time, l.status
  from public.dose_logs l
  where l.scheduled_date between p_from and p_to
    and (exists (select 1 from public.push_subscriptions s where s.user_id = l.user_id)
      or exists (select 1 from public.telegram_links t where t.user_id = l.user_id))
  order by l.id
  offset p_offset limit least(p_limit, 1000);
$$;

create or replace function public.cron_telegram(p_offset int, p_limit int)
returns table (user_id uuid, chat_id bigint)
language sql stable security definer set search_path = '' as $$
  select t.user_id, t.chat_id from public.telegram_links t order by t.user_id offset p_offset limit least(p_limit, 1000);
$$;

revoke all on function public.cron_targets(int, int) from public, anon, authenticated;
revoke all on function public.cron_logs(date, date, int, int) from public, anon, authenticated;
revoke all on function public.cron_telegram(int, int) from public, anon, authenticated;
