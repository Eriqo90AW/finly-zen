-- Provision Internal for users who have completed account setup.
-- Existing transactions are left untouched (no Debt reclassification).
begin;

insert into public.categories (user_id, name, icon, color)
select u.id, 'Internal', 'swap_horiz', '#2c5364'
from auth.users u
where exists (select 1 from public.accounts a where a.user_id = u.id)
  and not exists (
  select 1
  from public.categories c
  where c.user_id = u.id
    and lower(btrim(c.name)) = 'internal'
);

commit;
