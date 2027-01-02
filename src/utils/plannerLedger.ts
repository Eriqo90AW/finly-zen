import type { Transaction } from "../types";
import { getLocalYmd, isDateInRange, localDateFromYmd } from "./date";
import type { CashFlowPlan, MoneyLine, RecurringBill } from "./planner";
import { isTransferTransaction } from "./transferUtils";

export type LedgerCashFlowDefaults = Pick<
  CashFlowPlan,
  "reserve" | "requestedContribution" | "savingsBalance" | "savingsRate"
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
  return (name.trim() || category?.trim() || "recurring-bill").toLowerCase().replace(/\s+/g, " ");
}

export function getEffectiveBill(bill: RecurringBill, periodKey: string, paid: boolean) {
  const status = paid ? "paid" : bill.pausedByPeriod?.[periodKey] ? "paused" : "unpaid";
  return { status, amount: status === "paused" ? 0 : bill.amount };
}

export function isLedgerBillPaid(bill: RecurringBill, periodKey: string): boolean {
  return bill.source === "ledger" ? bill.checked : !!bill.paidByPeriod?.[periodKey];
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

function summarizeIncome(transactions: readonly Transaction[]): MoneyLine[] {
  const gaji = { id: "gaji", label: "Gaji", amount: 0 };
  const bulanan = { id: "bulanan-om-rudi", label: "Bulanan Om Rudi", amount: 0 };
  const refunds = { id: "transfer-refunds", label: "Transfer Refunds", amount: 0 };
  const other = { id: "other-income", label: "Other income", amount: 0 };

  for (const tx of transactions) {
    if (tx.type !== "income" || !Number.isFinite(tx.amount)) continue;
    const category = tx.category?.trim().toLowerCase();
    const name = tx.name.toLowerCase().replace(/\s+/g, " ");

    if (category === "transfer") {
      refunds.amount += tx.amount;
    } else if (/\bbulanan om rudi\b/.test(name) || category === "bulanan om rudi") {
      bulanan.amount += tx.amount;
    } else if (category === "salary" || category === "gaji" || /\bgaji\b/.test(name)) {
      gaji.amount += tx.amount;
    } else {
      other.amount += tx.amount;
    }
  }

  return other.amount === 0 ? [gaji, bulanan, refunds] : [gaji, bulanan, refunds, other];
}

export function deriveLedgerRecurringBills(
  nonTransferTransactions: readonly Transaction[],
  bounds: { start: Date; end: Date },
): RecurringBill[] {
  const groups = new Map<string, Transaction[]>();
  for (const tx of nonTransferTransactions) {
    if (tx.type !== "expense" || !tx.isRecurring || isTransferTransaction(tx)) continue;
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
): { inputs: CashFlowPlan; periodTransactionCount: number; incomeBreakdown: MoneyLine[] } {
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
    incomeBreakdown: summarizeIncome(periodTxs),
  };
}
