-- The Excel sheet and the app show the same thing: same posts, same order, nothing made up.

alter table posts
  -- The place of the row in the sheet, so two posts on one day keep their order.
  add column line integer,
  -- The row as the sheet last had it. Comparing with it shows what changed in the sheet and what changed in the app.
  add column sheet jsonb;

-- Posts that came from a sheet before this change.
update posts p set sheet = jsonb_build_object('type', p.type, 'date', l.new_value ->> 'publish_date', 'topic', l.new_value ->> 'topic', 'caption', p.caption,
    'made_by', p.made_by, 'status', l.new_value ->> 'status', 'live_url', p.live_url, 'asset_url', (select asset_url from post_versions where id = p.current_version_id))
  from (select distinct on (entity_id) entity_id, new_value from activity_log where entity_type = 'post' and action = 'post_imported' order by entity_id, created_at desc) l
  where l.entity_id = p.id;

create function app.uses_sheet(p_client uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from posts where client_id = p_client and sheet is not null)
$$;
create function app.sheet_day(p posts) returns date
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((p.sheet ->> 'date')::date, p.publish_date)
$$;
-- Made by the app for a package, and never touched.
create function app.is_unused_slot(p posts) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.sheet is null and p.made_by is null and app.is_blank(p)
    and not exists (select 1 from activity_log a where a.entity_type = 'post' and a.entity_id = p.id and a.action in ('post_created', 'post_imported'))
$$;
create function app.sheet_rows(p_rows jsonb)
returns table (type post_type, date date, topic text, caption text, made_by text, assignee_id uuid, status post_status, live_url text, asset_url text, line integer)
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select x.type, x.date, x.topic, x.caption, x.made_by, x.assignee_id, x.status, x.live_url, x.asset_url, x.line::integer
  from rows from (jsonb_to_recordset(p_rows)
         as (type post_type, date date, topic text, caption text, made_by text, assignee_id uuid, status post_status, live_url text, asset_url text))
       with ordinality as x(type, date, topic, caption, made_by, assignee_id, status, live_url, asset_url, line)
