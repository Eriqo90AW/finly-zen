begin;

alter table public.user_preferences alter column monthly_limit set default 10000000;

create or replace function public.initialize_user_preferences(
  p_monthly_limit numeric default 10000000,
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
    else 10000000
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

    if v_inc->>'dailySpendTargetMode' in ('fixed-budget', 'remaining-balance') then
      v_ui := jsonb_set(v_ui, '{dailySpendTargetMode}', v_inc->'dailySpendTargetMode', true);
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

commit;
