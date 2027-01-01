create function public.edit_planner_recurring_transactions(
  p_user_id uuid,
  p_rows jsonb,
  p_name text
) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  expected_count integer;
  updated_count integer;
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise exception 'Sign in again before changing recurring transactions.';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or (p_name is not null and (btrim(p_name) = '' or char_length(p_name) > 80)) then
    raise exception 'Invalid recurring transaction edit.';
  end if;

  expected_count := jsonb_array_length(p_rows);
  if expected_count = 0 then
    raise exception 'Choose at least one transaction.';
  end if;

  update public.transactions t
  set name = coalesce(p_name, t.name),
      is_recurring = p_name is not null
  from jsonb_to_recordset(p_rows) as r(
    id uuid, name text, amount numeric, account_id uuid, category_id uuid,
    category text, created_at timestamptz, is_recurring boolean
  ), public.categories c
  where t.id = r.id
    and t.user_id = p_user_id
    and t.type = 'expense'
    and t.name = r.name
    and t.amount = r.amount
    and t.account_id = r.account_id
    and t.category_id = r.category_id
    and t.created_at = r.created_at
    and t.created_at <= now()
    and t.is_recurring = r.is_recurring
    and (p_name is not null or t.is_recurring)
    and c.id = t.category_id
    and c.name = r.category
    and lower(btrim(c.name)) not in ('debt', 'transfer');

  get diagnostics updated_count = row_count;
  if updated_count <> expected_count then
    raise exception 'Transactions changed since review. Review the current rows and try again.';
  end if;

  return updated_count;
end;
$$;

revoke all on function public.edit_planner_recurring_transactions(uuid, jsonb, text) from public, anon;
grant execute on function public.edit_planner_recurring_transactions(uuid, jsonb, text) to authenticated;
