-- Who can read what (PRD sections 4 and 12).
-- The app connects as brandsway_app. That user cannot bypass these rules and
-- has no permission to write to any table: every change goes through a function.

revoke all on schema public from public;
grant usage on schema public, app to brandsway_app;
alter default privileges in schema app revoke execute on functions from public;
alter default privileges revoke execute on functions from public;
revoke execute on all functions in schema app from public;

-- The signed-in member, set by the server at the start of each transaction.
-- Returns null when the member is deactivated, so access stops at once.
create function app.me() returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id from profiles p
  where p.id = nullif(current_setting('app.profile_id', true), '')::uuid and p.is_active
$$;

create function app.my_agency() returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select agency_id from profiles where id = app.me()
$$;

create function app.has_role(variadic wanted member_role[]) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from user_roles where profile_id = app.me() and role = any(wanted))
$$;

-- True when a creator has at least one post for this client.
create function app.works_for_client(target uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.has_role('creator')
     and exists (select 1 from posts where client_id = target and assignee_id = app.me())
$$;

create function app.client_of_cycle(target uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select client_id from cycles where id = target
$$;

grant execute on function app.me(), app.my_agency(), app.has_role(member_role[]),
  app.works_for_client(uuid), app.client_of_cycle(uuid) to brandsway_app;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, brandsway_app', t);
  end loop;
end $$;

-- accounts, sessions, account_tokens, login_attempts: no grants and no policies on purpose.

grant select on agencies, user_roles, clients, package_items, client_billing, cycles, cycle_items,
  cycle_billing, payments, posts, post_versions, post_comments, approval_link_posts,
  notifications, activity_log to brandsway_app;
-- Phone numbers and link hashes are left out of these column lists.
grant select (id, agency_id, full_name, job_title, is_active, created_at, updated_at)
  on profiles to brandsway_app;
grant select (id, agency_id, client_id, expires_at, revoked_at, created_by, created_at, updated_at)
  on approval_links to brandsway_app;

-- (select ...) makes PostgreSQL work each check out once per query, not once per row.
create policy read_own_agency on agencies for select to brandsway_app
  using (id = (select app.my_agency()));

create policy read_colleagues on profiles for select to brandsway_app
  using (agency_id = (select app.my_agency()));

create policy read_roles on user_roles for select to brandsway_app
  using (agency_id = (select app.my_agency())
    and (profile_id = (select app.me()) or (select app.has_role('owner', 'manager'))));

-- Creators get basic client details from app.client_basics(), not from this table.
create policy read_clients on clients for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'hr', 'manager')));

create policy read_packages on package_items for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'hr', 'manager')));

create policy read_cycles on cycles for select to brandsway_app
  using (agency_id = (select app.my_agency())
    and ((select app.has_role('owner', 'hr', 'manager')) or app.works_for_client(client_id)));

create policy read_cycle_items on cycle_items for select to brandsway_app
  using (agency_id = (select app.my_agency())
    and ((select app.has_role('owner', 'hr', 'manager'))
      or app.works_for_client(app.client_of_cycle(cycle_id))));

create policy finance_only on client_billing for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'hr')));
create policy finance_only on cycle_billing for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'hr')));
create policy finance_only on payments for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'hr')));

create policy read_posts on posts for select to brandsway_app
  using (agency_id = (select app.my_agency())
    and ((select app.has_role('owner', 'manager'))
      or ((select app.has_role('creator')) and assignee_id = (select app.me()))));

-- These follow the post: if you cannot read the post, you cannot read them.
create policy read_with_post on post_versions for select to brandsway_app
  using (agency_id = (select app.my_agency()) and exists (select 1 from posts p where p.id = post_id));
create policy read_with_post on post_comments for select to brandsway_app
  using (agency_id = (select app.my_agency()) and exists (select 1 from posts p where p.id = post_id));

create policy read_links on approval_links for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'manager')));
create policy read_link_posts on approval_link_posts for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (select app.has_role('owner', 'manager')));

create policy read_own on notifications for select to brandsway_app
  using (recipient_id = (select app.me()));

create policy read_activity on activity_log for select to brandsway_app
  using (agency_id = (select app.my_agency()) and (
    (select app.has_role('owner'))
    or ((select app.has_role('hr')) and entity_type in ('client', 'cycle', 'payment'))
    or ((select app.has_role('manager')) and not is_financial and entity_type in ('client', 'cycle', 'post'))
    or ((select app.has_role('creator')) and not is_financial and entity_type = 'post'
        and exists (select 1 from posts p where p.id = entity_id))));

-- Clients the member may see, without contact details. Safe for every role.
create function app.client_basics()
returns table (id uuid, name text, logo_url text, platforms text[], brand_colors text[],
               drive_folder_url text, status client_status)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.id, c.name, c.logo_url, c.platforms, c.brand_colors, c.drive_folder_url, c.status
  from clients c
  where c.agency_id = app.my_agency()
    and (app.has_role('owner', 'hr', 'manager') or app.works_for_client(c.id))
$$;
grant execute on function app.client_basics() to brandsway_app;
