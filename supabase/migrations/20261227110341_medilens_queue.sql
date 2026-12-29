create table medilens.push_subscriptions(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 endpoint text not null unique check(length(endpoint)<=1800), keys jsonb not null, updated_at timestamptz not null default now()
);
create index subscriptions_user on medilens.push_subscriptions(user_id);
create table medilens.reminder_jobs(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references medilens.profiles on delete cascade,
 dose_id uuid not null, fire_at timestamptz not null, expires_at timestamptz not null,
 stage text not null, minutes integer not null, claimed_at timestamptz, created_at timestamptz not null default now(),
 unique(profile_id,dose_id,fire_at,stage)
);
create index jobs_due on medilens.reminder_jobs(fire_at) where claimed_at is null;
create index jobs_expired on medilens.reminder_jobs(expires_at);
create table medilens.notification_logs(
 id uuid primary key default gen_random_uuid(),profile_id uuid references medilens.profiles on delete cascade,
 subscription_id uuid references medilens.push_subscriptions on delete set null,
 job_id uuid references medilens.reminder_jobs on delete cascade,
 status text not null check(status in ('accepted','failed','expired','skipped')),
 created_at timestamptz not null default now(), unique(job_id,subscription_id)
);
create index logs_profile on medilens.notification_logs(profile_id);
create index logs_subscription on medilens.notification_logs(subscription_id);
alter table medilens.push_subscriptions enable row level security;
alter table medilens.reminder_jobs enable row level security;
alter table medilens.notification_logs enable row level security;

-- Rebuild *unclaimed* work only. Claimed keys are retained, preventing a
-- second notification for an occurrence after edits or retries.
create function medilens.rebuild(pid uuid) returns void language plpgsql
set search_path=medilens,pg_temp as $$
declare pref jsonb; zone text;
begin
 delete from reminder_jobs where profile_id=pid and claimed_at is null;
 select settings into pref from reminder_preferences where profile_id=pid;
 if not (pref->>'reminders')::boolean then return; end if;
 insert into reminder_jobs(profile_id,dose_id,fire_at,expires_at,stage,minutes)
 select d.profile_id,d.id,t.at_time,
    case when n.stage='advance' then least(d.due_at,t.at_time+interval '90 seconds') else t.at_time+interval '3 minutes' end,n.stage,n.mins
 from scheduled_doses d
 join medicines m on (m.profile_id,m.id)=(d.profile_id,d.medicine_id)
 join medicine_schedules s on (s.profile_id,s.medicine_id,s.id)=(d.profile_id,d.medicine_id,d.schedule_id)
 cross join (
    select 0 as mins,'due' as stage
    union all select -v::int,'advance' from jsonb_array_elements_text(pref->'offsets') v where v::int>0
    union all select (pref->>'followUp')::int,'follow' where (pref->>'followUp')::int>0
    union all select greatest((pref->>'followUp')::int,30),'care'
 ) n
 cross join lateral (select d.due_at + make_interval(mins=>n.mins) as at_time) t
 where d.profile_id=pid and d.due_at>now()-interval '1 day' and t.at_time>=date_trunc('minute',now())
   and m.info->>'enabled'='true' and m.info->>'archived' is distinct from 'true'
   and s.schedule->>'enabled'='true' and s.schedule->>'frequency'<>'sos'
   and d.details->>'cancelled' is distinct from 'true' and d.details->>'missed' is distinct from 'true'
   and not exists(select 1 from dose_confirmations c where (c.profile_id,c.dose_id)=(d.profile_id,d.id))
 on conflict do nothing;
 -- For inventory stages the target key is the medicine, never an intake event.
 -- Keep alerts separate from the confirmation path and avoid stale backfill.
 select info->>'tz' into zone from profiles where id=pid;
 insert into reminder_jobs(profile_id,dose_id,fire_at,expires_at,stage,minutes)
 select pid,m.id,t.fire,t.fire + interval '1 hour',a.stage,a.n
 from medicines m
 cross join lateral (
   select 'expiry' as stage,n,((m.info->>'expiry')::date-n+time '09:00') at time zone zone as moment
    from unnest(array[30,15,7,0]) n where m.info->>'expiry' is not null
   union all
   select 'refill',0,((m.info->>'refill')::date+time '09:00') at time zone zone where m.info->>'refill' is not null
   union all
   select 'stock',0,to_timestamp((m.info->>'updatedAt')::bigint/1000.0)
   where m.stock<=(m.info->>'low')::numeric
 ) a
 cross join lateral (select date_trunc('minute',a.moment) fire) t
 where m.profile_id=pid and m.info->>'enabled'='true' and m.info->>'archived' is distinct from 'true'
   and t.fire>=date_trunc('minute',now())-interval '1 minute'
   and (a.stage<>'stock' or not exists(select 1 from reminder_jobs j where j.profile_id=pid
    and j.dose_id=m.id and j.stage='stock' and j.claimed_at>now()-interval '24 hours'))
 on conflict do nothing;
