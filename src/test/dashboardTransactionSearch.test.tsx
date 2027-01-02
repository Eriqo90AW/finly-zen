import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createSignal } from "solid-js";
import { cleanup, fireEvent, render, screen, within } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import type { Transaction, TransactionDetailModel } from "../types";

const getTransactionsMock = vi.hoisted(() => vi.fn<() => Promise<Transaction[]>>(async () => []));
const deleteTransactionMock = vi.hoisted(() => vi.fn<(id: string) => Promise<void>>(async () => {}));
const addTransactionMock = vi.hoisted(() => vi.fn());
const updateTransactionMock = vi.hoisted(() => vi.fn());

vi.mock("../lib/supabase", () => ({
  supabase: {},
  SUPABASE_URL: "http://localhost",
  SUPABASE_ANON_KEY: "test-key",
}));

vi.mock("../context/authContext", () => ({
  useAuth: () => ({ user: () => undefined }),
}));

vi.mock("solid-apexcharts", () => ({
  SolidApexCharts: (props: { series?: unknown; type?: string }) => (
    <div
      data-testid="mock-apexchart"
      data-chart-type={props.type ?? ""}
      data-series={JSON.stringify(props.series ?? [])}
    />
  ),
}));

vi.mock("../data/expenseData", async () => {
  const actual = await vi.importActual<typeof import("../data/expenseData")>("../data/expenseData");
  return {
    ...actual,
    getTransactions: getTransactionsMock,
    deleteTransaction: deleteTransactionMock,
    addTransaction: addTransactionMock,
    updateTransaction: updateTransactionMock,
  };
});

import Dashboard from "../pages/Dashboard";
import { RecentTransactions } from "../features/transactions";
import {
  resetAppState,
  setSelectedAccount,
  setState,
  state,
} from "../store";
import { resetPreferencesState } from "../store/preferencesStore";
import {
  drawerState,
  initializeTransactions,
  refreshTransactions,
  resetTransactionStore,
  updateTransactionOptimistically,
} from "../store/transactionStore";
import { formatRupiah } from "../utils/format";
import {
  matchesTransactionSearch,
  normalizeTransactionSearchQuery,
} from "../utils/transactionSearch";

const tx = (patch: Partial<Transaction> = {}): Transaction => ({
  id: "tx-1",
  amount: 50_000,
  category: "Food",
  name: "Coffee Run",
  accountName: "Main Wallet",
  type: "expense",
  date: "2026-11-12T05:00:00.000Z", // 12:00 WIB on 12 Nov 2026
  note: "Morning espresso",
  isRecurring: false,
  ...patch,
});

function getRecentCard() {
  return screen.getByRole("heading", { name: "Recent Transactions" }).closest(".premium-card") as HTMLElement;
}

