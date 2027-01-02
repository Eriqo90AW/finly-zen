import { MemoryRouter, Route, createMemoryHistory } from "@solidjs/router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { createSignal, type ParentProps } from "solid-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import Sidebar from "../components/layout/Sidebar";
import TopBar from "../components/layout/TopBar";
import { TopBarPeriodSlotProvider } from "../context/topBarPeriodSlot";
import * as expenseData from "../data/expenseData";
import {
  referencePeriod,
  referencePortfolioId,
  referenceReaders,
  type ScenarioReaders,
} from "../data/plannerData";
import { ProtectedRoute } from "../features/auth";
import Planner, { PlannerView } from "../pages/Planner";
import { setState, state } from "../store";
import { resetTransactionStore } from "../store/transactionStore";
import type { Transaction } from "../types";
import { calculateScenario } from "../utils/planner";

const initialPeriod = state.ui.datePeriod;
const initialMonth = state.ui.currentMonth;

const auth = vi.hoisted(() => ({
  user: () => ({ id: "test-user" }) as { id: string } | undefined,
  loading: (): boolean => false,
}));
vi.mock("../context/authContext", () => ({
  useAuth: () => ({
    user: auth.user,
    isAuthenticated: () => !!auth.user(),
    isLoading: auth.loading,
  }),
}));

type RecurringRpcArgs = { p_rows: { id: string }[]; p_name: string | null };
const plannerDb = vi.hoisted(() => ({
  recurringEdit: undefined as ((args: RecurringRpcArgs) => {
    data: number | null; error: { message: string } | null;
  }) | undefined,
  scenarios: new Map<string, unknown>(),
  failLoad: false,
  failSave: false,
}));
vi.mock("../lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(async (fn: string, args: { p_edits?: unknown } & Partial<RecurringRpcArgs>) => {
      if (fn === "edit_planner_recurring_transactions" && args.p_rows && args.p_name !== undefined) {
        return plannerDb.recurringEdit?.({ p_rows: args.p_rows, p_name: args.p_name });
      }
      if (fn === "initialize_planner_scenario") {
        if (plannerDb.failLoad) return { data: null, error: new Error("Sync offline") };
        const uid = auth.user()?.id;
        if (uid && !plannerDb.scenarios.has(uid)) {
          plannerDb.scenarios.set(uid, args?.p_edits ?? {});
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
    from: vi.fn((table: string) => {
      if (table === "planner_scenarios") {
        return {
          select: () => ({
            eq: (_col: string, uid: string) => ({
              single: async () => {
                if (plannerDb.failLoad) return { data: null, error: new Error("Sync offline") };
                return { data: { edits: plannerDb.scenarios.get(uid) ?? {} }, error: null };
              },
            }),
          }),
          upsert: async (row: { user_id: string; edits: unknown }) => {
            if (plannerDb.failSave) return { error: new Error("Save failed") };
            plannerDb.scenarios.set(row.user_id, row.edits);
            return { error: null };
          },
        };
      }
      return { select: vi.fn() };
    }),
  },
}));

const sampleLedgerTransactions: Transaction[] = [
  {
    id: "tx-sal",
    amount: 11000000,
    category: "Salary",
    name: "Monthly Salary",
    accountName: "BCA",
    type: "income",
    date: "2026-11-25T09:00:00",
    note: "",
    isRecurring: true,
  },
  {
    id: "tx-bonus",
    amount: 3000000,
    category: "Bonus",
    name: "Year-end Bonus",
    accountName: "BCA",
    type: "income",
    date: "2026-12-01T10:00:00",
    note: "",
    isRecurring: false,
  },
  {
    id: "tx-groceries",
    amount: 2000000,
    category: "Food",
    name: "Groceries",
    accountName: "BCA",
    type: "expense",
    date: "2026-12-05T12:00:00",
    note: "",
    isRecurring: false,
  },
  {
    id: "tx-debt-nonrec",
    amount: 1500000,
    category: "Debt",
    name: "Credit card installment",
    accountName: "BCA",
    type: "expense",
    date: "2026-12-06T12:00:00",
    note: "",
    isRecurring: false,
  },
  {
    id: "tx-pln",
    amount: 500000,
    category: "Bills",
    name: "Token PLN",
    accountName: "BCA",
    type: "expense",
    date: "2026-11-29T08:00:00",
    note: "Home electricity",
    isRecurring: true,
  },
  {
    id: "tx-kos",
    amount: 2000000,
    category: "Housing",
    name: "Kos KS 830",
    accountName: "BCA",
    type: "expense",
    date: "2026-12-02T08:00:00",
    note: "",
    isRecurring: true,
  },
  {
    id: "tx-gpt",
    amount: 330000,
    category: "Subscriptions",
    name: "AI Subs (ChatGPT)",
    accountName: "Jago",
    type: "expense",
    date: "2026-11-05T10:00:00",
    note: "",
    isRecurring: true,
  },
  {
    id: "tx-halo",
    amount: 150000,
    category: "Bills",
    name: "Tagihan HALO",
    accountName: "BCA",
    type: "expense",
    date: "2026-12-22T09:00:00",
    note: "",
    isRecurring: true,
  },
  // Inter-account transfers (Internal) must be excluded everywhere
  {
    id: "tx-transfer-out",
    amount: 1000000,
    category: "Internal",
    name: "Transfer to Jago",
    accountName: "BCA",
    type: "expense",
    date: "2026-12-03T10:00:00",
    note: "",
    isRecurring: true,
  },
  {
    id: "tx-transfer-in",
    amount: 1000000,
    category: "Internal",
    name: "Transfer from BCA",
    accountName: "Jago",
    type: "income",
    date: "2026-12-03T10:00:00",
    note: "",
    isRecurring: true,
  },
];

beforeAll(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event("close"));
      },
    },
  });
});

afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

beforeEach(() => {
  resetTransactionStore();
  vi.restoreAllMocks();
  plannerDb.scenarios.clear();
  plannerDb.failLoad = false;
  plannerDb.failSave = false;
  plannerDb.recurringEdit = undefined;
  setState("ui", {
    currentMonth: new Date(2026, 11, 1).toISOString(),
    datePeriod: "21-20",
  });
  vi.spyOn(expenseData, "getTransactions").mockResolvedValue(sampleLedgerTransactions);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  plannerDb.scenarios.clear();
  plannerDb.failLoad = false;
  plannerDb.failSave = false;
  resetTransactionStore();
  vi.restoreAllMocks();
  setState("ui", { currentMonth: initialMonth, datePeriod: initialPeriod });
  auth.user = () => ({ id: "test-user" });
  auth.loading = () => false;
});

function openEditor(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  return within(screen.getByRole("dialog", { name }));
}

function saveEditor() {
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save changes" }));
}

function closeEditor() {
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
}

function referenceScenario() {
  const cash = referenceReaders.cashFlow("test-user", referencePeriod);
  const portfolio = referenceReaders.portfolio("test-user", referencePortfolioId);
  if (cash.status !== "ready" || portfolio.status !== "ready") {
    throw new Error("Reference scenario missing");
  }
  return { cashFlow: cash.data.inputs, portfolio: portfolio.data.inputs };
}

