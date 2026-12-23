set search_path to makeyourstory, pg_catalog;
-- Deliberately absent from the legacy invitation checkout.
insert into products (id, name, amount, category, active)
values ('film-3d', 'Film 3D personnalisé', 499, 'film', false)
on conflict (id) do update set amount = excluded.amount
  where products.category = 'film' and products.amount = 2990;
create table if not exists film_orders (
  order_id uuid primary key references orders(id),
  first_name text not null,
  drawing uuid not null unique,
  input_digest text not null,
  rights_at timestamptz not null default now(),
  movie uuid unique,
  link_digest text unique,
  delivered_at timestamptz,
  expires_at timestamptz,
  check ((movie is null and link_digest is null and delivered_at is null and expires_at is null)
      or (movie is not null and link_digest is not null and delivered_at is not null and expires_at is not null))
);
create index if not exists film_expiry on film_orders(expires_at);
