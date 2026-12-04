begin;
-- One parent per date/template; unlimited members, each with its own historical profile FK.
create table public.shift_assignment_members (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.shift_assignments(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete restrict,
  external_name text,
  constraint shift_member_identity check (
    (profile_id is not null and external_name is null) or
    (profile_id is null and external_name is not null and length(trim(external_name)) > 0)
  )
);
create unique index shift_member_profile_unique on public.shift_assignment_members(assignment_id, profile_id) where profile_id is not null;
create unique index shift_member_external_unique on public.shift_assignment_members(assignment_id, lower(trim(external_name))) where external_name is not null;
create index shift_member_profile_lookup on public.shift_assignment_members(profile_id);
-- Backfill without touching parent IDs, assigned_by, notes or timestamps.
insert into public.shift_assignment_members(assignment_id, profile_id, external_name)
select id, assignee_id, case when assignee_id is null then trim(assignee_name) end
from public.shift_assignments where assignee_id is not null or nullif(trim(assignee_name),'') is not null;
alter table public.shift_assignment_members enable row level security;
revoke all on public.shift_assignment_members from public, anon, authenticated;
grant select on public.shift_assignment_members to authenticated;
create policy shift_members_read on public.shift_assignment_members for select to authenticated using (public.is_active_user());
create trigger audit_shift_members after insert or update or delete on public.shift_assignment_members for each row execute function public.audit();
-- Old clients must not overwrite a multi-staff roster via the old single-assignee API.
revoke insert, update, delete on public.shift_assignments from public, anon, authenticated;
drop policy shift_asg_write on public.shift_assignments;
drop policy shift_asg_upd on public.shift_assignments;
create or replace function public.stamp_shift_assignment() returns trigger language plpgsql set search_path='' as $$
begin new.assigned_by := auth.uid(); new.updated_at := clock_timestamp(); return new; end $$;
-- Serialize template mutations with roster writes. Used templates are immutable except for visibility.
create function public.lock_shift_templates() returns trigger language plpgsql set search_path='' as $$
begin perform pg_advisory_xact_lock(80352023); return null; end $$;
create trigger shift_template_lock before insert or update or delete on public.shift_templates for each statement execute function public.lock_shift_templates();
create function public.protect_shift_template_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (new.name,new.start_time,new.end_time) is distinct from (old.name,old.start_time,old.end_time)
     and exists(select 1 from public.shift_assignments where template_id=old.id) then
    raise exception 'This template has roster history. Create a new version instead.';
  end if;
  return new;
end $$;
create trigger shift_template_history before update on public.shift_templates for each row execute function public.protect_shift_template_history();

create function public.save_shift_roster(p_date date,p_template uuid,p_staff uuid[],p_external text[],p_note text,p_expected_updated_at timestamptz,p_allow_overlap boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare a public.shift_assignments%rowtype; t public.shift_templates%rowtype; ids uuid[]; names text[]; result uuid;
begin
  -- Match account management's lock order; do not assign suspended/deleted accounts.
  perform pg_advisory_xact_lock(80352020);
  perform pg_advisory_xact_lock(80352023);
  if public.is_active_user() is not true then raise exception 'An active account is required.' using errcode='42501'; end if;
  if p_date is null or p_template is null then raise exception 'Choose a date and shift.'; end if;
  select * into t from public.shift_templates where id=p_template;
  if not found then raise exception 'Shift template not found.'; end if;
  select * into a from public.shift_assignments where shift_date=p_date and template_id=p_template for update;
  if a.updated_at is distinct from p_expected_updated_at then raise exception 'Roster changed. Close this editor, refresh and try again.' using errcode='40001'; end if;
  if not t.active and a.id is null then raise exception 'Archived templates cannot be used for new assignments.'; end if;
  ids := coalesce(p_staff,array[]::uuid[]);
  names := array(select trim(n) from unnest(coalesce(p_external,array[]::text[])) n);
  if exists(select 1 from unnest(ids) i where i is null) or cardinality(ids)<>(select count(distinct i) from unnest(ids) i) then raise exception 'Duplicate or invalid staff selection.'; end if;
  if exists(select 1 from unnest(names) n where n is null or length(n) not between 1 and 200) or cardinality(names)<>(select count(distinct lower(n)) from unnest(names) n) then raise exception 'Duplicate or invalid external name.'; end if;
  if length(coalesce(p_note,''))>2000 then raise exception 'Shift note must be at most 2000 characters.'; end if;
  if exists(select 1 from unnest(ids) i where not exists(select 1 from public.profiles p where p.id=i and p.active and p.activated_at is not null) and not exists(select 1 from public.shift_assignment_members m where m.assignment_id=a.id and m.profile_id=i)) then raise exception 'Only approved, activated staff can be newly assigned.'; end if;
  if not coalesce(p_allow_overlap,false) and exists(
    select 1 from public.shift_assignments other
    join public.shift_templates ot on ot.id=other.template_id
    join public.shift_assignment_members m on m.assignment_id=other.id
    where other.id is distinct from a.id and other.shift_date between p_date-1 and p_date+1
      and (m.profile_id=any(ids) or (m.external_name is not null and lower(trim(m.external_name)) in (select lower(n) from unnest(names) n)))
      and (p_date+t.start_time) < (other.shift_date+ot.end_time + case when ot.end_time<=ot.start_time then interval '1 day' else interval '0' end)
      and (other.shift_date+ot.start_time) < (p_date+t.end_time + case when t.end_time<=t.start_time then interval '1 day' else interval '0' end)
  ) then raise exception 'Overlapping staff assignments. Review the roster and explicitly allow overlaps if intended.' using errcode='P0001'; end if;
  -- Keep old single-assignee fields as compatibility summaries, not authoritative data.
  insert into public.shift_assignments(shift_date,template_id,assignee_id,assignee_name,note)
  values(p_date,p_template,ids[1],case when cardinality(ids)=0 then names[1] end,nullif(trim(p_note),''))
  on conflict(shift_date,template_id) do update set assignee_id=excluded.assignee_id,assignee_name=excluded.assignee_name,note=excluded.note
  returning id into result;
  delete from public.shift_assignment_members m where m.assignment_id=result and
    not ((m.profile_id is not null and m.profile_id=any(ids)) or (m.external_name is not null and m.external_name=any(names)));
  insert into public.shift_assignment_members(assignment_id,profile_id) select result,i from unnest(ids) i on conflict do nothing;
  insert into public.shift_assignment_members(assignment_id,external_name) select result,n from unnest(names) n on conflict do nothing;
  return result;
end $$;
revoke all on function public.save_shift_roster(date,uuid,uuid[],text[],text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.save_shift_roster(date,uuid,uuid[],text[],text,timestamptz,boolean) to authenticated;
-- Return one atomic roster snapshot, rather than silently truncating embedded members
-- at the PostgREST row limit. The caller's RLS still applies; date windows are bounded.
create function public.read_shift_roster(p_from date,p_to date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if public.is_active_user() is not true then raise exception 'An active account is required.' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>62 then raise exception 'Choose a valid roster date range.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('shift_assignment_members',coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from public.shift_assignment_members m where m.assignment_id=a.id),'[]'::jsonb)) order by a.shift_date,a.template_id)
    from public.shift_assignments a where a.shift_date between p_from and p_to),'[]'::jsonb);
end $$;
revoke all on function public.read_shift_roster(date,date) from public,anon,authenticated;
grant execute on function public.read_shift_roster(date,date) to authenticated;

-- Editing used templates creates a new version; existing scheduled shifts retain original times.
create function public.revise_shift_template(p_id uuid,p_name text,p_start time,p_end time) returns uuid
language plpgsql security definer set search_path='' as $$
declare t public.shift_templates%rowtype; result uuid;
begin
  perform pg_advisory_xact_lock(80352020);
  perform pg_advisory_xact_lock(80352023);
  if public.current_app_role() is distinct from 'admin' then raise exception 'Administrator required.' using errcode='42501'; end if;
  if nullif(trim(p_name),'') is null or length(trim(p_name))>100 or p_start is null or p_end is null then raise exception 'Enter valid shift details.'; end if;
  select * into t from public.shift_templates where id=p_id for update;
  if not found then raise exception 'Template not found.'; end if;
  if (t.name,t.start_time,t.end_time)=(trim(p_name),p_start,p_end) then return t.id; end if;
  if exists(select 1 from public.shift_assignments where template_id=p_id) then
    update public.shift_templates set active=false where id=p_id;
    insert into public.shift_templates(name,start_time,end_time,active) values(trim(p_name),p_start,p_end,t.active) returning id into result;
  else
    update public.shift_templates set name=trim(p_name),start_time=p_start,end_time=p_end where id=p_id returning id into result;
  end if;
  return result;
end $$;
revoke all on function public.revise_shift_template(uuid,text,time,time) from public,anon,authenticated;
grant execute on function public.revise_shift_template(uuid,text,time,time) to authenticated;
-- Parent update already emits realtime for every roster change; include membership for direct trusted maintenance.
alter publication supabase_realtime add table public.shift_assignment_members;
commit;