function renderRoute(path = "/planner", withTopBar = false) {
  const history = createMemoryHistory();
  history.set({ value: path });
  const Shell = (props: ParentProps) => (
    <>
      <Sidebar />
      {withTopBar ? (
        <TopBarPeriodSlotProvider>
          <TopBar />
          <main>{props.children}</main>
        </TopBarPeriodSlotProvider>
      ) : props.children}
    </>
  );
  render(() => (
    <MemoryRouter history={history} root={Shell}>
      <Route path="/" component={() => <h1>Dashboard</h1>} />
      <Route
        path="/planner"
        component={() => (
          <ProtectedRoute>
            <Planner />
          </ProtectedRoute>
        )}
      />
      <Route path="/portfolio" component={() => <h1>Portfolio</h1>} />
      <Route path="/login" component={() => <h1>Sign in</h1>} />
    </MemoryRouter>
  ));
}

it("reconciles the reference flow, baskets, return and rounded asset allocations", () => {
  const defaults = referenceScenario();
  const result = calculateScenario(defaults);
  expect(result).toMatchObject({
    income: 14822000,
    expenses: 9650000,
    envelope: 10000000,
    surplus: 4822000,
    contribution: 2800000,
    emergencyContribution: 2022000,
    target: 35000000,
    annualReturn: 4137500,
    balanceReturn: 162500,
    totalWeight: 100,
  });
  expect(result.baskets.map((basket) => [basket.name, basket.weight, basket.monthly])).toEqual([
    ["Cash", 20, 560000],
    ["DCA / Crypto", 20, 560000],
    ["Metals ETF", 10, 280000],
    ["US Stocks", 30, 840000],
    ["IDX Dividend", 20, 560000],
  ]);
  const allocations = calculateScenario({
    cashFlow: { ...defaults.cashFlow, requestedContribution: 1 },
    portfolio: { ...defaults.portfolio, capital: 17 },
  });
  expect(allocations.assets.reduce((sum, asset) => sum + asset.monthly, 0)).toBe(1);
  expect(allocations.assets.reduce((sum, asset) => sum + asset.capital, 0)).toBe(17);
  for (const income of [[], [{ id: "one", label: "Income", amount: 10000000 }]]) {
    const empty = calculateScenario({ ...defaults, cashFlow: { ...defaults.cashFlow, income } });
    expect(empty).toMatchObject({ available: 0, contribution: 0, emergencyContribution: 0 });
  }
});

