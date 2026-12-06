import type { Transaction } from "../types";

export type SearchableTransaction = Pick<
  Transaction,
  "name" | "category" | "note" | "accountName"
>;

export function normalizeTransactionSearchQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function matchesTransactionSearch(
  transaction: SearchableTransaction,
  normalizedQuery: string,
): boolean {
  if (!normalizedQuery) return true;

  return Boolean(
    transaction.name?.toLowerCase().includes(normalizedQuery) ||
      transaction.category?.toLowerCase().includes(normalizedQuery) ||
      transaction.note?.toLowerCase().includes(normalizedQuery) ||
      transaction.accountName?.toLowerCase().includes(normalizedQuery),
  );
}
