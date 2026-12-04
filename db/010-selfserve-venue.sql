set search_path to makeyourstory, pg_catalog;
alter table selfserve_drafts add column if not exists venue_photo bytea;
alter table selfserve_purchases add column if not exists venue_photo bytea;
