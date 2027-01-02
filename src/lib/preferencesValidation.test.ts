import { describe, expect, it } from "vitest";
import {
  DEFAULT_UI_PREFERENCES,
  PortfolioTargetAllocationRowsSchema,
  PriceAlertRowsSchema,
  UiPreferencesSchema,
  createDefaultUserPreferences,
  mapPriceAlertRow,
  mergeUiPreferences,
  mergeUiPreferencesPatch,
  parseCachedUserPreferences,
  parseUserPreferencesRow,
} from "./preferencesValidation";

describe("preferencesValidation", () => {
  it("parses valid Supabase user_preferences rows and strips unknown fields", () => {
    const parsed = parseUserPreferencesRow({
      monthly_limit: "15000000",
      user_name: "Eriqo",
      date_period: "21-20",
      currency_view: "USD",
      active_portfolio_id: "11111111-1111-4111-8111-111111111111",
      ui_prefs: {
        portfolioAssetsSort: { by: "gain", order: "asc" },
        quickPortfolio: {
          hideFxRate: true,
          sortBy: "avgPrice",
          sortOrder: "asc",
          assetTypeFilter: "Crypto",
        },
        markets: {
          earningsChartPeriod: "annual",
          performanceChartPeriod: "quarterly",
          dcfPresets: { AAPL: "aggressive", BAD: "invalid-preset" },
        },
        activeHermesProfile: "market_quant",
        unexpectedKey: "ignored",
      },
      updated_at: "2026-12-06T10:00:00Z",
      extraDbCol: true,
    });

    expect(parsed).toEqual({
      monthlyLimit: 15000000,
      userName: "Eriqo",
      datePeriod: "21-20",
      currencyView: "USD",
      activePortfolioId: "11111111-1111-4111-8111-111111111111",
      uiPrefs: {
        dailySpendTargetMode: "remaining-balance",
        portfolioAssetsSort: { by: "gain", order: "asc" },
        quickPortfolio: {
          hideFxRate: true,
          sortBy: "avgPrice",
          sortOrder: "asc",
          assetTypeFilter: "Crypto",
        },
        markets: {
          earningsChartPeriod: "annual",
          performanceChartPeriod: "quarterly",
          dcfPresets: { aapl: "aggressive" },
        },
        activeHermesProfile: "market_quant",
      },
      updatedAt: "2026-12-06T10:00:00Z",
    });
  });

  it("falls back safely on malformed rows or invalid enum values", () => {
    const defaults = createDefaultUserPreferences();
    expect(parseUserPreferencesRow(null)).toEqual(defaults);
    expect(parseUserPreferencesRow({ date_period: "99-99" })).toEqual(defaults);

    const uiParsed = UiPreferencesSchema.parse({
      portfolioAssetsSort: { by: "unknown", order: "sideways" },
      quickPortfolio: { hideFxRate: "yes", sortBy: "bogus" },
      markets: { earningsChartPeriod: "weekly", dcfPresets: ["not-object"] },
      activeHermesProfile: "",
    });
    expect(uiParsed).toEqual(DEFAULT_UI_PREFERENCES);
  });

  it("validates cached JSON defensively without throwing", () => {
    expect(parseCachedUserPreferences(null)).toBeNull();
    expect(parseCachedUserPreferences("{broken")).toBeNull();
    expect(parseCachedUserPreferences(JSON.stringify({ monthlyLimit: -5 }))).toBeNull();

    const valid = createDefaultUserPreferences();
    valid.currencyView = "USD";
    valid.uiPrefs.markets.dcfPresets = { msft: "conservative" };
    expect(parseCachedUserPreferences(JSON.stringify(valid))).toEqual(valid);
  });

  it("deep-merges nested uiPrefs and patches without clobbering siblings", () => {
    const base = {
      ...DEFAULT_UI_PREFERENCES,
      markets: {
        earningsChartPeriod: "annual" as const,
        performanceChartPeriod: "quarterly" as const,
        dcfPresets: { aapl: "aggressive" as const },
      },
    };

    const merged = mergeUiPreferences(base, {
      portfolioAssetsSort: { by: "ticker" },
      markets: { dcfPresets: { nvda: "standard" } },
    });

    expect(merged.portfolioAssetsSort).toEqual({ by: "ticker", order: "desc" });
    expect(merged.markets).toEqual({
      earningsChartPeriod: "annual",
      performanceChartPeriod: "quarterly",
      dcfPresets: { aapl: "aggressive", nvda: "standard" },
    });

    const coalescedPatch = mergeUiPreferencesPatch(
      { markets: { earningsChartPeriod: "annual", dcfPresets: { aapl: "conservative" } } },
      { markets: { dcfPresets: { nvda: "aggressive" } }, quickPortfolio: { hideFxRate: true } },
    );
    expect(coalescedPatch).toEqual({
      markets: {
        earningsChartPeriod: "annual",
        dcfPresets: { aapl: "conservative", nvda: "aggressive" },
      },
      quickPortfolio: { hideFxRate: true },
    });
  });

  it("validates portfolio target allocation rows and price alert rows", () => {
    const targets = PortfolioTargetAllocationRowsSchema.safeParse([
      {
        portfolio_id: "11111111-1111-4111-8111-111111111111",
        asset_ticker: "AAPL",
        target_allocation: "25.5",
      },
    ]);
    expect(targets.success).toBe(true);
    if (targets.success) {
      expect(targets.data[0].target_allocation).toBe(25.5);
    }

    const alerts = PriceAlertRowsSchema.safeParse([
      {
        id: "alert-1",
        ticker: "nvda",
        company_name: "NVIDIA",
        target_price: "150",
        condition: "above",
        triggered: true,
        triggered_at: "2026-12-06T00:00:00Z",
        dismissed: false,
        created_at: "2026-12-01T00:00:00Z",
      },
    ]);
    expect(alerts.success).toBe(true);
    if (alerts.success) {
      expect(mapPriceAlertRow(alerts.data[0])).toEqual({
        id: "alert-1",
        ticker: "NVDA",
        companyName: "NVIDIA",
        targetPrice: 150,
        condition: "above",
        triggered: true,
        triggeredAt: "2026-12-06T00:00:00Z",
        dismissed: false,
        createdAt: "2026-12-01T00:00:00Z",
      });
    }
  });
});

it("preserves a saved Rp9.1m limit and validates the daily target mode across cache and server", () => {
  const legacy = parseUserPreferencesRow({ monthly_limit: "9100000", ui_prefs: {} });
  expect(legacy.monthlyLimit).toBe(9_100_000);
  expect(legacy.uiPrefs.dailySpendTargetMode).toBe("remaining-balance");
  const saved = parseUserPreferencesRow({
    monthly_limit: "9100000",
    ui_prefs: { dailySpendTargetMode: "fixed-budget" },
  });
  expect(parseCachedUserPreferences(JSON.stringify(saved))?.uiPrefs.dailySpendTargetMode)
    .toBe("fixed-budget");
  expect(parseUserPreferencesRow({ ui_prefs: { dailySpendTargetMode: "invalid" } }).uiPrefs.dailySpendTargetMode)
    .toBe("remaining-balance");
});
