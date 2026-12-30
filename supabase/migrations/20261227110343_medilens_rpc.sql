-- Private definer lookup for auth-owned records only. Callers receive no token,
-- metadata or password information. All public RPCs are invoker/service-only.
create function medilens.check_session(actor uuid,sid uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',u.id,'email',case when u.email_confirmed_at is not null then lower(u.email) end)
 from auth.users u join auth.sessions s on s.user_id=u.id where s.id=sid and u.id=actor
$$;
revoke execute on function medilens.check_session(uuid,uuid) from public,anon,authenticated;
grant execute on function medilens.check_session(uuid,uuid) to service_role;

create table medilens.api_limits(
 user_id uuid references auth.users on delete cascade, category text, period timestamptz not null default now(),
 requests integer not null default 1,primary key(user_id,category)
);
alter table medilens.api_limits enable row level security;
create function public.ml_session(actor uuid,sid uuid,category_name text) returns jsonb language plpgsql
set search_path=medilens,pg_temp as $$
declare principal jsonb; n int;
begin
 principal:=medilens.check_session(actor,sid);
 if principal is null then return null; end if;
 insert into api_limits as a (user_id,category) values(actor,category_name)
 on conflict(user_id,category) do update set requests=case when now()-a.period>=interval '1 minute' then 1 else a.requests+1 end,
 period=case when now()-a.period>=interval '1 minute' then now() else a.period end returning requests into n;
 if n>(case when category_name='testPush' then 3 when category_name='upload' then 30 else 120 end) then
   return jsonb_build_object('limited',true);
 end if;
 return principal;
end $$;

-- This raw row is only available to the trusted API. It returns a redacted
-- view to caregivers and never shares the owner uid with the browser.
create function public.ml_read(actor uuid, pid uuid default null) returns jsonb language sql stable
set search_path=medilens,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object(
 'profile',medilens.snapshot(p.id),'owner',p.owner_id=actor,'revision',p.revision,
 'permissions',coalesce(a.permissions,'{}'::text[])) order by p.created_at),'[]')
 from profiles p left join profile_access a on a.profile_id=p.id and a.user_id=actor
 where (pid is null or p.id=pid) and (p.owner_id=actor or a.user_id is not null)
$$;

