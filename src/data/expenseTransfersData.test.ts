import { beforeEach, describe, expect, it, vi } from "vitest";
import { addTransfer, deleteTransfer, getTransferHistory } from "./expenseTransfersData";

const mocks = vi.hoisted(() => ({
  getAccounts: vi.fn(),
  getCategories: vi.fn(),
  from: vi.fn(),
}));

vi.mock("./expenseAccountsData", () => ({
  getAccounts: mocks.getAccounts,
  getCategories: mocks.getCategories,
}));

vi.mock("../lib/supabase", () => ({
  supabase: { from: mocks.from },
}));

const accounts = [
  { id: "acc-bca", name: "BCA", color: "#111111", user_id: "user-1" },
  { id: "acc-jago", name: "Jago", color: "#222222", user_id: "user-1" },
];

const categories = [
  { id: "cat-debt", name: "Debt", icon: "swap_horiz", color: "#80631d" },
  { id: "cat-internal", name: "Internal", icon: "swap_horiz", color: "#2c5364" },
];

function historyRow(overrides: Record<string, unknown>) {
  return {
    transaction_id: "tx",
    amount: 100,
    category_name: "Internal",
    transaction_name: "Transfer",
    account_id: "acc-bca",
    account_name: "BCA",
    account_color: "#111111",
    transaction_type: "expense",
    created_at: "2027-01-02T10:00:00.000Z",
    note: "",
    is_recurring: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getAccounts.mockResolvedValue(accounts);
  mocks.getCategories.mockResolvedValue(categories);
});

