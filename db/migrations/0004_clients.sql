-- Clients, packages and first cycles (PRD sections 5.1, 5.2 and 6.1).

create function app.today() returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (now() at time zone coalesce((select timezone from agencies where id = app.my_agency()), 'Asia/Kolkata'))::date
$$;

create function app.need_role(variadic wanted member_role[]) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.has_role(variadic wanted) then perform app.fail('FORBIDDEN'); end if;
end $$;

create function app.lock_client(p_client uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform 1 from clients where id = p_client and agency_id = app.my_agency() for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
end $$;

create function app.client_snapshot(p_client uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('name', name, 'contact_name', contact_name, 'contact_phone', contact_phone,
    'whatsapp_group_name', whatsapp_group_name, 'platforms', platforms, 'brand_colors', brand_colors,
    'drive_folder_url', drive_folder_url)
  from clients where id = p_client
$$;

create function app.package_snapshot(p_client uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_object_agg(post_type, quantity), '{}') from package_items where client_id = p_client
$$;

-- Keeps only the keys that differ, so the history shows just what changed.
create function app.log_change(p_client uuid, p_action text, p_old jsonb, p_new jsonb, p_financial boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare changed text[];
begin
  select array_agg(key) into changed from jsonb_object_keys(p_old || p_new) key
    where p_old -> key is distinct from p_new -> key;
  if changed is null then return; end if;
  perform app.log('client', p_client, p_client, p_action,
    (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(p_old) where key = any(changed)),
    (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(p_new) where key = any(changed)), p_financial);
end $$;

create function app.write_profile(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- One lock per agency, so two people cannot add the same name at the same moment.
  perform pg_advisory_xact_lock(hashtextextended('client-names:' || app.my_agency()::text, 0));
  if exists (select 1 from clients where agency_id = app.my_agency() and id <> p_client
             and lower(btrim(name)) = lower(btrim(p ->> 'name'))) then
    perform app.fail('CLIENT_EXISTS');
  end if;
  update clients set
    name = btrim(p ->> 'name'),
    contact_name = p ->> 'contact_name',
    contact_phone = p ->> 'contact_phone',
    whatsapp_group_name = p ->> 'whatsapp_group_name',
    platforms = array(select jsonb_array_elements_text(p -> 'platforms')),
    brand_colors = array(select jsonb_array_elements_text(p -> 'brand_colors')),
    drive_folder_url = p ->> 'drive_folder_url'
  where id = p_client;
end $$;

create function app.write_package(p_client uuid, p_package jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_package = '{}'::jsonb then perform app.fail('PACKAGE_REQUIRED'); end if;
  delete from package_items where client_id = p_client and not p_package ? post_type::text;
  insert into package_items (agency_id, client_id, post_type, quantity)
    select app.my_agency(), p_client, key::post_type, value::smallint from jsonb_each_text(p_package)
    on conflict (client_id, post_type) do update set quantity = excluded.quantity
      where package_items.quantity <> excluded.quantity;
end $$;

-- Creates a cycle with a copy of the package and its empty slots, and checks that they agree.
create function app.add_cycle(p_client uuid, p_start date, p_end date, p_status cycle_status, p_slots jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare new_cycle uuid;
begin
  insert into cycles (agency_id, client_id, start_date, end_date, status)
    values (app.my_agency(), p_client, p_start, p_end, p_status) returning id into new_cycle;
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select agency_id, new_cycle, post_type, quantity from package_items where client_id = p_client;
  insert into posts (agency_id, client_id, cycle_id, type, publish_date, platforms)
    select app.my_agency(), p_client, new_cycle, s.type, s.date, c.platforms
    from jsonb_to_recordset(p_slots) as s(type post_type, date date), clients c where c.id = p_client;
  if exists (select 1 from posts where cycle_id = new_cycle and not (publish_date >= p_start and publish_date < p_end))
     or exists (
       select 1 from (select type, count(*) n from posts where cycle_id = new_cycle group by type) made
       full join (select post_type, quantity from cycle_items where cycle_id = new_cycle) wanted on wanted.post_type = made.type
       where made.n is distinct from wanted.quantity)
  then perform app.fail('SLOTS_MISMATCH'); end if;
  return new_cycle;
end $$;

-- p_billing is null when the person cannot see prices. The owner then sees "Price not set".
create function app.client_create(p_profile jsonb, p_package jsonb, p_start date, p_end date,
                                  p_slots jsonb, p_billing jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  new_client uuid;
  new_cycle uuid;
  price bigint := (p_billing ->> 'price_paise')::bigint;
  due date := coalesce((p_billing ->> 'due_date')::date, p_start);
  advance jsonb := nullif(p_billing -> 'advance', 'null'::jsonb);
  new_payment uuid;
begin
  perform app.need_role('owner', 'hr', 'manager');
  if p_billing is not null then perform app.need_role('owner', 'hr'); end if;
  if p_end <= app.today() then perform app.fail('CYCLE_ENDED'); end if;

  insert into clients (agency_id, name, billing_day)
    values (app.my_agency(), p_profile ->> 'name', extract(day from p_start)) returning id into new_client;
  perform app.write_profile(new_client, p_profile);
  perform app.write_package(new_client, p_package);
  new_cycle := app.add_cycle(new_client, p_start, p_end, 'active', p_slots);

  insert into client_billing (agency_id, client_id, default_price_paise, default_due_days)
    values (app.my_agency(), new_client, price, greatest(due - p_start, 0));
  insert into cycle_billing (agency_id, cycle_id, price_paise, due_date)
    values (app.my_agency(), new_cycle, price, due);

  perform app.log('client', new_client, new_client, 'client_created', null,
    app.client_snapshot(new_client) || jsonb_build_object('package', app.package_snapshot(new_client),
      'start_date', p_start, 'end_date', p_end));
  if price is not null then
    perform app.log('client', new_client, new_client, 'price_set', null,
      jsonb_build_object('price_paise', price, 'due_date', due), true);
  end if;
  if advance is not null then
    insert into payments (agency_id, cycle_id, amount_paise, paid_on, kind, method, recorded_by)
      values (app.my_agency(), new_cycle, (advance ->> 'amount_paise')::bigint, (advance ->> 'paid_on')::date,
              'advance', (advance ->> 'method')::payment_method, app.me())
      returning id into new_payment;
    perform app.log('payment', new_payment, new_client, 'payment_added', null, advance, true);
  end if;
  return new_client;
end $$;

-- p_seen is the updated_at the person was looking at. If it moved, someone else saved first.
create function app.client_update(p_client uuid, p_profile jsonb, p_seen text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare before jsonb;
begin
  perform app.need_role('owner', 'hr', 'manager');
  perform app.lock_client(p_client);
  if (select updated_at from clients where id = p_client) <> p_seen::timestamptz then perform app.fail('STALE'); end if;
  before := app.client_snapshot(p_client);
  perform app.write_profile(p_client, p_profile);
  perform app.log_change(p_client, 'client_updated', before, app.client_snapshot(p_client), false);
end $$;

-- Changes future cycles only. Existing cycles keep their own copy.
create function app.client_set_package(p_client uuid, p_package jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare before jsonb;
begin
  perform app.need_role('owner', 'hr', 'manager');
  perform app.lock_client(p_client);
  before := app.package_snapshot(p_client);
  perform app.write_package(p_client, p_package);
  perform app.log_change(p_client, 'package_updated', before, app.package_snapshot(p_client), false);
end $$;

-- Sets the price for the current cycle and for the ones after it.
create function app.client_set_price(p_client uuid, p_price bigint, p_due date) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare current_cycle cycles; before jsonb;
begin
  perform app.need_role('owner', 'hr');
  perform app.lock_client(p_client);
  select * into current_cycle from cycles where client_id = p_client and status = 'active' order by start_date desc limit 1;
  if current_cycle.id is null then perform app.fail('NO_CYCLE'); end if;
  if p_due < current_cycle.start_date or p_due > current_cycle.start_date + 365 then perform app.fail('BAD_DUE_DATE'); end if;
  select jsonb_build_object('price_paise', price_paise, 'due_date', due_date) into before
    from cycle_billing where cycle_id = current_cycle.id;
  if p_price < (select discount_paise from cycle_billing where cycle_id = current_cycle.id) then
    perform app.fail('PRICE_BELOW_DISCOUNT');
  end if;
  update cycle_billing set price_paise = p_price, due_date = p_due where cycle_id = current_cycle.id;
  update client_billing set default_price_paise = p_price, default_due_days = p_due - current_cycle.start_date
    where client_id = p_client;
  perform app.log_change(p_client, 'price_set', before, jsonb_build_object('price_paise', p_price, 'due_date', p_due), true);
end $$;

create function app.client_set_logo(p_client uuid, p_file text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare previous text;
begin
  perform app.need_role('owner', 'hr', 'manager');
  perform app.lock_client(p_client);
  select logo_url into previous from clients where id = p_client;
  update clients set logo_url = p_file where id = p_client;
  perform app.log('client', p_client, p_client, 'logo_updated', null, null);
  return previous;
end $$;

-- How many posts are in each status. Shows numbers only, so HR can use it without reading posts.
create function app.cycle_counts()
returns table (cycle_id uuid, post_type post_type, status post_status, posts integer)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.cycle_id, p.type, p.status, count(*)::integer
  from posts p
  where p.agency_id = app.my_agency()
    and ((select app.has_role('owner', 'hr', 'manager')) or app.works_for_client(p.client_id))
  group by p.cycle_id, p.type, p.status
$$;

revoke execute on all functions in schema app from public;
grant execute on function
  app.today(), app.client_create(jsonb, jsonb, date, date, jsonb, jsonb), app.client_update(uuid, jsonb, text),
  app.client_set_package(uuid, jsonb), app.client_set_price(uuid, bigint, date), app.client_set_logo(uuid, text),
  app.cycle_counts()
to brandsway_app;