describe("Dashboard transaction search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAppState();
    resetTransactionStore();
    setState("ui", "currentMonth", new Date(2026, 10, 1).toISOString());
    setState("ui", "datePeriod", "1-30");
  });

  afterEach(() => {
    cleanup();
    resetAppState();
    resetTransactionStore();
  });

  it("matches case-insensitive substrings across all four fields and ignores outer whitespace", () => {
    const sample = tx({
      name: "Kopi Kenangan",
      category: "Beverages",
      note: "Team treat at Mall",
      accountName: "BCA Checking",
    });
    const missingAccount = tx({
      id: "tx-missing-acc",
      name: "Street Food",
      category: "Snacks",
      note: "Night market",
      accountName: undefined,
    });

    expect(normalizeTransactionSearchQuery("   KoPi  ")).toBe("kopi");
    expect(matchesTransactionSearch(sample, normalizeTransactionSearchQuery("   "))).toBe(true);
    expect(matchesTransactionSearch(sample, normalizeTransactionSearchQuery("KENANGAN"))).toBe(true);
    expect(matchesTransactionSearch(sample, normalizeTransactionSearchQuery("bever"))).toBe(true);
    expect(matchesTransactionSearch(sample, normalizeTransactionSearchQuery("mall"))).toBe(true);
    expect(matchesTransactionSearch(sample, normalizeTransactionSearchQuery("bca"))).toBe(true);
    expect(matchesTransactionSearch(sample, normalizeTransactionSearchQuery("gym"))).toBe(false);

    expect(matchesTransactionSearch(missingAccount, normalizeTransactionSearchQuery("bca"))).toBe(false);
    expect(matchesTransactionSearch(missingAccount, normalizeTransactionSearchQuery("night"))).toBe(true);
  });

  it("filters immediately in RecentTransactions across all four fields while preserving filter menus", async () => {
    const user = userEvent.setup();
    const rows: Transaction[] = [
      tx({
        id: "t-name",
        name: "Matcha Latte",
        category: "Cafe",
        note: "Afternoon break",
        accountName: "Cash",
        amount: 42_000,
      }),
      tx({
        id: "t-category",
        name: "Blue Bird Ride",
        category: "Commute",
        note: "To office",
        accountName: "GoPay",
        amount: 65_000,
      }),
      tx({
        id: "t-note",
        name: "Hardware Store",
        category: "Home",
        note: "Bought cedar mulch",
        accountName: "Mandiri",
        amount: 120_000,
      }),
      tx({
        id: "t-missing-account",
        name: "Cashback Bonus",
        category: "Misc",
        note: "Promo rebate",
        accountName: undefined,
        type: "income",
        amount: 30_000,
      }),
    ];

    render(() => <RecentTransactions transactions={rows} allTransactions={rows} loading={false} />);

    const searchInput = screen.getByLabelText("Search transactions") as HTMLInputElement;

    // Match by name
    fireEvent.input(searchInput, { target: { value: "  MaTcHa  " } });
    expect(screen.getByText("Matcha Latte")).toBeVisible();
    expect(screen.queryByText("Blue Bird Ride")).toBeNull();
    expect(screen.queryByText("Hardware Store")).toBeNull();
    expect(screen.queryByText("Cashback Bonus")).toBeNull();

    // Account and category menus keep full options while a query is active
    await user.click(screen.getByRole("button", { name: "Filter transactions by account" }));
    expect(await screen.findByRole("menuitemradio", { name: /GoPay/i })).toBeVisible();
    expect(screen.getByRole("menuitemradio", { name: /Mandiri/i })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Filter transactions by category" }));
    expect(await screen.findByRole("menuitemcheckbox", { name: /Commute/i })).toBeVisible();
    expect(screen.getByRole("menuitemcheckbox", { name: /Home/i })).toBeVisible();

    // Match by category
    fireEvent.input(searchInput, { target: { value: "commute" } });
    expect(screen.getByText("Blue Bird Ride")).toBeVisible();
    expect(screen.queryByText("Matcha Latte")).toBeNull();

    // Match by note
    fireEvent.input(searchInput, { target: { value: "cedar" } });
    expect(screen.getByText("Hardware Store")).toBeVisible();
    expect(screen.queryByText("Blue Bird Ride")).toBeNull();

    // Match by accountName (row with undefined accountName safely skipped)
    fireEvent.input(searchInput, { target: { value: "gopay" } });
    expect(screen.getByText("Blue Bird Ride")).toBeVisible();
    expect(screen.queryByText("Cashback Bonus")).toBeNull();

    // Whitespace-only query shows full list again
    fireEvent.input(searchInput, { target: { value: "   " } });
    expect(screen.getByText("Matcha Latte")).toBeVisible();
    expect(screen.getByText("Blue Bird Ride")).toBeVisible();
    expect(screen.getByText("Hardware Store")).toBeVisible();
    expect(screen.getByText("Cashback Bonus")).toBeVisible();
  });

  it("combines search with type, recurring, and category filters and recovers from zero matches", async () => {
    const user = userEvent.setup();
    const rows: Transaction[] = [
      tx({
        id: "exp-rec-food",
        name: "Meal Box Subscription",
        category: "Food",
        type: "expense",
        isRecurring: true,
        amount: 250_000,
      }),
      tx({
        id: "exp-oneoff-food",
        name: "Meal Box One-Off",
        category: "Food",
        type: "expense",
        isRecurring: false,
        amount: 75_000,
      }),
      tx({
        id: "inc-rec-salary",
        name: "Meal Stipend",
        category: "Income",
        type: "income",
        isRecurring: true,
        amount: 400_000,
      }),
    ];

    render(() => <RecentTransactions transactions={rows} allTransactions={rows} loading={false} />);

    // Apply Expense + Recurring + Food category filter
    fireEvent.click(screen.getByRole("radio", { name: "Expense" }));
    fireEvent.click(screen.getByLabelText("Filter recurring transactions"));
    await user.click(screen.getByRole("button", { name: "Filter transactions by category" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: /Food/i }));

    const searchInput = screen.getByLabelText("Search transactions") as HTMLInputElement;
    fireEvent.input(searchInput, { target: { value: "meal" } });

    expect(screen.getByText("Meal Box Subscription")).toBeVisible();
    expect(screen.queryByText("Meal Box One-Off")).toBeNull();
    expect(screen.queryByText("Meal Stipend")).toBeNull();

    // Query with zero matches renders the polite status message and single Clear search action
    fireEvent.input(searchInput, { target: { value: "nonexistent-entry" } });
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(within(status).getByText("No transactions match your search.")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Clear search" })).toHaveLength(1);

    // Clearing restores the filtered list (still Expense + Recurring + Food) and returns focus
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(searchInput.value).toBe("");
    expect(document.activeElement).toBe(searchInput);
    expect(screen.getByText("Meal Box Subscription")).toBeVisible();
    expect(screen.queryByText("Meal Box One-Off")).toBeNull();
    expect(screen.queryByText("Meal Stipend")).toBeNull();

    // Escape also clears and retains focus
    fireEvent.input(searchInput, { target: { value: "missing" } });
    fireEvent.keyDown(searchInput, { key: "Escape" });
    expect(searchInput.value).toBe("");
    expect(document.activeElement).toBe(searchInput);
    expect(screen.getByText("Meal Box Subscription")).toBeVisible();
  });

  it("preserves loading state and empty-query empty state", () => {
    const [loading, setLoading] = createSignal(true);
    const [rows, setRows] = createSignal<Transaction[]>([]);

    render(() => <RecentTransactions transactions={rows()} allTransactions={rows()} loading={loading()} />);

    const searchInput = screen.getByLabelText("Search transactions");
    fireEvent.input(searchInput, { target: { value: "coffee" } });
    expect(screen.getByText("Fetching your garden data...")).toBeVisible();
    expect(screen.queryByText("No transactions match your search.")).toBeNull();

    setLoading(false);
    expect(screen.getByText("No transactions match your search.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("No transactions this month. Start tending your garden!")).toBeVisible();
    setRows([]);
  });

  it("preserves sorting, Jakarta date grouping, signed totals, row actions, pending state, and reactive edits/deletes", async () => {
    let resolvePendingUpdate!: (val: TransactionDetailModel) => void;
    updateTransactionMock.mockImplementationOnce(
      () =>
        new Promise<TransactionDetailModel>((resolve) => {
          resolvePendingUpdate = resolve;
        }),
    );

    const initialRows: Transaction[] = [
      tx({
        id: "tx-a",
        name: "Alpha Lunch",
        category: "Food",
        type: "expense",
        amount: 100_000,
        date: "2026-11-12T05:00:00.000Z", // Nov 12 Jakarta
      }),
      tx({
        id: "tx-b",
        name: "Alpha Bonus",
        category: "Income",
        type: "income",
        amount: 350_000,
        date: "2026-11-12T18:00:00.000Z", // Nov 13 01:00 Jakarta
      }),
      tx({
        id: "tx-c",
        name: "Alpha Dinner",
        category: "Food",
        type: "expense",
        amount: 60_000,
        date: "2026-11-12T10:00:00.000Z", // Nov 12 Jakarta
      }),
      tx({
        id: "tx-pending",
        name: "Alpha Pending",
        category: "Food",
        type: "expense",
        amount: 40_000,
        date: "2026-11-12T11:00:00.000Z", // Nov 12 Jakarta
      }),
    ];

    getTransactionsMock.mockResolvedValueOnce(initialRows);
    await initializeTransactions();

    // Mark tx-pending as optimistic pending
    const pendingPromise = updateTransactionOptimistically(
      {
        id: "tx-pending",
        type: "expense",
        amount: 40_000,
        name: "Alpha Pending",
        categoryId: "cat-1",
        accountId: "acc-1",
        date: new Date("2026-11-12T11:00:00.000Z"),
        isRecurring: false,
        note: "Pending edit",
      },
      { categoryName: "Food", accountName: "Main Wallet" },
    );

    const onDeleteSpy = vi.fn(async (id: string) => {
      getTransactionsMock.mockResolvedValueOnce(
        initialRows.filter((row) => row.id !== id),
      );
      await refreshTransactions();
    });

    const [activeTransactions, setActiveTransactions] = createSignal(initialRows);
    const { unmount } = render(() => (
      <RecentTransactions
        transactions={activeTransactions()}
        allTransactions={activeTransactions()}
        loading={false}
        onDeleteTransaction={onDeleteSpy}
      />
    ));

    const searchInput = screen.getByLabelText("Search transactions");
    fireEvent.input(searchInput, { target: { value: "alpha" } });

    // Sort by Name ascending -> Alpha Bonus (+350k on Nov 13), Alpha Dinner (-60k), Alpha Lunch (-100k), Alpha Pending (-40k)
    fireEvent.click(screen.getByText("Name"));
    const bodyRowsByName = screen
      .getAllByRole("row")
      .filter((r) => r.getAttribute("tabindex") !== null);
    expect(bodyRowsByName).toHaveLength(4);
    expect(
      bodyRowsByName.map((r) => r.querySelector("p.font-semibold")?.textContent),
    ).toEqual(["Alpha Bonus", "Alpha Dinner", "Alpha Lunch", "Alpha Pending"]);

    // Sort by Amount descending (signed) -> +350k, -40k, -60k, -100k
    fireEvent.click(screen.getByText("Amount"));
    const bodyRowsByAmount = screen
      .getAllByRole("row")
      .filter((r) => r.getAttribute("tabindex") !== null);
    expect(
      bodyRowsByAmount.map((r) => r.querySelector("p.font-semibold")?.textContent),
    ).toEqual(["Alpha Bonus", "Alpha Pending", "Alpha Dinner", "Alpha Lunch"]);

    // Check Jakarta date group totals: Nov 13 has +350k, Nov 12 has -200k
    expect(screen.getAllByText(`+${formatRupiah(350_000)}`).length).toBeGreaterThan(0);
    expect(screen.getAllByText(formatRupiah(-200_000)).length).toBeGreaterThan(0);

    // Pending row action restrictions
    const pendingEditBtn = screen.getByRole("button", { name: "Edit Alpha Pending" });
    const pendingDeleteBtn = screen.getByRole("button", { name: "Delete Alpha Pending" });
    expect(pendingEditBtn).toBeDisabled();
    expect(pendingDeleteBtn).toBeDisabled();
    expect(pendingEditBtn.closest("tr")).toHaveAttribute("tabindex", "-1");

    // Edit action targets matching row ID
    fireEvent.click(screen.getByRole("button", { name: "Edit Alpha Lunch" }));
    expect(drawerState().isOpen).toBe(true);
    expect(drawerState().editingId).toBe("tx-a");

    // Delete action targets matching row ID and removes matching row after reactive update
    fireEvent.click(screen.getByRole("button", { name: "Delete Alpha Dinner" }));
    const deleteDialogConfirm = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(deleteDialogConfirm);
    await vi.waitFor(() => expect(onDeleteSpy).toHaveBeenCalledWith("tx-c"));
    await vi.waitFor(() => expect(screen.queryByText("Delete Transaction")).toBeNull());
    setActiveTransactions((prev) => prev.filter((item) => item.id !== "tx-c"));
    expect(screen.queryByText("Alpha Dinner")).toBeNull();
    // Nov 12 signed total recalculates to -140,000
    expect(screen.getAllByText(formatRupiah(-140_000)).length).toBeGreaterThan(0);

    // Reactive edit changes whether a row matches: rename Alpha Lunch -> Beta Lunch
    setActiveTransactions((prev) =>
      prev.map((item) => (item.id === "tx-a" ? { ...item, name: "Beta Lunch" } : item)),
    );
    expect(screen.queryByText("Alpha Lunch")).toBeNull();
    expect(screen.getAllByText(formatRupiah(-40_000)).length).toBeGreaterThan(0);

    // Resolve deferred update so background promise settles cleanly
    resolvePendingUpdate({
      transaction_id: "tx-pending",
      amount: 40_000,
      category_name: "Food",
      transaction_name: "Alpha Pending",
      account_name: "Main Wallet",
      transaction_type: "expense",
      created_at: "2026-11-12T11:00:00.000Z",
      is_recurring: false,
      note: "Pending edit",
    });
    await pendingPromise;
    unmount();
  });

  it("integrates with Dashboard period, account selection, transfer exclusions, summaries, charts, and zero extra fetches", async () => {
    const ledger: Transaction[] = [
      tx({
        id: "in-oct-late",
        name: "October Groceries",
        category: "Food",
        accountName: "BCA",
        amount: 90_000,
        date: "2026-10-25T05:00:00.000Z",
      }),
      tx({
        id: "in-oct-27",
        name: "Late Oct Groceries",
        category: "Food",
        accountName: "BCA",
        amount: 80_000,
        date: "2026-10-27T05:00:00.000Z",
      }),
      tx({
        id: "in-nov-early",
        name: "November Groceries",
        category: "Food",
        accountName: "BCA",
        amount: 110_000,
        date: "2026-11-05T05:00:00.000Z",
      }),
      tx({
        id: "in-nov-mandiri",
        name: "Mandiri Groceries",
        category: "Food",
        accountName: "Mandiri",
        amount: 70_000,
        date: "2026-11-10T05:00:00.000Z",
      }),
      tx({
        id: "nov-salary",
        name: "November Salary",
        category: "Income",
        type: "income",
        accountName: "BCA",
        amount: 2_000_000,
        date: "2026-11-02T05:00:00.000Z",
      }),
      tx({
        id: "transfer-groceries",
        name: "Transfer Groceries",
        category: "Debt",
        accountName: "BCA",
        amount: 500_000,
        date: "2026-11-06T05:00:00.000Z",
        isRecurring: true,
      }),
    ];

    getTransactionsMock.mockResolvedValueOnce(ledger);
    await initializeTransactions();
    const initialFetchCount = getTransactionsMock.mock.calls.length;
    expect(initialFetchCount).toBe(1);

    const firstRender = render(() => <Dashboard />);
    const recentCard = getRecentCard();

    const incomeSummariesBefore = screen
      .getAllByText("Period Income")
      .map((el) => el.nextElementSibling?.textContent);
    const expenseSummariesBefore = screen
      .getAllByText("Period Expenses")
      .map((el) => el.nextElementSibling?.textContent);
    const chartSeriesBefore = screen
      .getAllByTestId("mock-apexchart")
      .map((el) => el.getAttribute("data-series"));

    // Recurring Debt appears in transaction search like other expenses
    const searchInput = within(recentCard).getByLabelText("Search transactions") as HTMLInputElement;
    fireEvent.input(searchInput, { target: { value: "groceries" } });

    expect(within(recentCard).getByText("November Groceries")).toBeVisible();
    expect(within(recentCard).getByText("Mandiri Groceries")).toBeVisible();
    expect(within(recentCard).queryByText("October Groceries")).toBeNull();
    expect(within(recentCard).queryByText("Late Oct Groceries")).toBeNull();
    expect(within(recentCard).getByText("Transfer Groceries")).toBeVisible();

    // Typing triggers zero extra fetches and leaves summaries/charts unchanged
    expect(getTransactionsMock).toHaveBeenCalledTimes(initialFetchCount);
    expect(
      screen.getAllByText("Period Income").map((el) => el.nextElementSibling?.textContent),
    ).toEqual(incomeSummariesBefore);
    expect(
      screen.getAllByText("Period Expenses").map((el) => el.nextElementSibling?.textContent),
    ).toEqual(expenseSummariesBefore);
    expect(
      screen.getAllByTestId("mock-apexchart").map((el) => el.getAttribute("data-series")),
    ).toEqual(chartSeriesBefore);

    // Switch to cross-month preset 21-20 (Oct 21 - Nov 20) -> query stays applied, October Groceries & Late Oct Groceries enter scope
    setState("ui", "datePeriod", "21-20");
    expect(searchInput.value).toBe("groceries");
    expect(within(recentCard).getByText("October Groceries")).toBeVisible();
    expect(within(recentCard).getByText("Late Oct Groceries")).toBeVisible();
    expect(within(recentCard).getByText("November Groceries")).toBeVisible();

    // Switch to cross-month preset 25-25 (Oct 26 - Nov 25) -> query stays applied, Oct 25 exits scope while Oct 27 stays
    setState("ui", "datePeriod", "25-25");
    expect(searchInput.value).toBe("groceries");
    expect(within(recentCard).queryByText("October Groceries")).toBeNull();
    expect(within(recentCard).getByText("Late Oct Groceries")).toBeVisible();
    expect(within(recentCard).getByText("November Groceries")).toBeVisible();

    // Select BCA account -> query stays applied and filters to BCA rows in period
    setSelectedAccount("BCA");
    expect(searchInput.value).toBe("groceries");
    expect(within(recentCard).getByText("Late Oct Groceries")).toBeVisible();
    expect(within(recentCard).getByText("November Groceries")).toBeVisible();
    expect(within(recentCard).queryByText("Mandiri Groceries")).toBeNull();

    // Clear triggers zero extra fetches
    fireEvent.click(within(recentCard).getByRole("button", { name: "Clear search" }));
    expect(getTransactionsMock).toHaveBeenCalledTimes(initialFetchCount);
    expect(within(recentCard).getByText("November Salary")).toBeVisible();

    // Query resets when leaving and returning to Dashboard
    fireEvent.input(searchInput, { target: { value: "groceries" } });
    firstRender.unmount();

    render(() => <Dashboard />);
    const remountedCard = getRecentCard();
    const remountedInput = within(remountedCard).getByLabelText("Search transactions") as HTMLInputElement;
    expect(remountedInput.value).toBe("");
    expect(within(remountedCard).getByText("November Salary")).toBeVisible();
  });
});

describe("dashboard period budget", () => {
  it("shares one editor across the card and charts and keeps chart math independent of card mode", async () => {
    const user = userEvent.setup();
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (this: HTMLDialogElement) {
      this.open = true;
    });
    const close = vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) {
      this.open = false;
    });
    vi.setSystemTime(new Date(2026, 10, 21, 12));
    resetAppState();
    resetTransactionStore();
    resetPreferencesState();
    setState("ui", { currentMonth: new Date(2026, 10, 1).toISOString(), datePeriod: "1-30" });
    setState("settings", "monthlyLimit", 10_000_000);
    const date = new Date(2026, 10, 21, 9).toISOString();
    const rows = [
      tx({ id: "salary", date, amount: 4_500_000, type: "income", isRecurring: true }),
      tx({ id: "refund", date, amount: 100_000, type: "income" }),
      tx({ id: "lunch", date, amount: 200_000 }),
      tx({ id: "subscription", date, amount: 400_000, isRecurring: true }),
      tx({ id: "previous-rent", name: "Rent", date: new Date(2026, 9, 25, 9).toISOString(), amount: 1_000_000, isRecurring: true }),
      tx({ id: "transfer-in", date, amount: 500_000, type: "income", category: "Internal" }),
      tx({ id: "transfer-out", date, amount: 500_000, category: "Internal" }),
    ];
    getTransactionsMock.mockReset().mockResolvedValue(rows);
    try {
      await initializeTransactions();
      render(() => <Dashboard />);
      expect(screen.getByRole("button", { name: "Edit daily spend target" })).toHaveTextContent("Rp400.000");
      expect(screen.getByRole("button", { name: /Budget:? Rp333/ })).toBeVisible();
      expect(screen.getByRole("button", { name: /Target budget Rp10/i })).toBeVisible();
      const series = screen.getAllByTestId("mock-apexchart").map(chart => chart.getAttribute("data-series"));
      expect(series.some(value => value?.includes('"name":"Spent","data":[0,0,0,0,0,0,100000]'))).toBe(true);
      expect(series.some(value => value?.includes('"name":"Actual","type":"area"') && value.includes("600000"))).toBe(true);

      screen.getByRole("button", { name: "Edit daily spend target" }).focus();
      await user.keyboard("{ArrowRight}");
      expect(screen.getByRole("button", { name: "Edit daily spend target" })).toHaveTextContent("Rp840.000");
      expect(screen.getByRole("button", { name: /Budget:? Rp333/ })).toBeVisible();

      getTransactionsMock.mockResolvedValue([
        ...rows, tx({ id: "paid-rent", name: "Rent", date, amount: 1_000_000, isRecurring: true }),
      ]);
      await refreshTransactions();
      const card = screen.getByRole("button", { name: "Edit daily spend target" });
      expect(card).toHaveTextContent("Rp840.000");
      card.focus();
      await user.keyboard("{Enter}");
      const input = screen.getByRole("textbox", { name: "Period amount (Rp)" });
      expect(input).toHaveFocus();
      expect(screen.getByText("Rp333.333 per day over 30 days")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(card).toHaveFocus();
      expect(state.settings.monthlyLimit).toBe(10_000_000);
      await user.click(screen.getByRole("button", { name: /Target budget Rp10/i }));
      const edit = screen.getByRole("textbox", { name: "Period amount (Rp)" });
      await user.clear(edit);
      await user.type(edit, "9000000");
      await user.click(screen.getByRole("button", { name: "Save budget" }));
      expect(state.settings.monthlyLimit).toBe(9_000_000);
      expect(card).toHaveTextContent("Rp740.000");
      expect(screen.getByRole("button", { name: /Budget:? Rp300/ })).toBeVisible();
      setState("ui", "currentMonth", new Date(2026, 11, 1).toISOString());
      expect(screen.getByRole("button", { name: /Budget:? Rp290\.323/ })).toBeVisible();
      expect(screen.getByRole("button", { name: /Target budget Rp9/i })).toBeVisible();
    } finally {
      cleanup();
      showModal.mockRestore();
      close.mockRestore();
      vi.useRealTimers();
      resetPreferencesState();
      resetAppState();
      resetTransactionStore();
    }
  });
});
