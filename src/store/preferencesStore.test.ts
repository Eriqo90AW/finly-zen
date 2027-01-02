import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPendingDailySpendMode, writePreferencesCache } from "../data/userPreferencesData";
import { createDefaultUserPreferences } from "../lib/preferencesValidation";
import { supabase } from "../lib/supabase";
import { setDatePeriod, setMonthlyLimit, state } from "./index";
import {
  flushPendingPreferences,
  loadUserPreferences,
  preferencesState,
  refreshUserPreferences,
  resetPreferencesState,
  updateUserPreferences,
} from "./preferencesStore";

vi.mock("../lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

type RpcResult = ReturnType<typeof supabase.rpc>;
type RpcResolved = Awaited<ReturnType<typeof supabase.rpc>>;
type FromResult = ReturnType<typeof supabase.from>;

function mockSelectRow(row: Record<string, unknown>) {
  vi.mocked(supabase.from).mockReturnValue({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: row, error: null }),
      }),
    }),
  } as unknown as FromResult);
}

describe("preferencesStore", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    resetPreferencesState();
  });

  afterEach(() => {
    resetPreferencesState();
    vi.useRealTimers();
  });

  it("hydrates synchronously from cache then updates from Supabase and clears unscoped legacy keys", async () => {
    const cached = createDefaultUserPreferences();
    cached.currencyView = "USD";
    cached.monthlyLimit = 11_000_000;
    writePreferencesCache("user-a", cached);
    localStorage.setItem("finly_zen_currency_view", "IDR");

    const serverRow = {
      monthly_limit: 14_000_000,
      user_name: "Alice",
      date_period: "21-20",
      currency_view: "IDR",
      active_portfolio_id: null,
      ui_prefs: {
        portfolioAssetsSort: { by: "ticker", order: "asc" },
      },
      updated_at: "2026-12-06T00:00:00Z",
    };

    let resolveInit!: () => void;
    vi.mocked(supabase.rpc).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveInit = () => resolve({ data: null, error: null });
        }) as unknown as RpcResult,
    );
    mockSelectRow(serverRow);

    const hydratedCalls: number[] = [];
    const loadPromise = loadUserPreferences("user-a", (prefs) => {
      hydratedCalls.push(prefs.monthlyLimit);
    });

    // Cached preferences apply immediately before RPC resolves
    expect(hydratedCalls).toEqual([11_000_000]);
    expect(preferencesState.prefs.currencyView).toBe("USD");

    resolveInit();
    await loadPromise;

    expect(hydratedCalls).toEqual([11_000_000, 14_000_000]);
    expect(preferencesState.ready).toBe(true);
    expect(preferencesState.prefs.datePeriod).toBe("21-20");
    expect(preferencesState.prefs.uiPrefs.portfolioAssetsSort).toEqual({
      by: "ticker",
      order: "asc",
    });
    expect(localStorage.getItem("finly_zen_currency_view")).toBeNull();
  });

  it("coalesces debounced updates and preserves edits made while initial load is in flight", async () => {
    let resolveInit!: () => void;
    vi.mocked(supabase.rpc).mockImplementation((fnName: string) => {
      if (fnName === "initialize_user_preferences") {
        return new Promise((resolve) => {
          resolveInit = () => resolve({ data: null, error: null });
        }) as unknown as RpcResult;
      }
      return Promise.resolve({
        data: {
          monthly_limit: 20_000_000,
          user_name: "User",
          date_period: "25-25",
          currency_view: "IDR",
          active_portfolio_id: null,
          ui_prefs: {
            portfolioAssetsSort: { by: "gain", order: "desc" },
            markets: { dcfPresets: { aapl: "aggressive", nvda: "conservative" } },
          },
          updated_at: "2026-12-06T01:00:00Z",
        },
        error: null,
      }) as unknown as RpcResult;
    });
    mockSelectRow({
      monthly_limit: 9_100_000,
      user_name: "User",
      date_period: "1-30",
      currency_view: "IDR",
      active_portfolio_id: null,
      ui_prefs: {},
    });

    const loadPromise = loadUserPreferences("user-a");

    // Edit while initial load is still pending
    updateUserPreferences({ datePeriod: "25-25" });

    resolveInit();
    await loadPromise;

    // Initial server row ("1-30") must not overwrite in-flight edit ("25-25")
    expect(preferencesState.prefs.datePeriod).toBe("25-25");

    // Multiple rapid edits merge into a single patch RPC after 250ms
    updateUserPreferences({
      uiPrefs: { dailySpendTargetMode: "remaining-balance", portfolioAssetsSort: { by: "gain" }, markets: { dcfPresets: { aapl: "aggressive" } } },
    });
    updateUserPreferences({
      uiPrefs: { markets: { dcfPresets: { nvda: "conservative" } } },
    });
    setMonthlyLimit(20_000_000);
    setDatePeriod("25-25");
    expect(state.settings.monthlyLimit).toBe(20_000_000);
    expect(state.ui.datePeriod).toBe("25-25");

    await vi.advanceTimersByTimeAsync(250);

    const patchCalls = vi
      .mocked(supabase.rpc)
      .mock.calls.filter(([name]) => name === "patch_user_preferences");
    expect(patchCalls).toHaveLength(1);
    expect(patchCalls[0][1]).toEqual({
      p_patch: {
        datePeriod: "25-25",
        monthlyLimit: 20_000_000,
        uiPrefs: {
          dailySpendTargetMode: "remaining-balance",
          portfolioAssetsSort: { by: "gain" },
          markets: {
            dcfPresets: {
              aapl: "aggressive",
              nvda: "conservative",
            },
          },
        },
      },
    });
  });

  it("keeps the daily spend mode through a stale server response and a page reload", async () => {
    const staleRow = {
      monthly_limit: 10_000_000,
      user_name: "User",
      date_period: "1-30",
      currency_view: "IDR",
      active_portfolio_id: null,
      ui_prefs: {},
    };
    mockSelectRow(staleRow);
    vi.mocked(supabase.rpc).mockResolvedValue({ data: staleRow, error: null } as unknown as RpcResolved);

    await loadUserPreferences("user-a");
    updateUserPreferences({ uiPrefs: { dailySpendTargetMode: "remaining-balance" } });
    await flushPendingPreferences();
    expect(preferencesState.prefs.uiPrefs.dailySpendTargetMode).toBe("remaining-balance");

    updateUserPreferences({ uiPrefs: { dailySpendTargetMode: "fixed-budget" } });
    updateUserPreferences({ uiPrefs: { dailySpendTargetMode: "remaining-balance" } });
    resetPreferencesState();
    const reloading = loadUserPreferences("user-a");
    expect(preferencesState.prefs.uiPrefs.dailySpendTargetMode).toBe("remaining-balance");
    await reloading;
    await flushPendingPreferences();
    expect(preferencesState.prefs.uiPrefs.dailySpendTargetMode).toBe("remaining-balance");
    expect(readPendingDailySpendMode("user-a")).toBe("remaining-balance");
    expect(readPendingDailySpendMode("user-b")).toBeUndefined();

    vi.mocked(supabase.rpc).mockResolvedValue({
      data: { ...staleRow, ui_prefs: { dailySpendTargetMode: "remaining-balance" } },
      error: null,
    } as unknown as RpcResolved);
    resetPreferencesState();
    await loadUserPreferences("user-a");
    await flushPendingPreferences();
    expect(readPendingDailySpendMode("user-a")).toBeUndefined();
    expect(preferencesState.prefs.uiPrefs.dailySpendTargetMode).toBe("remaining-balance");
  });

  it("throttles refreshUserPreferences for 30s and flushes on demand", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as unknown as RpcResolved);
    mockSelectRow({
      monthly_limit: 9_100_000,
      user_name: "User",
      date_period: "1-30",
      currency_view: "IDR",
      active_portfolio_id: null,
      ui_prefs: {},
    });

    await loadUserPreferences("user-a");
    expect(supabase.from).toHaveBeenCalledTimes(1);

    // Too soon -> skipped
    await refreshUserPreferences("user-a");
    expect(supabase.from).toHaveBeenCalledTimes(1);

    // Advance past 30s -> fetches latest
    await vi.advanceTimersByTimeAsync(31_000);
    await refreshUserPreferences("user-a");
    expect(supabase.from).toHaveBeenCalledTimes(2);

    // Flush immediately before 250ms debounce fires
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: {
        monthly_limit: 9_100_000,
        user_name: "User",
        date_period: "1-30",
        currency_view: "USD",
        active_portfolio_id: null,
        ui_prefs: {},
      },
      error: null,
    } as unknown as RpcResolved);
    updateUserPreferences({ currencyView: "USD" });
    await flushPendingPreferences();
    expect(preferencesState.prefs.currencyView).toBe("USD");
  });
});
