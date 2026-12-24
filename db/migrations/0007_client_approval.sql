-- Approval links for clients (PRD sections 6.2, 7.7, 8 and 12).
-- A link remembers the version that was sent, so nobody can approve something they did not see.

-- Set when someone confirms the message went out. A link closed before that never reached the client.
alter table approval_links add column sent_at timestamptz;
grant select (sent_at) on approval_links to brandsway_app;

create trigger announce after insert or update on public.approval_links for each row execute function app.announce();

-- Sending -------------------------------------------------------------------

create function app.approval_create(p_posts uuid[], p_token_hash bytea) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p posts; target uuid; owner_client uuid; made uuid; v uuid;
begin
  perform app.need_role('owner', 'manager');
  if coalesce(cardinality(p_posts), 0) = 0 then perform app.fail('NOT_FOUND'); end if;
  for target in select distinct x from unnest(p_posts) x order by x loop
    p := app.open_post(target);
    if owner_client is null then
      owner_client := p.client_id;
      insert into approval_links (agency_id, client_id, token_hash, expires_at, created_by)
        values (p.agency_id, p.client_id, p_token_hash, now() + interval '14 days', app.me()) returning id into made;
    elsif p.client_id <> owner_client then
      perform app.fail('ONE_CLIENT');
    end if;
    if p.status not in ('internal_review', 'sent_to_client') then perform app.fail('NOT_READY'); end if;
    v := p.current_version_id;
    -- A post with only a caption, or nothing yet, still needs a fixed copy of what is being sent.
    if v is null then
      insert into post_versions (agency_id, post_id, version_no, caption, created_by)
        values (p.agency_id, p.id, coalesce((select max(version_no) from post_versions where post_id = p.id), 0) + 1, p.caption, app.me())
        returning id into v;
      update posts set current_version_id = v where id = p.id;
    end if;
    insert into approval_link_posts (agency_id, link_id, post_id, version_id) values (p.agency_id, made, p.id, v);
  end loop;
  return made;
end $$;

create function app.open_link(p_link uuid) returns approval_links
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l approval_links;
begin
  perform app.need_role('owner', 'manager');
  select * into l from approval_links where id = p_link and agency_id = app.my_agency() for update;
  if l.id is null then perform app.fail('NOT_FOUND'); end if;
  return l;
end $$;

