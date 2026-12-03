begin;
-- Verify the managed Auth session schema before using native session revocation.
do $$ begin
  if to_regclass('auth.one_time_tokens') is null then raise exception 'Expected auth.one_time_tokens is missing; review managed Auth schema.'; end if;
  if not has_table_privilege(current_user,'auth.users','SELECT') or not has_table_privilege(current_user,'auth.users','UPDATE') or not has_table_privilege(current_user,'auth.users','TRIGGER')
    or not has_table_privilege(current_user,'auth.sessions','SELECT') or not has_table_privilege(current_user,'auth.sessions','DELETE') or not has_table_privilege(current_user,'auth.one_time_tokens','DELETE') then
    raise exception 'Migration owner lacks required Auth-schema privileges; do not bypass the preflight. Test with a supported Supabase migration owner.';
  end if;
  if not exists(select 1 from pg_constraint where contype='f' and conrelid='auth.refresh_tokens'::regclass and confrelid='auth.sessions'::regclass and confdeltype='c') then
    raise exception 'Expected Auth refresh-token/session cascade is missing; review migration with Supabase before proceeding.';
  end if;
end $$;
-- Preserve profiles and every FK. active remains the approval/access compatibility flag.
alter table public.profiles add column account_status text not null default 'pending' check (account_status in ('pending','approved','suspended','cancelled','deleted')),
  add column activated_at timestamptz,
  add column suspended_from text check (suspended_from in ('pending','approved')),
  add column sessions_valid_after timestamptz not null default now();
update public.profiles p set account_status = case when p.active then 'approved' else 'pending' end,
  activated_at = case when coalesce(u.encrypted_password,'') <> '' and u.email_confirmed_at is not null then coalesce(u.email_confirmed_at,p.created_at) end
from auth.users u where u.id=p.id;
alter table public.profiles add constraint profile_approval_consistency check (active = (account_status='approved'));

create table public.account_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), actor_id uuid, target_id uuid,
  action text not null, details jsonb not null default '{}'::jsonb
);
create table public.account_sessions (
  id uuid primary key, user_id uuid not null,
  started_at timestamptz not null, last_activity timestamptz not null,
  revoked boolean not null default false
);
create index account_sessions_user on public.account_sessions(user_id);
create table public.account_rate_limits (
  bucket text primary key, started_at timestamptz not null, attempts integer not null
);
alter table public.account_audit enable row level security;
alter table public.account_sessions enable row level security;
alter table public.account_rate_limits enable row level security;
revoke all on public.account_audit,public.account_sessions,public.account_rate_limits from public,anon,authenticated;

-- A signed password AMR is required. OTP/invite/recovery JWTs cannot register.
create function public.password_session_id() returns uuid language sql stable set search_path='' as $$
  select case when exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a where a->>'method'='password')
    then nullif(auth.jwt()->>'session_id','')::uuid end;
$$;
create function public.account_session_valid() returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.account_sessions s join auth.sessions a on a.id=s.id and a.user_id=s.user_id
    left join public.profiles p on p.id=s.user_id
    join auth.users u on u.id=s.user_id
    where s.id=public.password_session_id() and s.user_id=auth.uid() and not s.revoked and (u.banned_until is null or u.banned_until<=now())
    and s.started_at >= coalesce(p.sessions_valid_after,'-infinity'::timestamptz)
    and s.started_at > now()-interval '12 hours' and s.last_activity > now()-interval '5 minutes');
$$;
create or replace function public.is_active_user() returns boolean language sql stable security definer set search_path='' as $$
  select public.account_session_valid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.activated_at is not null);
$$;
create or replace function public.current_app_role() returns public.app_role language sql stable security definer set search_path='' as $$
  select role from public.profiles where id=auth.uid() and public.is_active_user();
