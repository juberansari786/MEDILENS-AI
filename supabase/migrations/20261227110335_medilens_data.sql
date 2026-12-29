-- Keep this schema out of PostgREST's exposed schemas. The API validates the
-- bearer, verifies the session, then uses service_role + explicit actor IDs.
create schema medilens;
revoke all on schema medilens from public, anon, authenticated;
grant usage on schema medilens to service_role;
alter default privileges in schema medilens grant all on tables to service_role;
alter default privileges in schema medilens grant usage,select on sequences to service_role;
alter default privileges in schema medilens revoke execute on functions from public;
alter default privileges in schema medilens grant execute on functions to service_role;

create table medilens.profiles(
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
 info jsonb not null, revision integer not null default 0 check (revision>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 renew_at timestamptz not null default now(), last_edit uuid, last_hash text
);
create index profiles_owner on medilens.profiles(owner_id);
create index profiles_renew on medilens.profiles(renew_at);
create table medilens.profile_access(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references medilens.profiles on delete cascade,
 user_id uuid not null references auth.users on delete cascade, permissions text[] not null, email text not null,
 created_at timestamptz not null default now(), unique(profile_id,user_id),
 check (cardinality(permissions)>0 and permissions <@ array['schedule','medicines','history','reminders','alerts'])
);
create index access_user on medilens.profile_access(user_id);
create table medilens.caregiver_invitations(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references medilens.profiles on delete cascade,
 permissions text[] not null, email text not null, created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '48 hours',unique(profile_id,email),
 check (cardinality(permissions)>0 and permissions <@ array['schedule','medicines','history','reminders','alerts'])
);
create table medilens.consent_records(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references medilens.profiles on delete cascade,
 actor uuid references auth.users on delete set null, event text not null, grant_id uuid,
 permissions text[], created_at timestamptz not null default now()
);
create index consent_profile on medilens.consent_records(profile_id);
create index consent_actor on medilens.consent_records(actor);
create table medilens.reminder_preferences(
 profile_id uuid primary key references medilens.profiles on delete cascade, settings jsonb not null
);
create table medilens.daily_routines(
 profile_id uuid primary key references medilens.profiles on delete cascade, times jsonb not null
);
create table medilens.meal_logs(
 profile_id uuid references medilens.profiles on delete cascade, meal text, day date, clock_time time not null,
 primary key(profile_id,day,meal)
);
create table medilens.medicines(
 profile_id uuid not null references medilens.profiles on delete cascade,id uuid not null,
 info jsonb not null, stock numeric check(stock>=0), position int not null,
 primary key(profile_id,id)
);
create table medilens.medicine_images(
 profile_id uuid, medicine_id uuid, position int, image jsonb not null,
 primary key(profile_id,medicine_id,position),
 foreign key(profile_id,medicine_id) references medilens.medicines on delete cascade,
 check(image->>'src' ~ '^[a-f0-9]{64}$')
);
create table medilens.medicine_schedules(
 profile_id uuid, medicine_id uuid, id uuid not null, schedule jsonb not null, position int not null,
 primary key(profile_id,medicine_id,id),
 foreign key(profile_id,medicine_id) references medilens.medicines on delete cascade
);

-- Doses keep the original prescription text, name, time and quantity even
-- after a schedule changes or the source medicine is archived.
create table medilens.scheduled_doses(
 profile_id uuid references medilens.profiles on delete cascade, id uuid,
 medicine_id uuid not null, schedule_id uuid not null, due_at timestamptz not null,
 details jsonb not null, primary key(profile_id,id)
);
create index doses_date on medilens.scheduled_doses(profile_id,due_at);
create index doses_medicine on medilens.scheduled_doses(profile_id,medicine_id);
create table medilens.dose_confirmations(
 profile_id uuid, dose_id uuid, recorded_at timestamptz not null, method text not null check(method in ('manual','visual')),
 primary key(profile_id,dose_id), foreign key(profile_id,dose_id) references medilens.scheduled_doses on delete cascade
);
create table medilens.inventory_transactions(
 profile_id uuid references medilens.profiles on delete cascade, id uuid, medicine_id uuid not null,
 event jsonb not null, position bigint generated always as identity, created_at timestamptz not null default now(),
 primary key(profile_id,id)
);
create index inventory_medicine on medilens.inventory_transactions(profile_id,medicine_id);
create table medilens.audit_logs(
 profile_id uuid references medilens.profiles on delete cascade, id uuid, actor uuid references auth.users on delete set null,
 event jsonb not null, position bigint generated always as identity, created_at timestamptz not null default now(),
 primary key(profile_id,id)
);
create index audit_actor on medilens.audit_logs(actor);

-- Only the authenticated API may upload private photos or issue signed downloads.
-- Bucket access is deny-by-default, including for authenticated browser clients.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('medilens-private','medilens-private',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,
 allowed_mime_types=excluded.allowed_mime_types;
create policy medilens_private_files on storage.objects as restrictive
for all to anon,authenticated using(bucket_id<>'medilens-private') with check(bucket_id<>'medilens-private');

create function medilens.snapshot(pid uuid) returns jsonb language sql stable set search_path=medilens,pg_temp as $$
select p.info || jsonb_build_object(
 'id',p.id,'prefs',pref.settings,'routine',r.times,
 'medicines',coalesce((select jsonb_agg(m.info || jsonb_build_object('id',m.id,'stock',m.stock,
    'photos',coalesce((select jsonb_agg(i.image order by position) from medicine_images i where i.profile_id=pid and i.medicine_id=m.id),'[]'),
    'schedules',coalesce((select jsonb_agg(s.schedule order by position) from medicine_schedules s where s.profile_id=pid and s.medicine_id=m.id),'[]'))
    order by m.position) from medicines m where m.profile_id=pid),'[]'),
 'doses',coalesce((select jsonb_agg(d.details || case when c.dose_id is null then '{}'::jsonb else jsonb_build_object(
    'confirmedAt',round(extract(epoch from c.recorded_at)*1000),'method',c.method) end order by d.due_at,d.id)
    from scheduled_doses d left join dose_confirmations c on (c.profile_id,c.dose_id)=(d.profile_id,d.id) where d.profile_id=pid),'[]'),
 'stockEvents',coalesce((select jsonb_agg(t.event order by t.position) from inventory_transactions t where t.profile_id=pid),'[]'),
 'audit',coalesce((select jsonb_agg(a.event order by a.position) from audit_logs a where a.profile_id=pid),'[]'),
 'meals',coalesce((select jsonb_agg(jsonb_build_object('meal',l.meal,'date',l.day,'time',to_char(l.clock_time,'HH24:MI')) order by l.day) from meal_logs l where l.profile_id=pid),'[]')
) from profiles p join reminder_preferences pref on pref.profile_id=p.id join daily_routines r on r.profile_id=p.id where p.id=pid
$$;

create table medilens.vision_usage(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 action text not null, requested_at timestamptz not null default now(), input_tokens int,output_tokens int
);
create index usage_user_date on medilens.vision_usage(user_id,requested_at);

create function public.reserve_vision(p_user uuid,p_action text) returns uuid language plpgsql
set search_path=medilens,pg_temp as $$
declare rid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,43));
 if (select count(*)>=30 or count(*) filter(where requested_at>=now()-interval '1 minute')>=4
     from vision_usage where user_id=p_user and requested_at>=now()-interval '24 hours') then return null; end if;
 insert into vision_usage(user_id,action) values(p_user,left(p_action,40)) returning id into rid;
 return rid;
end $$;
create function public.complete_vision(p_id uuid,p_input int,p_output int) returns void language sql
set search_path=medilens,pg_temp as $$
 update vision_usage set input_tokens=p_input,output_tokens=p_output where id=p_id
$$;

revoke execute on function public.reserve_vision(uuid,text),public.complete_vision(uuid,int,int) from public,anon,authenticated;
grant execute on function public.reserve_vision(uuid,text),public.complete_vision(uuid,int,int) to service_role;
do $$
declare t record;
begin
 for t in select tablename from pg_tables where schemaname='medilens' loop
  execute format('alter table medilens.%I enable row level security',t.tablename);
  execute format('revoke all on medilens.%I from public, anon, authenticated',t.tablename);
 end loop;
end $$;