describe("addTransfer", () => {
  it("creates paired Internal rows even when Debt also exists", async () => {
    const select = vi.fn().mockResolvedValue({
      data: [{ id: "exp-1" }, { id: "inc-1" }],
      error: null,
    });
    const insert = vi.fn().mockReturnValue({ select });
    mocks.from.mockReturnValue({ insert });
    const createdAt = new Date("2027-01-02T03:04:05.000Z");

    const result = await addTransfer({
      fromAccountId: "acc-bca",
      toAccountId: "acc-jago",
      amount: 500000,
      note: "Move savings",
      createdAt,
    });

    expect(insert).toHaveBeenCalledWith([
      {
        account_id: "acc-bca",
        user_id: "user-1",
        name: "Transfer to Jago",
        type: "expense",
        amount: 500000,
        category_id: "cat-internal",
        note: "Move savings",
        is_recurring: true,
        created_at: createdAt.toISOString(),
      },
      {
        account_id: "acc-jago",
        user_id: "user-1",
        name: "Transfer from BCA",
        type: "income",
        amount: 500000,
        category_id: "cat-internal",
        note: "Move savings",
        is_recurring: true,
        created_at: createdAt.toISOString(),
      },
    ]);
    expect(result).toEqual({ expense: { id: "exp-1" }, income: { id: "inc-1" } });
  });

  it("rejects when the Internal category is missing instead of falling back to Debt", async () => {
    mocks.getCategories.mockResolvedValue([categories[0]]);
    const insert = vi.fn();
    mocks.from.mockReturnValue({ insert });

    await expect(
      addTransfer({
        fromAccountId: "acc-bca",
        toAccountId: "acc-jago",
        amount: 500000,
      }),
    ).rejects.toThrow("Internal category not found in database for inter-account transfer");
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("getTransferHistory", () => {
  it("lists only built-in Internal pairs", async () => {
    const rows = [
      historyRow({
        transaction_id: "exp-new",
        amount: 500000,
        category_name: "Internal",
        transaction_name: "Transfer to Jago",
        account_id: "acc-bca",
        account_name: "BCA",
        transaction_type: "expense",
        created_at: "2027-01-02T10:00:00.000Z",
        note: "Rent",
        is_recurring: true,
      }),
      historyRow({
        transaction_id: "manual-at-same-time",
        amount: 500000,
        transaction_name: "Manual recurring credit",
        account_id: "acc-jago",
        account_name: "Jago",
        transaction_type: "income",
      }),
      historyRow({
        transaction_id: "inc-new",
        amount: 500000,
        category_name: "Internal",
        transaction_name: "Transfer from BCA",
        account_id: "acc-jago",
        account_name: "Jago",
        transaction_type: "income",
        created_at: "2027-01-02T10:00:00.000Z",
        note: "Rent",
        is_recurring: true,
      }),
      historyRow({
        transaction_id: "exp-legacy",
        amount: 250000,
        category_name: "Debt",
        transaction_name: "Transfer to Jago",
        account_id: "acc-bca",
        account_name: "BCA",
        transaction_type: "expense",
        created_at: "2027-01-02T09:00:00.000Z",
        is_recurring: true,
      }),
      historyRow({
        transaction_id: "inc-legacy",
        amount: 250000,
        category_name: "Debt",
        transaction_name: "Transfer from BCA",
        account_id: "acc-jago",
        account_name: "Jago",
        transaction_type: "income",
        created_at: "2027-01-02T09:00:00.000Z",
        is_recurring: true,
      }),
      historyRow({
        transaction_id: "debt-normal",
        amount: 100000,
        category_name: "Debt",
        transaction_type: "expense",
        created_at: "2027-01-02T08:30:00.000Z",
        is_recurring: false,
      }),
      historyRow({
        transaction_id: "manual-internal",
        amount: 42000,
        category_name: "Internal",
        transaction_name: "Manual move to savings",
        transaction_type: "expense",
        created_at: "2027-01-02T08:20:00.000Z",
        is_recurring: false,
      }),
      historyRow({
        transaction_id: "manual-internal-recurring",
        amount: 43000,
        category_name: "Internal",
        transaction_name: "Manual recurring move",
        transaction_type: "expense",
        created_at: "2027-01-02T08:10:00.000Z",
        is_recurring: true,
      }),
      historyRow({
        transaction_id: "manual-internal-pair-exp",
        amount: 44000,
        category_name: "Internal",
        account_id: "acc-bca",
        transaction_type: "expense",
        created_at: "2027-01-02T08:05:00.000Z",
        is_recurring: false,
      }),
      historyRow({
        transaction_id: "manual-internal-pair-inc",
        amount: 44000,
        category_name: "Internal",
        account_id: "acc-jago",
        account_name: "Jago",
        transaction_type: "income",
        created_at: "2027-01-02T08:05:00.000Z",
        is_recurring: false,
      }),
      historyRow({
        transaction_id: "legacy-orphan-exp",
        amount: 75000,
        category_name: "Debt",
        transaction_name: "Transfer to Wallet",
        account_id: "acc-bca",
        account_name: "BCA",
        transaction_type: "expense",
        created_at: "2027-01-02T08:00:00.000Z",
        is_recurring: true,
      }),
      historyRow({
        transaction_id: "legacy-orphan-inc",
        amount: 65000,
        category_name: "Debt",
        transaction_name: "Transfer from BCA",
        account_id: "acc-jago",
        account_name: "Jago",
        transaction_type: "income",
        created_at: "2027-01-01T08:00:00.000Z",
        is_recurring: true,
      }),
    ];
    const order = vi.fn().mockResolvedValue({ data: rows, error: null });
    const select = vi.fn().mockReturnValue({ order });
    mocks.from.mockReturnValue({ select });

    const history = await getTransferHistory();

    expect(history.map((item) => item.id)).toEqual(["exp-new"]);
    expect(history[0]).toMatchObject({
      transactionIds: ["exp-new", "inc-new"],
      fromAccountName: "BCA",
      toAccountName: "Jago",
      amount: 500000,
      note: "Rent",
      isRecurring: true,
    });
  });
});

describe("deleteTransfer", () => {
  it("deletes both legs of an Internal transfer", async () => {
    const inMock = vi.fn().mockResolvedValue({ error: null });
    const deleteMock = vi.fn().mockReturnValue({ in: inMock });
    mocks.from.mockReturnValue({ delete: deleteMock });

    await deleteTransfer(["exp-new", "inc-new"]);

    expect(mocks.from).toHaveBeenCalledWith("transactions");
    expect(inMock).toHaveBeenCalledWith("id", [
      "exp-new",
      "inc-new",
    ]);
  });

  it("does nothing for an empty id list", async () => {
    await deleteTransfer([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
