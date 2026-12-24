-- Notifications (PRD section 10) and Excel import (PRD section 9).

-- Notifications ---------------------------------------------------------------
-- Rows hold only a type and an id. The words are written when they are read, with the reader's own permissions.

create trigger announce after insert or update on public.notifications for each row execute function app.announce();

-- Never tells people about their own actions. The key makes a repeated event impossible to store twice.
create function app.notify(p_type text, p_entity uuid, p_people uuid[], p_event text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into notifications (agency_id, recipient_id, type, entity_id, dedupe_key)
    select agency_id, id, p_type, p_entity, concat_ws(':', p_type, p_entity, p_event, id)
    from profiles where id = any(p_people) and is_active and id is distinct from app.me()
  on conflict (dedupe_key) do nothing
$$;

create function app.people_with(p_agency uuid, variadic p_roles member_role[]) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(distinct p.id), '{}') from profiles p join user_roles r on r.profile_id = p.id
  where p.agency_id = p_agency and p.is_active and r.role = any(p_roles)
$$;

-- Where nobody holds the social manager role, the owner does that work.
create function app.reviewers(p_agency uuid) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when app.people_with(p_agency, 'manager') <> '{}' then app.people_with(p_agency, 'manager')
              else app.people_with(p_agency, 'owner') end
$$;

create function app.post_alerts() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare event text := extract(epoch from now())::text; by_client boolean := app.me() is null;
begin
  if current_setting('app.quiet', true) = 'on' then return null; end if;
  if new.assignee_id is not null and new.status not in ('posted', 'cancelled')
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    perform app.notify('assigned', new.id, array[new.assignee_id], event);
  end if;
  if tg_op = 'INSERT' or new.status = old.status then return null; end if;
  if new.status = 'internal_review' then
    perform app.notify('review', new.id, app.reviewers(new.agency_id), event);
  elsif by_client and new.status in ('approved', 'changes_needed') then
    perform app.notify('client_' || new.status, new.id, app.reviewers(new.agency_id) || new.assignee_id, event);
  elsif new.status = 'changes_needed' then
    perform app.notify('changes', new.id, array[new.assignee_id], event);
  end if;
  return null;
end $$;
create trigger alerts after insert or update of status, assignee_id on posts for each row execute function app.post_alerts();

-- Date-based alerts, once a day. Looks back a few days in case the server was off, but not
-- further, so importing old records does not send hundreds of alerts.
create function app.daily_alerts() returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare x record; today date := app.today();
begin
  for x in select id, agency_id, assignee_id, publish_date from posts
           where status not in ('posted', 'cancelled') and publish_date >= today - 3 and publish_date < today loop
    perform app.notify('late', x.id, app.reviewers(x.agency_id) || x.assignee_id, x.publish_date::text);
  end loop;
  for x in select y.id, y.agency_id, y.end_date from cycles y join clients c on c.id = y.client_id
           where y.status = 'active' and c.status = 'active' and y.renewal_decision = 'pending' and y.end_date - today between 0 and 7 loop
    perform app.notify(case when x.end_date - today <= 1 then 'ending_tomorrow' else 'ending_week' end,
                       x.id, app.people_with(x.agency_id, 'owner'), x.end_date::text);
  end loop;
  for x in select b.cycle_id, b.agency_id, b.due_date from cycle_billing b
           where b.price_paise is not null and b.due_date >= today - 7 and b.due_date < today
             and b.price_paise - b.discount_paise > (select coalesce(sum(amount_paise), 0) from payments where cycle_id = b.cycle_id and voided_at is null) loop
    perform app.notify('overdue', x.cycle_id, app.people_with(x.agency_id, 'owner', 'hr'), x.due_date::text);
  end loop;
  delete from notifications where created_at < now() - interval '120 days';
end $$;

create function app.notifications_read(p_ids uuid[]) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update notifications set read_at = now() where recipient_id = app.me() and read_at is null and id = any(p_ids)
$$;

-- Import ------------------------------------------------------------------------
-- Each import is one call, so it is saved completely or not at all.

