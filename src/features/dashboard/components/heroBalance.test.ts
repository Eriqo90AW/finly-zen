import { expect, it } from "vitest";
import type { Transaction } from "../../../types";
import { computeHeroAccountStats, deriveHeroAccounts } from "./heroCardHelpers";

it("shows the combined period balance through January 2 across accounts", () => {
  function entry(
    id: string,
    accountName: string,
    type: Transaction["type"],
    amount: number,
    category: string,
    date = new Date(2027, 0, 2, 13),
  ): Transaction {
    return { id, accountName, type, amount, category, name: id, date: date.toISOString(), note: "" };
  }

  const rows = [
    entry("income", "Bank Jago", "income", 17_441_283, "Salary", new Date(2026, 11, 21)),
    entry("outgoing", "Bank Jago", "expense", 9_012_388, "Transfer"),
    entry("mandiri", "Mandiri CC", "expense", 2_896_238, "Bills"),
    entry("shopee", "Shopee Paylater", "expense", 535_885, "Shopping"),
    { ...entry("debt-payment", "Bank Jago", "expense", 50_000, "Debt"), isRecurring: true },
    entry("future", "Bank Jago", "expense", 123_456, "Bills", new Date(2027, 0, 3)),
  ];

  const evaluate = (transactions: Transaction[]) => computeHeroAccountStats(
    transactions, deriveHeroAccounts(transactions), false, new Date(2027, 0, 1).toISOString(),
    "21-20", new Date(2027, 0, 2, 12),
  );

  const [all, jago, mandiri, shopee] = evaluate(rows);
  expect(all).toMatchObject({
    income: 17_441_283, expenses: 12_494_511, net: 4_946_772, remainingDays: 19,
  });
  expect([jago.net, mandiri.net, shopee.net]).toEqual([8_378_895, -2_896_238, -535_885]);

  const [afterTransfer, source, destination] = evaluate([
    ...rows,
    entry("internal-out", "Bank Jago", "expense", 100_000, "Internal"),
    entry("internal-in", "Mandiri CC", "income", 100_000, "Internal"),
  ]);
  expect(afterTransfer).toEqual(all);
  expect(source.net).toBe(jago.net - 100_000);
  expect(destination.net).toBe(mandiri.net + 100_000);
});
