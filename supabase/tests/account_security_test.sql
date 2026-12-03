-- Run only against a disposable local/staging Supabase DB after 001–022. Rolls back.
begin;
create function pg_temp.assert_ok(condition boolean, label text) returns void language plpgsql as $$
begin if condition is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $$;
create function pg_temp.as_user(uid uuid,sid uuid,method text,stmt text) returns text language plpgsql as $$
declare result text;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',method)))::text,true);
  set local role authenticated;
  begin
    execute stmt into result;
    reset role;
    return coalesce(nullif(result,''),'ok');
  exception when others then reset role; return 'ERROR: '||sqlerrm; end;
end $$;
do $$
declare
  admin uuid:='20000000-0000-4000-8000-000000000001';
  invitee uuid:='20000000-0000-4000-8000-000000000002';
  staff uuid:='20000000-0000-4000-8000-000000000003';
  missing uuid:='20000000-0000-4000-8000-000000000004';
  cancelled uuid:='20000000-0000-4000-8000-000000000005';
  staff2 uuid:='20000000-0000-4000-8000-000000000006';
  pid uuid:='20000000-0000-4000-8000-000000000010';
  new_sid uuid:='20000000-0000-4000-8000-000000000020';
  now_time timestamptz:=clock_timestamp();
  r text;
