set search_path to makeyourstory, pg_catalog;

create table if not exists selfserve_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references customers(id),
  browser_digest text,
  claim_email text,
  template text not null check (template in ('eternite','joyeuses-fetes')),
  contents jsonb not null default '{}'::jsonb,
  revision integer not null default 0,
  photo bytea,
  current_order_id uuid references orders(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (owner_id is not null or browser_digest is not null)
);
create index if not exists selfserve_drafts_owner on selfserve_drafts(owner_id);
create index if not exists selfserve_drafts_browser on selfserve_drafts(browser_digest);

create table if not exists selfserve_purchases (
  order_id uuid primary key references orders(id),
  draft_id uuid not null references selfserve_drafts(id) on delete restrict,
  snapshot jsonb not null,
  template text not null,
  photo bytea,
  public_key text unique,
  published_at timestamptz,
  expires_at timestamptz,
  check (public_key is null or (published_at is not null and expires_at is not null))
);
create index if not exists selfserve_purchases_draft on selfserve_purchases(draft_id);