it("connects monthly cash flow to live transactions and updates when TopBar period changes", async () => {
  renderRoute("/");
  const links = within(screen.getByRole("navigation")).getAllByRole("link");
  expect(links[0]).toHaveAccessibleName("Dashboard");
  expect(links[1]).toHaveAccessibleName("Planner");
  expect(links[1]).toHaveAttribute("href", "/planner");
  expect(within(screen.getByRole("navigation")).queryByRole("link", { name: "Payday planner" })).toBeNull();

  fireEvent.click(links[1]);
  const cashSection = await screen.findByRole("region", { name: "Monthly cash flow" });
  expect(links[1]).toHaveClass("active");
  expect(within(cashSection).getByText("21 Nov 2026 – 20 Dec 2026")).toBeVisible();

  const cashChart = within(within(cashSection).getByRole("figure"));
  // Income = 11M + 3M = 14M; Expenses = 2M + 1.5M + 0.5M + 2M = 6M (excludes 1M Internal transfers); Reserve = 0; Surplus = 8M
  expect(cashChart.getByText("Rp14.000.000")).toBeVisible();
  expect(cashChart.getAllByText("Rp6.000.000")).toHaveLength(2);
  expect(cashChart.getAllByText("Rp8.000.000")).toHaveLength(2);
  expect(cashChart.queryByText("Shortfall")).toBeNull();
  const destinationLegend = within(cashChart.getByLabelText("Expenses, surplus & reserve"));
  expect(destinationLegend.getAllByRole("term").map((term) => term.textContent)).toEqual([
    "Expenses",
    "Surplus",
    "Reserve",
  ]);

  // Surplus split: 2.8M portfolio (35%) + 5.2M savings (65%), Savings target = fixed Rp35.000.000
  const split = within(screen.getByRole("region", { name: "Monthly surplus" }));
  expect(split.getByText("Rp5.200.000")).toBeVisible();
  expect(split.getByText("Rp2.800.000")).toBeVisible();
  expect(split.getByText(/of Rp35\.000\.000/)).toBeVisible();
  expect(split.queryByText(/months/)).toBeNull();

  // Illustrative annual return highlights annual amount / year
  const returnsSection = within(screen.getByRole("region", { name: "Illustrative annual return" }));
  const returnHighlight = returnsSection.getByTestId("annual-return-highlight");
  expect(returnHighlight).toHaveTextContent("Rp4.137.500");
  expect(returnHighlight).toHaveTextContent("/ year");
  expect(returnHighlight).toHaveClass("border-slate-indigo-dark/25", "from-slate-indigo-dark", "text-cream");

  // Portfolio allocation stays on untouched Rp15M reference defaults
  const portfolio = within(screen.getByRole("region", { name: "Portfolio allocation" }));
  expect(portfolio.getByText(/Rp15\.000\.000 starting capital/)).toBeVisible();
  expect(portfolio.getByRole("button", { name: /US Stocks/ })).toHaveTextContent(
    "30% · Rp4.500.000",
  );
  expect(portfolio.getByRole("button", { name: /Cash/ })).toHaveTextContent("20% · Rp3.000.000");
  const barSegment = (label: string) =>
    portfolio.getByText(label).closest("div")?.querySelector<HTMLElement>("[data-bar-segment]") ??
    null;
  const barCarried = (label: string) =>
    Array.from(
      portfolio.getByText(label).closest("div")?.querySelectorAll<HTMLElement>("[data-bar-carried]") ??
        [],
    );
  expect(barSegment("Cash · 20%")).toHaveStyle({ left: "0%", width: "20%" });
  expect(barSegment("BTC · 20%")).toHaveStyle({ left: "20%", width: "20%" });
  expect(barSegment("GDX · 10%")).toHaveStyle({ left: "40%", width: "10%" });
  expect(barSegment("ADRO · 10%")).toHaveStyle({ left: "90%", width: "10%" });
  expect(barCarried("Cash · 20%")).toHaveLength(0);
  expect(barCarried("BTC · 20%")).toHaveLength(1);
  expect(barCarried("BTC · 20%")[0]).toHaveStyle({ left: "0%", width: "20%" });
  expect(barCarried("GDX · 10%")).toHaveLength(2);
  expect(barCarried("GDX · 10%")[0]).toHaveStyle({ left: "0%", width: "20%" });
  expect(barCarried("GDX · 10%")[1]).toHaveStyle({ left: "20%", width: "20%" });
  expect(barCarried("ADRO · 10%")).toHaveLength(8);
  const benchmarkTable = within(screen.getByRole("region", { name: "Benchmark table" }));
  expect(benchmarkTable.getAllByText("Highest return")).toHaveLength(10);

  // Switching TopBar period to 1-30 (1 Dec - 31 Dec) recalculates DB income, expenses, shortfall, and contribution
  setState("ui", "datePeriod", "1-30");
  expect(within(cashSection).getByText("1 Dec 2026 – 31 Dec 2026")).toBeVisible();
  // Dec income = 3M (Bonus); Dec expenses = 2M (Food) + 1.5M (Debt) + 2M (Kos) + 0.15M (HALO) = 5.65M; Shortfall = 2.65M
  expect(cashChart.getAllByText("Rp3.000.000")).toHaveLength(3);
  expect(cashChart.getByText("Rp5.650.000")).toBeVisible();
  expect(cashChart.getByText("Shortfall")).toBeVisible();
  expect(cashChart.getAllByText("Rp2.650.000")).toHaveLength(2);
  expect(split.getAllByText("Rp0").length).toBeGreaterThan(0);
  expect(split.getByText(/of Rp35\.000\.000/)).toBeVisible();

  // Switching to an empty month renders Rp0 with empty-period notice and no crash
  setState("ui", "currentMonth", new Date(2025, 0, 1).toISOString());
  expect(within(cashSection).getByText("No transactions recorded for this period.")).toBeVisible();
  expect(cashChart.getByText("Add income, expenses, or a reserve to see the cash flow.")).toBeVisible();
  expect(split.getByText(/of Rp35\.000\.000/)).toBeVisible();

  // Deep links back to Dashboard and Portfolio
  const transactionsLink = within(cashSection).getByRole("link", { name: "See Transactions" });
  expect(transactionsLink).toHaveAttribute("href", "/#recent-transactions");
  fireEvent.click(transactionsLink);
  expect(await screen.findByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  fireEvent.click(links[1]);
  const portfolioAfter = await screen.findByRole("region", { name: "Portfolio allocation" });
  const portfolioLink = within(portfolioAfter).getByRole("link", { name: "See Portfolio" });
  expect(portfolioLink).toHaveAttribute("href", "/portfolio#portfolio-list");
  fireEvent.click(portfolioLink);
  expect(await screen.findByRole("heading", { name: "Portfolio" })).toBeVisible();
}, 30000);

it("shows read-only transaction breakdown in cash flow modal, edits Reserve only, and ignores stale income/expense edits", async () => {
  localStorage.setItem(
    "finly:planner:v1:test-user",
    JSON.stringify({
      version: 1,
      edits: {
        cashFlow: {
          income: [{ id: "stale", label: "Stale salary", amount: 99000000 }],
          expenses: [{ id: "stale-exp", label: "Stale expense", amount: 88000000 }],
          bills: [{ id: "stale-bill", label: "Stale bill", amount: 500000, note: "", cardEligible: true, checked: true }],
          reserve: 450000,
        },
      },
    }),
  );

  renderRoute();
  const split = within(await screen.findByRole("region", { name: "Monthly surplus" }));
  // Live DB income (14M) - expenses (6M) - saved reserve (450k) = 7.55M available -> 4.75M savings + 2.8M portfolio
  expect(split.getByText("Rp7.550.000")).toBeVisible();
  expect(split.getByText("Rp4.750.000")).toBeVisible();

  // Reset scenario button remains absent
  expect(screen.queryByRole("button", { name: "Reset scenario" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reset to defaults" })).toBeNull();

  // Legacy key migration still happens when legacy key exists
  const legacyKey = "finly:end-to-end-portfolio:v1:test-user";
  cleanup();
  localStorage.clear();
  localStorage.setItem(legacyKey, JSON.stringify({ version: 1, edits: { cashFlow: { reserve: 450000 } } }));
  renderRoute();
  await screen.findByRole("region", { name: "Monthly cash flow" });
  expect(localStorage.getItem("finly:planner:v1:test-user")).not.toBeNull();
  expect(localStorage.getItem(legacyKey)).toBeNull();

  const cashEditor = openEditor("Edit cash flow");
  expect(cashEditor.getByRole("button", { name: "Close editor" })).toHaveFocus();
  expect(cashEditor.queryByRole("button", { name: "Add income" })).toBeNull();
  expect(cashEditor.queryByRole("button", { name: "Add expense" })).toBeNull();
  expect(cashEditor.getByText("Salary")).toBeVisible();
  expect(cashEditor.getByText("Rp11.000.000")).toBeVisible();
  expect(cashEditor.getByText("Food")).toBeVisible();

  const reserve = cashEditor.getByLabelText("Reserve (Rp)");
  expect(reserve).toHaveValue("450.000");
  fireEvent.input(reserve, { target: { value: "500000" } });
  expect(reserve).toHaveValue("500.000");
  saveEditor();

  const updatedSplit = within(screen.getByRole("region", { name: "Monthly surplus" }));
  expect(updatedSplit.getByText("Rp7.500.000")).toBeVisible();
  const saved = JSON.parse(localStorage.getItem("finly:planner:v1:test-user")!);
  expect(saved.edits.cashFlow.reserve).toBe(500000);
  expect(saved.edits.cashFlow.income).toBeUndefined();
  expect(saved.edits.cashFlow.expenses).toBeUndefined();
}, 30000);

it("syncs recurring bills from DB transactions, saves local bill meta, and supports manual custom bills", async () => {
  renderRoute();
  const billsSection = within(await screen.findByRole("region", { name: "Recurring bills" }));
  const summary = billsSection.getByText("Bill checklist").closest("summary")!;
  fireEvent.click(summary);

  const table = within(billsSection.getByRole("table"));
  // Synced bills exclude Internal transfers ("Transfer to Jago") and show no Synced badge
  expect(table.queryByText("Transfer to Jago")).toBeNull();
  expect(table.queryByText("Synced")).toBeNull();

  // In 21-20 period: Kos KS 830 & Token PLN are Paid; ChatGPT & Tagihan HALO are Unpaid
  const plnRow = within(table.getByRole("rowheader", { name: "Token PLN" }).closest("tr")!);
  expect(plnRow.getByText("Paid")).toBeVisible();
  expect(plnRow.getByText("29 Nov 2026")).toBeVisible();
  expect(plnRow.queryByRole("checkbox")).toBeNull();

  const gptName = table.getByRole("rowheader", { name: "AI Subs (ChatGPT)" });
  expect(gptName).toHaveClass("whitespace-nowrap", "sm:sticky");
  expect(gptName).not.toHaveClass("sticky");
  expect(billsSection.getByRole("region", { name: "Bill checklist table" })).toHaveClass("overflow-x-auto");
  const gptRow = within(gptName.closest("tr")!);
  expect(gptRow.getByText("Unpaid")).toBeVisible();
  expect(gptRow.getByText("5 Nov 2026")).toBeVisible();

  const haloRow = within(table.getByRole("rowheader", { name: "Tagihan HALO" }).closest("tr")!);
  expect(haloRow.getByText("Unpaid")).toBeVisible();
  expect(haloRow.getByText("Not scheduled")).toBeVisible();

  // Recurring bills edits inline in the checklist table (no modal pencil button)
  expect(billsSection.queryByRole("button", { name: "Edit recurring bills" })).toBeNull();

  // Edit metadata (cardEligible + day-only nextPayment) inline on synced bill Token PLN
  fireEvent.click(plnRow.getByRole("button", { name: "Edit Token PLN" }));
  expect(table.queryByLabelText("Bill name")).toBeNull();
  expect(table.queryByRole("button", { name: "Remove" })).toBeNull();
  expect(table.queryByText("Synced from recurring transactions")).toBeNull();
  expect(table.queryByLabelText("Note (optional)")).toBeNull();

  const nextInput = table.getByLabelText("Next payment");
  fireEvent.input(nextInput, { target: { value: "32" } });
  expect(table.getByText("Enter a day from 1 to 31.")).toBeVisible();
  fireEvent.click(table.getByRole("button", { name: "Save" }));
  expect(table.getByLabelText("Next payment")).toBeVisible();

  fireEvent.input(nextInput, { target: { value: "0" } });
  expect(table.getByText("Enter a day from 1 to 31.")).toBeVisible();
  fireEvent.input(nextInput, { target: { value: "29" } });
  fireEvent.click(table.getByLabelText("Can pay by card"));
  fireEvent.click(table.getByRole("button", { name: "Save" }));

  // Add a custom manual bill inline via Add bill (no note input)
  fireEvent.click(billsSection.getByRole("button", { name: "Add bill" }));
  const manualOption = billsSection.queryByRole("button", { name: "Manual bill" });
  if (manualOption) fireEvent.click(manualOption);
  expect(table.queryByLabelText("Note (optional)")).toBeNull();
  fireEvent.input(table.getByLabelText("Bill name"), { target: { value: "Parking Pass" } });
  const amountInput = table.getByLabelText("Amount (Rp)");
  fireEvent.input(amountInput, { target: { value: "100000" } });
  expect(amountInput).toHaveValue("100.000");
  expect(billsSection.getByRole("button", { name: "Add bill" })).toBeDisabled();
  fireEvent.click(table.getByLabelText("Paid this period"));
  setState("ui", "datePeriod", "1-30");
  fireEvent.click(table.getByRole("button", { name: "Amount" }));
  expect(table.getByLabelText("Bill name")).toHaveValue("Parking Pass");
  fireEvent.click(table.getByRole("button", { name: "Save" }));

  expect(within(table.getByRole("rowheader", { name: "Token PLN" }).closest("tr")!).getByText("29 Dec 2026")).toBeVisible();
  // Card eligible total = Token PLN (500k); custom bill checkbox is interactive
  expect(within(billsSection.getByText("Card eligible").closest("div")!).getByText("Rp500.000")).toBeVisible();
  const customCheckbox = billsSection.getByRole("checkbox", { name: "Paid this period: Parking Pass" });
  expect(customCheckbox).not.toBeChecked();
  setState("ui", "datePeriod", "21-20");
  expect(customCheckbox).toBeChecked();
  expect(within(table.getByRole("rowheader", { name: "Token PLN" }).closest("tr")!).getByText("29 Dec 2026")).toBeVisible();

  // Switch period to 1-30: Token PLN turns Unpaid (lastPaid 29 Nov), Tagihan HALO turns Paid (22 Dec)
  setState("ui", "datePeriod", "1-30");
  expect(within(table.getByRole("rowheader", { name: "Token PLN" }).closest("tr")!).getByText("Unpaid")).toBeVisible();
  expect(within(table.getByRole("rowheader", { name: "Tagihan HALO" }).closest("tr")!).getByText("Paid")).toBeVisible();
  expect(customCheckbox).not.toBeChecked();

  const saved = JSON.parse(localStorage.getItem("finly:planner:v1:test-user")!);
  expect(saved.edits.cashFlow.ledgerBillMeta["ledger-bill:token pln"]).toEqual({
    cardEligible: true,
    nextPayment: "29",
  });
  expect(saved.edits.cashFlow.customBills).toHaveLength(1);
  expect(saved.edits.cashFlow.customBills[0]).toMatchObject({
    label: "Parking Pass",
    amount: 100000,
    source: "custom",
  });
  fireEvent.click(table.getByRole("button", { name: "Edit Parking Pass" }));
  const storage = vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Storage is full", "QuotaExceededError");
  });
  try {
    fireEvent.input(table.getByLabelText("Next payment"), { target: { value: "15" } });
    fireEvent.click(table.getByRole("button", { name: "Save" }));
    expect(billsSection.getByRole("alert")).toHaveTextContent("Try saving again.");
    expect(table.getByLabelText("Next payment")).toHaveValue("15");
    fireEvent.click(table.getByRole("button", { name: "Save" }));
  } finally {
    storage.mockRestore();
  }
  expect(within(table.getByRole("rowheader", { name: "Parking Pass" }).closest("tr")!).getByText("15 Dec 2026")).toBeVisible();
  fireEvent.click(table.getByRole("button", { name: "Edit Parking Pass" }));
  expect(table.getByLabelText("Next payment")).toHaveValue("15");
  fireEvent.click(table.getByRole("button", { name: "Remove" }));
  expect(table.queryByRole("rowheader", { name: "Parking Pass" })).toBeNull();

  // Legacy ISO YYYY-MM-DD nextPayment in localStorage renders as day number only and pre-fills day on edit
  cleanup();
  localStorage.clear();
  localStorage.setItem(
    "finly:planner:v1:test-user",
    JSON.stringify({
      version: 1,
      edits: {
        cashFlow: {
          ledgerBillMeta: {
            "ledger-bill:token pln": { cardEligible: false, nextPayment: "2026-12-29" },
          },
        },
      },
    }),
  );
  renderRoute();
  const legacyBillsSection = within(await screen.findByRole("region", { name: "Recurring bills" }));
  fireEvent.click(legacyBillsSection.getByText("Bill checklist").closest("summary")!);
  const legacyTable = within(legacyBillsSection.getByRole("table"));
  const legacyPlnRow = within(legacyTable.getByRole("rowheader", { name: "Token PLN" }).closest("tr")!);
  expect(legacyPlnRow.getByText("29 Dec 2026")).toBeVisible();
  fireEvent.click(legacyPlnRow.getByRole("button", { name: "Edit Token PLN" }));
  expect(legacyTable.getByLabelText("Next payment")).toHaveValue("29");
}, 30000);

it("requires authentication on a direct link", async () => {
  const [loading, setLoading] = createSignal(true);
  auth.loading = loading;
  auth.user = () => undefined;
  renderRoute();
  expect(screen.getByText("Verifying session...")).toBeVisible();
  setLoading(false);
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Planner" })).toBeNull();
}, 30000);

it("shows loading state, surfaces initial error with working retry, and isolates per-user edits", async () => {
  vi.restoreAllMocks();
  const getTxSpy = vi
    .spyOn(expenseData, "getTransactions")
    .mockRejectedValueOnce(new Error("Network offline"))
    .mockResolvedValueOnce(sampleLedgerTransactions);

  const [user, setUser] = createSignal({ id: "test-user" });
  auth.user = user;
  renderRoute();

  // Shows error alert with Retry after initial failure
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Network offline");
  fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));

  // Recovers once retry succeeds
  const cashSection = await screen.findByRole("region", { name: "Monthly cash flow" });
  expect(getTxSpy).toHaveBeenCalledTimes(2);
  expect(within(cashSection).getByText("Rp14.000.000")).toBeVisible();

  // Edit Reserve for test-user and verify portfolio edit & per-user isolation remain intact
  const cashEditor = openEditor("Edit cash flow");
  fireEvent.input(cashEditor.getByLabelText("Reserve (Rp)"), { target: { value: "500000" } });
  saveEditor();

  const split = () => within(screen.getByRole("region", { name: "Monthly surplus" }));
  expect(split().getByText("Rp7.500.000")).toBeVisible();

  setUser({ id: "second-user" });
  expect(split().getByText("Rp8.000.000")).toBeVisible();
  setUser({ id: "test-user" });
  expect(split().getByText("Rp7.500.000")).toBeVisible();
}, 30000);

