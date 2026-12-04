set search_path to makeyourstory, pg_catalog;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='selfserve_drafts'::regclass and conname='selfserve_drafts_occasion_check') then
    alter table selfserve_drafts drop constraint selfserve_drafts_template_check;
    alter table selfserve_drafts add constraint selfserve_drafts_occasion_check
      check (template in ('eternite','joyeuses-fetes','premiers-jours','confettis','billet-doux','a-table'));
  end if;
end $$;

insert into products(id,name,amount,category,active) values
  ('studio-amour','Billet doux',990,'amour',false),
  ('studio-invitation','À la même table',990,'invitation',false)
on conflict (id) do nothing;
