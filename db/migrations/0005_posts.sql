-- Post workflow, versions, comments and live updates (PRD sections 5.3, 6.2 and 7.3 to 7.5).

-- Finds and locks a post the person may work on. Anyone else is told it does not exist.
create function app.open_post(p_post uuid, p_seen text default null) returns posts
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts;
begin
  select * into p from posts where id = p_post and agency_id = app.my_agency()
    and (app.has_role('owner', 'manager') or (app.has_role('creator') and assignee_id = app.me()))
    for update;
  if p.id is null then perform app.fail('NOT_FOUND'); end if;
  if p_seen is not null and p.updated_at <> p_seen::timestamptz then perform app.fail('STALE'); end if;
  return p;
end $$;

create function app.log_post(p posts, p_action text, p_old jsonb, p_new jsonb) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.log('post', p.id, p.client_id, p_action, p_old, p_new)
$$;

create function app.cycle_for(p_client uuid, p_date date) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare found_cycle uuid;
begin
  select id into found_cycle from cycles
    where client_id = p_client and p_date >= start_date and p_date < end_date;
  if found_cycle is null then perform app.fail('NO_CYCLE_FOR_DATE'); end if;
  return found_cycle;
end $$;

create function app.need_assignable(p_person uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_person is not null and not exists (
    select 1 from profiles p join user_roles r on r.profile_id = p.id
    where p.id = p_person and p.agency_id = app.my_agency() and p.is_active and r.role in ('owner', 'manager', 'creator')
  ) then perform app.fail('CANNOT_ASSIGN'); end if;
end $$;

create function app.post_create(p_client uuid, p_type post_type, p_date date, p_topic text, p_assignee uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts;
begin
  perform app.need_role('owner', 'manager');
  perform app.lock_client(p_client);
  perform app.need_assignable(p_assignee);
  insert into posts (agency_id, client_id, cycle_id, type, topic, publish_date, assignee_id, platforms)
    select app.my_agency(), p_client, app.cycle_for(p_client, p_date), p_type, p_topic, p_date, p_assignee, platforms
    from clients where id = p_client
    returning * into p;
  perform app.log_post(p, 'post_created', null, jsonb_build_object('publish_date', p_date, 'topic', p_topic));
  return p.id;
end $$;

-- Editing what the client is looking at, or has approved, sends the post back for a check.
create function app.back_to_review(p posts, p_confirm boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p.status not in ('sent_to_client', 'approved') then return; end if;
  if not p_confirm then perform app.fail('NEEDS_RECHECK'); end if;
  update posts set status = 'internal_review', status_changed_at = now() where id = p.id;
  perform app.log_post(p, 'status_changed', jsonb_build_object('status', p.status),
    jsonb_build_object('status', 'internal_review', 'edited', true));
end $$;

-- Writes a creative or caption. A version stays open while someone is working on it, and
-- closes once the post moves on, so what a reviewer or client saw is never overwritten.
-- Returns a picture that is no longer used, for the app to delete.
create function app.save_version(p_post uuid, p_preview text, p_asset text, p_caption text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts; v post_versions; made uuid;
begin
  select * into p from posts where id = p_post;
  select * into v from post_versions where id = p.current_version_id;
  if v.id is not null and p.status in ('idea', 'in_progress', 'changes_needed') and v.created_at >= p.status_changed_at
     and not exists (select 1 from approval_link_posts where version_id = v.id) then
    update post_versions set preview_path = p_preview, asset_url = p_asset, caption = p_caption where id = v.id;
    if v.preview_path is distinct from p_preview
       and not exists (select 1 from post_versions where post_id = p_post and preview_path = v.preview_path) then
      return v.preview_path;
    end if;
    return null;
  end if;
  insert into post_versions (agency_id, post_id, version_no, preview_path, asset_url, caption, created_by)
    values (p.agency_id, p_post, coalesce((select max(version_no) from post_versions where post_id = p_post), 0) + 1,
            p_preview, p_asset, p_caption, app.me()) returning id into made;
  update posts set current_version_id = made where id = p_post;
  return null;
end $$;

create function app.post_facts(p posts) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('type', p.type, 'topic', p.topic, 'caption', p.caption, 'platforms', p.platforms,
    'publish_date', p.publish_date, 'internal_due_date', p.internal_due_date, 'live_url', p.live_url,
    'assignee', (select full_name from profiles where id = p.assignee_id))
$$;

-- p_change holds only the fields being changed.
create function app.post_update(p_post uuid, p_change jsonb, p_seen text, p_confirm boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts; after posts; manages boolean := app.has_role('owner', 'manager'); v post_versions; keys text[]; before jsonb; next jsonb;
begin
  p := app.open_post(p_post, p_seen);
  select array_agg(key) into keys from jsonb_object_keys(p_change) key;
  if keys is null then return; end if;
  if not manages and (keys <> array['caption'] or p.status in ('posted', 'cancelled')) then perform app.fail('FORBIDDEN'); end if;

  if p_change ? 'assignee_id' then perform app.need_assignable((p_change ->> 'assignee_id')::uuid); end if;
  if p_change ? 'caption' and p_change ->> 'caption' is distinct from p.caption then
    perform app.back_to_review(p, p_confirm);
    select * into v from post_versions where id = p.current_version_id;
    -- Without a creative there is nothing to version yet, unless a caption-only post is already in review.
    if v.id is not null or p.status not in ('idea', 'in_progress', 'changes_needed') then
      perform app.save_version(p.id, v.preview_path, v.asset_url, p_change ->> 'caption');
    end if;
  end if;

  update posts set
    type = case when p_change ? 'type' then (p_change ->> 'type')::post_type else type end,
    topic = case when p_change ? 'topic' then p_change ->> 'topic' else topic end,
    caption = case when p_change ? 'caption' then p_change ->> 'caption' else caption end,
    platforms = case when p_change ? 'platforms'
      then array(select jsonb_array_elements_text(p_change -> 'platforms')) else platforms end,
    publish_date = case when p_change ? 'publish_date' then (p_change ->> 'publish_date')::date else publish_date end,
    -- The date decides the month a post belongs to.
    cycle_id = case when p_change ? 'publish_date' and (p_change ->> 'publish_date')::date <> publish_date
      then app.cycle_for(client_id, (p_change ->> 'publish_date')::date) else cycle_id end,
    internal_due_date = case when p_change ? 'internal_due_date'
      then (p_change ->> 'internal_due_date')::date else internal_due_date end,
    assignee_id = case when p_change ? 'assignee_id' then (p_change ->> 'assignee_id')::uuid else assignee_id end,
    live_url = case when p_change ? 'live_url' then p_change ->> 'live_url' else live_url end
  where id = p.id returning * into after;

  before := app.post_facts(p);
  next := app.post_facts(after);
  select array_agg(key) into keys from jsonb_object_keys(before) key where before -> key is distinct from next -> key;
  if keys is not null then
    perform app.log_post(p, 'post_updated',
      (select jsonb_object_agg(key, value) from jsonb_each(before) where key = any(keys)),
      (select jsonb_object_agg(key, value) from jsonb_each(next) where key = any(keys)));
  end if;
end $$;

-- p_change may hold preview_path, asset_url or both.
create function app.post_set_creative(p_post uuid, p_change jsonb, p_confirm boolean) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts; v post_versions; unused text; number integer;
begin
  p := app.open_post(p_post);
  if p.status in ('posted', 'cancelled') and not app.has_role('owner', 'manager') then perform app.fail('FORBIDDEN'); end if;
  perform app.back_to_review(p, p_confirm);
  select * into v from post_versions where id = p.current_version_id;
  unused := app.save_version(p.id,
    case when p_change ? 'preview_path' then p_change ->> 'preview_path' else v.preview_path end,
    case when p_change ? 'asset_url' then p_change ->> 'asset_url' else v.asset_url end, p.caption);
  -- Counts as a change to the post, so other people see it and stale edits are caught.
  update posts set updated_at = now() where id = p.id;
  select version_no into number from post_versions where id = (select current_version_id from posts where id = p.id);
  perform app.log_post(p, 'creative_updated', null, jsonb_build_object('version', number,
    'part', case when p_change ? 'preview_path' then 'preview' else 'link' end));
  return unused;
end $$;

-- p_from is the status the person was looking at, so two people cannot both move the same post.
create function app.post_set_status(p_post uuid, p_from post_status, p_to post_status, p_comment text, p_live_url text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts; step text; usual boolean; note text := nullif(btrim(p_comment), '');
begin
  p := app.open_post(p_post);
  if p.status = p_to then return; end if;
  if p.status <> p_from then perform app.fail('STALE'); end if;
  step := p.status || '>' || p_to;
  if app.has_role('owner', 'manager') then
    usual := step in ('idea>in_progress', 'in_progress>internal_review', 'internal_review>sent_to_client',
      'internal_review>changes_needed', 'sent_to_client>approved', 'sent_to_client>changes_needed',
      'changes_needed>in_progress', 'approved>posted') or (p_to = 'cancelled' and p.status <> 'posted');
  elsif step in ('idea>in_progress', 'in_progress>internal_review', 'changes_needed>in_progress') then
    usual := true;
  else
    perform app.fail('STEP_NOT_ALLOWED');
  end if;
  if p_to = 'changes_needed' and note is null then perform app.fail('COMMENT_REQUIRED'); end if;

  if note is not null then
    insert into post_comments (agency_id, post_id, author_id, body) values (p.agency_id, p.id, app.me(), note);
  end if;
  update posts set status = p_to, status_changed_at = now(),
    live_url = case when p_to = 'posted' then coalesce(p_live_url, live_url) else live_url end
  where id = p.id;
  perform app.log_post(p, 'status_changed', jsonb_build_object('status', p.status),
    jsonb_strip_nulls(jsonb_build_object('status', p_to, 'manual', case when not usual then true end, 'comment', note)));
end $$;

create function app.post_comment(p_post uuid, p_body text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts;
begin
  p := app.open_post(p_post);
  insert into post_comments (agency_id, post_id, author_id, body) values (p.agency_id, p.id, app.me(), btrim(p_body));
end $$;

-- One change to many posts. All of them succeed, or none do.
create function app.posts_bulk(p_posts uuid[], p_change jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare target uuid; now_status post_status;
begin
  perform app.need_role('owner', 'manager');
  -- A fixed order means two bulk changes can never lock each other out.
  for target in select distinct x from unnest(p_posts) x order by x loop
    if p_change ? 'status' then
      select status into now_status from posts where id = target;
      perform app.post_set_status(target, now_status, (p_change ->> 'status')::post_status, p_change ->> 'comment', null);
    else
      perform app.post_update(target, p_change, null, false);
    end if;
  end loop;
end $$;

-- Tells open browsers that something changed, never what. They then ask again with their own permissions.
create function app.announce() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform pg_notify('changes', new.agency_id::text);
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['posts', 'post_comments', 'post_versions', 'clients', 'cycles', 'cycle_billing', 'payments'] loop
    execute format('create trigger announce after insert or update on public.%I for each row execute function app.announce()', t);
  end loop;
end $$;

-- Finding late posts means looking at open posts only, which stay few as history grows.
create index posts_open on posts (agency_id, publish_date) where status not in ('posted', 'cancelled');

revoke execute on all functions in schema app from public;
grant execute on function
  app.post_create(uuid, post_type, date, text, uuid), app.post_update(uuid, jsonb, text, boolean),
  app.post_set_creative(uuid, jsonb, boolean), app.post_set_status(uuid, post_status, post_status, text, text),
  app.post_comment(uuid, text), app.posts_bulk(uuid[], jsonb)
to brandsway_app;