end $$;

create function public.ml_claim() returns jsonb language plpgsql set search_path=medilens,pg_temp as $$
declare result jsonb;
begin
 delete from reminder_jobs where expires_at < now()-interval '30 days';
 delete from caregiver_invitations where expires_at < now();
 delete from vision_usage where requested_at < now()-interval '30 days';
 with pending as (
  select id from reminder_jobs where claimed_at is null and fire_at <= now() and expires_at>now()
  order by fire_at limit 250 for update skip locked
 ), claimed as (
  update reminder_jobs set claimed_at=now() where id in (select id from pending) returning *
 )
 select coalesce(jsonb_agg(jsonb_build_object(
    'job',j.id,'profile',p.id,'dose',j.dose_id,'stage',j.stage,'minutes',j.minutes,
    'at',round(extract(epoch from j.fire_at)*1000),'expiresAt',round(extract(epoch from j.expires_at)*1000),
    'lang',p.info->>'lang','name',case when pref.settings->>'showName'='true' and j.stage<>'care' then coalesce(d.details->>'name',m.info->>'name') end,
    'sub',jsonb_build_object('id',s.id,'endpoint',s.endpoint,'keys',s.keys)
 )),'[]') into result
 from claimed j join profiles p on p.id=j.profile_id
 left join scheduled_doses d on (d.profile_id,d.id)=(p.id,j.dose_id)
 left join medicines m on (m.profile_id,m.id)=(p.id,j.dose_id)
 join reminder_preferences pref on pref.profile_id=p.id
 join push_subscriptions s on
  (j.stage<>'care' and s.user_id=p.owner_id) or
  (j.stage='care' and exists(select 1 from profile_access a where a.profile_id=p.id and a.user_id=s.user_id and 'alerts'=any(a.permissions)))
 where not exists(select 1 from dose_confirmations c where (c.profile_id,c.dose_id)=(d.profile_id,d.id))
  and pref.settings->>'reminders'='true'
  and ((j.stage in ('expiry','refill','stock') and m.id is not null) or d.id is not null);
 return result;
end $$;

create function public.ml_report(results jsonb) returns void language plpgsql set search_path=medilens,pg_temp as $$
begin
 insert into notification_logs(profile_id,job_id,subscription_id,status)
 select j.profile_id,j.id,s.id,x.status from jsonb_to_recordset(results) as x(job uuid,sub uuid,status text)
 join reminder_jobs j on j.id=x.job join push_subscriptions s on s.id=x.sub
 on conflict do nothing;
 delete from push_subscriptions where id in (
  select x.sub from jsonb_to_recordset(results) as x(sub uuid,status text) where x.status='expired'
 );
end $$;

create function public.ml_renew() returns jsonb language sql set search_path=medilens,pg_temp as $$
 with renew as (
  select id from profiles where renew_at < now() order by renew_at limit 5 for update skip locked
 ), leased as (
  update profiles set renew_at=now()+interval '5 minutes' where id in (select id from renew) returning *
 )
 select coalesce(jsonb_agg(jsonb_build_object('profile',medilens.snapshot(p.id),'revision',p.revision,'actor',p.owner_id)),'[]') from leased p
$$;

revoke execute on function public.ml_claim(),public.ml_report(jsonb),public.ml_renew() from public,anon,authenticated;
grant execute on function public.ml_claim(),public.ml_report(jsonb),public.ml_renew() to service_role;