it("validates numeric bounds, custom bill fields, and preserves drafts on storage errors", async () => {
  renderRoute();
  await screen.findByRole("region", { name: "Monthly cash flow" });

  const surplus = openEditor("Edit monthly surplus");
  const contribution = surplus.getByLabelText("Portfolio contribution (Rp)");
  const savings = surplus.getByLabelText("Savings balance (Rp)");
  expect(surplus.queryByLabelText("Savings target")).toBeNull();
  expect(surplus.getByText("Saved for 21 Nov 2026 – 20 Dec 2026.")).toBeVisible();

  fireEvent.input(contribution, { target: { value: "Rp 1.500.000" } });
  expect(contribution).toHaveAttribute("aria-invalid", "false");
  fireEvent.input(contribution, { target: { value: "1,500" } });
  expect(contribution).toHaveAttribute("aria-invalid", "true");
  fireEvent.input(contribution, { target: { value: "0" } });
  expect(contribution).toHaveAttribute("aria-invalid", "false");

  fireEvent.input(savings, { target: { value: "12000000" } });
  expect(savings).toHaveValue("12.000.000");
  saveEditor();
  expect(screen.queryByRole("dialog")).toBeNull();

  const splitRegion = () => within(screen.getByRole("region", { name: "Monthly surplus" }));
  expect(splitRegion().getByText("Rp12.000.000")).toBeVisible();
  expect(splitRegion().getByText(/of Rp35\.000\.000/)).toBeVisible();
  expect(splitRegion().getByText("34,3%")).toBeVisible();
  expect(
    within(screen.getByRole("region", { name: "Illustrative annual return" })).getByText(
      /At current savings balance · Rp390\.000\/year/,
    ),
  ).toBeVisible();

  setState("ui", "datePeriod", "1-30");
  expect(splitRegion().getByText(/of Rp35\.000\.000/)).toBeVisible();
  expect(splitRegion().getByText("0%")).toBeVisible();

  const decSurplus = openEditor("Edit monthly surplus");
  expect(decSurplus.getByText("Saved for 1 Dec 2026 – 31 Dec 2026.")).toBeVisible();
  fireEvent.input(decSurplus.getByLabelText("Savings balance (Rp)"), {
    target: { value: "7000000" },
  });
  saveEditor();
  expect(splitRegion().getByText("Rp7.000.000")).toBeVisible();
  expect(splitRegion().getByText("20%")).toBeVisible();

  setState("ui", "datePeriod", "21-20");
  expect(splitRegion().getByText("Rp12.000.000")).toBeVisible();
  expect(splitRegion().getByText(/of Rp35\.000\.000/)).toBeVisible();

  const savedSurplus = JSON.parse(localStorage.getItem("finly:planner:v1:test-user")!);
  expect(savedSurplus.edits.cashFlow.savingsBalance).toBeUndefined();
  expect(savedSurplus.edits.cashFlow.savingsBalanceByPeriod).toEqual({
    "2026-11-21/2026-12-20": 12000000,
    "2026-12-01/2026-12-31": 7000000,
  });

  // Add a custom bill inline in the checklist table then test validation & Cancel
  const billsSection = within(screen.getByRole("region", { name: "Recurring bills" }));
  fireEvent.click(billsSection.getByRole("button", { name: "Add bill" }));
  const manualOption = billsSection.queryByRole("button", { name: "Manual bill" });
  if (manualOption) fireEvent.click(manualOption);
  const table = within(billsSection.getByRole("table"));
  const name = table.getByLabelText("Bill name");
  fireEvent.input(name, { target: { value: "   " } });
  fireEvent.click(table.getByRole("button", { name: "Save" }));
  expect(table.getByText("Enter a name.")).toBeVisible();
  await waitFor(() => expect(name).toHaveFocus());
  fireEvent.click(table.getByRole("button", { name: "Cancel" }));
  expect(table.queryByLabelText("Bill name")).toBeNull();

  const returnsEditor = openEditor("Edit return assumptions");
  const rate = returnsEditor.getByLabelText("Savings annual rate (%)");
  fireEvent.input(rate, { target: { value: "-2,25" } });
  const storage = vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Storage is full", "QuotaExceededError");
  });
  try {
    saveEditor();
    expect(returnsEditor.getByRole("alert")).toHaveTextContent("Try saving again.");
    expect(rate).toHaveValue("-2,25");
    saveEditor();
  } finally {
    storage.mockRestore();
  }
  expect(screen.queryByRole("dialog")).toBeNull();
}, 30000);

