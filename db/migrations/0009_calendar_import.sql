-- A whole workbook of content calendars in one go: one tab is one client.

-- Who the old sheet says made it. Shown until the post is assigned to someone in the app.
alter table posts add column made_by text check (length(made_by) <= 120);

drop function app.import_content(uuid, jsonb, jsonb);

-- p_months: start_date, end_date, status. p_rows: type, date, topic, caption, made_by, assignee_id, status, live_url, asset_url.
-- For a client who is already here, it adds what is new and fills what was empty. It never undoes work done in the app.
create function app.import_calendar(p_client uuid, p_name text, p_ended boolean, p_billing_day integer, p_package jsonb, p_months jsonb, p_rows jsonb)
returns table (added integer, updated integer, skipped integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m record; r record; p posts; client uuid := p_client; made uuid; target uuid; used uuid[] := '{}'; new_months uuid[] := '{}';
        is_new boolean := p_client is null; changed boolean; n_added integer := 0; n_updated integer := 0; n_skipped integer := 0;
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

  for r in select * from rows from (jsonb_to_recordset(p_rows)
             as (type post_type, date date, topic text, caption text, made_by text, assignee_id uuid, status post_status, live_url text, asset_url text))
           with ordinality as x(type, date, topic, caption, made_by, assignee_id, status, live_url, asset_url, line) order by x.line loop
    if r.status not in ('idea', 'internal_review', 'posted', 'cancelled') then perform app.fail('FORBIDDEN'); end if;
    perform app.need_assignable(r.assignee_id);
    target := null;
    select y.id into target from cycles y where y.client_id = client and r.date >= y.start_date and r.date < y.end_date;
    if target is null then n_skipped := n_skipped + 1; continue; end if;

    -- The same post: same words in that month, or the same day and type with words missing on one side.
    p := null;
    if not is_new then
      select x.* into p from posts x where x.cycle_id = target and x.type = r.type and not x.id = any(used)
        and (lower(btrim(x.topic)) = lower(btrim(r.topic)) or (x.publish_date = r.date and (x.topic is null or r.topic is null)))
        order by (x.publish_date = r.date) desc, abs(x.publish_date - r.date), x.id limit 1;
    end if;
    -- Otherwise one of the empty slots the app made itself.
    if p.id is null and not is_new then
      select x.* into p from posts x where x.cycle_id = target and x.type = r.type and not x.id = any(used) and app.is_blank(x)
        and not exists (select 1 from activity_log a where a.entity_id = x.id and a.action in ('post_created', 'post_imported'))
        order by abs(x.publish_date - r.date), x.id limit 1;
      if p.id is not null then update posts set publish_date = r.date where id = p.id; end if;
    end if;

    if p.id is null then
      insert into posts (agency_id, client_id, cycle_id, type, publish_date, platforms, topic, caption, made_by, assignee_id, status, live_url)
        select app.my_agency(), client, target, r.type, r.date, c.platforms, r.topic, r.caption, r.made_by, r.assignee_id, r.status, r.live_url
        from clients c where c.id = client returning * into p;
      n_added := n_added + 1;
      changed := true;
      if r.asset_url is not null then perform app.save_version(p.id, null, r.asset_url, r.caption); end if;
    else
      changed := (p.topic is null and r.topic is not null) or (p.live_url is null and r.live_url is not null)
        or (p.current_version_id is null and r.asset_url is not null) or (p.made_by is null and r.made_by is not null)
        or (r.status = 'posted' and p.status <> 'posted') or p.publish_date <> r.date and p.topic is null;
      if changed then
        if p.current_version_id is null and r.asset_url is not null then perform app.save_version(p.id, null, r.asset_url, coalesce(p.caption, r.caption)); end if;
        update posts set topic = coalesce(p.topic, r.topic), caption = coalesce(p.caption, r.caption), made_by = coalesce(p.made_by, r.made_by),
          assignee_id = coalesce(p.assignee_id, r.assignee_id), live_url = coalesce(p.live_url, r.live_url),
          status = case when r.status = 'posted' or (p.status = 'idea' and r.status = 'internal_review') then r.status else p.status end,
          status_changed_at = case when r.status = 'posted' and p.status <> 'posted' then now() else p.status_changed_at end
          where id = p.id;
        n_updated := n_updated + 1;
      end if;
    end if;
    used := used || p.id;
    if changed then
      perform app.log_post(p, 'post_imported', null, jsonb_build_object('status', r.status, 'publish_date', r.date, 'topic', r.topic));
    end if;
  end loop;

  -- For months from the sheet, the package is simply what was in it.
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select x.agency_id, x.cycle_id, x.type, least(count(*), 200) from posts x where x.cycle_id = any(new_months) group by x.agency_id, x.cycle_id, x.type;
  if n_added + n_updated > 0 then
    perform app.log('client', client, client, 'content_imported', null, jsonb_build_object('posts', n_added + n_updated));
  end if;
  perform set_config('app.quiet', '', true);
  return query select n_added, n_updated, n_skipped;
end $$;

revoke execute on all functions in schema app from public;
grant execute on function app.import_calendar(uuid, text, boolean, integer, jsonb, jsonb, jsonb) to brandsway_app;