-- A month that ended before the client was added here. It gets no slots and no charge by itself.
create function app.add_past_month(p_client uuid, p_start date, p_end date, p_new_client boolean default false) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare made uuid; y cycles := app.last_cycle(p_client);
begin
  if p_end > app.today() or (not p_new_client and p_start >= y.start_date) then perform app.fail('MONTH_NOT_PAST'); end if;
  begin
    insert into cycles (agency_id, client_id, start_date, end_date, status, renewal_decision)
      values (app.my_agency(), p_client, p_start, p_end, 'completed', 'renew') returning id into made;
  exception when exclusion_violation then perform app.fail('CYCLE_OVERLAP');
  end;
  perform app.log('cycle', made, p_client, 'month_added', null, jsonb_build_object('start_date', p_start, 'end_date', p_end));
  return made;
end $$;

-- p_months: past months to add first. p_rows: type, date, topic, caption, assignee_id, status, live_url, repeat.
create function app.import_content(p_client uuid, p_months jsonb, p_rows jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m record; r record; p posts; target uuid; slot uuid; used uuid[] := '{}'; added uuid[] := '{}'; total integer := 0;
begin
  perform app.need_role('owner', 'manager');
  perform app.lock_client(p_client);
  -- Bringing in a sheet is not news for the people named in it.
  perform set_config('app.quiet', 'on', true);
  for m in select * from jsonb_to_recordset(p_months) as x(start_date date, end_date date) order by start_date loop
    added := added || app.add_past_month(p_client, m.start_date, m.end_date);
  end loop;
  for r in select * from jsonb_to_recordset(p_rows)
           as x(type post_type, date date, topic text, caption text, assignee_id uuid, status post_status, live_url text, repeat boolean) loop
    if r.status not in ('idea', 'posted', 'cancelled') then perform app.fail('FORBIDDEN'); end if;
    perform app.need_assignable(r.assignee_id);
    target := app.cycle_for(p_client, r.date);
    if not coalesce(r.repeat, false) and exists (
      select 1 from posts where client_id = p_client and publish_date = r.date and type = r.type
        and lower(btrim(coalesce(topic, ''))) = lower(btrim(coalesce(r.topic, ''))) and not id = any(used)) then
      perform app.fail('IMPORT_REPEAT');
    end if;
    -- Fills the month's empty slots before adding extra posts.
    select x.id into slot from posts x where x.cycle_id = target and x.type = r.type and not x.id = any(used) and app.is_blank(x)
      order by abs(x.publish_date - r.date), x.id limit 1;
    if slot is null then
      insert into posts (agency_id, client_id, cycle_id, type, publish_date, platforms)
        select app.my_agency(), p_client, target, r.type, r.date, platforms from clients where id = p_client returning id into slot;
    end if;
    update posts set publish_date = r.date, topic = r.topic, caption = r.caption, assignee_id = r.assignee_id,
      status = r.status, status_changed_at = now(), live_url = r.live_url where id = slot returning * into p;
    used := used || slot;
    perform app.log_post(p, 'post_imported', null, jsonb_build_object('status', r.status, 'publish_date', r.date, 'topic', r.topic));
    total := total + 1;
  end loop;
  -- For an old month, the package is simply what was in the sheet.
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select agency_id, cycle_id, type, least(count(*), 200) from posts where cycle_id = any(added) group by agency_id, cycle_id, type;
  perform app.log('client', p_client, p_client, 'content_imported', null, jsonb_build_object('posts', total));
  perform set_config('app.quiet', '', true);
  return total;
end $$;

-- p_clients: id or a new name, package, and months with a price and payments. Ids of payments come
-- from the browser, so sending the same import twice cannot record money twice.
create function app.import_payments(p_clients jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c jsonb; m jsonb; pay jsonb; client uuid; made_cycle uuid; is_new boolean; y cycles; made payments; total integer := 0;
        start_on date; end_on date; price bigint; due date; days smallint;
begin
  perform app.need_role('owner', 'hr');
  perform set_config('app.quiet', 'on', true);
  for c in select value from jsonb_array_elements(p_clients) loop
    client := (c ->> 'id')::uuid;
    is_new := client is null;
    if is_new then
      insert into clients (agency_id, name, billing_day)
        select app.my_agency(), c ->> 'name', extract(day from max((value ->> 'start_date')::date)) from jsonb_array_elements(c -> 'months')
        returning id into client;
      perform app.write_profile(client, jsonb_build_object('name', c ->> 'name', 'platforms', '[]'::jsonb, 'brand_colors', '[]'::jsonb));
      if coalesce(c -> 'package', '{}') <> '{}' then perform app.write_package(client, c -> 'package'); end if;
      insert into client_billing (agency_id, client_id) values (app.my_agency(), client);
      perform app.log('client', client, client, 'client_created', null,
        app.client_snapshot(client) || jsonb_build_object('package', app.package_snapshot(client), 'imported', true));
    else
      perform app.lock_client(client);
    end if;
    select default_due_days into days from client_billing where client_id = client;

    for m in select value from jsonb_array_elements(c -> 'months') order by value ->> 'start_date' loop
      start_on := (m ->> 'start_date')::date;
      end_on := (m ->> 'end_date')::date;
      price := (m ->> 'price_paise')::bigint;
      select * into y from cycles where client_id = client and start_on >= start_date and start_on < end_date;
      if y.id is null and (not is_new or end_on <= app.today()) then
        made_cycle := app.add_past_month(client, start_on, end_on, is_new);
        select * into y from cycles where id = made_cycle;
      elsif y.id is null then
        begin
          made_cycle := app.add_cycle(client, start_on, end_on, 'active', coalesce(c -> 'slots', '[]'));
          select * into y from cycles where id = made_cycle;
        exception
          when exclusion_violation then perform app.fail('CYCLE_OVERLAP');
          when unique_violation then perform app.fail('TWO_OPEN_MONTHS');
        end;
      elsif is_new then
        perform app.fail('CYCLE_OVERLAP');
      end if;
      if y.status = 'draft' and not exists (select 1 from cycle_billing where cycle_id = y.id) then perform app.fail('NOT_RENEWED'); end if;

      due := y.start_date + coalesce(days, 0);
      insert into cycle_billing (agency_id, cycle_id, price_paise, due_date) values (y.agency_id, y.id, null, due) on conflict (cycle_id) do nothing;
      -- A price that is already here is never changed by a sheet.
      if price is not null then
        update cycle_billing set price_paise = price where cycle_id = y.id and price_paise is null;
        if found then
          perform app.log('cycle', y.id, client, 'price_set', null, jsonb_build_object('price_paise', price, 'due_date', due), true);
          update client_billing set default_price_paise = price where client_id = client and (is_new or default_price_paise is null);
        end if;
      end if;

      for pay in select value from jsonb_array_elements(coalesce(m -> 'payments', '[]')) loop
        if (pay ->> 'paid_on')::date > app.today() then perform app.fail('FUTURE_PAYMENT'); end if;
        if exists (select 1 from payments where id = (pay ->> 'id')::uuid or (cycle_id = y.id and voided_at is null
                   and amount_paise = (pay ->> 'amount_paise')::bigint and paid_on = (pay ->> 'paid_on')::date)) then
          perform app.fail('IMPORT_REPEAT');
        end if;
        insert into payments (id, agency_id, cycle_id, amount_paise, paid_on, kind, method, note, recorded_by)
          values ((pay ->> 'id')::uuid, y.agency_id, y.id, (pay ->> 'amount_paise')::bigint, (pay ->> 'paid_on')::date,
                  (pay ->> 'kind')::payment_kind, (pay ->> 'method')::payment_method, 'From the old sheet', app.me()) returning * into made;
        perform app.log('payment', made.id, client, 'payment_added', null, app.payment_facts(made), true);
      end loop;
      total := total + 1;
    end loop;
    -- The newest month still needs the owner's decision. Every month before it was clearly renewed.
    if is_new then update cycles set renewal_decision = 'pending' where id = (app.last_cycle(client)).id; end if;
  end loop;
  perform set_config('app.quiet', '', true);
  return total;
end $$;

revoke execute on all functions in schema app from public;
grant execute on function app.daily_alerts(), app.notifications_read(uuid[]),
  app.import_content(uuid, jsonb, jsonb), app.import_payments(jsonb)
to brandsway_app;