$$;
create function public.account_touch(activity boolean default false) returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid := public.password_session_id(); uid uuid := auth.uid(); started timestamptz; cutoff timestamptz;
begin
  if sid is null or uid is null then return false; end if;
  select created_at into started from auth.sessions where id=sid and user_id=uid;
  if started is null then return false; end if;
  if exists(select 1 from public.profiles where id=uid and account_status in ('cancelled','deleted')) then return false; end if;
  select sessions_valid_after into cutoff from public.profiles where id=uid;
  if started < coalesce(cutoff,'-infinity'::timestamptz) or started <= now()-interval '12 hours' then return false; end if;
  -- Only a newly issued password session can enroll. Never resurrect an idle/revoked row.
  if started > now()-interval '5 minutes' then
    insert into public.account_sessions(id,user_id,started_at,last_activity) values(sid,uid,started,now()) on conflict do nothing;
    if found then insert into public.account_audit(actor_id,target_id,action) values(uid,uid,'password_sign_in'); end if;
  end if;
  if not public.account_session_valid() then return false; end if;
  if activity then update public.account_sessions set last_activity=now() where id=sid and user_id=uid and not revoked and last_activity > now()-interval '5 minutes'; end if;
  return public.account_session_valid();
end $$;
create function public.account_logout() returns void language plpgsql security definer set search_path='' as $$
begin
  update public.account_sessions set revoked=true where id=public.password_session_id() and user_id=auth.uid() and not revoked;
  if found then insert into public.account_audit(actor_id,target_id,action) values(auth.uid(),auth.uid(),'sign_out'); end if;
end $$;

create function public.account_revoke_all() returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.account_session_valid() then raise exception 'Valid session required' using errcode='42501'; end if;
  update public.profiles set sessions_valid_after=clock_timestamp() where id=auth.uid();
  update public.account_sessions set revoked=true where user_id=auth.uid();
  delete from auth.sessions where user_id=auth.uid();
  insert into public.account_audit(actor_id,target_id,action) values(auth.uid(),auth.uid(),'revoke_all');
end $$;
revoke all on function public.account_revoke_all() from public,anon,authenticated;
grant execute on function public.account_revoke_all() to authenticated;

-- Only name is directly writable. All account state changes use RPCs.
drop policy profiles_admin on public.profiles;
drop policy profiles_self_name on public.profiles;
drop policy profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (public.is_active_user() or (id=auth.uid() and public.account_session_valid()));
create policy profiles_self_name on public.profiles for update to authenticated using(id=auth.uid() and public.is_active_user()) with check(id=auth.uid() and public.is_active_user());
revoke update on public.profiles from authenticated;
grant update(full_name) on public.profiles to authenticated;
-- A statement lock serializes admin removals, even for trusted SQL maintenance.
create function public.lock_account_changes() returns trigger language plpgsql security definer set search_path='' as $$
begin perform pg_advisory_xact_lock(80352020); return null; end $$;
create trigger profiles_account_lock before update or delete on public.profiles for each statement execute function public.lock_account_changes();
create or replace function public.guard_profile_update() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.role='admin' and old.active and old.activated_at is not null then
    if tg_op='DELETE' or new.role <> 'admin' or not new.active or new.activated_at is null then
      if not exists(select 1 from public.profiles p where p.id<>old.id and p.role='admin' and p.active and p.activated_at is not null) then
        raise exception 'The last active administrator cannot be removed.';
      end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  if new.id<>old.id then raise exception 'Account IDs cannot change'; end if;
  if old.activated_at is null and new.activated_at is not null then
    insert into public.account_audit(actor_id,target_id,action) values(auth.uid(),old.id,'activated');
  end if;
  if new.role is distinct from old.role or new.account_status is distinct from old.account_status then
    new.sessions_valid_after=clock_timestamp();
    insert into public.account_audit(actor_id,target_id,action,details) values(auth.uid(),old.id,'account_changed',jsonb_build_object('from_status',old.account_status,'to_status',new.account_status,'from_role',old.role,'to_role',new.role));
  end if;
  return new;
end $$;
create trigger profiles_guard_delete before delete on public.profiles for each row execute function public.guard_profile_update();

