import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const testDir = fileURLToPath(new URL('.', import.meta.url));
const repairDir = fileURLToPath(new URL('../', import.meta.url));
const migrationPath = fileURLToPath(
  new URL('../../migrations/20261206000000_account_synced_preferences.sql', import.meta.url),
);

const fixtureSql = readFileSync(`${testDir}/fixture.sql`, 'utf8');
const coreSecuritySql = readFileSync(`${repairDir}/01-core-security.sql`, 'utf8');
const migrationSql = readFileSync(migrationPath, 'utf8');
const verifySql = readFileSync(`${repairDir}/03-verify.sql`, 'utf8');

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const AA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const AB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CB = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PA = 'aaaaaaaa-1111-4111-8111-111111111111';
const PB = 'bbbbbbbb-1111-4111-8111-111111111111';

let checks = 0;
function ok(value, label) {
  assert.ok(value, label);
  checks++;
  console.log(`PASS ${label}`);
}

async function count(sql) {
  return Number((await db.query(sql)).rows[0].n);
}

async function denied(sql, label) {
  let rejected = false;
  try {
    await db.exec(sql);
  } catch {
    rejected = true;
  }
  ok(rejected, label);
}

async function as(role, uid, fn) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify({ role, sub: uid }),
  ]);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

try {
  await db.exec(fixtureSql);
  await db.exec(`
    insert into auth.users(id,email) values('${A}','a@example.test'),('${B}','b@example.test');
    insert into public.accounts(id,user_id,name,type) values('${AA}','${A}','A','cash'),('${AB}','${B}','B','cash');
    insert into public.categories(id,user_id,name) values('${CA}','${A}','A'),('${CB}','${B}','B');
    insert into public.portfolios(id,user_id,name,base_currency) values('${PA}','${A}','A','IDR'),('${PB}','${B}','B','IDR');
  `);
  await db.exec(coreSecuritySql);
  await db.exec(migrationSql);

  const verification = (await db.query(verifySql)).rows[0].security_verification;
  const newTableNames = new Set([
    'user_preferences',
    'planner_scenarios',
    'portfolio_target_allocations',
    'price_alerts',
  ]);
  const missingRls = (verification.tables_without_rls || []).filter((t) => newTableNames.has(t));
  ok(missingRls.length === 0, 'RLS enabled on all 4 new tables');

  const unindexedNewFks = (verification.unindexed_foreign_keys || []).filter((r) =>
    r.table.startsWith('public.') && newTableNames.has(r.table.slice(7)),
  );
  ok(unindexedNewFks.length === 0, 'all foreign keys on new tables are indexed');

  const triggerFn = (verification.functions || []).find((f) =>
    f.signature.includes('set_account_sync_updated_at('),
  );
  ok(
    triggerFn && !triggerFn.anon_execute && !triggerFn.authenticated_execute,
    'trigger function execute is revoked from anon and authenticated',
  );

  // Anonymous access denied across all 4 tables and 5 RPCs
  await as('anon', null, async () => {
    await denied('select * from public.user_preferences', 'anon denied on user_preferences');
    await denied('select * from public.planner_scenarios', 'anon denied on planner_scenarios');
    await denied(
      'select * from public.portfolio_target_allocations',
      'anon denied on portfolio_target_allocations',
    );
    await denied('select * from public.price_alerts', 'anon denied on price_alerts');
    await denied(
      "select public.initialize_user_preferences()",
      'anon denied on initialize_user_preferences',
    );
    await denied(
      "select public.patch_user_preferences('{}'::jsonb)",
      'anon denied on patch_user_preferences',
    );
    await denied(
      "select public.initialize_planner_scenario('{}'::jsonb)",
      'anon denied on initialize_planner_scenario',
    );
    await denied(
      "select public.import_portfolio_target_allocations('[]'::jsonb)",
      'anon denied on import_portfolio_target_allocations',
    );
    await denied(
      "select public.import_price_alerts('[]'::jsonb)",
      'anon denied on import_price_alerts',
    );
  });

  // User A initializes preferences with a foreign portfolio ID -> sanitized to null, idempotent
  await as('authenticated', A, async () => {
    await db.exec(`
      select public.initialize_user_preferences(
        12000000,
        'Alice',
        '21-20',
        'USD',
        '${PB}',
        '{"markets":{"earningsChartPeriod":"annual","dcfPresets":{"aapl":"aggressive"}}}'::jsonb
      );
      select public.initialize_user_preferences(
        999999,
        'OverwriteAttempt',
        '1-30',
        'IDR',
        '${PA}',
        '{}'::jsonb
      );
    `);

    const prefRow = (await db.query('select * from public.user_preferences')).rows[0];
    ok(
      Number(prefRow.monthly_limit) === 12000000 &&
        prefRow.user_name === 'Alice' &&
        prefRow.date_period === '21-20' &&
        prefRow.currency_view === 'USD' &&
        prefRow.active_portfolio_id === null,
      'initialize_user_preferences sanitizes foreign portfolio and ignores second call',
    );

    const beforeUpdatedAt = new Date(prefRow.updated_at).getTime();

    // Patch deep-merges ui_prefs and nested markets.dcfPresets without clobbering siblings
    await db.exec(`
      select public.patch_user_preferences('{
        "activePortfolioId": "${PA}",
        "uiPrefs": {
          "portfolioAssetsSort": { "by": "gain", "order": "asc" },
          "markets": {
            "performanceChartPeriod": "quarterly",
            "dcfPresets": { "nvda": "conservative" }
          }
        }
      }'::jsonb);
    `);

    const patchedRow = (await db.query('select * from public.user_preferences')).rows[0];
    ok(
      patchedRow.active_portfolio_id === PA &&
        patchedRow.ui_prefs.portfolioAssetsSort?.by === 'gain' &&
        patchedRow.ui_prefs.markets?.earningsChartPeriod === 'annual' &&
        patchedRow.ui_prefs.markets?.performanceChartPeriod === 'quarterly' &&
        patchedRow.ui_prefs.markets?.dcfPresets?.aapl === 'aggressive' &&
        patchedRow.ui_prefs.markets?.dcfPresets?.nvda === 'conservative' &&
        new Date(patchedRow.updated_at).getTime() >= beforeUpdatedAt,
      'patch_user_preferences deep-merges nested ui_prefs and updates updated_at via trigger',
    );

    await denied(
      `select public.patch_user_preferences('{"activePortfolioId":"${PB}"}'::jsonb)`,
      'patch_user_preferences rejects foreign active_portfolio_id via RLS',
    );

    // Planner scenario idempotent initialization & savingsBalanceByPeriod preservation
    await db.exec(`
      select public.initialize_planner_scenario('{
        "cashFlow": {
          "reserve": 500000,
          "savingsBalanceByPeriod": { "2026-11-21/2026-12-20": 12000000 }
        }
      }'::jsonb);
      select public.initialize_planner_scenario('{"cashFlow":{"reserve":999}}'::jsonb);
    `);
    const plannerRow = (await db.query('select edits from public.planner_scenarios')).rows[0];
    ok(
      plannerRow.edits.cashFlow.reserve === 500000 &&
        plannerRow.edits.cashFlow.savingsBalanceByPeriod['2026-11-21/2026-12-20'] === 12000000,
      'initialize_planner_scenario is idempotent and preserves savingsBalanceByPeriod',
    );

    // Target allocations import filters foreign portfolios and does not resurrect deleted rows
    await db.exec(`
      select public.import_portfolio_target_allocations('[
        {"portfolio_id":"${PA}","asset_ticker":"aapl","target_allocation":25},
        {"portfolio_id":"${PB}","asset_ticker":"MSFT","target_allocation":50},
        {"portfolio_id":"not-a-uuid","asset_ticker":"BAD","target_allocation":10}
      ]'::jsonb);
    `);
    ok(
      (await count('select count(*) n from public.portfolio_target_allocations')) === 1,
      'import_portfolio_target_allocations imports only owned valid targets',
    );
    await db.exec(
      `delete from public.portfolio_target_allocations where portfolio_id='${PA}' and asset_ticker='AAPL'`,
    );
    await db.exec(`
      select public.import_portfolio_target_allocations('[
        {"portfolio_id":"${PA}","asset_ticker":"AAPL","target_allocation":25}
      ]'::jsonb);
    `);
    ok(
      (await count('select count(*) n from public.portfolio_target_allocations')) === 0,
      'import_portfolio_target_allocations does not resurrect deleted targets on second device',
    );

    // Re-insert one target to verify cascade on portfolio deletion
    await db.exec(`
      insert into public.portfolio_target_allocations (portfolio_id, asset_ticker, target_allocation)
      values ('${PA}', 'NVDA', 40);
    `);

    // Price alerts import runs once and ignores malformed rows
    await db.exec(`
      select public.import_price_alerts('[
        {"ticker":"nvda","company_name":"NVIDIA","target_price":150,"condition":"above","triggered":false,"dismissed":false,"created_at":"2026-12-01T00:00:00Z"},
        {"ticker":"BAD","target_price":-5,"condition":"above"}
      ]'::jsonb);
    `);
    ok(
      (await count('select count(*) n from public.price_alerts')) === 1,
      'import_price_alerts imports valid alerts and skips invalid rows',
    );
    await db.exec('delete from public.price_alerts');
    await db.exec(`
      select public.import_price_alerts('[
        {"ticker":"NVDA","company_name":"NVIDIA","target_price":150,"condition":"above"}
      ]'::jsonb);
    `);
    ok(
      (await count('select count(*) n from public.price_alerts')) === 0,
      'import_price_alerts does not resurrect deleted alerts on second device',
    );
  });

  // User B cannot see or mutate User A data
  await as('authenticated', B, async () => {
    ok(
      (await count('select count(*) n from public.user_preferences')) === 0,
      'User B cannot read User A preferences',
    );
    ok(
      (await count('select count(*) n from public.planner_scenarios')) === 0,
      'User B cannot read User A planner scenario',
    );
    ok(
      (await count('select count(*) n from public.portfolio_target_allocations')) === 0,
      'User B cannot read User A portfolio targets',
    );
    ok(
      (await count('select count(*) n from public.price_alerts')) === 0,
      'User B cannot read User A price alerts',
    );
    await denied(
      `insert into public.portfolio_target_allocations(portfolio_id, asset_ticker, target_allocation) values ('${PA}', 'SPY', 10)`,
      'User B cannot insert target allocation for User A portfolio',
    );
    await denied(
      `insert into public.price_alerts(user_id, ticker, target_price, condition) values ('${A}', 'SPY', 500, 'above')`,
      'User B cannot spoof User A price alert',
    );
  });

  // Deleting User A portfolio cascades target allocations and sets active_portfolio_id = null
  await as('authenticated', A, async () => {
    await db.exec(`delete from public.portfolios where id = '${PA}'`);
    ok(
      (await count('select count(*) n from public.portfolio_target_allocations')) === 0,
      'deleting portfolio cascades portfolio_target_allocations',
    );
    const prefAfterDelete = (await db.query('select active_portfolio_id from public.user_preferences'))
      .rows[0];
    ok(
      prefAfterDelete.active_portfolio_id === null,
      'deleting active portfolio sets active_portfolio_id to null',
    );
  });

  console.log(`COMPLETE: ${checks} account sync SQL checks passed`);
} finally {
  await db.close();
}
