import { beforeEach, expect, it, vi } from "vitest";
import type { Transaction } from "../types";
import { saveRecurringTransactions } from "./expenseTransactionsData";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../lib/supabase", () => ({ supabase: { rpc } }));

const row: Transaction = {
  id: "10000000-0000-4000-8000-000000000001",
  accountId: "10000000-0000-4000-8000-000000000002",
  categoryId: "10000000-0000-4000-8000-000000000003",
  name: "NETFLIX", type: "expense", amount: 1000, category: "Bill",
  date: "2026-12-01T12:00:00+00:00", note: "Keep", isRecurring: false,
};

beforeEach(() => rpc.mockReset());

it("submits the reviewed row snapshot with a single scoped RPC", async () => {
  rpc.mockResolvedValue({ data: 1, error: null });
  await saveRecurringTransactions("user-id", [row], " Netflix ");
  expect(rpc).toHaveBeenCalledExactlyOnceWith("edit_planner_recurring_transactions", {
    p_user_id: "user-id", p_name: "Netflix",
    p_rows: [{
      id: row.id, name: row.name, amount: row.amount, account_id: row.accountId,
      category_id: row.categoryId, category: row.category, created_at: row.date, is_recurring: false,
    }],
  });
  await saveRecurringTransactions("user-id", [{ ...row, isRecurring: true }], null);
  expect(rpc).toHaveBeenLastCalledWith("edit_planner_recurring_transactions", expect.objectContaining({ p_name: null }));
});

it("rejects duplicate snapshots and reports failed or unconfirmed writes", async () => {
  await expect(saveRecurringTransactions("user-id", [row, row], "Netflix")).rejects.toThrow("Review");
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: null, error: { message: "Transactions changed" } });
  await expect(saveRecurringTransactions("user-id", [row], "Netflix")).rejects.toThrow("Transactions changed");
  rpc.mockResolvedValueOnce({ data: 0, error: null });
  await expect(saveRecurringTransactions("user-id", [row], "Netflix")).rejects.toThrow("confirm");
});