-- New Auth identities always start pending; only a confirmed password counts as activation.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,full_name,activated_at) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),case when coalesce(new.encrypted_password,'')<>'' and new.email_confirmed_at is not null then now() end);
  return new;
end $$;
revoke all on function public.handle_new_user() from public,anon,authenticated;

-- Activation derives from an actual confirmed password, not editable user metadata.
-- Password changes invalidate every previously issued clinical session immediately.
create function public.account_password_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare activated_now boolean;
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    -- GoTrue may create an unknown temporary password BEFORE confirming an invitation.
    -- Do not mark an invite activated merely because its email link was opened.
    activated_now := old.email_confirmed_at is not null and new.email_confirmed_at is not null and coalesce(new.encrypted_password,'')<>'';
    update public.profiles set activated_at=case when account_status not in ('cancelled','deleted') and activated_now then coalesce(activated_at,now()) else activated_at end,
      sessions_valid_after=clock_timestamp() where id=new.id;
    -- The GoTrue DB transaction does not reliably identify an initiating admin versus the user.
    -- Record target and event; use native Auth audit for initiating actor when available.
    insert into public.account_audit(actor_id,target_id,action,details) values(null,new.id,case when activated_now then 'password_changed' else 'auth_password_material_changed' end,jsonb_build_object('confirmed_before_change',old.email_confirmed_at is not null));
  end if;
  return new;
end $$;
create trigger account_password_change after update of encrypted_password,email_confirmed_at on auth.users for each row execute function public.account_password_changed();