it("updates portfolio basket allocations without touching live transactions", async () => {
  renderRoute();
  await screen.findByRole("region", { name: "Monthly cash flow" });

  const portfolioEditor = openEditor("Edit baskets & assets");
  const click = (name: string) =>
    fireEvent.click(portfolioEditor.getByRole("button", { name: new RegExp(`^${name}$`) }));
  click("Edit Metals ETF");
  click("Edit GDX");
  fireEvent.input(portfolioEditor.getByLabelText("Target weight (%)"), { target: { value: "12" } });
  expect(portfolioEditor.getByRole("status")).toHaveTextContent("102%");
  click("Back");
  click("Back");
  click("Edit Cash");
  click("Edit Cash");
  fireEvent.input(portfolioEditor.getByLabelText("Target weight (%)"), { target: { value: "18" } });
  saveEditor();

  const allocation = within(screen.getByRole("region", { name: "Portfolio allocation" }));
  expect(allocation.getByRole("button", { name: /Metals ETF/ })).toHaveTextContent(
    "12% · Rp1.800.000",
  );
  expect(allocation.getByRole("button", { name: /Cash/ })).toHaveTextContent("18% · Rp2.700.000");
  expect(allocation.getAllByText("Rp336.000").length).toBeGreaterThan(0);
  expect(allocation.getAllByText("Rp504.000").length).toBeGreaterThan(0);
}, 30000);

