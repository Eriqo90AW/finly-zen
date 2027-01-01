import { describe, expect, it } from "vitest";
import type { Transaction } from "../../../types";
import { getLocalYmd } from "../../../utils/date";
import { aggregateYearlyLedger } from "./yearlyLedger";

function row(date: Date, fields: Partial<Transaction> = {}): Transaction {
  return {
    id: date.toISOString(),
    date: date.toISOString(),
    type: "expense",
    category: "Bills",
    name: "Payment",
    note: "",
    amount: 50,
    ...fields,
  };
}

describe("yearly ledger", () => {
  it.each([
    ["1-30", "2027-01-01", "2027-12-31"],
    ["21-20", "2026-12-21", "2027-12-20"],
    ["25-25", "2026-12-26", "2027-12-25"],
  ] as const)("includes 12 consecutive full %s periods and their exact boundaries", (mode, first, last) => {
    const empty = aggregateYearlyLedger([], 2027, mode);
    expect(getLocalYmd(empty.range.start)).toBe(first);
    expect(getLocalYmd(empty.range.end)).toBe(last);
    expect(empty.periods).toHaveLength(12);
    expect(empty.totals.savingsRate).toBeNull();
    for (const [index, period] of empty.periods.slice(1).entries()) {
      expect(period.start.getTime() - empty.periods[index].end.getTime()).toBe(1);
    }
    const { start, end } = empty.range;
    const report = aggregateYearlyLedger([
      row(start, { type: "income", amount: 200, category: "Salary" }),
      row(end, { isRecurring: true }),
      row(new Date(start.getTime() - 1), { amount: 999 }),
      row(new Date(end.getTime() + 1), { amount: 999 }),
      row(start, { category: "Transfer", amount: 999 }),
      row(end, { category: "Debt", isRecurring: true, amount: 999 }),
    ], 2027, mode);
    expect(report.totals).toEqual({ income: 200, expenses: 50, net: 150, savingsRate: 0.75 });
    expect(report.periods[0].income).toBe(200);
    expect(report.periods[11].expenses).toBe(50);
    expect(report.periods[11].savingsRate).toBeNull();
    expect(report.expenseCategories).toMatchObject([{ label: "Bills", amount: 50 }]);
    expect(report.incomeCategories).toMatchObject([{ label: "Salary", amount: 200 }]);
  });

  it("includes leap day and computes the savings rate from annual totals", () => {
    const report = aggregateYearlyLedger([
      row(new Date(2028, 0, 1), { amount: 300, type: "income" }),
      row(new Date(2028, 1, 29), { amount: 100, type: "income" }),
      row(new Date(2028, 1, 29), { amount: 150 }),
    ], 2028, "1-30");
    expect(report.periods[1]).toMatchObject({ net: -50, savingsRate: -0.5 });
    expect(report.totals.savingsRate).toBe(0.625);
  });
});
