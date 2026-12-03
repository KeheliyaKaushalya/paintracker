begin;
-- Preserve clinical attribution, while allowing the actual login identity to be deleted.
-- Fail closed on an unexpected schema instead of cascading clinical records.
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.profiles'::regclass and confrelid='auth.users'::regclass and conname='profiles_id_fkey' and contype='f' and confdeltype='c') then
    raise exception 'Unexpected profiles Auth foreign key; inspect before applying 021.';
  end if;
  if not has_table_privilege(current_user,'auth.users','REFERENCES') or not has_table_privilege(current_user,'auth.users','DELETE') or not has_table_privilege(current_user,'auth.users','TRIGGER') then
    raise exception 'Migration owner lacks Auth deletion/trigger privileges.';
  end if;
  if not exists(select 1 from pg_constraint where contype='f' and conrelid='auth.identities'::regclass and confrelid='auth.users'::regclass and confdeltype='c') or not exists(select 1 from pg_constraint where contype='f' and conrelid='auth.sessions'::regclass and confrelid='auth.users'::regclass and confdeltype='c') then
    raise exception 'Expected Auth identity/session cascades missing; inspect before applying 021.';
  end if;
  if exists(select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace join pg_class r on r.oid=c.confrelid join pg_namespace rn on rn.oid=r.relnamespace where c.contype='f' and rn.nspname='auth' and n.nspname<>'auth' and c.confdeltype in ('c','n','d') and not(c.conrelid='public.profiles'::regclass and c.conname='profiles_id_fkey')) then
    raise exception 'Unexpected cascading Auth foreign key outside auth; inspect before applying 021.';
  end if;
end $$;
-- The historical ID remains immutable. The separate FK still enforces a real Auth
-- identity for every live profile. Deleted historical profiles can have no Auth link.
alter table public.profiles add column auth_user_id uuid;
update public.profiles set auth_user_id=id;
alter table public.profiles add constraint profiles_auth_user_id_fkey foreign key(auth_user_id) references auth.users(id) on delete restrict;
alter table public.profiles add constraint profiles_auth_link_consistency check (
  (auth_user_id is not null and auth_user_id=id) or
  (auth_user_id is null and account_status='deleted' and not active)
);
create unique index profiles_auth_user_id_unique on public.profiles(auth_user_id) where auth_user_id is not null;
alter table public.profiles drop constraint profiles_id_fkey;
create function public.profile_link_auth_identity() returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.auth_user_id := new.id;
  return new;
end $$;
create trigger profiles_link_auth_identity before insert on public.profiles for each row execute function public.profile_link_auth_identity();
revoke all on function public.profile_link_auth_identity() from public,anon,authenticated;

-- Serialize Auth removals with the existing last-admin/account-state guard.
create trigger auth_users_account_delete_lock before delete on auth.users for each statement execute function public.lock_account_changes();
create function public.preserve_deleted_staff() returns trigger language plpgsql security definer set search_path='' as $$
declare owns_objects boolean;
begin
  -- Do not delete Storage files or let future custom cascades remove app data.
  if exists(select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace join pg_class r on r.oid=c.confrelid join pg_namespace rn on rn.oid=r.relnamespace where c.contype='f' and rn.nspname='auth' and n.nspname<>'auth' and c.confdeltype in ('c','n','d')) then
    raise exception 'Unsafe cascading Auth foreign key; ask a database administrator.';
  end if;
  if to_regclass('storage.objects') is not null then
    if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='objects' and column_name='owner_id') then
      execute 'select exists(select 1 from storage.objects where owner_id::text=$1)' into owns_objects using old.id::text;
      if owns_objects then raise exception 'This account owns storage objects. Arrange an ownership review before deletion.'; end if;
    end if;
    if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='objects' and column_name='owner') then
      execute 'select exists(select 1 from storage.objects where owner::text=$1)' into owns_objects using old.id::text;
      if owns_objects then raise exception 'This account owns storage objects. Arrange an ownership review before deletion.'; end if;
    end if;
  end if;
  -- Existing profile guard enforces last-admin protection, even for Dashboard deletes.
  update public.profiles set active=false,account_status='deleted',suspended_from=null,
    auth_user_id=null,sessions_valid_after=clock_timestamp() where id=old.id;
  update public.account_sessions set revoked=true where user_id=old.id;
  insert into public.account_audit(actor_id,target_id,action,details)
    values(auth.uid(),old.id,'permanent_delete',jsonb_build_object('historical_profile_retained',exists(select 1 from public.profiles where id=old.id)));
  return old;
end $$;
create trigger auth_users_preserve_staff before delete on auth.users for each row execute function public.preserve_deleted_staff();
revoke all on function public.preserve_deleted_staff() from public,anon,authenticated;

-- A single transaction: recheck admin/session, lock state, require exact confirmation,
-- revoke native sessions/tokens, then remove the actual Auth row. Any failure rolls back.
create function public.account_permanent_delete(target uuid, confirmation text) returns void
language plpgsql security definer set search_path='' as $$
declare p public.profiles%rowtype;
begin
  perform pg_advisory_xact_lock(80352020);
  if public.current_app_role() is distinct from 'admin' then raise exception 'Administrator required' using errcode='42501'; end if;
  if target is null or target=auth.uid() then raise exception 'You cannot delete your own account.'; end if;
  if confirmation is distinct from 'DELETE' then raise exception 'Type DELETE to confirm.'; end if;
  select * into p from public.profiles where id=target for update;
  if not found then raise exception 'Repair the missing profile before deletion.'; end if;
  if p.account_status not in ('suspended','cancelled','deleted') then raise exception 'Suspend the account or cancel its invitation before permanent deletion.'; end if;
  if not exists(select 1 from auth.users where id=target) then raise exception 'Account already removed. Refresh Team.'; end if;
  -- The same lock protects concurrent approval, role changes and removal.
  delete from auth.one_time_tokens where user_id=target;
  delete from auth.sessions where user_id=target;
  delete from auth.users where id=target;
  if not found then raise exception 'Account not found.'; end if;
end $$;
revoke all on function public.account_permanent_delete(uuid,text) from public,anon,authenticated;
grant execute on function public.account_permanent_delete(uuid,text) to authenticated;
commit;
