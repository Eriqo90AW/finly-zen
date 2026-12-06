import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writePriceAlertsCache } from "../data/priceAlertData";
import { supabase } from "../lib/supabase";
import type { PriceAlert } from "../types";
import {
  addPriceAlert,
  checkAlerts,
  dismissAlert,
  loadSyncedPriceAlerts,
  priceAlertState,
  priceAlertSyncError,
  removePriceAlert,
  resetPriceAlertState,
} from "./priceAlertStore";

vi.mock("../lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

type RpcResult = Awaited<ReturnType<typeof supabase.rpc>>;
type FromResult = ReturnType<typeof supabase.from>;

describe("priceAlertStore", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    resetPriceAlertState();
  });

  afterEach(() => {
    resetPriceAlertState();
  });

  it("hydrates from cache, imports legacy alerts once, and clears legacy key", async () => {
    const cachedAlert: PriceAlert = {
      id: "cached-1",
      ticker: "AAPL",
      companyName: "Apple",
      targetPrice: 200,
      condition: "above",
      createdAt: "2026-12-01T00:00:00Z",
      triggered: false,
      dismissed: false,
    };
    writePriceAlertsCache("user-a", [cachedAlert]);
    localStorage.setItem(
      "finly_price_alerts_v1",
      JSON.stringify([{ ticker: "nvda", companyName: "NVIDIA", targetPrice: 140, condition: "above" }]),
    );

    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as unknown as RpcResult);
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: "db-1",
                ticker: "NVDA",
                company_name: "NVIDIA",
                target_price: 140,
                condition: "above",
                triggered: false,
                triggered_at: null,
                dismissed: false,
                created_at: "2026-12-02T00:00:00Z",
              },
            ],
            error: null,
          }),
        }),
      }),
    } as unknown as FromResult);

    await loadSyncedPriceAlerts("user-a");

    expect(supabase.rpc).toHaveBeenCalledWith("import_price_alerts", {
      p_alerts: [
        {
          ticker: "NVDA",
          company_name: "NVIDIA",
          target_price: 140,
          condition: "above",
          triggered: false,
          triggered_at: null,
          dismissed: false,
          created_at: null,
        },
      ],
    });
    expect(localStorage.getItem("finly_price_alerts_v1")).toBeNull();
    expect(priceAlertState.alerts).toHaveLength(1);
    expect(priceAlertState.alerts[0].id).toBe("db-1");
  });

  it("persists alert creation, triggers, dismissals, and rolls back failed deletes", async () => {
    const insertMock = vi.fn().mockResolvedValue({ error: null });
    const updateEq2Mock = vi.fn().mockResolvedValue({ error: null });
    const deleteEq2Mock = vi.fn().mockResolvedValue({ error: new Error("delete failed") });

    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as unknown as RpcResult);
    vi.mocked(supabase.from).mockImplementation(() => {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
        insert: insertMock,
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: updateEq2Mock,
          }),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: deleteEq2Mock,
          }),
        }),
      } as unknown as FromResult;
    });

    await loadSyncedPriceAlerts("user-a");

    addPriceAlert("msft", "Microsoft", 450, "above");
    expect(priceAlertState.alerts).toHaveLength(1);
    const createdId = priceAlertState.alerts[0].id;
    await Promise.resolve();
    expect(insertMock).toHaveBeenCalledTimes(1);

    const triggered = checkAlerts("MSFT", 460);
    expect(triggered).toHaveLength(1);
    expect(priceAlertState.alerts[0].triggered).toBe(true);

    dismissAlert(createdId);
    expect(priceAlertState.alerts[0].dismissed).toBe(true);
    expect(updateEq2Mock).toHaveBeenCalledTimes(2);

    removePriceAlert(createdId);
    expect(priceAlertState.alerts).toHaveLength(0);
    await Promise.resolve();
    await Promise.resolve();

    // Rolled back on delete failure
    expect(priceAlertState.alerts).toHaveLength(1);
    expect(priceAlertSyncError()).toBe("delete failed");

    resetPriceAlertState();
    expect(priceAlertState.alerts).toEqual([]);
  });
});
