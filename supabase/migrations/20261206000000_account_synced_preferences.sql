begin;

create or replace function public.set_account_sync_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  new.updated_at = now();
  return new;
end
$fn$;

revoke execute on function public.set_account_sync_updated_at() from public, anon, authenticated;

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  monthly_limit numeric not null default 9100000 check (monthly_limit >= 0),
  user_name text not null default 'User',
  date_period text not null default '1-30' check (date_period in ('1-30', '21-20', '25-25')),
  currency_view text not null default 'IDR' check (currency_view in ('IDR', 'USD')),
  active_portfolio_id uuid null references public.portfolios(id) on delete set null,
  ui_prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(ui_prefs) = 'object'),
  legacy_targets_imported_at timestamptz null,
  legacy_alerts_imported_at timestamptz null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_preferences_active_portfolio_id
  on public.user_preferences (active_portfolio_id);

create table if not exists public.planner_scenarios (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schema_version smallint not null default 1 check (schema_version = 1),
  edits jsonb not null default '{}'::jsonb check (jsonb_typeof(edits) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.portfolio_target_allocations (
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  asset_ticker text not null check (length(trim(asset_ticker)) > 0),
  target_allocation numeric not null check (target_allocation >= 0 and target_allocation <= 100),
  updated_at timestamptz not null default now(),
  primary key (portfolio_id, asset_ticker)
);

create table if not exists public.price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null check (length(trim(ticker)) > 0),
  company_name text not null default '',
  target_price numeric not null check (target_price > 0),
  condition text not null check (condition in ('above', 'below')),
  triggered boolean not null default false,
  triggered_at timestamptz null,
  dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_price_alerts_user_created
  on public.price_alerts (user_id, created_at desc);

drop trigger if exists set_user_preferences_updated_at on public.user_preferences;
create trigger set_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_account_sync_updated_at();

drop trigger if exists set_planner_scenarios_updated_at on public.planner_scenarios;
create trigger set_planner_scenarios_updated_at
  before update on public.planner_scenarios
  for each row execute function public.set_account_sync_updated_at();

drop trigger if exists set_portfolio_target_allocations_updated_at on public.portfolio_target_allocations;
create trigger set_portfolio_target_allocations_updated_at
  before update on public.portfolio_target_allocations
  for each row execute function public.set_account_sync_updated_at();

drop trigger if exists set_price_alerts_updated_at on public.price_alerts;
create trigger set_price_alerts_updated_at
  before update on public.price_alerts
  for each row execute function public.set_account_sync_updated_at();

alter table public.user_preferences enable row level security;
alter table public.planner_scenarios enable row level security;
alter table public.portfolio_target_allocations enable row level security;
alter table public.price_alerts enable row level security;

revoke all on table public.user_preferences from public, anon, authenticated;
revoke all on table public.planner_scenarios from public, anon, authenticated;
revoke all on table public.portfolio_target_allocations from public, anon, authenticated;
revoke all on table public.price_alerts from public, anon, authenticated;

grant select, insert, update, delete on table public.user_preferences to authenticated;
grant select, insert, update, delete on table public.planner_scenarios to authenticated;
grant select, insert, update, delete on table public.portfolio_target_allocations to authenticated;
grant select, insert, update, delete on table public.price_alerts to authenticated;

drop policy if exists own_rows on public.user_preferences;
create policy own_rows on public.user_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      active_portfolio_id is null
      or exists (
        select 1 from public.portfolios p
        where p.id = active_portfolio_id and p.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists own_rows on public.planner_scenarios;
create policy own_rows on public.planner_scenarios
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists own_portfolio_target_allocations on public.portfolio_target_allocations;
create policy own_portfolio_target_allocations on public.portfolio_target_allocations
  for all to authenticated
  using (
    portfolio_id in (
      select p.id from public.portfolios p where p.user_id = (select auth.uid())
    )
  )
  with check (
    portfolio_id in (
      select p.id from public.portfolios p where p.user_id = (select auth.uid())
    )
  );

drop policy if exists own_rows on public.price_alerts;
create policy own_rows on public.price_alerts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.initialize_user_preferences(
  p_monthly_limit numeric default 9100000,
  p_user_name text default 'User',
  p_date_period text default '1-30',
  p_currency_view text default 'IDR',
  p_active_portfolio_id uuid default null,
  p_ui_prefs jsonb default '{}'::jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_monthly_limit numeric;
  v_user_name text;
  v_date_period text;
  v_currency_view text;
  v_portfolio_id uuid := null;
  v_ui_prefs jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_monthly_limit := case
    when p_monthly_limit is not null and p_monthly_limit >= 0 then p_monthly_limit
    else 9100000
  end;

  v_user_name := coalesce(nullif(p_user_name, ''), 'User');

  v_date_period := case
    when p_date_period in ('1-30', '21-20', '25-25') then p_date_period
    else '1-30'
  end;

  v_currency_view := case
    when p_currency_view in ('IDR', 'USD') then p_currency_view
    else 'IDR'
  end;

  if p_active_portfolio_id is not null then
    select p.id into v_portfolio_id
    from public.portfolios p
    where p.id = p_active_portfolio_id and p.user_id = v_user_id
    limit 1;
  end if;

  v_ui_prefs := case
    when p_ui_prefs is not null and jsonb_typeof(p_ui_prefs) = 'object' then p_ui_prefs
    else '{}'::jsonb
  end;

  insert into public.user_preferences (
    user_id,
    monthly_limit,
    user_name,
    date_period,
    currency_view,
    active_portfolio_id,
    ui_prefs
  )
  values (
    v_user_id,
    v_monthly_limit,
    v_user_name,
    v_date_period,
    v_currency_view,
    v_portfolio_id,
    v_ui_prefs
  )
  on conflict (user_id) do nothing;
end
$fn$;

create or replace function public.patch_user_preferences(p_patch jsonb)
returns public.user_preferences
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_current public.user_preferences%rowtype;
  v_updated public.user_preferences%rowtype;
  v_ui jsonb;
  v_inc jsonb;
  v_markets_old jsonb;
  v_markets_inc jsonb;
  v_markets_merged jsonb;
  v_monthly_limit numeric;
  v_user_name text;
  v_date_period text;
  v_currency_view text;
  v_active_portfolio_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Preference patch must be a JSON object';
  end if;

  insert into public.user_preferences (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  select * into v_current
  from public.user_preferences
  where user_id = v_user_id
  for update;

  v_ui := coalesce(v_current.ui_prefs, '{}'::jsonb);

  if p_patch ? 'uiPrefs' and jsonb_typeof(p_patch->'uiPrefs') = 'object' then
    v_inc := p_patch->'uiPrefs';

    if v_inc ? 'portfolioAssetsSort' and jsonb_typeof(v_inc->'portfolioAssetsSort') = 'object' then
      v_ui := jsonb_set(
        v_ui,
        '{portfolioAssetsSort}',
        coalesce(v_ui->'portfolioAssetsSort', '{}'::jsonb) || (v_inc->'portfolioAssetsSort'),
        true
      );
    end if;

    if v_inc ? 'quickPortfolio' and jsonb_typeof(v_inc->'quickPortfolio') = 'object' then
      v_ui := jsonb_set(
        v_ui,
        '{quickPortfolio}',
        coalesce(v_ui->'quickPortfolio', '{}'::jsonb) || (v_inc->'quickPortfolio'),
        true
      );
    end if;

    if v_inc ? 'markets' and jsonb_typeof(v_inc->'markets') = 'object' then
      v_markets_old := coalesce(v_ui->'markets', '{}'::jsonb);
      v_markets_inc := v_inc->'markets';
      v_markets_merged := v_markets_old || v_markets_inc;

      if v_markets_inc ? 'dcfPresets' and jsonb_typeof(v_markets_inc->'dcfPresets') = 'object' then
        v_markets_merged := jsonb_set(
          v_markets_merged,
          '{dcfPresets}',
          coalesce(v_markets_old->'dcfPresets', '{}'::jsonb) || (v_markets_inc->'dcfPresets'),
          true
        );
      end if;

      v_ui := jsonb_set(v_ui, '{markets}', v_markets_merged, true);
    end if;

    if v_inc ? 'activeHermesProfile' and jsonb_typeof(v_inc->'activeHermesProfile') = 'string' then
      v_ui := jsonb_set(v_ui, '{activeHermesProfile}', v_inc->'activeHermesProfile', true);
    end if;
  end if;

  v_monthly_limit := case
    when p_patch ? 'monthlyLimit' and jsonb_typeof(p_patch->'monthlyLimit') = 'number'
      then (p_patch->>'monthlyLimit')::numeric
    else v_current.monthly_limit
  end;

  v_user_name := case
    when p_patch ? 'userName' and jsonb_typeof(p_patch->'userName') = 'string'
      then p_patch->>'userName'
    else v_current.user_name
  end;

  v_date_period := case
    when p_patch ? 'datePeriod' and jsonb_typeof(p_patch->'datePeriod') = 'string'
      then p_patch->>'datePeriod'
    else v_current.date_period
  end;

  v_currency_view := case
    when p_patch ? 'currencyView' and jsonb_typeof(p_patch->'currencyView') = 'string'
      then p_patch->>'currencyView'
    else v_current.currency_view
  end;

  v_active_portfolio_id := case
    when not (p_patch ? 'activePortfolioId') then v_current.active_portfolio_id
    when jsonb_typeof(p_patch->'activePortfolioId') = 'null'
      or nullif(trim(p_patch->>'activePortfolioId'), '') is null
      then null
    else (p_patch->>'activePortfolioId')::uuid
  end;

  update public.user_preferences
  set
    monthly_limit = v_monthly_limit,
    user_name = v_user_name,
    date_period = v_date_period,
    currency_view = v_currency_view,
    active_portfolio_id = v_active_portfolio_id,
    ui_prefs = v_ui
  where user_id = v_user_id
  returning * into v_updated;

  return v_updated;
end
$fn$;

create or replace function public.initialize_planner_scenario(p_edits jsonb default '{}'::jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_edits jsonb := coalesce(p_edits, '{}'::jsonb);
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if jsonb_typeof(v_edits) <> 'object' then
    raise exception 'Scenario edits must be a JSON object';
  end if;

  insert into public.planner_scenarios (user_id, schema_version, edits)
  values (v_user_id, 1, v_edits)
  on conflict (user_id) do nothing;
end
$fn$;

create or replace function public.import_portfolio_target_allocations(p_targets jsonb default '[]'::jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_item jsonb;
  v_portfolio_id uuid;
  v_ticker text;
  v_target numeric;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_preferences (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  update public.user_preferences
  set legacy_targets_imported_at = now()
  where user_id = v_user_id and legacy_targets_imported_at is null;

  if not found then
    return;
  end if;

  if jsonb_typeof(coalesce(p_targets, '[]'::jsonb)) <> 'array' then
    return;
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_targets, '[]'::jsonb))
  loop
    begin
      if jsonb_typeof(v_item) <> 'object' then
        continue;
      end if;

      v_portfolio_id := (v_item->>'portfolio_id')::uuid;
      v_ticker := upper(trim(coalesce(v_item->>'asset_ticker', '')));
      v_target := (v_item->>'target_allocation')::numeric;

      if v_portfolio_id is null or length(v_ticker) = 0 or v_target is null or v_target < 0 or v_target > 100 then
        continue;
      end if;

      if not exists (
        select 1 from public.portfolios p
        where p.id = v_portfolio_id and p.user_id = v_user_id
      ) then
        continue;
      end if;

      insert into public.portfolio_target_allocations (
        portfolio_id,
        asset_ticker,
        target_allocation
      )
      values (v_portfolio_id, v_ticker, v_target)
      on conflict (portfolio_id, asset_ticker) do nothing;
    exception
      when others then
        continue;
    end;
  end loop;
end
$fn$;

create or replace function public.import_price_alerts(p_alerts jsonb default '[]'::jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_item jsonb;
  v_ticker text;
  v_company text;
  v_target_price numeric;
  v_condition text;
  v_triggered boolean;
  v_triggered_at timestamptz;
  v_dismissed boolean;
  v_created_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_preferences (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  update public.user_preferences
  set legacy_alerts_imported_at = now()
  where user_id = v_user_id and legacy_alerts_imported_at is null;

  if not found then
    return;
  end if;

  if jsonb_typeof(coalesce(p_alerts, '[]'::jsonb)) <> 'array' then
    return;
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_alerts, '[]'::jsonb))
  loop
    begin
      if jsonb_typeof(v_item) <> 'object' then
        continue;
      end if;

      v_ticker := upper(trim(coalesce(v_item->>'ticker', '')));
      v_company := coalesce(v_item->>'company_name', '');
      v_target_price := (v_item->>'target_price')::numeric;
      v_condition := v_item->>'condition';
      v_triggered := coalesce((v_item->>'triggered')::boolean, false);
      v_triggered_at := case
        when nullif(trim(coalesce(v_item->>'triggered_at', '')), '') is not null
          then (v_item->>'triggered_at')::timestamptz
        else null
      end;
      v_dismissed := coalesce((v_item->>'dismissed')::boolean, false);
      v_created_at := coalesce(
        nullif(trim(coalesce(v_item->>'created_at', '')), '')::timestamptz,
        now()
      );

      if length(v_ticker) = 0 or v_target_price is null or v_target_price <= 0 or v_condition not in ('above', 'below') then
        continue;
      end if;

      insert into public.price_alerts (
        user_id,
        ticker,
        company_name,
        target_price,
        condition,
        triggered,
        triggered_at,
        dismissed,
        created_at
      )
      values (
        v_user_id,
        v_ticker,
        v_company,
        v_target_price,
        v_condition,
        v_triggered,
        v_triggered_at,
        v_dismissed,
        v_created_at
      );
    exception
      when others then
        continue;
    end;
  end loop;
end
$fn$;

revoke execute on function public.initialize_user_preferences(numeric, text, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.initialize_user_preferences(numeric, text, text, text, uuid, jsonb) to authenticated, service_role;

revoke execute on function public.patch_user_preferences(jsonb) from public, anon, authenticated;
grant execute on function public.patch_user_preferences(jsonb) to authenticated, service_role;

revoke execute on function public.initialize_planner_scenario(jsonb) from public, anon, authenticated;
grant execute on function public.initialize_planner_scenario(jsonb) to authenticated, service_role;

revoke execute on function public.import_portfolio_target_allocations(jsonb) from public, anon, authenticated;
grant execute on function public.import_portfolio_target_allocations(jsonb) to authenticated, service_role;

revoke execute on function public.import_price_alerts(jsonb) from public, anon, authenticated;
grant execute on function public.import_price_alerts(jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