-- "Yes, I sent it." Posts the client already answered, or that changed meanwhile, are left alone.
-- Returns how many were left alone because they changed.
create function app.approval_sent(p_link uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l approval_links; item approval_link_posts; p posts; changed integer := 0;
begin
  l := app.open_link(p_link);
  update approval_links set sent_at = coalesce(sent_at, now()) where id = l.id;
  for item in select * from approval_link_posts where link_id = l.id and decision = 'pending' order by post_id loop
    select * into p from posts where id = item.post_id for update;
    if p.current_version_id is distinct from item.version_id or p.status not in ('internal_review', 'sent_to_client') then
      changed := changed + 1;
    elsif p.status = 'sent_to_client' then
      perform app.log_post(p, 'link_sent', null, null);
    else
      update posts set status = 'sent_to_client', status_changed_at = now() where id = p.id;
      perform app.log_post(p, 'status_changed', jsonb_build_object('status', p.status), jsonb_build_object('status', 'sent_to_client'));
    end if;
  end loop;
  return changed;
end $$;

create function app.approval_revoke(p_link uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l approval_links; p posts;
begin
  l := app.open_link(p_link);
  if l.revoked_at is not null then return; end if;
  update approval_links set revoked_at = now() where id = l.id;
  if l.sent_at is null then return; end if;
  for p in select x.* from posts x join approval_link_posts i on i.post_id = x.id where i.link_id = l.id loop
    perform app.log_post(p, 'link_revoked', null, null);
  end loop;
end $$;

-- The client's side, without an account -------------------------------------

create function app.approval_state(l approval_links) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when l.id is null then 'unknown' when l.revoked_at is not null then 'revoked'
              when l.expires_at <= now() then 'expired' else 'open' end
$$;

-- What the client can do with one post on the link.
create function app.approval_item_state(i approval_link_posts, p posts) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when i.decision <> 'pending' then i.decision::text
    when p.status = 'cancelled' then 'cancelled'
    when p.current_version_id is distinct from i.version_id then 'outdated'
    when p.status in ('approved', 'posted') then 'approved'
    when p.status in ('internal_review', 'sent_to_client') then 'open'
    else 'outdated' end
$$;

-- Everything the approval page shows, and nothing else. Reading it never changes anything.
create function app.approval_view(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare l approval_links; state text; agency text;
begin
  select * into l from approval_links where token_hash = p_token_hash;
  state := app.approval_state(l);
  if state = 'unknown' then return jsonb_build_object('state', state); end if;
  select name into agency from agencies where id = l.agency_id;
  if state <> 'open' then return jsonb_build_object('state', state, 'agency', agency); end if;
  return jsonb_build_object('state', state, 'agency', agency,
    'client', (select name from clients where id = l.client_id),
    'posts', (select jsonb_agg(jsonb_build_object(
        'id', p.id, 'type', p.type, 'topic', p.topic, 'date', p.publish_date, 'caption', v.caption,
        'preview', v.preview_path is not null, 'link', v.asset_url,
        'state', app.approval_item_state(i, p), 'who', i.client_name, 'comment', i.comment) order by p.publish_date, p.id)
      from approval_link_posts i join posts p on p.id = i.post_id left join post_versions v on v.id = i.version_id
      where i.link_id = l.id));
end $$;

create function app.approval_preview(p_token_hash bytea, p_post uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select v.preview_path from approval_links l
  join approval_link_posts i on i.link_id = l.id join post_versions v on v.id = i.version_id
  where l.token_hash = p_token_hash and i.post_id = p_post and app.approval_state(l) = 'open'
$$;

create function app.approval_answer(p_token_hash bytea, p_post uuid, p_decision approval_decision, p_name text, p_comment text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l approval_links; i approval_link_posts; p posts; state text; note text := nullif(btrim(p_comment), ''); who text := nullif(btrim(p_name), '');
begin
  if p_decision = 'pending' or who is null then perform app.fail('CHECK_FIELDS'); end if;
  if p_decision = 'changes_needed' and note is null then perform app.fail('COMMENT_REQUIRED'); end if;
  select * into l from approval_links where token_hash = p_token_hash for share;
  if app.approval_state(l) <> 'open' then perform app.fail('APPROVAL_ENDED'); end if;
  -- The post is locked first, as everywhere else, so two answers cannot both count.
  select x.* into p from posts x where x.id = p_post
    and exists (select 1 from approval_link_posts where link_id = l.id and post_id = x.id) for update;
  if p.id is null then perform app.fail('APPROVAL_ENDED'); end if;
  select * into i from approval_link_posts where link_id = l.id and post_id = p.id for update;
  state := app.approval_item_state(i, p);
  if state in ('approved', 'changes_needed') then perform app.fail('ALREADY_ANSWERED'); end if;
  if state <> 'open' then perform app.fail('OUTDATED'); end if;

  update approval_link_posts set decision = p_decision, client_name = who, comment = note, decided_at = now() where id = i.id;
  update posts set status = p_decision::text::post_status, status_changed_at = now() where id = p.id;
  if note is not null then
    insert into post_comments (agency_id, post_id, client_name, body, is_internal) values (p.agency_id, p.id, who, note, false);
  end if;
  insert into activity_log (agency_id, actor_label, entity_type, entity_id, client_id, action, old_value, new_value)
    values (p.agency_id, who || ' (client)', 'post', p.id, p.client_id, 'status_changed', jsonb_build_object('status', p.status),
            jsonb_strip_nulls(jsonb_build_object('status', p_decision, 'comment', note)));
end $$;

revoke execute on all functions in schema app from public;
grant execute on function
  app.approval_create(uuid[], bytea), app.approval_sent(uuid), app.approval_revoke(uuid),
  app.approval_view(bytea), app.approval_preview(bytea, uuid),
  app.approval_answer(bytea, uuid, approval_decision, text, text)
to brandsway_app;
