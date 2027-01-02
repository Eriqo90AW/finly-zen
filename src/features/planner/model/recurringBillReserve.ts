import { createMemo, createResource, createSignal, onCleanup, onMount, type Accessor } from "solid-js";
import { useAuth } from "../../../context/authContext";
import type { Transaction } from "../../../types";
import { getLocalYmd } from "../../../utils/date";
import { applyLedgerBillEdits, type CashFlowPlanEdits } from "../../../utils/planner";
import { deriveLedgerRecurringBills, getEffectiveBill, isLedgerBillPaid } from "../../../utils/plannerLedger";
import { readSyncedPlannerEdits } from "../data/plannerScenarioData";
import { getPlannerStorageKey, readPlannerEdits } from "./plannerStorage";

type Period = { start: Date; end: Date };

export function calculateRecurringBillReserve(
  transactions: readonly Transaction[],
  period: Period,
  edits?: CashFlowPlanEdits,
): number {
  const periodKey = `${getLocalYmd(period.start)}/${getLocalYmd(period.end)}`;
  const bills = applyLedgerBillEdits(deriveLedgerRecurringBills(transactions, period), edits);
  return bills.reduce((sum, bill) => {
    const { status, amount } = getEffectiveBill(bill, periodKey, isLedgerBillPaid(bill, periodKey));
    return status === "unpaid" ? sum + amount : sum;
  }, 0);
}

export function useRecurringBillReserve(
  transactions: Accessor<readonly Transaction[]>,
  period: Accessor<Period>,
): Accessor<number> {
  const { user } = useAuth();
  const [revision, setRevision] = createSignal(0);
  const cached = createMemo(() => {
    revision();
    const userId = user()?.id;
    return userId ? { userId, ...readPlannerEdits(userId) } : undefined;
  });
  const [synced] = createResource(cached, async ({ userId, pendingSync }) => {
    if (pendingSync) return undefined;
    try {
      return await readSyncedPlannerEdits(userId);
    } catch {
      return undefined;
    }
  });

  onMount(() => {
    const reload = () => setRevision((current) => current + 1);
    const onStorage = (event: StorageEvent) => {
      const userId = user()?.id;
      if (userId && (event.key === null || event.key === getPlannerStorageKey(userId))) reload();
    };
    window.addEventListener("focus", reload);
    window.addEventListener("storage", onStorage);
    onCleanup(() => {
      window.removeEventListener("focus", reload);
      window.removeEventListener("storage", onStorage);
    });
  });

  return createMemo(() => {
    const savedEdits = cached()?.edits;
    const syncedEdits = synced.state === "ready" ? synced() : undefined;
    return calculateRecurringBillReserve(transactions(), period(), (syncedEdits ?? savedEdits)?.cashFlow);
  });
}