$$;
-- The value a field should have now: the sheet's when it changed there, otherwise the app's.
create function app.from_sheet(p_sheet jsonb, p_field text, p_app text, p_new text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_sheet is null then coalesce(p_app, p_new)
    when p_new is not distinct from p_sheet ->> p_field then p_app
    when p_new is null then case when p_app is not distinct from p_sheet ->> p_field then null else p_app end
    else p_new end
$$;

create or replace function app.add_cycle(p_client uuid, p_start date, p_end date, p_status cycle_status, p_slots jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare new_cycle uuid;
begin
  insert into cycles (agency_id, client_id, start_date, end_date, status)
    select agency_id, id, p_start, p_end, p_status from clients where id = p_client returning id into new_cycle;
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select agency_id, new_cycle, post_type, quantity from package_items where client_id = p_client;
  -- The Excel sheet decides the days of its own clients, so no days are made up here.
  if app.uses_sheet(p_client) then return new_cycle; end if;
  insert into posts (agency_id, client_id, cycle_id, type, publish_date, platforms)
    select c.agency_id, p_client, new_cycle, s.type, s.date, c.platforms
    from jsonb_to_recordset(p_slots) as s(type post_type, date date), clients c where c.id = p_client;
  if exists (select 1 from posts where cycle_id = new_cycle and not (publish_date >= p_start and publish_date < p_end))
     or exists (
       select 1 from (select type, count(*) n from posts where cycle_id = new_cycle group by type) made
       full join (select post_type, quantity from cycle_items where cycle_id = new_cycle) wanted on wanted.post_type = made.type
       where made.n is distinct from wanted.quantity)
  then perform app.fail('SLOTS_MISMATCH'); end if;
  return new_cycle;
end $$;

create or replace function app.reshape_draft(p_cycle uuid, p_start date, p_end date, p_slots jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; p posts; t post_type; had integer; want integer; lost jsonb; need integer; made integer; new_date date;
begin
  select * into y from cycles where id = p_cycle;
  update cycles set start_date = p_start, end_date = p_end where id = p_cycle;

  with gone as (
    delete from posts x where x.cycle_id = p_cycle and app.is_blank(x)
      and not (x.publish_date >= p_start and x.publish_date < p_end) returning x.type)
  select coalesce(jsonb_object_agg(type, n), '{}') into lost from (select type, count(*) n from gone group by type) g;
  for p in select * from posts where cycle_id = p_cycle and not (publish_date >= p_start and publish_date < p_end) loop
    new_date := least(greatest(p.publish_date, p_start), p_end - 1);
    update posts set publish_date = new_date where id = p.id;
    perform app.log_post(p, 'post_updated', jsonb_build_object('publish_date', p.publish_date), jsonb_build_object('publish_date', new_date));
  end loop;

  foreach t in array enum_range(null::post_type) loop
    select coalesce(max(quantity), 0) into had from cycle_items where cycle_id = p_cycle and post_type = t;
    select coalesce(max(quantity), 0) into want from package_items where client_id = y.client_id and post_type = t;
    need := want - had + coalesce((lost ->> t::text)::integer, 0);
    if app.uses_sheet(y.client_id) then need := 0; end if;
    if need > 0 then
      insert into posts (agency_id, client_id, cycle_id, type, publish_date, platforms)
        select y.agency_id, y.client_id, p_cycle, t, s.date, c.platforms
        from (select date, row_number() over (order by date) r, count(*) over () n
              from jsonb_to_recordset(p_slots) as x(type post_type, date date)
              where x.type = t and date >= p_start and date < p_end) s, clients c
        -- Picks evenly from the whole month instead of filling up its first days.
        where c.id = y.client_id and floor(s.r * need / s.n::numeric) > floor((s.r - 1) * need / s.n::numeric);
      get diagnostics made = row_count;
      if made <> need then perform app.fail('SLOTS_MISMATCH'); end if;
    elsif need < 0 then
      delete from posts where id in (
        select x.id from posts x where x.cycle_id = p_cycle and x.type = t and app.is_blank(x)
        order by x.publish_date desc, x.id limit -need);
    end if;
  end loop;

  delete from cycle_items where cycle_id = p_cycle;
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select agency_id, p_cycle, post_type, quantity from package_items where client_id = y.client_id;
end $$;

-- Shows the name from the sheet in the history when nobody in the team is assigned.
create or replace function app.post_facts(p posts) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('type', p.type, 'topic', p.topic, 'caption', p.caption, 'platforms', p.platforms,
    'publish_date', p.publish_date, 'internal_due_date', p.internal_due_date, 'live_url', p.live_url,
    'assignee', coalesce((select full_name from profiles where id = p.assignee_id), p.made_by))
$$;

-- As before, and the name under "Created by" can be typed.
create or replace function app.post_update(p_post uuid, p_change jsonb, p_seen text, p_confirm boolean) returns void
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
    made_by = case when p_change ? 'made_by' then p_change ->> 'made_by' else made_by end,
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

drop function app.import_calendar(uuid, text, boolean, integer, jsonb, jsonb, jsonb);

-- p_months: start_date, end_date, status. p_rows: type, date, topic, caption, made_by, assignee_id, status, live_url, asset_url.
-- p_from and p_to are the first and last day in the sheet. Afterwards those days look the same here as in the sheet.
create function app.import_calendar(p_client uuid, p_name text, p_ended boolean, p_billing_day integer, p_package jsonb, p_months jsonb, p_rows jsonb, p_from date, p_to date)
returns table (added integer, updated integer, skipped integer, removed integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m record; r record; p posts; client uuid := p_client; made uuid; target uuid; new_months uuid[] := '{}';
        is_new boolean := p_client is null; n_added integer := 0; n_updated integer := 0; n_skipped integer := 0; n_removed integer := 0;
        used uuid[] := '{}'; pairs jsonb := '{}'; pass integer; hit uuid; s jsonb; now_asset text; next posts; next_asset text; gone uuid[];
begin
  perform app.need_role('owner', 'manager');
  -- Bringing in a sheet is not news for the people named in it.
  perform set_config('app.quiet', 'on', true);
  if is_new then
    insert into clients (agency_id, name, billing_day) values (app.my_agency(), p_name, p_billing_day) returning id into client;
    perform app.write_profile(client, jsonb_build_object('name', p_name, 'platforms', '["instagram"]'::jsonb, 'brand_colors', '[]'::jsonb));
    if p_package <> '{}' then perform app.write_package(client, p_package); end if;
    insert into client_billing (agency_id, client_id) values (app.my_agency(), client);
    perform app.log('client', client, client, 'client_created', null,
      app.client_snapshot(client) || jsonb_build_object('package', app.package_snapshot(client), 'imported', true));
  else
    perform app.lock_client(client);
  end if;

  for m in select * from jsonb_to_recordset(p_months) as x(start_date date, end_date date, status cycle_status) order by start_date loop
    if (m.status = 'completed') <> (m.end_date <= app.today()) or (m.status = 'draft') <> (m.start_date > app.today()) then perform app.fail('MONTH_NOT_PAST'); end if;
    -- A month that is here already keeps its own dates.
    continue when exists (select 1 from cycles y where y.client_id = client
      and (daterange(y.start_date, y.end_date, '[)') && daterange(m.start_date, m.end_date, '[)')
           or (m.status <> 'completed' and (y.status = m.status or y.start_date > m.start_date))));
    continue when m.status <> 'completed' and not exists (select 1 from clients c where c.id = client and c.status = 'active');
    -- A new running month means the one before it was renewed.
    if m.status = 'active' then update cycles set renewal_decision = 'renew' where cycles.client_id = client and status = 'completed' and renewal_decision = 'pending'; end if;
    insert into cycles (agency_id, client_id, start_date, end_date, status, renewal_decision)
      values (app.my_agency(), client, m.start_date, m.end_date, m.status, (case when m.status = 'completed' then 'renew' else 'pending' end)::renewal_decision)
      returning id into made;
    new_months := new_months || made;
    -- A next month has no charge until the owner renews.
    if m.status <> 'draft' then
      insert into cycle_billing (agency_id, cycle_id, price_paise, due_date) values (app.my_agency(), made, null, m.start_date);
    end if;
    perform app.log('cycle', made, client, 'month_added', null, jsonb_build_object('start_date', m.start_date, 'end_date', m.end_date));
  end loop;
  -- The newest month still needs the owner's decision, unless the client has left.
  if is_new and new_months <> '{}' then
    update cycles set renewal_decision = (case when p_ended then 'stop' else 'pending' end)::renewal_decision where id = (app.last_cycle(client)).id;
    if p_ended then update clients set status = 'inactive' where id = client; end if;
  end if;

  -- First find the post behind every row. The surest matches go first, so one row never takes another row's post.
  if not is_new then
    for pass in 1..5 loop
      for r in select * from app.sheet_rows(p_rows) order by line loop
        continue when pairs ? r.line::text;
        select y.id into target from cycles y where y.client_id = client and r.date >= y.start_date and r.date < y.end_date;
        continue when target is null;
        select x.id into hit from posts x where x.client_id = client and not x.id = any(used) and case pass
            -- The same day, type and words.
            when 1 then app.sheet_day(x) = r.date and x.type = r.type and lower(btrim(x.topic)) is not distinct from lower(btrim(r.topic))
            -- The same day and type, with other words.
            when 2 then app.sheet_day(x) = r.date and x.type = r.type and (x.sheet is not null or x.topic is null or r.topic is null)
            -- The same words on another day.
            when 3 then x.cycle_id = target and x.type = r.type and lower(btrim(x.topic)) = lower(btrim(r.topic))
            -- The same day, with another type.
            when 4 then app.sheet_day(x) = r.date and x.sheet is not null
            -- An empty slot the app made itself.
            else x.cycle_id = target and x.type = r.type and app.is_unused_slot(x)
          end
          order by abs(x.publish_date - r.date), x.line, x.id limit 1;
        if hit is not null then
          used := used || hit;
          pairs := pairs || jsonb_build_object(r.line::text, hit);
        end if;
      end loop;
    end loop;
  end if;

  for r in select * from app.sheet_rows(p_rows) order by line loop
    if r.status not in ('idea', 'internal_review', 'posted', 'cancelled') then perform app.fail('FORBIDDEN'); end if;
    perform app.need_assignable(r.assignee_id);
    target := null;
    select y.id into target from cycles y where y.client_id = client and r.date >= y.start_date and r.date < y.end_date;
    if target is null then n_skipped := n_skipped + 1; continue; end if;
    s := jsonb_build_object('type', r.type, 'date', r.date, 'topic', r.topic, 'caption', r.caption, 'made_by', r.made_by,
      'status', r.status, 'live_url', r.live_url, 'asset_url', r.asset_url);

    if not pairs ? r.line::text then
      insert into posts (agency_id, client_id, cycle_id, type, publish_date, platforms, topic, caption, made_by, assignee_id, status, live_url, line, sheet)
        select app.my_agency(), client, target, r.type, r.date, c.platforms, r.topic, r.caption, r.made_by, r.assignee_id, r.status, r.live_url, r.line, s
        from clients c where c.id = client returning * into p;
      n_added := n_added + 1;
      used := used || p.id;
      if r.asset_url is not null then perform app.save_version(p.id, null, r.asset_url, r.caption); end if;
      perform app.log_post(p, 'post_imported', null, jsonb_build_object('status', r.status, 'publish_date', r.date, 'topic', r.topic));
      continue;
    end if;

    -- What changed in the sheet changes here. What was only changed in the app stays.
    select * into p from posts where id = (pairs ->> r.line::text)::uuid;
    select asset_url into now_asset from post_versions where id = p.current_version_id;
    if not found then now_asset := null; end if;
    next := p;
    next.type := app.from_sheet(p.sheet, 'type', p.type::text, r.type::text)::post_type;
    next.publish_date := case when p.sheet is null and not app.is_unused_slot(p) then p.publish_date
      else app.from_sheet(p.sheet, 'date', case when p.sheet is null then null else p.publish_date::text end, r.date::text)::date end;
    next.topic := app.from_sheet(p.sheet, 'topic', p.topic, r.topic);
    next.caption := app.from_sheet(p.sheet, 'caption', p.caption, r.caption);
    next.made_by := app.from_sheet(p.sheet, 'made_by', p.made_by, r.made_by);
    next.live_url := app.from_sheet(p.sheet, 'live_url', p.live_url, r.live_url);
    next_asset := app.from_sheet(p.sheet, 'asset_url', now_asset, r.asset_url);
    next.assignee_id := case when p.sheet is not null and p.sheet ->> 'made_by' is distinct from r.made_by then coalesce(r.assignee_id, p.assignee_id)
      else coalesce(p.assignee_id, r.assignee_id) end;
    -- A tick always counts. Other steps follow the sheet only until someone moves the post in the app.
    if p.status <> r.status and (r.status = 'posted' and p.sheet ->> 'status' is distinct from 'posted'
       or p.sheet is null and p.status = 'idea' and r.status = 'internal_review'
       or p.sheet ->> 'status' = p.status::text and p.sheet ->> 'status' <> r.status::text) then
      next.status := r.status;
      next.status_changed_at := now();
    end if;
    if next.publish_date <> p.publish_date then next.cycle_id := app.cycle_for(client, next.publish_date); end if;
    next.line := r.line;
    next.sheet := s;

    if next_asset is not null and next_asset is distinct from now_asset then
      perform app.save_version(p.id, (select preview_path from post_versions where id = p.current_version_id), next_asset, next.caption);
    end if;
    if row(next.type, next.publish_date, next.topic, next.caption, next.made_by, next.live_url, next.assignee_id, next.status)
         is distinct from row(p.type, p.publish_date, p.topic, p.caption, p.made_by, p.live_url, p.assignee_id, p.status)
       or next_asset is distinct from now_asset then
      n_updated := n_updated + 1;
      perform app.log_post(p, 'post_imported', null, jsonb_build_object('status', next.status, 'publish_date', next.publish_date, 'topic', next.topic));
    end if;
    if next is distinct from p then
      update posts set type = next.type, publish_date = next.publish_date, cycle_id = next.cycle_id, topic = next.topic, caption = next.caption,
        made_by = next.made_by, live_url = next.live_url, assignee_id = next.assignee_id, status = next.status,
        status_changed_at = next.status_changed_at, line = next.line, sheet = next.sheet where id = p.id;
    end if;
  end loop;

  -- Rows taken out of the sheet go from here too, unless someone has worked on them in the app.
  -- Empty slots the app made itself are not in the sheet, so they go as well.
  if not is_new then
    select coalesce(array_agg(x.id), '{}') into gone from posts x where x.client_id = client and not x.id = any(used)
      and (app.is_unused_slot(x) or (x.sheet is not null and app.sheet_day(x) between p_from and p_to
        and not exists (select 1 from activity_log a where a.entity_type = 'post' and a.entity_id = x.id and a.action <> 'post_imported')
        and not exists (select 1 from post_comments c where c.post_id = x.id)
        and not exists (select 1 from approval_link_posts l where l.post_id = x.id)));
    update posts set current_version_id = null where id = any(gone) and current_version_id is not null;
    delete from post_versions where post_id = any(gone);
    delete from posts where id = any(gone);
    n_removed := cardinality(gone);
  end if;

  -- For months from the sheet, the package is simply what was in it.
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select x.agency_id, x.cycle_id, x.type, least(count(*), 200) from posts x where x.cycle_id = any(new_months) group by x.agency_id, x.cycle_id, x.type;
  if n_added + n_updated + n_removed > 0 then
    perform app.log('client', client, client, 'content_imported', null, jsonb_build_object('posts', n_added + n_updated, 'removed', n_removed));
  end if;
  perform set_config('app.quiet', '', true);
  return query select n_added, n_updated, n_skipped, n_removed;
end $$;

revoke execute on all functions in schema app from public;
grant execute on function app.import_calendar(uuid, text, boolean, integer, jsonb, jsonb, jsonb, date, date) to brandsway_app;
