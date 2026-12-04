-- Push cap: never block re-registering an existing endpoint; when a 6th device is added, drop the oldest instead of failing.
create or replace function public.push_sub_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_subscriptions where endpoint = new.endpoint) then
    return new;
  end if;
  delete from public.push_subscriptions
  where id in (
    select id from public.push_subscriptions where user_id = new.user_id
    order by created_at desc offset 4
  );
  return new;
end $$;

-- Medication cap counts active medicines only.
create or replace function public.med_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.medications where user_id = new.user_id and active) >= 60 then
    raise exception 'too many medications';
  end if;
  return new;
end $$;

revoke all on function public.push_sub_cap() from public, anon, authenticated;
revoke all on function public.med_cap() from public, anon, authenticated;
