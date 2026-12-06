import { beforeEach, describe, expect, it } from "vitest";
import { createDefaultUserPreferences } from "../lib/preferencesValidation";
import {
  clearLegacyUnscopedPreferenceKeys,
  clearPreferencesCache,
  collectLegacyPreferences,
  readPreferencesCache,
  writePreferencesCache,
} from "./userPreferencesData";

describe("userPreferencesData", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("isolates cached preferences per user and ignores corrupt cache", () => {
    const prefsA = createDefaultUserPreferences();
    prefsA.monthlyLimit = 12_500_000;
    prefsA.currencyView = "USD";
    prefsA.uiPrefs.markets.dcfPresets = { aapl: "aggressive" };

    writePreferencesCache("user-a", prefsA);

    expect(readPreferencesCache("user-a")).toEqual(prefsA);
    expect(readPreferencesCache("user-b")).toBeNull();

    localStorage.setItem("finly_user_prefs_v1_user-b", "{invalid");
    expect(readPreferencesCache("user-b")).toBeNull();

    clearPreferencesCache("user-a");
    expect(readPreferencesCache("user-a")).toBeNull();
  });

  it("collects valid legacy preferences and clears only unscoped legacy keys", () => {
    const validPortfolioId = "11111111-1111-4111-8111-111111111111";
    localStorage.setItem(
      "finly_zen_state_user-1",
      JSON.stringify({
        settings: { monthlyLimit: 18_000_000, userName: "Alice" },
        ui: { datePeriod: "25-25" },
      }),
    );
    localStorage.setItem("finly_zen_active_portfolio_id", validPortfolioId);
    localStorage.setItem("finly_zen_currency_view", "USD");
    localStorage.setItem("finly_zen_assets_sort_by", "gain");
    localStorage.setItem("finly_zen_assets_sort_order", "asc");
    localStorage.setItem("finly_zen_quick_portfolio_hide_fx_rate", "true");
    localStorage.setItem("finly_zen_quick_portfolio_sort_by", "avgPrice");
    localStorage.setItem("finly_zen_quick_portfolio_sort_order", "asc");
    localStorage.setItem("finly_zen_quick_portfolio_asset_type_filter", "IDX");
    localStorage.setItem("finly_earnings_chart_period", "annual");
    localStorage.setItem("finly_performance_chart_period", "quarterly");
    localStorage.setItem("dcf_preset_NVDA", "conservative");
    localStorage.setItem("dcf_preset_BAD", "bogus");
    localStorage.setItem(
      "finly_zen_hermes_chat_v2",
      JSON.stringify({ activeProfile: "market_quant", profileMessages: { finly: [] } }),
    );

    const legacy = collectLegacyPreferences("user-1");
    expect(legacy).toMatchObject({
      monthlyLimit: 18_000_000,
      userName: "Alice",
      datePeriod: "25-25",
      currencyView: "USD",
      activePortfolioId: validPortfolioId,
      uiPrefs: {
        portfolioAssetsSort: { by: "gain", order: "asc" },
        quickPortfolio: {
          hideFxRate: true,
          sortBy: "avgPrice",
          sortOrder: "asc",
          assetTypeFilter: "IDX",
        },
        markets: {
          earningsChartPeriod: "annual",
          performanceChartPeriod: "quarterly",
          dcfPresets: { nvda: "conservative" },
        },
        activeHermesProfile: "market_quant",
      },
    });

    clearLegacyUnscopedPreferenceKeys();
    expect(localStorage.getItem("finly_zen_active_portfolio_id")).toBeNull();
    expect(localStorage.getItem("finly_zen_currency_view")).toBeNull();
    expect(localStorage.getItem("dcf_preset_NVDA")).toBeNull();
    // Hermes chat history stays local and must not be deleted
    expect(localStorage.getItem("finly_zen_hermes_chat_v2")).not.toBeNull();
  });

  it("drops invalid legacy portfolio UUIDs", () => {
    localStorage.setItem("finly_zen_active_portfolio_id", "not-a-uuid");
    const legacy = collectLegacyPreferences("user-1");
    expect(legacy.activePortfolioId).toBeNull();
  });
});
