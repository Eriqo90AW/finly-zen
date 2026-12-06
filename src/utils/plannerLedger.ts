import type { Transaction } from "../types";
import { getLocalYmd, isDateInRange, localDateFromYmd } from "./date";
import type { CashFlowPlan, MoneyLine, RecurringBill } from "./planner";
import { isTransferTransaction } from "./transferUtils";

export type LedgerCashFlowDefaults = Pick<
  CashFlowPlan,
  "reserve" | "requestedContribution" | "savingsBalance" | "targetMonths" | "savingsRate"
>;

export function periodBoundsFromYmd(period: { start: string; end: string }): {
  start: Date;
  end: Date;
} {
  const start = localDateFromYmd(period.start);
  start.setHours(0, 0, 0, 0);
  const end = localDateFromYmd(period.end);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function normalizeBillKey(name: string, category?: string): string {
  const base = (name || category || "recurring-bill").trim().toLowerCase().replace(/\s+/g, " ");
  return base || "recurring-bill";
}

function safeTimestamp(date: string): number {
  const time = new Date(date).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function groupTransactionsByCategory(
  transactions: readonly Transaction[],
  type: "income" | "expense",
): MoneyLine[] {
  const totals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== type) continue;
    const category = tx.category?.trim() || "Uncategorized";
    const amount = Number.isFinite(tx.amount) ? tx.amount : 0;
    totals.set(category, (totals.get(category) ?? 0) + amount);
  }
  return Array.from(totals.entries())
    .map(([label, amount]) => ({
      id: `ledger-${type}:${label.toLowerCase()}`,
      label,
      amount,
    }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
}

export function deriveLedgerRecurringBills(
  nonTransferTransactions: readonly Transaction[],
  bounds: { start: Date; end: Date },
): RecurringBill[] {
  const groups = new Map<string, Transaction[]>();
  for (const tx of nonTransferTransactions) {
    if (tx.type !== "expense" || !tx.isRecurring) continue;
    const key = normalizeBillKey(tx.name, tx.category);
    const list = groups.get(key);
    if (list) list.push(tx);
    else groups.set(key, [tx]);
  }

  const endTimestamp = bounds.end.getTime();
  const bills: RecurringBill[] = [];
  for (const [key, list] of groups.entries()) {
    const sorted = [...list].sort((a, b) => safeTimestamp(b.date) - safeTimestamp(a.date));
    const inPeriod = sorted.filter((tx) => isDateInRange(tx.date, bounds.start, bounds.end));
    const upToPeriodEnd = sorted.filter((tx) => safeTimestamp(tx.date) <= endTimestamp);
    const representative = inPeriod[0] ?? upToPeriodEnd[0] ?? sorted[0];
    const checked = inPeriod.length > 0;
    const amount = checked
      ? inPeriod.reduce((sum, tx) => sum + (Number.isFinite(tx.amount) ? tx.amount : 0), 0)
      : Number.isFinite(representative.amount)
        ? representative.amount
        : 0;
    const lastPaid = inPeriod[0]
      ? getLocalYmd(inPeriod[0].date)
      : upToPeriodEnd[0]
        ? getLocalYmd(upToPeriodEnd[0].date)
        : null;
    const label = representative.name.trim() || representative.category || "Recurring bill";
    const note = representative.note || "";

    bills.push({
      id: `ledger-bill:${key}`,
      label,
      amount,
      note,
      cardEligible: false,
      checked,
      lastPaid,
      nextPayment: null,
      source: "ledger",
    });
  }

  return bills.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
}

export function buildLedgerCashFlow(
  allTransactions: readonly Transaction[],
  period: { start: string; end: string },
  defaults: LedgerCashFlowDefaults,
): { inputs: CashFlowPlan; periodTransactionCount: number } {
  const nonTransfers = allTransactions.filter((tx) => !isTransferTransaction(tx));
  const bounds = periodBoundsFromYmd(period);
  const periodTxs = nonTransfers.filter((tx) => isDateInRange(tx.date, bounds.start, bounds.end));

  return {
    inputs: {
      income: groupTransactionsByCategory(periodTxs, "income"),
      expenses: groupTransactionsByCategory(periodTxs, "expense"),
      bills: deriveLedgerRecurringBills(nonTransfers, bounds),
      ...defaults,
    },
    periodTransactionCount: periodTxs.length,
  };
}
