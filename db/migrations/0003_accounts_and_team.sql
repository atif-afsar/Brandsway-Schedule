-- Login, sessions, one-time links and team management.
-- Functions raise a short code (for example LAST_OWNER) that the app turns into plain English.

create function app.fail(code text) returns void language plpgsql as $$
begin
  raise exception '%', code using errcode = 'P0001';
end $$;

create function app.log(p_entity_type text, p_entity_id uuid, p_client_id uuid, p_action text,
                        p_old jsonb, p_new jsonb, p_financial boolean default false) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into activity_log (agency_id, actor_id, actor_label, entity_type, entity_id, client_id,
                            action, old_value, new_value, is_financial)
  select agency_id, id, full_name, p_entity_type, p_entity_id, p_client_id, p_action, p_old, p_new, p_financial
  from profiles where id = app.me()
$$;

-- Login ---------------------------------------------------------------------

create function app.login_lookup(p_email text, p_ip text)
returns table (profile_id uuid, password_hash text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if (select count(*) from login_attempts a where a.created_at > now() - interval '15 minutes'
        and a.email = p_email and a.ip = p_ip) >= 5
     or (select count(*) from login_attempts a where a.created_at > now() - interval '15 minutes'
        and a.ip = p_ip) >= 30
     or (select count(*) from login_attempts a where a.created_at > now() - interval '15 minutes'
        and a.email = p_email) >= 20 then
    perform app.fail('TOO_MANY_ATTEMPTS');
  end if;
  return query
    select p.id, a.password_hash from accounts a join profiles p on p.user_id = a.id
    where a.email = p_email and p.is_active;
end $$;

create function app.login_failed(p_email text, p_ip text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from login_attempts where created_at < now() - interval '1 day';
  insert into login_attempts (email, ip) values (left(p_email, 254), left(p_ip, 64));
$$;

create function app.session_start(p_profile uuid, p_token_hash bytea) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  delete from sessions where expires_at < now();
  insert into sessions (agency_id, profile_id, token_hash, expires_at)
  select agency_id, id, p_token_hash, now() + interval '30 days'
  from profiles where id = p_profile and is_active;
  if not found then perform app.fail('NOT_ACTIVE'); end if;
  delete from login_attempts where email =
    (select a.email from accounts a join profiles p on p.user_id = a.id where p.id = p_profile);
end $$;

create function app.session_member(p_token_hash bytea)
returns table (id uuid, full_name text, job_title text, email text, roles member_role[], agency_name text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id, p.full_name, p.job_title, a.email,
         array(select r.role from user_roles r where r.profile_id = p.id order by r.role), g.name
  from sessions s
  join profiles p on p.id = s.profile_id and p.is_active
  join accounts a on a.id = p.user_id
  join agencies g on g.id = p.agency_id
  where s.token_hash = p_token_hash and s.expires_at > now()
$$;

create function app.session_end(p_token_hash bytea) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from sessions where token_hash = p_token_hash
$$;

create function app.my_password_hash() returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select a.password_hash from accounts a join profiles p on p.user_id = a.id where p.id = app.me()
$$;

-- Changing your password signs out your other devices.
create function app.password_change(p_password_hash text, p_keep_session bytea) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.me() is null then perform app.fail('FORBIDDEN'); end if;
  update accounts set password_hash = p_password_hash
    where id = (select user_id from profiles where id = app.me());
  delete from sessions where profile_id = app.me() and token_hash <> p_keep_session;
end $$;

-- One-time links ------------------------------------------------------------

create function app.link_info(p_token_hash bytea)
returns table (kind token_kind, full_name text, email text, agency_name text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.kind, p.full_name, a.email, g.name
  from account_tokens t
  join profiles p on p.id = t.profile_id and p.is_active
  join accounts a on a.id = p.user_id
  join agencies g on g.id = p.agency_id
  where t.token_hash = p_token_hash and t.used_at is null and t.expires_at > now()
$$;

create function app.link_use(p_token_hash bytea, p_password_hash text, p_session_hash bytea) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare member uuid;
begin
  update account_tokens t set used_at = now()
    from profiles p
    where t.token_hash = p_token_hash and t.used_at is null and t.expires_at > now()
      and p.id = t.profile_id and p.is_active
    returning t.profile_id into member;
  if member is null then perform app.fail('LINK_EXPIRED'); end if;
  update accounts set password_hash = p_password_hash
    where id = (select user_id from profiles where id = member);
  delete from sessions where profile_id = member;
  perform app.session_start(member, p_session_hash);
end $$;

-- Team (owner only) ---------------------------------------------------------

create function app.need_owner() returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.has_role('owner') then perform app.fail('FORBIDDEN'); end if;
end $$;

create function app.member_snapshot(p_profile uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('full_name', p.full_name, 'email', a.email, 'job_title', p.job_title,
    'phone', p.phone, 'is_active', p.is_active,
    'roles', (select coalesce(jsonb_agg(r.role order by r.role), '[]') from user_roles r where r.profile_id = p.id))
  from profiles p join accounts a on a.id = p.user_id where p.id = p_profile
$$;

create function app.team_list()
returns table (id uuid, full_name text, email text, job_title text, phone text, is_active boolean,
               has_joined boolean, link_expires_at timestamptz, roles member_role[], created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.need_owner();
  return query
    select p.id, p.full_name, a.email, p.job_title, p.phone, p.is_active, a.password_hash is not null,
      (select max(t.expires_at) from account_tokens t
        where t.profile_id = p.id and t.used_at is null and t.expires_at > now()),
      array(select r.role from user_roles r where r.profile_id = p.id order by r.role), p.created_at
    from profiles p join accounts a on a.id = p.user_id
    where p.agency_id = app.my_agency()
    order by p.is_active desc, lower(p.full_name);
end $$;

create function app.set_roles(p_profile uuid, p_roles member_role[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(cardinality(p_roles), 0) = 0 then perform app.fail('ROLE_REQUIRED'); end if;
  delete from user_roles where profile_id = p_profile and role <> all(p_roles);
  insert into user_roles (agency_id, profile_id, role)
    select p.agency_id, p.id, r from profiles p, unnest(p_roles) r where p.id = p_profile
    on conflict (profile_id, role) do nothing;
end $$;

-- An agency must always keep one owner who can sign in.
create function app.need_an_owner_left() returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (
    select 1 from user_roles r join profiles p on p.id = r.profile_id join accounts a on a.id = p.user_id
    where r.role = 'owner' and p.agency_id = app.my_agency() and p.is_active and a.password_hash is not null
  ) then perform app.fail('LAST_OWNER'); end if;
end $$;

-- Locks the agency row so two owners cannot remove each other at the same moment.
create function app.lock_team_member(p_profile uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.need_owner();
  perform 1 from agencies where id = app.my_agency() for update;
  perform app.need_owner();
  if not exists (select 1 from profiles where id = p_profile and agency_id = app.my_agency())
    then perform app.fail('NOT_FOUND'); end if;
end $$;

create function app.team_invite(p_full_name text, p_email text, p_job_title text, p_phone text,
                                p_roles member_role[], p_token_hash bytea) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare account uuid; member uuid;
begin
  perform app.need_owner();
  insert into accounts (agency_id, email) values (app.my_agency(), p_email)
    on conflict (email) do nothing returning id into account;
  if account is null then perform app.fail('EMAIL_TAKEN'); end if;
  insert into profiles (agency_id, user_id, full_name, job_title, phone)
    values (app.my_agency(), account, p_full_name, p_job_title, p_phone) returning id into member;
  perform app.set_roles(member, p_roles);
  insert into account_tokens (agency_id, profile_id, kind, token_hash, expires_at, created_by)
    values (app.my_agency(), member, 'invite', p_token_hash, now() + interval '7 days', app.me());
  perform app.log('member', member, null, 'member_invited', null, app.member_snapshot(member));
  return member;
end $$;

-- A new link: an invite if they have not joined yet, otherwise a password reset.
create function app.team_new_link(p_profile uuid, p_token_hash bytea) returns token_kind
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k token_kind;
begin
  perform app.lock_team_member(p_profile);
  if not (select is_active from profiles where id = p_profile) then perform app.fail('NOT_ACTIVE'); end if;
  select case when a.password_hash is null then 'invite' else 'reset' end::token_kind into k
    from accounts a join profiles p on p.user_id = a.id where p.id = p_profile;
  update account_tokens set used_at = now() where profile_id = p_profile and used_at is null;
  insert into account_tokens (agency_id, profile_id, kind, token_hash, expires_at, created_by)
    values (app.my_agency(), p_profile, k, p_token_hash,
            now() + case k when 'invite' then interval '7 days' else interval '1 day' end, app.me());
  perform app.log('member', p_profile, null, 'member_link_created', null, jsonb_build_object('kind', k));
  return k;
end $$;

create function app.team_update(p_profile uuid, p_full_name text, p_email text, p_job_title text,
                                p_phone text, p_roles member_role[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare before jsonb;
begin
  perform app.lock_team_member(p_profile);
  before := app.member_snapshot(p_profile);
  if exists (select 1 from accounts a where a.email = p_email
             and a.id <> (select user_id from profiles where id = p_profile))
    then perform app.fail('EMAIL_TAKEN'); end if;
  update accounts set email = p_email where id = (select user_id from profiles where id = p_profile);
  update profiles set full_name = p_full_name, job_title = p_job_title, phone = p_phone where id = p_profile;
  perform app.set_roles(p_profile, p_roles);
  -- Checked by hand because app.me() may just have lost the owner role.
  perform app.need_an_owner_left();
  if before is distinct from app.member_snapshot(p_profile) then
    perform app.log('member', p_profile, null, 'member_updated', before, app.member_snapshot(p_profile));
  end if;
end $$;

create function app.team_set_active(p_profile uuid, p_active boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.lock_team_member(p_profile);
  if p_profile = app.me() then perform app.fail('CANNOT_DEACTIVATE_SELF'); end if;
  if (select is_active from profiles where id = p_profile) = p_active then return; end if;
  update profiles set is_active = p_active where id = p_profile;
  if not p_active then
    delete from sessions where profile_id = p_profile;
    update account_tokens set used_at = now() where profile_id = p_profile and used_at is null;
  end if;
  perform app.need_an_owner_left();
  perform app.log('member', p_profile, null, case when p_active then 'member_reactivated' else 'member_deactivated' end,
                  jsonb_build_object('is_active', not p_active), jsonb_build_object('is_active', p_active));
end $$;

-- Only these are callable by the app. Helpers above stay private.
revoke execute on all functions in schema app from public;
grant execute on function
  app.login_lookup(text, text), app.login_failed(text, text),
  app.session_start(uuid, bytea), app.session_member(bytea), app.session_end(bytea),
  app.my_password_hash(), app.password_change(text, bytea),
  app.link_info(bytea), app.link_use(bytea, text, bytea),
  app.team_list(), app.team_invite(text, text, text, text, member_role[], bytea),
  app.team_new_link(uuid, bytea), app.team_update(uuid, text, text, text, text, member_role[]),
  app.team_set_active(uuid, boolean)
to brandsway_app;