create function public.account_list() returns table(id uuid,full_name text,role public.app_role,active boolean,account_status text,activated_at timestamptz,email text,last_sign_in_at timestamptz,missing_profile boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if public.current_app_role() is distinct from 'admin' then raise exception 'Administrator required' using errcode='42501'; end if;
  return query select u.id,p.full_name,p.role,p.active,p.account_status,p.activated_at,u.email::text,u.last_sign_in_at,p.id is null from auth.users u left join public.profiles p on p.id=u.id order by coalesce(p.full_name,u.email) nulls last;
end $$;
create function public.account_manage(target uuid, operation text, new_role public.app_role default null) returns void language plpgsql security definer set search_path='' as $$
declare p public.profiles%rowtype;
begin
  perform pg_advisory_xact_lock(80352020);
  if public.current_app_role() is distinct from 'admin' then raise exception 'Administrator required' using errcode='42501'; end if;
  if target=auth.uid() then raise exception 'You cannot manage your own account here'; end if;
  select * into p from public.profiles where id=target for update;
  if operation='repair' then
    if found then raise exception 'Profile already exists'; end if;
    insert into public.profiles(id,full_name,activated_at) select u.id,coalesce(u.raw_user_meta_data->>'full_name',''),case when coalesce(u.encrypted_password,'')<>'' and u.email_confirmed_at is not null then now() end from auth.users u where u.id=target;
    if not found then raise exception 'Account not found'; end if;
  else
    if not found then raise exception 'Profile missing; repair first'; end if;
    if p.account_status in ('cancelled','deleted') then raise exception 'Account is permanently retired'; end if;
    case operation
      when 'approve' then
        if p.account_status<>'pending' then raise exception 'Not pending approval'; end if;
        update public.profiles set account_status='approved',active=true where id=target;
      when 'suspend' then
        if p.account_status not in ('approved','pending') then raise exception 'Account is already suspended'; end if;
        update public.profiles set suspended_from=p.account_status,account_status='suspended',active=false where id=target;
      when 'reactivate' then
        if p.account_status<>'suspended' then raise exception 'Account is not suspended'; end if;
        -- Restore the prior approval state, not a blanket approval.
        update public.profiles set account_status=coalesce(p.suspended_from,'pending'),active=coalesce(p.suspended_from='approved',false),suspended_from=null where id=target;
      when 'cancel' then
        if p.activated_at is not null then raise exception 'Activated accounts must be retired instead'; end if;
        update public.profiles set account_status='cancelled',active=false where id=target;
      when 'delete' then
        update public.profiles set account_status='deleted',active=false where id=target;
      when 'role' then
        if new_role is null then raise exception 'Select a role'; end if;
        update public.profiles set role=new_role where id=target;
      when 'revoke' then
        update public.profiles set sessions_valid_after=clock_timestamp() where id=target;
      else raise exception 'Unsupported account operation';
    end case;
  end if;
  -- Terminal actions retain the original Auth identity and clinical foreign keys. Ban the
  -- identity and revoke native sessions as well as the app's independent cutoff.
  if operation in ('delete','cancel') then
    update auth.users set banned_until=greatest(coalesce(banned_until,now()),now()+interval '100 years'),confirmation_token='',recovery_token='' where id=target;
    delete from auth.one_time_tokens where user_id=target;
  end if;
  if operation in ('delete','cancel','suspend','revoke') then
    delete from auth.sessions where user_id=target;
  end if;
  insert into public.account_audit(actor_id,target_id,action) values(auth.uid(),target,operation);
end $$;
-- Edge-only bounded counters (no plaintext email or IP stored). Fixed window.
create function public.account_rate_allow(bucket_key text, max_attempts int, seconds_window int) returns boolean language plpgsql security definer set search_path='' as $$
declare n int;
begin
  insert into public.account_rate_limits as r(bucket,started_at,attempts) values(bucket_key,now(),1)
  on conflict(bucket) do update set attempts=case when r.started_at<=now()-make_interval(secs=>seconds_window) then 1 else least(r.attempts,1000000)+1 end,
    started_at=case when r.started_at<=now()-make_interval(secs=>seconds_window) then now() else r.started_at end returning attempts into n;
  return n<=max_attempts;
end $$;
-- Edge-only invitation finalization; cannot modify an existing approved account.
create function public.account_finish_invite(actor uuid,target uuid,display_name text,requested_role public.app_role) returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(80352020);
  if not exists(select 1 from public.profiles where id=actor and role='admin' and active and activated_at is not null) then raise exception 'Administrator required'; end if;
  update public.profiles set full_name=display_name,role=requested_role where id=target and account_status='pending' and activated_at is null;
  if not found then raise exception 'Invitation needs administrator review'; end if;
  insert into public.account_audit(actor_id,target_id,action) values(actor,target,'invite_sent');
end $$;
create function public.account_mail_target(search_email text default null, search_id uuid default null) returns table(id uuid,email text,account_status text,activated_at timestamptz)
language sql stable security definer set search_path='' as $$
  select u.id,u.email::text,p.account_status,p.activated_at from auth.users u left join public.profiles p on p.id=u.id
  where (search_email is not null and lower(u.email)=lower(search_email)) or (search_id is not null and u.id=search_id);
$$;
revoke all on function public.account_mail_target(text,uuid) from public,anon,authenticated;
grant execute on function public.account_mail_target(text,uuid) to service_role;
create function public.account_audit_list() returns setof public.account_audit language plpgsql stable security definer set search_path='' as $$
begin
  if public.current_app_role() is distinct from 'admin' then raise exception 'Administrator required'; end if;
  return query select * from public.account_audit order by at desc,id desc limit 100;
end $$;
revoke all on function public.password_session_id(),public.account_session_valid(),public.account_touch(boolean),public.account_logout(),public.account_list(),public.account_manage(uuid,text,public.app_role),public.account_audit_list(),public.account_rate_allow(text,int,int),public.account_finish_invite(uuid,uuid,text,public.app_role),public.lock_account_changes(),public.account_password_changed(),public.guard_profile_update() from public,anon,authenticated;
grant execute on function public.account_session_valid(),public.account_touch(boolean),public.account_logout(),public.account_list(),public.account_manage(uuid,text,public.app_role),public.account_audit_list() to authenticated;
grant execute on function public.account_rate_allow(text,int,int),public.account_finish_invite(uuid,uuid,text,public.app_role) to service_role;
grant insert on public.account_audit to service_role;
grant usage,select on sequence public.account_audit_id_seq to service_role;
commit;
