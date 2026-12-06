import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "../lib/supabase";
import {
  applySyncedPortfolioPreferences,
  portfolioState,
  portfolioTargetSyncError,
  resetPortfolioState,
  setActivePortfolioId,
  setAssetTargetAllocation,
  setCurrencyView,
  setPortfolioState,
} from "./portfolioStore";
import { loadUserPreferences, preferencesState, resetPreferencesState } from "./preferencesStore";

vi.mock("../lib/userSession", () => ({
  resolveUserId: vi.fn().mockResolvedValue("user-a"),
  getUserIdSync: vi.fn().mockReturnValue("user-a"),
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

type FromResult = ReturnType<typeof supabase.from>;

describe("portfolioStore account sync", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    resetPortfolioState();
    resetPreferencesState();
  });

  afterEach(() => {
    resetPortfolioState();
    resetPreferencesState();
  });

  it("applies synced portfolio preferences and updates preferencesStore on changes", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as unknown as Awaited<
      ReturnType<typeof supabase.rpc>
    >);
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              monthly_limit: 9_100_000,
              user_name: "User",
              date_period: "1-30",
              currency_view: "USD",
              active_portfolio_id: "11111111-1111-4111-8111-111111111111",
              ui_prefs: {},
            },
            error: null,
          }),
        }),
      }),
    } as unknown as FromResult);

    await loadUserPreferences("user-a", applySyncedPortfolioPreferences);
    expect(portfolioState.currencyView).toBe("USD");
    expect(portfolioState.activePortfolioId).toBe("11111111-1111-4111-8111-111111111111");

    setCurrencyView("IDR");
    setActivePortfolioId("22222222-2222-4222-8222-222222222222");
    expect(preferencesState.prefs.currencyView).toBe("IDR");
    expect(preferencesState.prefs.activePortfolioId).toBe("22222222-2222-4222-8222-222222222222");
  });

  it("persists target allocations to Supabase and rolls back on failure", async () => {
    const upsertMock = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error("RLS denied") });

    vi.mocked(supabase.from).mockReturnValue({
      upsert: upsertMock,
    } as unknown as FromResult);

    setPortfolioState("portfolios", [
      {
        id: "p-1",
        name: "Core",
        cash: 0,
        initialCapital: 1000,
        totalBuyingPower: 0,
        totalValue: 1000,
        allTimeGain: 0,
        allTimeGainPercentage: 0,
        price_currency: 16000,
        nativeCurrency: "IDR",
        transactions: [],
        history: [],
        assets: [
          {
            id: "AAPL",
            ticker: "AAPL",
            name: "Apple",
            currency: "USD",
            conversionRate: 16000,
            currentValue: 1000,
            totalGainLoss: 0,
            actualAllocation: 100,
            targetAllocation: 20,
            totalShares: 1,
            averagePrice: 1000,
            currentPrice: 1000,
            preMarketPrice: null,
            afterHoursPrice: null,
            previousClose: null,
            dayChange: 0,
            dayChangePct: 0,
          },
        ],
      },
    ]);

    setAssetTargetAllocation("p-1", "AAPL", 35);
    expect(portfolioState.portfolios[0].assets[0].targetAllocation).toBe(35);
    await vi.waitFor(() => expect(upsertMock).toHaveBeenCalledTimes(1));
    expect(upsertMock).toHaveBeenCalledWith(
      {
        portfolio_id: "p-1",
        asset_ticker: "AAPL",
        target_allocation: 35,
      },
      { onConflict: "portfolio_id,asset_ticker" },
    );
    expect(portfolioTargetSyncError()).toBeNull();

    setAssetTargetAllocation("p-1", "AAPL", 50);
    expect(portfolioState.portfolios[0].assets[0].targetAllocation).toBe(50);
    await vi.waitFor(() => {
      expect(portfolioTargetSyncError()).toBe("RLS denied");
      expect(portfolioState.portfolios[0].assets[0].targetAllocation).toBe(35);
    });
  });
});