it("accepts alternate source values and handles loading, error, and missing data", () => {
  const [status, setStatus] = createSignal<"ready" | "loading" | "error" | "missing">("ready");
  const retry = vi.fn();
  const alternate: ScenarioReaders = {
    ...referenceReaders,
    cashFlow: (id, period) => {
      const state = status();
      if (state === "error") return { status: "error", message: "Reader failure", retry };
      if (state !== "ready") return { status: state };
      const source = referenceReaders.cashFlow(id, period);
      if (source.status !== "ready") return source;
      return {
        ...source,
        data: {
          inputs: {
            ...source.data.inputs,
            income: [{ id: "salary", label: "Salary", amount: 12000000 }],
          },
        },
      };
    },
  };
  render(() => (
    <MemoryRouter>
      <Route path="/" component={() => <PlannerView userId="alternate" readers={alternate} />} />
    </MemoryRouter>
  ));
  expect(screen.getAllByText("Rp2.000.000").length).toBeGreaterThan(0);
  setStatus("loading");
  expect(screen.getByRole("status")).toHaveTextContent("Loading scenario");
  setStatus("error");
  expect(screen.getByRole("alert")).toHaveTextContent("Reader failure");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledTimes(1);
  setStatus("missing");
  expect(screen.getByRole("status")).toHaveTextContent("Scenario data is unavailable");
});

it("shows the three income sources in the monthly cash flow legend", async () => {
  vi.mocked(expenseData.getTransactions).mockResolvedValue([
    ...sampleLedgerTransactions.map((tx) =>
      tx.id === "tx-bonus" ? { ...tx, category: "Income", name: "Bulanan Om Rudi" } : tx,
    ),
    {
      id: "tx-refund",
      type: "income",
      category: "Transfer",
      name: "Reimbursement",
      amount: 250000,
      date: "2026-12-03T10:00:00",
      note: "",
    },
  ]);

  renderRoute();
  const cashSection = await screen.findByRole("region", { name: "Monthly cash flow" });
  const chart = within(cashSection);
  const rows = () => within(chart.getByLabelText("Income & shortfall"));
  const terms = rows().getAllByRole("term");
  expect(terms.map((term) => term.textContent)).toEqual([
    "Gaji",
    "Bulanan Om Rudi",
    "Transfer Refunds",
  ]);
  for (const term of terms) {
    expect(term.firstElementChild).toHaveClass("rounded-full");
  }
  expect(chart.getByText("Total income").nextElementSibling).toHaveTextContent("Rp14.250.000");
  expect(chart.getByText("Rp14.250.000")).toBeVisible();
  expect(rows().getByText("Gaji").nextElementSibling).toHaveTextContent("Rp11.000.000");
  expect(rows().getByText("Bulanan Om Rudi").nextElementSibling).toHaveTextContent("Rp3.000.000");
  expect(rows().getByText("Transfer Refunds").nextElementSibling).toHaveTextContent("Rp250.000");

  setState("ui", "datePeriod", "1-30");
  expect(rows().getByText("Gaji").nextElementSibling).toHaveTextContent("Rp0");
  expect(chart.getByText("Total income").nextElementSibling).toHaveTextContent("Rp3.250.000");
});

