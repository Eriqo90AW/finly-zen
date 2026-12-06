import { createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  deletePriceAlertRow,
  importAndLoadPriceAlerts,
  insertPriceAlertRow,
  readPriceAlertsCache,
  updatePriceAlertRow,
  writePriceAlertsCache,
} from "../data/priceAlertData";
import type { PriceAlert } from "../types";

export interface PriceAlertState {
  alerts: PriceAlert[];
}

export const [priceAlertState, setPriceAlertState] = createStore<PriceAlertState>({
  alerts: [],
});

const [priceAlertSyncError, setPriceAlertSyncError] = createSignal<string | null>(null);
export { priceAlertSyncError };

let activeUserId: string | null = null;
let loadSeq = 0;
let mutationSeq = 0;
let lastSyncedAt = 0;

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string" && msg.length > 0) return msg;
  }
  return String(error);
}

export async function loadSyncedPriceAlerts(
  userId: string,
  minAgeMs = 0,
): Promise<void> {
  const isSameUser = activeUserId === userId;
  if (isSameUser && minAgeMs > 0 && Date.now() - lastSyncedAt < minAgeMs) {
    return;
  }

  const currentLoad = ++loadSeq;
  const seqAtStart = mutationSeq;
  activeUserId = userId;
  setPriceAlertSyncError(null);

  if (!isSameUser) {
    const cached = readPriceAlertsCache(userId);
    setPriceAlertState("alerts", reconcile(cached));
  }

  try {
    const alerts = await importAndLoadPriceAlerts(userId);
    if (activeUserId !== userId || loadSeq !== currentLoad) return;
    if (mutationSeq !== seqAtStart) return;

    setPriceAlertState("alerts", reconcile(alerts));
    setPriceAlertSyncError(null);
    lastSyncedAt = Date.now();
  } catch (err) {
    if (activeUserId !== userId || loadSeq !== currentLoad) return;
    setPriceAlertSyncError(getErrorMessage(err));
  }
}

export function resetPriceAlertState(): void {
  loadSeq++;
  activeUserId = null;
  lastSyncedAt = 0;
  setPriceAlertSyncError(null);
  setPriceAlertState("alerts", reconcile([]));
}

export function addPriceAlert(
  ticker: string,
  companyName: string,
  targetPrice: number,
  condition: "above" | "below",
) {
  const newAlert: PriceAlert = {
    id: crypto.randomUUID(),
    ticker: ticker.toUpperCase(),
    companyName,
    targetPrice,
    condition,
    createdAt: new Date().toISOString(),
    triggered: false,
    dismissed: false,
  };

  mutationSeq++;
  setPriceAlertSyncError(null);
  setPriceAlertState("alerts", (prev) => [...prev, newAlert]);

  const targetUserId = activeUserId;
  if (!targetUserId) return;

  writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);

  void (async () => {
    try {
      await insertPriceAlertRow(targetUserId, newAlert);
      if (activeUserId === targetUserId) {
        lastSyncedAt = Date.now();
      }
    } catch (err) {
      if (activeUserId !== targetUserId) return;
      setPriceAlertState("alerts", (prev) => prev.filter((a) => a.id !== newAlert.id));
      writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);
      setPriceAlertSyncError(getErrorMessage(err));
    }
  })();
}

export function removePriceAlert(id: string) {
  const prevAlerts = [...priceAlertState.alerts];
  const prevIndex = prevAlerts.findIndex((a) => a.id === id);
  const removed = prevIndex >= 0 ? prevAlerts[prevIndex] : null;
  if (!removed) return;

  mutationSeq++;
  setPriceAlertSyncError(null);
  setPriceAlertState("alerts", (prev) => prev.filter((a) => a.id !== id));

  const targetUserId = activeUserId;
  if (!targetUserId) return;

  writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);

  void (async () => {
    try {
      await deletePriceAlertRow(targetUserId, id);
      if (activeUserId === targetUserId) {
        lastSyncedAt = Date.now();
      }
    } catch (err) {
      if (activeUserId !== targetUserId) return;
      setPriceAlertState("alerts", (prev) => {
        if (prev.some((a) => a.id === removed.id)) return prev;
        const copy = [...prev];
        copy.splice(Math.min(prevIndex, copy.length), 0, removed);
        return copy;
      });
      writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);
      setPriceAlertSyncError(getErrorMessage(err));
    }
  })();
}

export function dismissAlert(id: string) {
  const target = priceAlertState.alerts.find((a) => a.id === id);
  if (!target) return;
  const prevDismissed = target.dismissed;

  mutationSeq++;
  setPriceAlertSyncError(null);
  setPriceAlertState("alerts", (a) => a.id === id, "dismissed", true);

  const targetUserId = activeUserId;
  if (!targetUserId) return;

  writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);

  void (async () => {
    try {
      await updatePriceAlertRow(targetUserId, id, { dismissed: true });
      if (activeUserId === targetUserId) {
        lastSyncedAt = Date.now();
      }
    } catch (err) {
      if (activeUserId !== targetUserId) return;
      setPriceAlertState("alerts", (a) => a.id === id, "dismissed", prevDismissed);
      writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);
      setPriceAlertSyncError(getErrorMessage(err));
    }
  })();
}

// Check alerts for a specific ticker and return newly triggered ones
export function checkAlerts(ticker: string, currentPrice: number): PriceAlert[] {
  const t = ticker.toUpperCase();
  const newlyTriggered: PriceAlert[] = [];

  for (const alert of priceAlertState.alerts) {
    if (alert.ticker === t && !alert.triggered) {
      let isTriggered = false;
      if (alert.condition === "above" && currentPrice >= alert.targetPrice) {
        isTriggered = true;
      } else if (alert.condition === "below" && currentPrice <= alert.targetPrice) {
        isTriggered = true;
      }

      if (isTriggered) {
        const nowStr = new Date().toISOString();
        newlyTriggered.push({
          ...alert,
          triggered: true,
          triggeredAt: nowStr,
        });

        setPriceAlertState(
          "alerts",
          (a) => a.id === alert.id,
          {
            triggered: true,
            triggeredAt: nowStr,
          },
        );
      }
    }
  }

  if (newlyTriggered.length > 0) {
    mutationSeq++;
    const targetUserId = activeUserId;
    if (targetUserId) {
      writePriceAlertsCache(targetUserId, [...priceAlertState.alerts]);
      for (const triggeredAlert of newlyTriggered) {
        void updatePriceAlertRow(targetUserId, triggeredAlert.id, {
          triggered: true,
          triggeredAt: triggeredAlert.triggeredAt,
        }).catch((err) => {
          if (activeUserId === targetUserId) {
            setPriceAlertSyncError(getErrorMessage(err));
          }
        });
      }
    }
  }

  return newlyTriggered;
}
