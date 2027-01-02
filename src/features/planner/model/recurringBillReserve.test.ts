import { expect, it } from "vitest";
import type { Transaction } from "../../../types";
import type { CashFlowPlanEdits, RecurringBill } from "../../../utils/planner";
import { calculateRecurringBillReserve } from "./recurringBillReserve";

const bounds = { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30, 23, 59, 59, 999) };
const key = "2026-11-01/2026-11-30";

function ledgerBill(name: string, amount: number, month = 9, category = "Bills"): Transaction {
  return {
    id: `${name}-${month}`, name, amount, category, type: "expense", isRecurring: true,
    date: new Date(2026, month, 15, 12).toISOString(), note: "",
  };
}

function manualBill(label: string, amount: number, overrides: Partial<RecurringBill> = {}): RecurringBill {
  return { id: label, label, amount, note: "", checked: false, cardEligible: false, ...overrides };
}

it("reserves only unpaid Planner bills and releases the reserve when a ledger payment is recorded", () => {
  const history = [
    ledgerBill("Rent", 1_000_000),
    ledgerBill("Paid subscription", 400_000, 10),
    ledgerBill("Paused subscription", 300_000),
    ledgerBill("Internal payment", 500_000, 9, "Internal"),
  ];
  const edits: CashFlowPlanEdits = {
    ledgerBillMeta: { "ledger-bill:paused subscription": { pausedByPeriod: { [key]: true } } },
    customBills: [
      manualBill("Due manually", 100_000),
      manualBill("Paid manually", 200_000, { paidByPeriod: { [key]: true } }),
      manualBill("Paused manually", 300_000, { pausedByPeriod: { [key]: true } }),
    ],
  };

  expect(calculateRecurringBillReserve(history, bounds, edits)).toBe(1_100_000);
  const payment = ledgerBill("Rent", 1_000_000, 10);
  expect(calculateRecurringBillReserve([...history, payment], bounds, edits)).toBe(100_000);
});
