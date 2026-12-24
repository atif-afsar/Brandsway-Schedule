-- Charges, payments, renewals and the daily job (PRD sections 5.5, 6.3, 6.4 and 12).
--
-- A charge is a row in cycle_billing. A draft month has none until the owner renews,
-- so nobody can owe money for a month that was never agreed.
-- A draft is confirmed when the month before it has the decision 'renew'.

create unique index one_draft_per_client on cycles (client_id) where status = 'draft';
create unique index one_active_per_client on cycles (client_id) where status = 'active';

-- Like app.log, and also works for the daily job, when nobody is signed in.
create function app.log_client(p_entity_type text, p_entity uuid, p_client uuid, p_action text, p_old jsonb, p_new jsonb,
                               p_financial boolean default false) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.me() is not null then
    perform app.log(p_entity_type, p_entity, p_client, p_action, p_old, p_new, p_financial);
  else
    insert into activity_log (agency_id, actor_label, entity_type, entity_id, client_id, action, old_value, new_value, is_financial)
      select agency_id, 'Automatic', p_entity_type, p_entity, p_client, p_action, p_old, p_new, p_financial
      from clients where id = p_client;
  end if;
end $$;

-- Same as before, but takes the agency from the client, so the daily job can use it.
create or replace function app.add_cycle(p_client uuid, p_start date, p_end date, p_status cycle_status, p_slots jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare new_cycle uuid;
begin
  insert into cycles (agency_id, client_id, start_date, end_date, status)
    select agency_id, id, p_start, p_end, p_status from clients where id = p_client returning id into new_cycle;
  insert into cycle_items (agency_id, cycle_id, post_type, quantity)
    select agency_id, new_cycle, post_type, quantity from package_items where client_id = p_client;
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

create function app.last_cycle(p_client uuid) returns cycles
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select * from cycles where client_id = p_client and status <> 'draft' order by start_date desc limit 1
$$;
create function app.draft_cycle(p_client uuid) returns cycles
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select * from cycles where client_id = p_client and status = 'draft'
$$;

-- An empty slot nobody has worked on. Only these may ever be removed.
create function app.is_blank(p posts) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.status = 'idea' and p.topic is null and p.caption is null and p.assignee_id is null
    and p.internal_due_date is null and p.live_url is null
    and not exists (select 1 from post_versions where post_id = p.id)
    and not exists (select 1 from post_comments where post_id = p.id)
    and not exists (select 1 from approval_link_posts where post_id = p.id)
$$;

-- Fits a draft month to new dates and to the client's package. Work already started is kept.
-- p_slots is a full set of slots for the new dates, and only as many as needed are used.
create function app.reshape_draft(p_cycle uuid, p_start date, p_end date, p_slots jsonb) returns void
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

-- Closes a month that has ended, then starts the next one or pauses or stops the client, as decided.
create function app.settle_client(p_client uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; d cycles; wanted client_status;
begin
  y := app.last_cycle(p_client);
  if y.status = 'active' and y.end_date <= app.today() then
    update cycles set status = 'completed' where id = y.id;
    perform app.log_client('cycle', y.id, p_client, 'month_ended', null, jsonb_build_object('start_date', y.start_date, 'end_date', y.end_date));
    y.status := 'completed';
  end if;
  if y.status = 'active' then return; end if;
  if y.renewal_decision = 'renew' then
    d := app.draft_cycle(p_client);
    if d.start_date <= app.today() then
      update cycles set status = 'active' where id = d.id;
      perform app.log_client('cycle', d.id, p_client, 'month_started', null, jsonb_build_object('start_date', d.start_date, 'end_date', d.end_date));
    end if;
  elsif y.renewal_decision in ('pause', 'stop') then
    wanted := case y.renewal_decision when 'pause' then 'paused' else 'inactive' end;
    update clients set status = wanted where id = p_client and status <> wanted;
  end if;
end $$;

-- Confirms the next month and creates its charge. Can be used again to edit it until it starts.
-- Also brings back a paused or stopped client.
create function app.client_renew(p_client uuid, p_start date, p_end date, p_package jsonb, p_price bigint, p_due date, p_slots jsonb)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; d cycles; target uuid; before_package jsonb; before_bill jsonb; was client_status;
begin
  perform app.need_role('owner');
  perform app.lock_client(p_client);
  y := app.last_cycle(p_client);
  d := app.draft_cycle(p_client);
  if p_end <= app.today() then perform app.fail('CYCLE_ENDED'); end if;
  if p_start < y.end_date then perform app.fail('CYCLE_OVERLAP'); end if;
  if p_due < p_start or p_due > p_start + 365 then perform app.fail('BAD_DUE_DATE'); end if;

  before_package := app.package_snapshot(p_client);
  perform app.write_package(p_client, p_package);
  if d.id is null then
    target := app.add_cycle(p_client, p_start, p_end, 'draft', p_slots);
  else
    target := d.id;
    perform app.reshape_draft(target, p_start, p_end, p_slots);
  end if;

  select jsonb_build_object('price_paise', price_paise, 'due_date', due_date) into before_bill from cycle_billing where cycle_id = target;
  if coalesce(p_price, 0) < (select discount_paise from cycle_billing where cycle_id = target) then
    perform app.fail('PRICE_BELOW_DISCOUNT');
  end if;
  insert into cycle_billing (agency_id, cycle_id, price_paise, due_date) values (app.my_agency(), target, p_price, p_due)
    on conflict (cycle_id) do update set price_paise = excluded.price_paise, due_date = excluded.due_date;
  update client_billing set default_price_paise = p_price, default_due_days = p_due - p_start where client_id = p_client;

  select status into was from clients where id = p_client;
  update clients set status = 'active',
    -- A start the owner chose becomes the client's new billing day.
    billing_day = case when p_start is distinct from coalesce(d.start_date, y.end_date) then extract(day from p_start) else billing_day end
  where id = p_client;
  update cycles set renewal_decision = 'renew' where id = y.id;

  perform app.log('cycle', target, p_client,
    case when was <> 'active' then 'client_resumed' when before_bill is null then 'client_renewed' else 'renewal_edited' end,
    null, jsonb_build_object('start_date', p_start, 'end_date', p_end, 'package', app.package_snapshot(p_client)));
  if before_bill is null then
    perform app.log('cycle', target, p_client, 'price_set', null, jsonb_build_object('price_paise', p_price, 'due_date', p_due), true);
  else
    perform app.log_change(p_client, 'price_set', before_bill, jsonb_build_object('price_paise', p_price, 'due_date', p_due), true);
  end if;
  perform app.settle_client(p_client);
  return target;
end $$;

-- Pause or stop. The current month runs to its end. The prepared next month is removed.
create function app.client_end(p_client uuid, p_decision renewal_decision, p_confirm boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; d cycles; p posts;
begin
  perform app.need_role('owner');
  if p_decision not in ('pause', 'stop') then perform app.fail('FORBIDDEN'); end if;
  perform app.lock_client(p_client);
  y := app.last_cycle(p_client);
  if y.id is null then perform app.fail('NO_CYCLE'); end if;
  d := app.draft_cycle(p_client);
  if d.id is not null then
    if exists (select 1 from payments where cycle_id = d.id and voided_at is null) then perform app.fail('NEXT_MONTH_PAID'); end if;
    if not p_confirm and exists (select 1 from posts x where x.cycle_id = d.id and x.status <> 'cancelled' and not app.is_blank(x)) then
      perform app.fail('NEXT_MONTH_HAS_WORK');
    end if;
    delete from posts x where x.cycle_id = d.id and app.is_blank(x);
    -- Started work is cancelled, not deleted, and stays with the last month so it can be brought back.
    for p in select * from posts where cycle_id = d.id loop
      update posts set cycle_id = y.id, publish_date = y.end_date - 1, status = 'cancelled', status_changed_at = now() where id = p.id;
      perform app.log_post(p, 'post_updated', jsonb_build_object('publish_date', p.publish_date), jsonb_build_object('publish_date', y.end_date - 1));
      if p.status <> 'cancelled' then
        perform app.log_post(p, 'status_changed', jsonb_build_object('status', p.status), jsonb_build_object('status', 'cancelled'));
      end if;
    end loop;
    update payments set cycle_id = y.id where cycle_id = d.id;
    delete from cycle_billing where cycle_id = d.id;
    delete from cycle_items where cycle_id = d.id;
    delete from cycles where id = d.id;
  end if;
  update cycles set renewal_decision = p_decision where id = y.id;
  perform app.log('cycle', y.id, p_client, case p_decision when 'pause' then 'client_paused' else 'client_stopped' end,
    null, jsonb_build_object('end_date', y.end_date));
  perform app.settle_client(p_client);
end $$;

-- Changes the months to come, including a next month that is already prepared.
drop function app.client_set_package(uuid, jsonb);
create function app.client_set_package(p_client uuid, p_package jsonb, p_slots jsonb default null) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare before jsonb; d cycles;
begin
  perform app.need_role('owner', 'hr', 'manager');
  perform app.lock_client(p_client);
  before := app.package_snapshot(p_client);
  perform app.write_package(p_client, p_package);
  d := app.draft_cycle(p_client);
  if d.id is not null then
    -- The next month appeared after the person opened the form.
    if p_slots is null then perform app.fail('STALE'); end if;
    perform app.reshape_draft(d.id, d.start_date, d.end_date, p_slots);
  end if;
  perform app.log_change(p_client, 'package_updated', before, app.package_snapshot(p_client), false);
end $$;

create or replace function app.client_set_price(p_client uuid, p_price bigint, p_due date) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare current_cycle cycles; d cycles; before jsonb;
begin
  perform app.need_role('owner', 'hr');
  perform app.lock_client(p_client);
  select * into current_cycle from cycles where client_id = p_client and status = 'active' order by start_date desc limit 1;
  if current_cycle.id is null then perform app.fail('NO_CYCLE'); end if;
  if p_due < current_cycle.start_date or p_due > current_cycle.start_date + 365 then perform app.fail('BAD_DUE_DATE'); end if;
  d := app.draft_cycle(p_client);
  select jsonb_build_object('price_paise', price_paise, 'due_date', due_date) into before
    from cycle_billing where cycle_id = current_cycle.id;
  if p_price < (select max(discount_paise) from cycle_billing where cycle_id in (current_cycle.id, d.id)) then
    perform app.fail('PRICE_BELOW_DISCOUNT');
  end if;
  update cycle_billing set price_paise = p_price, due_date = p_due where cycle_id = current_cycle.id;
  -- Only a renewed month has a charge to change.
  update cycle_billing set price_paise = p_price, due_date = d.start_date + (p_due - current_cycle.start_date) where cycle_id = d.id;
  update client_billing set default_price_paise = p_price, default_due_days = p_due - current_cycle.start_date
    where client_id = p_client;
  perform app.log_change(p_client, 'price_set', before, jsonb_build_object('price_paise', p_price, 'due_date', p_due), true);
end $$;

-- Payments --------------------------------------------------------------------

-- Finds a month that has a charge, and locks its client so balances change one at a time.
create function app.open_charge(p_cycle uuid) returns cycles
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles;
begin
  perform app.need_role('owner', 'hr');
  select * into y from cycles where id = p_cycle and agency_id = app.my_agency();
  if y.id is null then perform app.fail('NOT_FOUND'); end if;
  perform app.lock_client(y.client_id);
  perform 1 from cycle_billing where cycle_id = p_cycle;
  if not found then perform app.fail('NOT_RENEWED'); end if;
  return y;
end $$;

-- One month only. The client's usual price stays as it is.
create function app.cycle_set_charge(p_cycle uuid, p_price bigint, p_discount bigint, p_due date) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; before jsonb; changed jsonb := jsonb_build_object('price_paise', p_price, 'discount_paise', p_discount, 'due_date', p_due);
begin
  y := app.open_charge(p_cycle);
  if p_discount > coalesce(p_price, 0) then perform app.fail('PRICE_BELOW_DISCOUNT'); end if;
  if p_due < y.start_date or p_due > y.start_date + 365 then perform app.fail('BAD_DUE_DATE'); end if;
  select jsonb_build_object('price_paise', price_paise, 'discount_paise', discount_paise, 'due_date', due_date) into before
    from cycle_billing where cycle_id = p_cycle;
  if before = changed then return; end if;
  update cycle_billing set price_paise = p_price, discount_paise = p_discount, due_date = p_due where cycle_id = p_cycle;
  perform app.log('cycle', p_cycle, y.client_id, 'charge_updated', before, changed || jsonb_build_object('start_date', y.start_date), true);
end $$;

create function app.payment_facts(p payments) returns jsonb
language sql immutable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('amount_paise', p.amount_paise, 'paid_on', p.paid_on, 'method', p.method, 'reference', p.reference, 'note', p.note)
$$;

-- The browser chooses the id, so sending the same form twice cannot record the money twice.
create function app.payment_add(p_id uuid, p_cycle uuid, p_amount bigint, p_paid_on date, p_method payment_method,
                                p_reference text, p_note text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; made payments;
begin
  y := app.open_charge(p_cycle);
  if p_paid_on > app.today() then perform app.fail('FUTURE_PAYMENT'); end if;
  insert into payments (id, agency_id, cycle_id, amount_paise, paid_on, kind, method, reference, note, recorded_by)
    values (p_id, y.agency_id, p_cycle, p_amount, p_paid_on,
            case when p_paid_on < y.start_date then 'advance' else 'regular' end::payment_kind, p_method, p_reference, p_note, app.me())
    on conflict (id) do nothing returning * into made;
  if made.id is null then return; end if;
  perform app.log('payment', made.id, y.client_id, 'payment_added', null, app.payment_facts(made), true);
end $$;

create function app.open_payment(p_payment uuid) returns payments
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p payments;
begin
  perform app.need_role('owner');
  select * into p from payments where id = p_payment and agency_id = app.my_agency() for update;
  if p.id is null then perform app.fail('NOT_FOUND'); end if;
  if p.voided_at is not null then perform app.fail('STALE'); end if;
  return p;
end $$;

create function app.payment_update(p_payment uuid, p_amount bigint, p_paid_on date, p_method payment_method,
                                   p_reference text, p_note text, p_seen text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p payments; after payments; b jsonb; a jsonb; keys text[];
begin
  p := app.open_payment(p_payment);
  if p.updated_at <> p_seen::timestamptz then perform app.fail('STALE'); end if;
  if p_paid_on > app.today() then perform app.fail('FUTURE_PAYMENT'); end if;
  b := app.payment_facts(p);
  update payments set amount_paise = p_amount, paid_on = p_paid_on, method = p_method, reference = p_reference, note = p_note
    where id = p.id returning * into after;
  a := app.payment_facts(after);
  select array_agg(key) into keys from jsonb_object_keys(b) key where b -> key is distinct from a -> key;
  if keys is null then return; end if;
  perform app.log('payment', p.id, app.client_of_cycle(p.cycle_id), 'payment_updated',
    (select jsonb_object_agg(key, value) from jsonb_each(b) where key = any(keys)),
    (select jsonb_object_agg(key, value) from jsonb_each(a) where key = any(keys)), true);
end $$;

create function app.payment_void(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p payments;
begin
  p := app.open_payment(p_payment);
  update payments set voided_at = now(), voided_by = app.me(), void_reason = btrim(p_reason) where id = p.id;
  perform app.log('payment', p.id, app.client_of_cycle(p.cycle_id), 'payment_voided', app.payment_facts(p),
    jsonb_build_object('reason', btrim(p_reason)), true);
end $$;

-- Daily job -------------------------------------------------------------------
-- Runs with nobody signed in. It takes no choices from the caller, and repeating it changes nothing.

create function app.needs_draft(p_client uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from clients c, app.last_cycle(c.id) y
    where c.id = p_client and c.status = 'active' and y.renewal_decision = 'pending' and y.end_date - 7 <= app.today()
      and exists (select 1 from package_items where client_id = c.id))
    and not exists (select 1 from cycles where client_id = p_client and status = 'draft')
$$;

create function app.daily_roll() returns table (client_id uuid, start_date date, billing_day smallint, package jsonb)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c uuid;
begin
  -- When two copies of the app run, only one does the work.
  if not pg_try_advisory_xact_lock(727002) then return; end if;
  for c in select id from clients where status = 'active' order by id for update loop
    -- Twice, in case the server was off for more than a whole month.
    perform app.settle_client(c);
    perform app.settle_client(c);
  end loop;
  return query select k.id, y.end_date, k.billing_day, app.package_snapshot(k.id)
    from clients k, app.last_cycle(k.id) y where app.needs_draft(k.id);
end $$;

create function app.daily_draft(p_client uuid, p_end date, p_slots jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare y cycles; made uuid;
begin
  perform 1 from clients where id = p_client for update;
  if not app.needs_draft(p_client) then return; end if;
  y := app.last_cycle(p_client);
  if p_end - y.end_date not between 1 and 31 then perform app.fail('SLOTS_MISMATCH'); end if;
  made := app.add_cycle(p_client, y.end_date, p_end, 'draft', p_slots);
  perform app.log_client('cycle', made, p_client, 'month_prepared', null, jsonb_build_object('start_date', y.end_date, 'end_date', p_end));
end $$;

revoke execute on all functions in schema app from public;
grant execute on function
  app.client_renew(uuid, date, date, jsonb, bigint, date, jsonb), app.client_end(uuid, renewal_decision, boolean),
  app.client_set_package(uuid, jsonb, jsonb), app.cycle_set_charge(uuid, bigint, bigint, date),
  app.payment_add(uuid, uuid, bigint, date, payment_method, text, text),
  app.payment_update(uuid, bigint, date, payment_method, text, text, text), app.payment_void(uuid, text),
  app.daily_roll(), app.daily_draft(uuid, date, jsonb)
to brandsway_app;