-- Compare and swap one profile. Uniqueness and ledger constraints are verified
-- here in the same transaction as the confirmation, undo and queue replacement.
create function public.ml_save(actor uuid, expected int, doc jsonb, digest text) returns int language plpgsql
set search_path=medilens,pg_temp as $$
declare pid uuid:=(doc->>'id')::uuid; rowp profiles; revision_next int; grantlist text[];
begin
 perform pg_advisory_xact_lock(hashtextextended(pid::text,1));
 select * into rowp from profiles where id=pid for update;
 if not found then
   if expected<>0 then return -1;end if;
   insert into profiles(id,owner_id,info) values(pid,actor,'{}') returning * into rowp;
 elsif rowp.owner_id<>actor then
   select permissions into grantlist from profile_access where profile_id=pid and user_id=actor for share;
   if not found or not (grantlist && array['medicines','reminders']) then return -2; end if;
 end if;
 if expected<>rowp.revision then
   if expected+1=rowp.revision and rowp.last_edit=actor and rowp.last_hash=digest then return rowp.revision; end if;
   return -1;
 end if;
 -- For each tracked medicine, a dose debit must have one unique ledger event.
 -- Unrelated writes cannot change the stock or silently rewrite a past event.
 if exists (
    select 1 from inventory_transactions t left join jsonb_array_elements(doc->'stockEvents') e on (e->>'id')::uuid=t.id
    where t.profile_id=pid and t.event is distinct from e
 ) or exists (
    select 1 from audit_logs a left join jsonb_array_elements(doc->'audit') e on (e->>'id')::uuid=a.id
    where a.profile_id=pid and a.event is distinct from e
 ) then raise exception 'immutable ledger'; end if;
 if exists (
   with balances as (
    select (e->>'medicineId')::uuid mid, sum((e->>'delta')::numeric) delta from jsonb_array_elements(doc->'stockEvents') e
    where not exists(select 1 from inventory_transactions t where t.profile_id=pid and t.id=(e->>'id')::uuid)
    group by 1
   )
   select 1 from jsonb_array_elements(doc->'medicines') m
   join medicines old on old.profile_id=pid and old.id=(m->>'id')::uuid
   left join balances b on b.mid=old.id
   where m->>'stock' is not null and round((m->>'stock')::numeric,6)<>round(coalesce(old.stock,0)+coalesce(b.delta,0),6)
 ) then raise exception 'inventory mismatch'; end if;

 update profiles set info=doc-array['id','doses','medicines','prefs','routine','meals','stockEvents','audit'],
 revision=revision+1,updated_at=now(),last_edit=actor,last_hash=digest,renew_at=now()+interval '14 days'
 where id=pid returning revision into revision_next;
 insert into reminder_preferences values(pid,doc->'prefs') on conflict(profile_id) do update set settings=excluded.settings;
 insert into daily_routines values(pid,doc->'routine') on conflict(profile_id) do update set times=excluded.times;
 delete from meal_logs where profile_id=pid;
 insert into meal_logs select pid,m->>'meal',(m->>'date')::date,(m->>'time')::time from jsonb_array_elements(doc->'meals') m;

 delete from medicines where profile_id=pid;
 insert into medicines(profile_id,id,info,stock,position)
 select pid,(m->>'id')::uuid,m-array['id','stock','schedules','photos'],(m->>'stock')::numeric,ord
 from jsonb_array_elements(doc->'medicines') with ordinality x(m,ord);
 insert into medicine_images(profile_id,medicine_id,position,image)
 select pid,(m->>'id')::uuid,ord,i from jsonb_array_elements(doc->'medicines') m,
 jsonb_array_elements(m->'photos') with ordinality x(i,ord);
 insert into medicine_schedules(profile_id,medicine_id,id,schedule,position)
 select pid,(m->>'id')::uuid,(s->>'id')::uuid,s,ord from jsonb_array_elements(doc->'medicines') m,
 jsonb_array_elements(m->'schedules') with ordinality x(s,ord);

 insert into inventory_transactions(profile_id,id,medicine_id,event)
 select pid,(e->>'id')::uuid,(e->>'medicineId')::uuid,e
 from jsonb_array_elements(doc->'stockEvents') with ordinality x(e,ord) order by ord on conflict do nothing;
 -- Only previously posted intake and reversal records freeze an occurrence.
 -- A camera attempt leaves the schedule editable. An offline client can also
 -- edit an upcoming dose and report intake before its next successful sync.
 if exists (
   select 1 from scheduled_doses d
   left join jsonb_array_elements(doc->'doses') n on (n->>'id')::uuid=d.id
   where d.profile_id=pid and (n is null or
     n-array['confirmedAt','method','comparison','missed','cancelled'] is distinct from
     d.details-array['comparison','missed','cancelled'])
   and exists(select 1 from audit_logs a where a.profile_id=pid and (a.event->>'doseId')::uuid=d.id
              and a.event->>'action' in ('confirm','undo'))
 ) then raise exception 'recorded occurrence cannot change'; end if;
 insert into audit_logs(profile_id,id,actor,event)
 select pid,(e->>'id')::uuid,actor,e
 from jsonb_array_elements(doc->'audit') with ordinality x(e,ord) order by ord on conflict do nothing;
 delete from scheduled_doses d where d.profile_id=pid and not exists(
   select 1 from jsonb_array_elements(doc->'doses') v where (v->>'id')::uuid=d.id);
 insert into scheduled_doses(profile_id,id,medicine_id,schedule_id,due_at,details)
 select pid,(d->>'id')::uuid,(d->>'medicineId')::uuid,(d->>'scheduleId')::uuid,
 to_timestamp((d->>'at')::bigint/1000.0),d-array['confirmedAt','method'] from jsonb_array_elements(doc->'doses') d
 on conflict(profile_id,id) do update set details=excluded.details,due_at=excluded.due_at,
 medicine_id=excluded.medicine_id,schedule_id=excluded.schedule_id;
 delete from dose_confirmations c where c.profile_id=pid and not exists(
   select 1 from jsonb_array_elements(doc->'doses') v where (v->>'id')::uuid=c.dose_id and v->>'confirmedAt' is not null);
 insert into dose_confirmations(profile_id,dose_id,recorded_at,method)
 select pid,(d->>'id')::uuid,to_timestamp((d->>'confirmedAt')::bigint/1000.0),d->>'method'
 from jsonb_array_elements(doc->'doses') d where d->>'confirmedAt' is not null
 on conflict(profile_id,dose_id) do update set recorded_at=excluded.recorded_at, method=excluded.method;
 if exists(
   with last_event as (
     select distinct on ((event->>'doseId')::uuid) (event->>'doseId')::uuid did,event->>'kind' kind
     from inventory_transactions where profile_id=pid and event->>'doseId' is not null order by 1,position desc
   )
   select 1 from last_event t full join (select * from dose_confirmations where profile_id=pid) c on t.did=c.dose_id
   where (t.kind='confirm') is distinct from (c.dose_id is not null)
 ) then raise exception 'missing confirmation or ledger'; end if;
 perform medilens.rebuild(pid);
 return revision_next;
