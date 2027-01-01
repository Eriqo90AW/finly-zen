import type { Transaction } from "../../../types";
import { normalizeBillKey } from "../../../utils/plannerLedger";
import { isSpendingTransfer } from "../../../utils/transferUtils";

function eligible(transaction: Transaction, now: number) {
  return transaction.type === "expense" &&
    !isSpendingTransfer(transaction) &&
    transaction.category.trim().toLowerCase() !== "debt" &&
    new Date(transaction.date).getTime() <= now;
}

export function findRecurringMatches(
  transactions: readonly Transaction[],
  name: string,
  query: string,
  removing = false,
  now = Date.now(),
) {
  if (!name.trim()) return [];
  const target = normalizeBillKey(name);
  const keywords = normalizeBillKey(query || name).split(" ");
  const groups = new Map<string, { name: string; exact: boolean; rows: Transaction[]; total: number }>();

  for (const transaction of transactions) {
    if (!eligible(transaction, now)) continue;
    const key = normalizeBillKey(transaction.name, transaction.category);
    const exact = key === target;
    if (removing ? !exact || !transaction.isRecurring : !exact && !keywords.every(word => key.includes(word))) {
      continue;
    }
    let group = groups.get(key);
    if (!group) {
      group = { name: transaction.name.trim(), exact, rows: [], total: 0 };
      groups.set(key, group);
    }
    group.rows.push(transaction);
    group.total += transaction.amount;
  }
  return [...groups.values()].sort((a, b) => Number(b.exact) - Number(a.exact) || a.name.localeCompare(b.name));
}
