-- Tables and constraints (PRD section 11). Money is integer paise.
create extension if not exists btree_gist;
create schema if not exists app;

create type member_role       as enum ('owner', 'hr', 'manager', 'creator');
create type client_status     as enum ('active', 'paused', 'inactive');
create type post_type         as enum ('post', 'reel', 'carousel', 'story', 'other');
create type cycle_status      as enum ('draft', 'active', 'completed');
create type renewal_decision  as enum ('pending', 'renew', 'pause', 'stop');
create type post_status       as enum ('idea', 'in_progress', 'internal_review', 'sent_to_client',
                                       'changes_needed', 'approved', 'posted', 'cancelled');
create type payment_kind      as enum ('advance', 'regular');
create type payment_method    as enum ('upi', 'bank', 'cash', 'cheque', 'other');
create type approval_decision as enum ('pending', 'approved', 'changes_needed');
create type token_kind        as enum ('invite', 'reset');

create table agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  logo_url text,
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Login details. The app's database user has no access to this table at all.
create table accounts (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  password_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index accounts_email_key on accounts (email);

create table profiles (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  user_id uuid not null unique references accounts(id),
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  job_title text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on profiles (agency_id);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  profile_id uuid not null references profiles(id),
  role member_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, role)
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  profile_id uuid not null references profiles(id),
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on sessions (profile_id);

-- One-time links for joining and for password resets. Only the hash is stored.
create table account_tokens (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  profile_id uuid not null references profiles(id),
  kind token_kind not null,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on account_tokens (profile_id);

create table login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  ip text not null,
  created_at timestamptz not null default now()
);
create index on login_attempts (created_at);

create table clients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  name text not null check (length(btrim(name)) between 1 and 160),
  logo_url text,
  contact_name text,
  contact_phone text,
  whatsapp_group_name text,
  platforms text[] not null default '{}',
  brand_colors text[] not null default '{}',
  drive_folder_url text,
  billing_day smallint not null check (billing_day between 1 and 31),
  status client_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on clients (agency_id, status);

create table package_items (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  client_id uuid not null references clients(id),
  post_type post_type not null,
  quantity smallint not null check (quantity between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, post_type)
);

create table client_billing (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  client_id uuid not null unique references clients(id),
  default_price_paise bigint check (default_price_paise >= 0),
  default_due_days smallint not null default 0 check (default_due_days between 0 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table cycles (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  client_id uuid not null references clients(id),
  start_date date not null,
  end_date date not null,
  status cycle_status not null default 'draft',
  renewal_decision renewal_decision not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cycles_dates_in_order check (end_date > start_date),
  -- end_date is the first day of the next cycle, so it is not part of this one.
  constraint cycles_no_overlap exclude using gist
    (client_id with =, daterange(start_date, end_date, '[)') with &&),
  unique (id, client_id)
);

create table cycle_items (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  cycle_id uuid not null references cycles(id),
  post_type post_type not null,
  quantity smallint not null check (quantity between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id, post_type)
);

create table cycle_billing (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  cycle_id uuid not null unique references cycles(id),
  price_paise bigint check (price_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discount_within_price check (discount_paise <= coalesce(price_paise, 0))
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  cycle_id uuid not null references cycles(id),
  amount_paise bigint not null check (amount_paise > 0),
  paid_on date not null,
  kind payment_kind not null default 'regular',
  method payment_method not null,
  reference text,
  note text,
  recorded_by uuid not null references profiles(id),
  voided_at timestamptz,
  voided_by uuid references profiles(id),
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint void_is_complete check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and length(btrim(void_reason)) > 0))
);
create index on payments (cycle_id);

create table posts (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  client_id uuid not null references clients(id),
  cycle_id uuid not null,
  type post_type not null,
  topic text,
  caption text,
  platforms text[] not null default '{}',
  publish_date date not null,
  internal_due_date date,
  assignee_id uuid references profiles(id),
  status post_status not null default 'idea',
  status_changed_at timestamptz not null default now(),
  live_url text,
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A post's cycle must belong to the same client.
  foreign key (cycle_id, client_id) references cycles (id, client_id)
);
create index on posts (agency_id, publish_date);
create index on posts (client_id, publish_date);
create index on posts (cycle_id);
create index on posts (assignee_id, publish_date);
create index on posts (agency_id, status);

create table post_versions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  post_id uuid not null references posts(id),
  version_no integer not null check (version_no > 0),
  preview_path text,
  asset_url text,
  caption text,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (post_id, version_no),
  unique (id, post_id)
);
alter table posts add foreign key (current_version_id, id) references post_versions (id, post_id);

create table post_comments (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  post_id uuid not null references posts(id),
  author_id uuid references profiles(id),
  client_name text,
  body text not null check (length(btrim(body)) between 1 and 4000),
  is_internal boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint has_one_author check ((author_id is null) <> (client_name is null))
);
create index on post_comments (post_id, created_at);

create table approval_links (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  client_id uuid not null references clients(id),
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on approval_links (client_id);

create table approval_link_posts (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  link_id uuid not null references approval_links(id),
  post_id uuid not null references posts(id),
  version_id uuid,
  decision approval_decision not null default 'pending',
  client_name text,
  comment text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (link_id, post_id),
  foreign key (version_id, post_id) references post_versions (id, post_id),
  constraint changes_need_comment check (decision <> 'changes_needed' or length(btrim(comment)) > 0)
);
create index on approval_link_posts (post_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  recipient_id uuid not null references profiles(id),
  type text not null,
  entity_id uuid,
  dedupe_key text not null unique,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on notifications (recipient_id, created_at desc);

create table activity_log (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  actor_id uuid references profiles(id),
  actor_label text not null,
  entity_type text not null check (entity_type in ('member', 'client', 'cycle', 'payment', 'post')),
  entity_id uuid not null,
  client_id uuid references clients(id),
  action text not null,
  old_value jsonb,
  new_value jsonb,
  is_financial boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on activity_log (client_id, created_at desc);
create index on activity_log (entity_id, created_at desc);

create function app.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function app.block_change() returns trigger language plpgsql as $$
begin
  raise exception '% rows cannot be %d', tg_table_name, lower(tg_op) using errcode = 'P0001';
end $$;

do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
           where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format('create trigger touch_updated_at before update on public.%I
                    for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;

-- Payments are voided, never deleted. History is never rewritten.
create trigger payments_no_delete before delete on payments
  for each row execute function app.block_change();
create trigger activity_no_rewrite before update or delete on activity_log
  for each row execute function app.block_change();
