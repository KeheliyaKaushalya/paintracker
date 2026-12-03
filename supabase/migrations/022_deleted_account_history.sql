begin;
-- Read-only administrator archive of actual Auth deletions, not retired logins.
-- Migration 021 records every deletion, including a deletion from the Dashboard.
create function public.account_deleted_list()
returns table(id uuid, full_name text, role public.app_role, deleted_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  return query
    select d.target_id, p.full_name, p.role, d.at
    from (
      select distinct on (a.target_id) a.target_id, a.at
      from public.account_audit a
      where a.action='permanent_delete' and a.target_id is not null
      order by a.target_id, a.at desc, a.id desc
    ) d
    left join public.profiles p on p.id=d.target_id
    where not exists (select 1 from auth.users u where u.id=d.target_id)
    order by d.at desc, d.target_id;
end $$;
revoke all on function public.account_deleted_list() from public,anon,authenticated;
grant execute on function public.account_deleted_list() to authenticated;
commit;
