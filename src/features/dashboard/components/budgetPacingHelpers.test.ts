import { expect, it } from "vitest";
import type { Transaction } from "../../../types";
import { countCalendarDays, getDateRange } from "../../../utils/date";
import { buildBudgetPacingData } from "./budgetPacingHelpers";

it.each([
  [2026, 1, "1-30", 28],
  [2028, 1, "1-30", 29],
  [2026, 3, "1-30", 30],
  [2026, 0, "1-30", 31],
  [2026, 2, "21-20", 28],
  [2028, 2, "25-25", 29],
] as const)("uses %i month %i and %s calendar boundaries", (year, month, breakdown, days) => {
  const anchor = new Date(year, month, 1).toISOString();
  const { start, end } = getDateRange(anchor, breakdown);
  expect(countCalendarDays(start, end)).toBe(days);
  const budget = 10_000_000;
  const data = buildBudgetPacingData([], anchor, breakdown, budget);
  expect(data).toHaveLength(days);
  expect(data[0].target).toBe(budget / days);
  expect(data[days - 1].target).toBe(budget);
});

it("counts recurring and non-recurring expenses while excluding income and internal transfers", () => {
  const date = new Date(2020, 3, 1, 12);
  const base: Transaction = {
    id: "1", name: "Bill", type: "expense", amount: 100, date: date.toISOString(),
    category: "Bills", note: "",
  };
  const result = buildBudgetPacingData([
    base, { ...base, id: "2", isRecurring: true },
    { ...base, id: "3", category: "Debt", isRecurring: true },
    { ...base, id: "4", category: "Transfer" },
    { ...base, id: "5", type: "income" },
    { ...base, id: "6", category: "Internal" },
  ], date.toISOString(), "1-30", 10_000_000);
  expect(result[0].actual).toBe(400);
  expect(result.at(-1)?.target).toBe(10_000_000);
});
