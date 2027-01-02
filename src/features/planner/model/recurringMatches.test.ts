import { expect, it } from "vitest";
import type { Transaction } from "../../../types";
import { findRecurringMatches } from "./recurringMatches";

function row(id: string, fields: Partial<Transaction> = {}): Transaction {
  return {
    id, name: "Netflix", category: "Shopping", type: "expense",
    date: "2026-01-02T12:00:00Z", amount: 75, note: "", ...fields,
  };
}

it("groups exact normalized names across accounts and lists keyword suggestions as opt-in", () => {
  const rows = [
    row("a", { name: "NETFLIX", accountName: "Cash" }),
    row("b", { name: " netflix ", accountName: "Bank" }),
    row("c", { name: "Netflix Premium" }),
    row("d", { name: "Netflix Subscription", isRecurring: true }),
    row("e", { name: "Spotify" }),
    row("f", { category: "Debt" }),
    row("g", { category: "Transfer" }),
    row("internal", { category: "Internal" }),
    row("h", { type: "income" }),
    row("i", { date: "2099-12-31T23:59:59Z" }),
  ];
  expect(findRecurringMatches(rows, "Netflix", "").map(g => [g.exact, g.rows.map(row => row.id), g.total]))
    .toEqual([[true, ["a", "b", "f", "g"], 300], [false, ["c"], 75], [false, ["d"], 75]]);
  expect(findRecurringMatches(rows, "Netflix", "SUBSCRIPTION").flatMap(g => g.rows.map(row => row.id)))
    .toEqual(["a", "b", "f", "g", "d"]);
  expect(findRecurringMatches(rows, "Netflix Subscription", "", true).flatMap(g => g.rows.map(row => row.id)))
    .toEqual(["d"]);
});
