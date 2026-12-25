-- A payment tracker with one row per client: monthly fee, due date, and how much has come in.

-- p_rows: id or a new name, start_date, end_date, price_paise, received_before, and one payment or null.
-- p_later: give the client's newer months the same fee, as not paid yet.
-- received_before is what the preview showed, so money added in the meantime is never counted twice.
create function app.import_tracker(p_rows jsonb, p_later boolean) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; y cycles; last cycles; client uuid; made payments; month record; days smallint; got bigint; total integer := 0; is_new boolean;
begin
  perform app.need_role('owner', 'hr');
  perform set_config('app.quiet', 'on', true);
  for r in select * from jsonb_to_recordset(p_rows)
           as x(id uuid, name text, start_date date, end_date date, price_paise bigint, received_before bigint, payment jsonb) loop
    client := r.id;
    is_new := client is null;
    if is_new then
      insert into clients (agency_id, name, billing_day) values (app.my_agency(), r.name, extract(day from r.start_date)) returning id into client;
      perform app.write_profile(client, jsonb_build_object('name', r.name, 'platforms', '[]'::jsonb, 'brand_colors', '[]'::jsonb));
      insert into client_billing (agency_id, client_id) values (app.my_agency(), client);
      perform app.log('client', client, client, 'client_created', null,
        app.client_snapshot(client) || jsonb_build_object('package', app.package_snapshot(client), 'imported', true));
    else
      perform app.lock_client(client);
    end if;
    select default_due_days into days from client_billing where client_id = client;

    y := null;
    select * into y from cycles where client_id = client and r.start_date >= start_date and r.start_date < end_date;
    if y.id is null then
      -- A running month for a client who is already here comes only from a renewal.
      if r.start_date > app.today() or (not is_new and r.end_date > app.today()) then perform app.fail('MONTH_NOT_PAST'); end if;
      last := app.last_cycle(client);
      begin
        insert into cycles (agency_id, client_id, start_date, end_date, status, renewal_decision)
          values (app.my_agency(), client, r.start_date, r.end_date, (case when r.end_date <= app.today() then 'completed' else 'active' end)::cycle_status,
                  case when last.id is null then 'pending' when r.start_date < last.start_date then 'renew' else last.renewal_decision end)
          returning * into y;
      exception when exclusion_violation then perform app.fail('CYCLE_OVERLAP');
      end;
      -- The decision always sits on the newest month.
      if r.start_date > last.start_date then update cycles set renewal_decision = 'renew' where id = last.id; end if;
      perform app.log('cycle', y.id, client, 'month_added', null, jsonb_build_object('start_date', y.start_date, 'end_date', y.end_date));
    end if;
    if y.status = 'draft' and not exists (select 1 from cycle_billing where cycle_id = y.id) then perform app.fail('NOT_RENEWED'); end if;
    insert into cycle_billing (agency_id, cycle_id, price_paise, due_date)
      values (y.agency_id, y.id, null, y.start_date + coalesce(days, 0)) on conflict (cycle_id) do nothing;

    if r.price_paise is not null then
      update client_billing set default_price_paise = r.price_paise where client_id = client and default_price_paise is null;
      -- A price that is already here is never changed by a sheet.
      for month in
        update cycle_billing b set price_paise = r.price_paise from cycles c
          where c.id = b.cycle_id and c.client_id = client and b.price_paise is null and (c.id = y.id or (p_later and c.start_date > y.start_date))
          returning c.id, b.due_date
      loop
        perform app.log('cycle', month.id, client, 'price_set', null, jsonb_build_object('price_paise', r.price_paise, 'due_date', month.due_date), true);
      end loop;
    end if;

    if r.payment is not null then
      select coalesce(sum(amount_paise), 0) into got from payments where cycle_id = y.id and voided_at is null;
      if got <> r.received_before or exists (select 1 from payments where id = (r.payment ->> 'id')::uuid) then perform app.fail('STALE'); end if;
      if (r.payment ->> 'paid_on')::date > app.today() then perform app.fail('FUTURE_PAYMENT'); end if;
      insert into payments (id, agency_id, cycle_id, amount_paise, paid_on, kind, method, note, recorded_by)
        values ((r.payment ->> 'id')::uuid, y.agency_id, y.id, (r.payment ->> 'amount_paise')::bigint, (r.payment ->> 'paid_on')::date,
                (r.payment ->> 'kind')::payment_kind, (r.payment ->> 'method')::payment_method, r.payment ->> 'note', app.me()) returning * into made;
      perform app.log('payment', made.id, client, 'payment_added', null, app.payment_facts(made), true);
    end if;
    total := total + 1;
  end loop;
  perform set_config('app.quiet', '', true);
  return total;
end $$;

revoke execute on all functions in schema app from public;
grant execute on function app.import_tracker(jsonb, boolean) to brandsway_app;
