import type { DatePeriod, Transaction } from "../../../types";
import { getYearPeriodRanges, isDateInRange } from "../../../utils/date";
import { groupTransactionsByCategory } from "../../../utils/plannerLedger";
import { isTransferTransaction } from "../../../utils/transferUtils";

function getTotals(income: number, expenses: number) {
  const net = income - expenses;
  return { income, expenses, net, savingsRate: income === 0 ? null : net / income };
}

export function aggregateYearlyLedger(
  transactions: readonly Transaction[],
  year: number,
  breakdown: DatePeriod,
) {
  const ranges = getYearPeriodRanges(year, breakdown);
  const range = { start: ranges[0].start, end: ranges[11].end };
  const actual = transactions.filter(transaction =>
    !isTransferTransaction(transaction) &&
    Number.isFinite(transaction.amount) &&
    isDateInRange(transaction.date, range.start, range.end),
  );
  const periods = ranges.map(({ start, end }) => {
    let income = 0;
    let expenses = 0;
    for (const transaction of actual) {
      if (!isDateInRange(transaction.date, start, end)) continue;
      if (transaction.type === "income") income += transaction.amount;
      if (transaction.type === "expense") expenses += transaction.amount;
    }
    return { start, end, ...getTotals(income, expenses) };
  });
  return {
    range,
    periods,
    totals: getTotals(
      periods.reduce((sum, period) => sum + period.income, 0),
      periods.reduce((sum, period) => sum + period.expenses, 0),
    ),
    incomeCategories: groupTransactionsByCategory(actual, "income"),
    expenseCategories: groupTransactionsByCategory(actual, "expense"),
  };
}
