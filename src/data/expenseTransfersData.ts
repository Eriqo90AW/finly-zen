import { supabase } from "../lib/supabase";
import { formatHexColor } from "../utils/format";
import { isTransferTransaction } from "../utils/transferUtils";
import { getAccounts, getCategories } from "./expenseAccountsData";
import type { AddTransferParams, TransferRecord } from "../types";

interface TransferHistoryRow {
  transaction_id: string;
  amount: number;
  category_name?: string | null;
  transaction_name?: string | null;
  account_id?: string;
  account_name: string;
  account_color?: string | null;
  transaction_type?: string | null;
  created_at: string;
  note?: string | null;
  is_recurring?: boolean | null;
}

const normalizeCategoryName = (name?: string | null) =>
  (name || "").trim().toLowerCase();

export async function addTransfer(
  params: AddTransferParams,
): Promise<{ expense: { id: string } | undefined; income: { id: string } | undefined }> {
  try {
    const accounts = await getAccounts();
    const fromAccount = accounts.find((a) => a.id === params.fromAccountId);
    const toAccount = accounts.find((a) => a.id === params.toAccountId);

    if (!fromAccount || !toAccount) {
      throw new Error("Invalid source or destination account");
    }

    const categories = await getCategories();
    const internalCategory = categories.find(
      (c) => normalizeCategoryName(c.name) === "internal",
    );

    if (!internalCategory) {
      throw new Error(
        "Internal category not found in database for inter-account transfer",
      );
    }

    const timestamp = params.createdAt
      ? params.createdAt.toISOString()
      : new Date().toISOString();

    const expensePayload = {
      account_id: params.fromAccountId,
      user_id: params.userId || fromAccount.user_id,
      name: `Transfer to ${toAccount.name}`,
      type: "expense",
      amount: params.amount,
      category_id: internalCategory.id,
      note: params.note || `Inter-account transfer to ${toAccount.name}`,
      is_recurring: true,
      created_at: timestamp,
    };

    const incomePayload = {
      account_id: params.toAccountId,
      user_id: params.userId || toAccount.user_id,
      name: `Transfer from ${fromAccount.name}`,
      type: "income",
      amount: params.amount,
      category_id: internalCategory.id,
      note: params.note || `Inter-account transfer from ${fromAccount.name}`,
      is_recurring: true,
      created_at: timestamp,
    };

    const { data: inserted, error: insertError } = await supabase
      .from("transactions")
      .insert([expensePayload, incomePayload])
      .select("id");

    if (insertError) throw insertError;

    return {
      expense: inserted?.[0],
      income: inserted?.[1],
    };
  } catch (e: unknown) {
    const errorMessage = e instanceof Error ? e.message : JSON.stringify(e);
    console.error("Failed to add transfer:", e);
    throw new Error(`Failed to add transfer: ${errorMessage}`);
  }
}

export async function getTransferHistory(): Promise<TransferRecord[]> {
  try {
    const { data, error } = await supabase
      .from("view_transactions_detailed")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching transfer history:", error);
      return [];
    }

    const transferRows = ((data || []) as TransferHistoryRow[]).filter(
      (row) => row.is_recurring && isTransferTransaction(row),
    );

    const expenses = transferRows.filter(
      (t) => t.transaction_type === "expense",
    );
    const incomes = transferRows.filter(
      (t) => t.transaction_type === "income",
    );

    const matchedIncomeIds = new Set<string>();
    const records: TransferRecord[] = [];

    for (const exp of expenses) {
      const expTime = new Date(exp.created_at).getTime();
      // The transfer form writes both legs with the same timestamp.
      const matchedInc = incomes.find((inc) =>
        !matchedIncomeIds.has(inc.transaction_id) &&
        inc.amount === exp.amount &&
        new Date(inc.created_at).getTime() === expTime &&
        exp.account_id !== inc.account_id &&
        exp.transaction_name?.startsWith("Transfer to ") &&
        inc.transaction_name?.startsWith("Transfer from "),
      );
      if (!matchedInc) continue;

      matchedIncomeIds.add(matchedInc.transaction_id);
      records.push({
        id: exp.transaction_id,
        transactionIds: [exp.transaction_id, matchedInc.transaction_id],
        fromAccountId: exp.account_id,
        fromAccountName: exp.account_name,
        fromAccountColor: formatHexColor(exp.account_color),
        toAccountId: matchedInc.account_id,
        toAccountName: matchedInc.account_name,
        toAccountColor: formatHexColor(matchedInc.account_color),
        amount: exp.amount,
        date: exp.created_at,
        note: exp.note ?? undefined,
        isRecurring: Boolean(exp.is_recurring),
      });
    }

    records.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );

    return records;
  } catch (e) {
    console.error("Failed to get transfer history:", e);
    return [];
  }
}

export async function deleteTransfer(transactionIds: string[]): Promise<void> {
  try {
    if (!transactionIds || transactionIds.length === 0) return;

    const { error } = await supabase
      .from("transactions")
      .delete()
      .in("id", transactionIds);

    if (error) {
      console.error("Error deleting transfer transactions:", error);
      throw error;
    }
  } catch (e: unknown) {
    const errorMessage = e instanceof Error ? e.message : JSON.stringify(e);
    console.error("Failed to delete transfer:", e);
    throw new Error(`Failed to delete transfer: ${errorMessage}`);
  }
}
