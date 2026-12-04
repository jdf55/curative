-- Security hardening after review (H1, M3, M4) + private notifications option.

-- H1: only real browser push services, max 5 devices per user
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_check;
alter table public.push_subscriptions add constraint push_endpoint_host check (
  char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|web\.push\.apple\.com)/'
);

create or replace function public.push_sub_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.push_subscriptions where user_id = new.user_id) >= 5 then
    raise exception 'too many subscriptions';
  end if;
  return new;
end $$;
create trigger push_sub_cap before insert on public.push_subscriptions for each row execute function public.push_sub_cap();

-- cap medications per user
create or replace function public.med_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.medications where user_id = new.user_id) >= 60 then
    raise exception 'too many medications';
  end if;
  return new;
end $$;
create trigger med_cap before insert on public.medications for each row execute function public.med_cap();

-- M4: photos must sit directly in <uid>/ (no nested folders that escape deletion)
drop policy if exists "own photos insert" on storage.objects;
drop policy if exists "own photos update" on storage.objects;
create policy "own photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text and array_length(storage.foldername(name), 1) = 1);
create policy "own photos update" on storage.objects for update to authenticated
  using (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'med-photos' and (storage.foldername(name))[1] = (select auth.uid())::text and array_length(storage.foldername(name), 1) = 1);

-- privacy option: hide medicine names on the lock screen
alter table public.profiles add column if not exists private_notifications boolean not null default false;
grant update (private_notifications) on public.profiles to authenticated;

-- M3: cron data access through server-only functions (paginated by the caller with offset/limit)
create or replace function public.cron_targets(p_offset int, p_limit int)
returns table (
  med_id uuid, user_id uuid, name text, dose_amount text, with_food text, times text[], days_of_week smallint[],
  start_date date, end_date date, created_at timestamptz, timezone text, followup_minutes smallint, private_notifications boolean
) language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id, m.name, m.dose_amount, m.with_food, m.times, m.days_of_week, m.start_date, m.end_date, m.created_at,
         p.timezone, p.followup_minutes, p.private_notifications
  from public.medications m
  join public.profiles p on p.id = m.user_id
  where m.active and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
  order by m.id
  offset p_offset limit least(p_limit, 1000);
$$;

create or replace function public.cron_logs(p_from date, p_to date, p_offset int, p_limit int)
returns table (medication_id uuid, scheduled_date date, scheduled_time text, status text)
language sql stable security definer set search_path = '' as $$
  select l.medication_id, l.scheduled_date, l.scheduled_time, l.status
  from public.dose_logs l
  where l.scheduled_date between p_from and p_to
    and exists (select 1 from public.push_subscriptions s where s.user_id = l.user_id)
  order by l.id
  offset p_offset limit least(p_limit, 1000);
$$;

create or replace function public.cron_subs(p_offset int, p_limit int)
returns table (id uuid, user_id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.user_id, s.endpoint, s.p256dh, s.auth from public.push_subscriptions s order by s.id offset p_offset limit least(p_limit, 1000);
$$;

revoke all on function public.cron_targets(int, int) from public, anon, authenticated;
revoke all on function public.cron_logs(date, date, int, int) from public, anon, authenticated;
revoke all on function public.cron_subs(int, int) from public, anon, authenticated;
revoke all on function public.push_sub_cap() from public, anon, authenticated;
revoke all on function public.med_cap() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.dose_log_owner_check() from public, anon, authenticated;
