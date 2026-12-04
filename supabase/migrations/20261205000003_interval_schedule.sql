-- "Every N hours from the last dose actually taken" schedules (e.g. 4 tablets, 24h apart from the first one).
alter table public.medications
  add column if not exists schedule_type  text not null default 'fixed' check (schedule_type in ('fixed', 'interval')),
  add column if not exists interval_hours smallint check (interval_hours is null or interval_hours between 1 and 720),
  add column if not exists total_doses    smallint check (total_doses is null or total_doses between 1 and 365),
  add column if not exists first_dose_at  timestamptz;

alter table public.medications add constraint interval_needs_hours
  check (schedule_type = 'fixed' or interval_hours is not null);

-- cron: include interval info and the last dose actually taken
drop function if exists public.cron_targets(int, int);
create function public.cron_targets(p_offset int, p_limit int)
returns table (
  med_id uuid, user_id uuid, name text, strength text, dose_amount text, with_food text, times text[], time_anchors text[],
  days_of_week smallint[], start_date date, end_date date, created_at timestamptz, timezone text, followup_minutes smallint,
  private_notifications boolean, schedule_type text, interval_hours smallint, total_doses smallint, first_dose_at timestamptz,
  last_taken_at timestamptz, taken_count int
) language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id, m.name, m.strength, m.dose_amount, m.with_food, m.times, m.time_anchors, m.days_of_week,
         m.start_date, m.end_date, m.created_at, p.timezone, p.followup_minutes, p.private_notifications,
         m.schedule_type, m.interval_hours, m.total_doses, m.first_dose_at,
         (select max(l.logged_at) from public.dose_logs l where l.medication_id = m.id and l.status = 'taken'),
         (select count(*)::int from public.dose_logs l where l.medication_id = m.id and l.status = 'taken')
  from public.medications m
  join public.profiles p on p.id = m.user_id
  where m.active and (
    exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
    or exists (select 1 from public.telegram_links t where t.user_id = m.user_id))
  order by m.id
  offset p_offset limit least(p_limit, 1000);
$$;
revoke all on function public.cron_targets(int, int) from public, anon, authenticated;