begin
  insert into auth.users(id,email,encrypted_password,email_confirmed_at) values
    (admin,'auth-admin@test.local','fake-hash',now()),(staff,'auth-staff@test.local','fake-hash',now()),
    (missing,'auth-missing@test.local','fake-hash',now()),(staff2,'auth-staff2@test.local','fake-hash',now()),
    (invitee,'auth-invite@test.local',null,null),(cancelled,'auth-cancel@test.local',null,null);
  update public.profiles set role='admin',account_status='approved',active=true where id=admin;
  update public.profiles set account_status='approved',active=true where id in (staff,staff2);
  -- Simulate GoTrue's generated temporary password followed by email verification.
  update auth.users set encrypted_password='temporary-random-hash' where id=invitee;
  update auth.users set email_confirmed_at=now() where id=invitee;
  perform pg_temp.assert_ok((select activated_at is null from public.profiles where id=invitee),'opening an invite is not password activation');
  delete from public.profiles where id=missing;
  insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,clock_timestamp(),clock_timestamp() from auth.users where id in (admin,staff,invitee,staff2);
  insert into public.patients(id,bht,full_name,ward,created_by) values(pid,'AUTH-TEST-001','Authentication test patient','Test ward',staff);
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password','select public.account_touch(true)')='true','password session registers');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'otp','select public.account_touch(true)')='false','OTP cannot enroll even for active account');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'otp',format('select count(*) from public.patients where id=%L',pid))='0','OTP cannot read clinical row');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password','select public.account_touch(true)')='true','staff password session registers');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password',format('select count(*) from public.patients where id=%L',pid))='1','staff can read existing record');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'otp',format('select count(*) from public.patients where id=%L',pid))='0','changing AMR to OTP denies even registered session ID');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password','select public.account_list()') like 'ERROR:%','non-admin cannot list auth emails');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_manage(%L,''approve'')',invitee))='ok','administrator approves invitee separately');
  perform pg_temp.assert_ok((select active and activated_at is null from public.profiles where id=invitee),'approval does not activate');
  update auth.users set encrypted_password='new-user-selected-password-hash' where id=invitee;
  perform pg_temp.assert_ok((select activated_at is not null from public.profiles where id=invitee),'post-confirmation password change activates');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_manage(%L,''repair'')',missing))='ok','admin repairs missing profile');
  perform pg_temp.assert_ok((select role='nurse' and not active and account_status='pending' from public.profiles where id=missing),'repaired profile is least privilege');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_manage(%L,''cancel'')',cancelled))='ok','admin cancels unactivated invite');
  perform pg_temp.assert_ok((select account_status='cancelled' and not active from public.profiles where id=cancelled),'cancelled profile remains');
  perform pg_temp.assert_ok((select banned_until>now() from auth.users where id=cancelled),'cancelled identity is banned');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password',format('select public.account_permanent_delete(%L,''DELETE'')',cancelled)) like 'ERROR:%','valid non-admin session cannot permanently delete');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password','select public.account_deleted_list()') like 'ERROR:%','non-admin cannot view deleted accounts archive');
  -- Keep the created patient and ID when retiring staff.
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_manage(%L,''delete'')',staff))='ok','admin retires active account');
  perform pg_temp.assert_ok((select created_by=staff from public.patients where id=pid),'clinical attribution remains');
  perform pg_temp.assert_ok((select count(*)=1 from auth.users where id=staff),'Auth user ID remains');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password','select public.account_touch(true)')='false','retired old token cannot enroll');
  perform pg_temp.assert_ok(pg_temp.as_user(staff2,staff2,'password','select public.account_touch(true)')='true','second staff session registers');
  update public.account_sessions set last_activity=now()-interval '6 minutes' where id=staff2;
  perform pg_temp.assert_ok(pg_temp.as_user(staff2,staff2,'password','select public.account_touch(true)')='false','expired idle session cannot be revived');
  insert into auth.sessions(id,user_id,created_at,updated_at) values(new_sid,staff2,clock_timestamp(),clock_timestamp());
  perform pg_temp.assert_ok(pg_temp.as_user(staff2,new_sid,'password','select public.account_touch(true)')='true','new password session works');
  update public.account_sessions set started_at=now()-interval '13 hours',last_activity=now() where id=new_sid;
  perform pg_temp.assert_ok(pg_temp.as_user(staff2,new_sid,'password','select public.account_session_valid()')='false','absolute expiry enforced');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_manage(%L,''revoke'')',staff2))='ok','admin revokes sessions');
  perform pg_temp.assert_ok(not exists(select 1 from auth.sessions where user_id=staff2),'native sessions removed');
  -- Server-side counter has independent permissions.
  perform pg_temp.assert_ok(public.account_rate_allow('fixture-rate',2,60),'first rate allowance');
  perform pg_temp.assert_ok(public.account_rate_allow('fixture-rate',2,60),'second rate allowance');
  perform pg_temp.assert_ok(not public.account_rate_allow('fixture-rate',2,60),'third rate request denied');
  perform pg_temp.assert_ok(pg_temp.as_user(staff2,new_sid,'password','select public.account_rate_allow(''x'',1000,1)') like 'ERROR:%','rate limiter not writable by authenticated users');
  -- Last-admin self guard applies in RPC and direct DB guard protects sole admin.
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_manage(%L,''delete'')',admin)) like 'ERROR:%','self retirement forbidden');
  if not exists(select 1 from public.profiles where id<>admin and role='admin' and active and activated_at is not null) then
    begin
      update public.profiles set account_status='suspended',active=false where id=admin;
      raise exception 'FAIL: last administrator was removed';
    exception when others then
      if sqlerrm not like 'The last active administrator%' then raise; end if;
      raise notice 'PASS: last administrator guarded even for trusted SQL';
    end;
  else raise notice 'SKIP: last-admin direct guard (other active admins present; use fresh local DB)'; end if;
  perform pg_temp.assert_ok((select count(*)>0 from public.account_audit where target_id=staff),'account audit records lifecycle operations');
  -- The new operation removes the actual Auth identity, unlike the old retirement RPC.
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_permanent_delete(%L,''wrong'')',staff)) like 'ERROR:%','confirmation is enforced on server');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_permanent_delete(%L,''DELETE'')',admin)) like 'ERROR:%','self permanent deletion forbidden');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_permanent_delete(%L,''DELETE'')',staff2)) like 'ERROR:%','active account must be suspended first');
  perform pg_temp.assert_ok(pg_temp.as_user(staff2,new_sid,'password',format('select public.account_permanent_delete(%L,''DELETE'')',staff)) like 'ERROR:%','non-admin permanent deletion forbidden');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_permanent_delete(%L,''DELETE'')',staff))='ok','retired Auth account is permanently deleted');
  perform pg_temp.assert_ok(not exists(select 1 from auth.users where id=staff),'Auth identity removed');
  perform pg_temp.assert_ok(not exists(select 1 from auth.sessions where user_id=staff),'native sessions removed');
  perform pg_temp.assert_ok(not exists(select 1 from auth.one_time_tokens where user_id=staff),'outstanding tokens removed');
  perform pg_temp.assert_ok((select auth_user_id is null and not active and account_status='deleted' from public.profiles where id=staff),'historical profile disconnected');
  perform pg_temp.assert_ok((select created_by=staff from public.patients where id=pid),'patient attribution survives permanent deletion');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select count(*) from public.account_list() where id=%L',staff))='0','deleted account absent from Team RPC');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select count(*) from public.account_deleted_list() where id=%L',staff))='1','permanently deleted account appears in archive');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select count(*) from public.account_deleted_list() where id=%L',cancelled))='0','cancelled but not deleted account excluded from archive');
  perform pg_temp.assert_ok(pg_temp.as_user(staff,staff,'password','select public.account_session_valid()')='false','old access token cannot read clinical data');
  perform pg_temp.assert_ok(pg_temp.as_user(admin,admin,'password',format('select public.account_permanent_delete(%L,''DELETE'')',cancelled))='ok','cancelled invite can be deleted');
  perform pg_temp.assert_ok(exists(select 1 from public.account_audit where target_id=staff and action='permanent_delete'),'permanent deletion audited');
  -- Reusing an email creates a new pending identity; old clinical attribution is not reassigned.
  insert into auth.users(id,email,encrypted_password,email_confirmed_at) values ('20000000-0000-4000-8000-000000000030','auth-staff@test.local',null,null);
  perform pg_temp.assert_ok((select account_status='pending' and not active and auth_user_id=id from public.profiles where id='20000000-0000-4000-8000-000000000030'),'new identity starts pending');
  perform pg_temp.assert_ok((select created_by=staff from public.patients where id=pid),'re-invitation does not inherit old attribution');
  if not exists(select 1 from public.profiles where id<>admin and role='admin' and active and activated_at is not null) then
    begin
      delete from auth.users where id=admin;
      raise exception 'FAIL: sole administrator Auth identity removed';
    exception when others then
      if sqlerrm not like 'The last active administrator%' then raise; end if;
      raise notice 'PASS: direct Auth deletion protects last administrator';
    end;
  end if;
  raise notice 'ACCOUNT SECURITY AND PERMANENT DELETION TESTS PASSED';
end $$;
rollback;