end $$;
create function public.ml_action(actor uuid, op text, args jsonb) returns jsonb language plpgsql
set search_path=medilens,pg_temp as $$
declare pid uuid:=(args->>'profileId')::uuid; rid uuid:=(args->>'id')::uuid;
 person text:=args->>'email'; inv caregiver_invitations; choice text[]; result jsonb;
begin
 if op='subscribe' then
   insert into push_subscriptions(user_id,endpoint,keys) values(actor,args->'sub'->>'endpoint',args->'sub'->'keys')
   on conflict(endpoint) do update set user_id=actor,keys=excluded.keys,updated_at=now();
 elsif op='unsubscribe' then delete from push_subscriptions where user_id=actor and endpoint=args->>'endpoint';
 elsif op='testPush' then
   select coalesce(jsonb_agg(jsonb_build_object('endpoint',endpoint,'keys',keys,'id',id)),'[]') into result
   from push_subscriptions where user_id=actor;
 elsif op='accept' then
   delete from caregiver_invitations where id=(args->>'code')::uuid and expires_at>now() and email=person returning * into inv;
   if not found or exists(select 1 from profiles where id=inv.profile_id and owner_id=actor) then raise exception 'invalid invite'; end if;
   insert into profile_access(profile_id,user_id,permissions,email) values(inv.profile_id,actor,inv.permissions,person)
   on conflict(profile_id,user_id) do update set permissions=excluded.permissions,email=person returning id into rid;
   insert into consent_records(profile_id,actor,event,grant_id,permissions) values(inv.profile_id,actor,'accepted',rid,inv.permissions);
 elsif op='revoke' then
   select x.profile_id into pid from (
    select profile_id from profile_access where id=rid union all select profile_id from caregiver_invitations where id=rid
   ) x join profiles p on p.id=x.profile_id where p.owner_id=actor;
   if not found then raise exception 'access denied'; end if;
   delete from profile_access where id=rid and profile_id=pid;
   delete from caregiver_invitations where id=rid and profile_id=pid;
   insert into consent_records(profile_id,actor,event,grant_id) values(pid,actor,'revoked',rid);
 elsif op='images' then
   -- Explicit authorization before even listing a private storage prefix.
   if not exists(select 1 from profiles p where id=pid and owner_id=actor) and not exists(
     select 1 from profile_access a where a.profile_id=pid and a.user_id=actor and 'medicines'=any(a.permissions)
   ) then raise exception 'access denied'; end if;
   return 'true'::jsonb;
 elsif op='owned' then
   select coalesce(jsonb_agg(p.id),'[]') into result from profiles p where owner_id=actor;
 else
   perform 1 from profiles where id=pid and owner_id=actor for update;
   if not found then raise exception 'access denied'; end if;
   if op='invite' then
     select array_agg(v) into choice from jsonb_array_elements_text(args->'permissions') v;
     insert into caregiver_invitations(profile_id,permissions,email) values(pid,choice,person)
     on conflict(profile_id,email) do update set id=gen_random_uuid(),permissions=choice,expires_at=now()+interval '48 hours' returning id into rid;
     insert into consent_records(profile_id,actor,event,grant_id,permissions) values(pid,actor,'invited',rid,choice);
     result:=to_jsonb(rid);
   elsif op='access' then
     select coalesce(jsonb_agg(to_jsonb(r)),'[]') into result from (
      select id,email,permissions,false pending from profile_access where profile_id=pid
      union all select id,email,permissions,true pending from caregiver_invitations where profile_id=pid and expires_at>now()
     ) r;
   elsif op='deleteProfile' then delete from profiles where id=pid and owner_id=actor;
   else raise exception 'unknown operation'; end if;
 end if;
 return result;
end $$;
revoke execute on function public.ml_read(uuid,uuid),public.ml_save(uuid,int,jsonb,text),public.ml_action(uuid,text,jsonb),public.ml_session(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ml_read(uuid,uuid),public.ml_save(uuid,int,jsonb,text),public.ml_action(uuid,text,jsonb),public.ml_session(uuid,uuid,text) to service_role;
grant execute on all functions in schema medilens to service_role;
grant all on all tables in schema medilens to service_role;
grant usage,select on all sequences in schema medilens to service_role;