it("keeps the Bill checklist open state across route navigation", async () => {
  renderRoute("/planner");
  const getChecklistDetails = async () => {
    const billsSection = within(await screen.findByRole("region", { name: "Recurring bills" }));
    return billsSection.getByText("Bill checklist").closest("details")!;
  };

  const initialDetails = await getChecklistDetails();
  expect(initialDetails).not.toHaveAttribute("open");

  fireEvent.click(initialDetails.querySelector("summary")!);
  await waitFor(() => expect(initialDetails).toHaveAttribute("open"));

  // Navigate away to Dashboard and back to Planner
  const nav = within(screen.getByRole("navigation"));
  fireEvent.click(nav.getByRole("link", { name: "Dashboard" }));
  expect(await screen.findByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  fireEvent.click(nav.getByRole("link", { name: "Planner" }));
  const returnedDetails = await getChecklistDetails();
  expect(returnedDetails).toHaveAttribute("open");

  // Collapsing it and navigating away preserves the collapsed state
  fireEvent.click(returnedDetails.querySelector("summary")!);
  await waitFor(() => expect(returnedDetails).not.toHaveAttribute("open"));

  fireEvent.click(nav.getByRole("link", { name: "Dashboard" }));
  expect(await screen.findByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  fireEvent.click(nav.getByRole("link", { name: "Planner" }));
  expect(await getChecklistDetails()).not.toHaveAttribute("open");
}, 30000);

it("hydrates remote scenario over stale local cache and retries failed remote saves", async () => {
  localStorage.setItem(
    "finly:planner:v1:test-user",
    JSON.stringify({
      version: 1,
      edits: {
        cashFlow: {
          reserve: 100000,
          savingsBalanceByPeriod: { "2026-11-21/2026-12-20": 2000000 },
        },
      },
    }),
  );
  plannerDb.scenarios.set("test-user", {
    cashFlow: {
      reserve: 500000,
      savingsBalanceByPeriod: { "2026-11-21/2026-12-20": 15000000 },
    },
  });

  renderRoute();
  const splitRegion = () => within(awaitOrGet("Monthly surplus"));
  function awaitOrGet(name: string) {
    return screen.getByRole("region", { name });
  }
  await screen.findByRole("region", { name: "Monthly cash flow" });

  // Remote scenario overrides stale local reserve and period savings balance
  await waitFor(() => {
    expect(splitRegion().getByText("Rp7.500.000")).toBeVisible();
    expect(splitRegion().getByText("Rp15.000.000")).toBeVisible();
  });
  const cached = JSON.parse(localStorage.getItem("finly:planner:v1:test-user")!);
  expect(cached.edits.cashFlow.reserve).toBe(500000);
  expect(cached.edits.cashFlow.savingsBalanceByPeriod["2026-11-21/2026-12-20"]).toBe(15000000);

  // Remote save failure shows a non-blocking alert with Retry and recovers when retried
  plannerDb.failSave = true;
  const cashEditor = openEditor("Edit cash flow");
  fireEvent.input(cashEditor.getByLabelText("Reserve (Rp)"), { target: { value: "750000" } });
  saveEditor();

  const syncAlert = await screen.findByRole("alert");
  expect(syncAlert).toHaveTextContent("Couldn’t sync your scenario to your account.");

  plannerDb.failSave = false;
  fireEvent.click(within(syncAlert).getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect((plannerDb.scenarios.get("test-user") as { cashFlow?: { reserve?: number } }).cashFlow?.reserve).toBe(
    750000,
  );
});

it("displays the updated historical benchmark periods, defaults to CAGR up to 2026 YTD, and renders N/A placeholders", async () => {
  const expectedPeriods = [
    "2021",
    "2022",
    "2023",
    "2024",
    "2025",
    "2026 YTD",
    "CAGR up to 2025",
    "CAGR up to 2026 YTD",
    "Total up to 2025",
    "Total up to 2026 YTD",
    "Last 6 months",
    "Last 3 months",
    "Last month",
  ];

  renderRoute("/planner");
  const benchmarkSection = await screen.findByRole("region", { name: "Historical benchmark" });
  const periodGroup = within(within(benchmarkSection).getByRole("group", { name: "Benchmark period" }));
  const periodButtons = periodGroup.getAllByRole("button");

  expect(periodButtons.map((button) => button.textContent?.trim())).toEqual(expectedPeriods);
  expect(periodGroup.queryByRole("button", { name: "Start 2021–end 2022" })).toBeNull();
  expect(periodGroup.queryByRole("button", { name: "Year to date" })).toBeNull();
  expect(periodGroup.getByRole("button", { name: "CAGR up to 2026 YTD" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const chart = within(within(benchmarkSection).getByRole("figure"));
  expect(chart.getByText("CAGR up to 2026 YTD")).toBeVisible();
  expect(chart.getByText("+26,6%")).toBeVisible();
  expect(chart.getByText("Highest return")).toBeVisible();

  fireEvent.click(periodGroup.getByRole("button", { name: "Last 6 months" }));
  expect(periodGroup.getByRole("button", { name: "Last 6 months" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(chart.getByText("Return data for Last 6 months is not available yet.")).toBeVisible();
  expect(chart.getAllByText("N/A")).toHaveLength(5);
  expect(chart.queryByText("Highest return")).toBeNull();

  fireEvent.click(periodGroup.getByRole("button", { name: "2026 YTD" }));
  expect(chart.getByText("+17,9%")).toBeVisible();
  expect(chart.getByText("+19,4%")).toBeVisible();
  expect(chart.getByText("Highest return")).toBeVisible();

  const benchmarkTable = within(screen.getByRole("region", { name: "Benchmark table" }));
  const rowHeaders = benchmarkTable.getAllByRole("rowheader");
  expect(rowHeaders.map((header) => header.textContent?.trim())).toEqual(expectedPeriods);
  expect(benchmarkTable.getAllByText("Highest return")).toHaveLength(10);

  for (const period of ["Last 6 months", "Last 3 months", "Last month"]) {
    const row = benchmarkTable.getByRole("rowheader", { name: period }).closest("tr");
    if (!row) throw new Error(`Missing benchmark row for ${period}`);
    expect(within(row).getAllByText("N/A")).toHaveLength(5);
  }
});

it("pauses ledger and manual bills for exact dates, survives a failed sync and reload, and resumes", async () => {
  const previous: Transaction = {
    id: "previous-bill", name: "Phone Plan", amount: 500_000, category: "Bills",
    date: "2026-11-10T12:00:00", type: "expense", note: "", isRecurring: true,
  };
  vi.mocked(expenseData.getTransactions).mockResolvedValue([previous]);
  const manual = { id: "manual", label: "Parking", amount: 500_000, note: "", checked: false, cardEligible: true };
  plannerDb.scenarios.set("test-user", { cashFlow: { customBills: [manual] } });
  renderRoute();
  await screen.findByRole("region", { name: "Recurring bills" });
  const bills = () => within(screen.getByRole("region", { name: "Recurring bills" }));
  const row = (name: string) => within(bills().getByRole("row", { name: new RegExp(name) }));
  const leftToPay = () => bills().getByText("Left to pay").nextElementSibling;
  const checklist = bills().getByText("Bill checklist").closest("details");
  expect(checklist).not.toHaveAttribute("open");
  expect(bills().getAllByRole("term").map((term) => term.textContent)).toEqual([
    "Card eligible", "Card ineligible", "Total bills", "Left to pay",
  ]);
  expect(leftToPay()).toBeVisible();
  await waitFor(() => expect(leftToPay()).toHaveTextContent(/^Rp1\.000\.000$/));
  fireEvent.click(bills().getByText("Bill checklist"));
  await waitFor(() => expect(row("Parking").getByText("Unpaid")).toBeVisible());
  expect(bills().getByText("0 of 2 paid")).toBeVisible();
  plannerDb.failSave = true;
  fireEvent.click(row("Phone Plan").getByRole("button", { name: "Pause this period" }));
  expect(row("Phone Plan").getByText("Paid · Paused")).toBeVisible();
  expect(row("Phone Plan").getByText("Rp0")).toBeVisible();
  expect(row("Phone Plan").getByText("10 Nov 2026")).toBeVisible();
  expect(bills().getByText("1 of 2 paid")).toBeVisible();
  expect(leftToPay()).toHaveTextContent(/^Rp500\.000$/);
  expect(bills().getByText("Total bills").nextElementSibling).toHaveTextContent(/^Rp500\.000$/);
  fireEvent.click(row("Parking").getByRole("button", { name: "Pause this period" }));
  expect(bills().getByText("2 of 2 paid")).toBeVisible();
  expect(leftToPay()).toHaveTextContent(/^Rp0$/);
  await screen.findByText(/Changes are saved on this device/);
  cleanup();
  plannerDb.failSave = false;
  renderRoute();
  await waitFor(() => expect(row("Parking").getByText("Paid · Paused")).toBeVisible());
  await waitFor(() => expect(bills().getByText("2 of 2 paid")).toBeVisible());
  setState("ui", "datePeriod", "1-30");
  expect(bills().getByText("0 of 2 paid")).toBeVisible();
  expect(leftToPay()).toHaveTextContent(/^Rp1\.000\.000$/);
  setState("ui", "datePeriod", "21-20");
  const resume = row("Parking").getByRole("button", { name: "Resume" });
  expect(resume).toHaveAttribute("title", "Resume");
  expect(resume).toHaveClass("bg-forest", "size-11");
  expect(within(resume).getByText("play_arrow")).toHaveAttribute("aria-hidden", "true");
  resume.focus();
  fireEvent.click(resume);
  const pause = row("Parking").getByRole("button", { name: "Pause this period" });
  expect(pause).toHaveFocus();
  expect(pause).toHaveClass("bg-sand");
  expect(row("Parking").getByText("Rp500.000")).toBeVisible();
  expect(bills().getByText("1 of 2 paid")).toBeVisible();
  expect(leftToPay()).toHaveTextContent(/^Rp500\.000$/);

  const paid = row("Parking").getByRole("checkbox", { name: "Paid this period: Parking" });
  fireEvent.click(paid);
  expect(leftToPay()).toHaveTextContent(/^Rp0$/);
  fireEvent.click(paid);
  expect(leftToPay()).toHaveTextContent(/^Rp500\.000$/);

  fireEvent.click(row("Parking").getByRole("button", { name: "Edit Parking" }));
  fireEvent.input(bills().getByLabelText("Amount (Rp)"), { target: { value: "600000" } });
  fireEvent.click(bills().getByRole("button", { name: "Save" }));
  expect(leftToPay()).toHaveTextContent(/^Rp600\.000$/);
  fireEvent.click(row("Parking").getByRole("button", { name: "Edit Parking" }));
  fireEvent.click(bills().getByRole("button", { name: "Remove" }));
  expect(leftToPay()).toHaveTextContent(/^Rp0$/);
  expect(vi.mocked(expenseData.getTransactions)).toHaveBeenCalledTimes(1);
});

it("reconciles yearly actuals with the table and keeps the monthly checklist on tab switches", async () => {
  const viewport = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => viewport);
  renderRoute("/planner", true);
  const monthly = within(await screen.findByRole("region", { name: "Recurring bills" }));
  const tabs = screen.getByRole("tablist", { name: "Planner view" });
  expect(tabs.closest("header")).toBeInTheDocument();
  const periodTrigger = (tabList: HTMLElement) =>
    within(tabList.parentElement!.parentElement!.parentElement!).getByRole("button", { name: /Select date period/i });
  expect(periodTrigger(tabs)).toHaveClass("h-7");
  expect(periodTrigger(tabs).compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(screen.getByRole("main")).queryByRole("heading", { name: "Planner" })).toBeNull();
  expect(screen.queryByText(/Plan how to split your monthly cash/)).toBeNull();
  expect(screen.getByRole("region", { name: "Monthly cash flow" })).not.toHaveClass("border-t");
  fireEvent.click(monthly.getByText("Bill checklist"));
  const monthlyTab = within(tabs).getByRole("tab", { name: "Monthly" });
  monthlyTab.focus();
  fireEvent.keyDown(monthlyTab, { key: "ArrowRight" });
  const yearly = within(await screen.findByRole("tabpanel", { name: "Yearly" }));
  fireEvent.change(yearly.getByRole("combobox", { name: "Breakdown" }), { target: { value: "25-25" } });
  expect(yearly.getByText("26 Dec 2025 – 25 Dec 2026")).toBeVisible();
  const table = within(yearly.getByRole("table"));
  expect(table.getAllByRole("row")).toHaveLength(14);
  const total = within(table.getByRole("row", { name: /Annual total/ }));
  expect(total.getByText("Rp14.000.000")).toBeVisible();
  const allExpenses = sampleLedgerTransactions
    .filter(tx => tx.type === "expense" && tx.category !== "Internal")
    .reduce((sum, tx) => sum + tx.amount, 0);
  expect(total.getByText(`Rp${allExpenses.toLocaleString("id-ID")}`)).toBeVisible();
  expect(yearly.getByText("Income versus expenses")).toBeVisible();
  expect(yearly.getByText("Net savings trend")).toBeVisible();

  viewport.matches = true;
  viewport.dispatchEvent(new Event("change"));
  await waitFor(() => {
    expect(periodTrigger(screen.getByRole("tablist", { name: "Planner view" }))).toHaveClass("h-9");
  });
  expect(screen.getByRole("tab", { name: "Yearly" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("tab", { name: "Monthly" }));
  expect(monthly.getByText("21 Nov 2026 – 20 Dec 2026")).toBeVisible();
  expect(monthly.getByRole("table")).toBeVisible();
  expect(state.ui.datePeriod).toBe("21-20");
});

it("reviews exact and similar expenses, cancels, then retries and removes the recurring bill", async () => {
  const makeRow = (index: number, name: string): Transaction => ({
    id: `10000000-0000-4000-8000-00000000000${index}`, name,
    amount: 50_000 * index, type: "expense", date: "2026-12-01T08:00:00Z",
    category: "Subscriptions", note: "Keep note", accountName: index === 2 ? "Cash" : "Bank",
    accountId: "10000000-0000-4000-8000-000000000010", categoryId: "10000000-0000-4000-8000-000000000011", isRecurring: false,
  });
  const original = [makeRow(1, "NETFLIX"), makeRow(2, " netflix "), makeRow(3, "Netflix Premium"), makeRow(4, "Netflix Subscription")];
  let ledger = original;
  let fail = true;
  vi.mocked(expenseData.getTransactions).mockImplementation(async () => ledger);
  const edit = vi.fn((args: RecurringRpcArgs) => {
    if (fail) return { data: null, error: { message: "Couldn’t save this selection" } };
    const ids = new Set(args.p_rows.map(row => row.id));
    ledger = ledger.map(row => ids.has(row.id)
      ? { ...row, name: args.p_name ?? row.name, isRecurring: args.p_name !== null }
      : row);
    return { data: ids.size, error: null };
  });
  plannerDb.recurringEdit = edit;
  renderRoute();
  const bills = within(await screen.findByRole("region", { name: "Recurring bills" }));
  const open = () => {
    fireEvent.click(bills.getByRole("button", { name: "Add bill" }));
    fireEvent.click(bills.getByRole("button", { name: "From transactions" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add bill from transactions" }));
    fireEvent.input(dialog.getByLabelText("Bill name"), { target: { value: "Netflix" } });
    return dialog;
  };
  const first = open();
  expect(first.getByRole("checkbox", { name: /NETFLIX.*Bank/ })).toBeChecked();
  expect(first.getByRole("checkbox", { name: /netflix.*Cash/ })).toBeChecked();
  expect(first.getByRole("checkbox", { name: /Netflix Premium/ })).not.toBeChecked();
  expect(first.getByRole("checkbox", { name: /Netflix Subscription/ })).not.toBeChecked();
  fireEvent.click(first.getByRole("button", { name: "Cancel" }));
  expect(edit).not.toHaveBeenCalled();
  const review = open();
  fireEvent.click(review.getByRole("checkbox", { name: /netflix.*Cash/ }));
  fireEvent.click(review.getByRole("checkbox", { name: /Netflix Premium/ }));
  fireEvent.click(review.getByRole("button", { name: "Save recurring bill" }));
  expect(await review.findByRole("alert")).toHaveTextContent("Couldn’t save this selection");
  expect(ledger).toEqual(original);
  fail = false;
  fireEvent.click(review.getByRole("button", { name: "Save recurring bill" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(ledger).toEqual(original.map((row, i) => i === 0 || i === 2
    ? { ...row, name: "Netflix", isRecurring: true } : row));
  fireEvent.click(bills.getByText("Bill checklist"));
  const row = within(bills.getByRole("row", { name: /Netflix/ }));
  expect(row.getByText("Paid")).toBeVisible();
  expect(row.queryByRole("button", { name: "Pause this period" })).toBeNull();
  fireEvent.click(row.getByRole("button", { name: "Remove recurring bill" }));
  const removal = within(screen.getByRole("dialog", { name: "Remove recurring bill" }));
  expect(removal.getByText(/2 matching recurring transactions/)).toBeVisible();
  fireEvent.click(removal.getByRole("button", { name: "Remove recurring bill" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(ledger).toEqual(original.map((row, i) => i === 0 || i === 2 ? { ...row, name: "Netflix" } : row));
  expect(bills.queryByRole("rowheader", { name: "Netflix" })).toBeNull();
});
