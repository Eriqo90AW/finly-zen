import type { CashFlowPlan, MoneyLine, PortfolioPlan, RecurringBill, Scenario } from "../utils/planner";

interface ReadySource<T> {
  status: "ready";
  source: "reference" | "ledger" | "portfolio";
  asOf: string;
  currency: "IDR";
  data: T;
}

export type ScenarioSource<T> =
  | ReadySource<T>
  | { status: "loading" | "missing" }
  | { status: "error"; message: string; retry?: () => void };

export interface CashFlowRecord {
  inputs: CashFlowPlan;
  incomeBreakdown?: readonly MoneyLine[];
  referenceExpenseBreakdown?: string;
  periodTransactionCount?: number;
  warning?: string;
  retry?: () => void;
}

export interface PortfolioRecord {
  inputs: PortfolioPlan;
  recordedHoldings?: ReadonlyArray<{ id: string; symbol: string; quantity: number; valueIdr: number }>;
  recordedCashIdr?: number;
  referenceConversion?: { grossIdr: number; adjustmentIdr: number };
}

// Ledger readers should reuse the transaction store and its cash-flow filters.
// Portfolio readers should use the signed-in portfolio store and preserve holding IDs.
export interface ScenarioReaders {
  cashFlow(userId: string, period: { start: string; end: string }): ScenarioSource<CashFlowRecord>;
  portfolio(userId: string, portfolioId: string): ScenarioSource<PortfolioRecord>;
}

export const referencePeriod = { start: "2026-11-21", end: "2026-12-20" };
export const referencePortfolioId = "reference-pluang";
export const ledgerCashFlowDefaults = {
  reserve: 0,
  requestedContribution: 2800000,
  savingsBalance: 0,
  savingsRate: 3.25,
};

const bills: RecurringBill[] = [
  { id: "pln", label: "Token PLN", amount: 500950, note: "29 Nov", lastPaid: "2026-11-29", cardEligible: true, checked: true },
  { id: "chatgpt", label: "AI Subs (ChatGPT)", amount: 331890, note: "Last 5 Nov", lastPaid: "2026-11-05", cardEligible: true, checked: false },
  { id: "indihome", label: "Tagihan IndiHome", amount: 263015, note: "Last 16 Nov", lastPaid: "2026-11-16", cardEligible: true, checked: false },
  { id: "opencode", label: "AI Subs (OpenCode)", amount: 187649, note: "27 Nov", lastPaid: "2026-11-27", cardEligible: true, checked: true },
  { id: "halo", label: "Tagihan HALO", amount: 133200, note: "2 Dec", lastPaid: "2026-12-02", cardEligible: true, checked: true },
  { id: "pln-kos", label: "Token PLN (Kos)", amount: 99090, note: "24 Nov", lastPaid: "2026-11-24", cardEligible: true, checked: true },
  { id: "pdam", label: "Tagihan PDAM", amount: 86000, note: "2 Dec", lastPaid: "2026-12-02", cardEligible: true, checked: true },
  { id: "xl", label: "Isi Pulsa XL", amount: 45000, note: "22 Nov", lastPaid: "2026-11-22", cardEligible: true, checked: true },
  { id: "kos", label: "Kos KS 830", amount: 1900000, note: "2 Dec", lastPaid: "2026-12-02", cardEligible: false, checked: true },
  { id: "solo", label: "Transfer ke Solo", amount: 1300000, note: "1 Dec", lastPaid: "2026-12-01", cardEligible: false, checked: true },
  { id: "nana", label: "Bulanan Nana", amount: 500000, note: "29 Nov", lastPaid: "2026-11-29", cardEligible: false, checked: true },
  { id: "laundry", label: "Laundry Kosan", amount: 220000, note: "2 Dec", lastPaid: "2026-12-02", cardEligible: false, checked: true },
  { id: "gp", label: "Iuran GP", amount: 193000, note: "1 Dec", lastPaid: "2026-12-01", cardEligible: false, checked: true },
  { id: "admin", label: "Banking Admin", amount: 37000, note: "21 Nov", lastPaid: "2026-11-21", cardEligible: false, checked: true },
];

const reference: Scenario = {
  cashFlow: {
    income: [
      { id: "income-1", label: "Income 1", amount: 11322000 },
      { id: "income-2", label: "Income 2", amount: 3500000 },
    ],
    expenses: [
      { id: "recurring", label: "Recurring expenses", amount: 3650000 },
      { id: "previous", label: "Previous-month payment", amount: 6000000 },
    ],
    bills, reserve: 350000, requestedContribution: 2800000,
    savingsBalance: 5000000, savingsRate: 3.25,
  },
  portfolio: {
    capital: 15000000, returnRate: 20,
    firstUsd: 745, secondUsd: 93, adjustmentUsd: 140, usdRate: 18000,
    baskets: [
      { id: "cash", name: "Cash" },
      { id: "crypto", name: "DCA / Crypto" },
      { id: "metals", name: "Metals ETF" },
      { id: "us", name: "US Stocks" },
      { id: "idx", name: "IDX Dividend" },
    ],
    assets: [
      { id: "cash", basketId: "cash", symbol: "Cash", weight: 20 },
      { id: "btc", basketId: "crypto", symbol: "BTC", weight: 20 },
      { id: "gdx", basketId: "metals", symbol: "GDX", weight: 10 },
      { id: "mu", basketId: "us", symbol: "MU", weight: 9 },
      { id: "intu", basketId: "us", symbol: "INTU", weight: 7 },
      { id: "bug", basketId: "us", symbol: "BUG", weight: 7 },
      { id: "xlv", basketId: "us", symbol: "XLV", weight: 7 },
      { id: "bmri", basketId: "idx", symbol: "BMRI", weight: 10 },
      { id: "adro", basketId: "idx", symbol: "ADRO", weight: 10 },
    ],
  },
};

export const referenceReaders: ScenarioReaders = {
  cashFlow: () => ({
    status: "ready", source: "reference", currency: "IDR", asOf: referencePeriod.end,
    data: {
      inputs: reference.cashFlow,
      referenceExpenseBreakdown: "Rp5.350.000 + (Rp6.000.000 − Rp1.700.000) = Rp9.650.000",
    },
  }),
  portfolio: () => ({
    status: "ready", source: "reference", currency: "IDR", asOf: "2026-11-30",
    data: {
      inputs: reference.portfolio,
      referenceConversion: { grossIdr: 15000000, adjustmentIdr: 2500000 },
    },
  }),
};

type BenchmarkReturn = number | null;

export const benchmarkSymbols = ["Portfolio", "QQQ", "SPY", "IHSG", "BTC"] as const;
export const benchmarkRows: ReadonlyArray<{
  period: string;
  returns: readonly [
    BenchmarkReturn,
    BenchmarkReturn,
    BenchmarkReturn,
    BenchmarkReturn,
    BenchmarkReturn,
  ];
}> = [
  { period: "2021", returns: [31.8, 30, 31.4, 10.1, 63] },
  { period: "2022", returns: [-7.1, -26.5, -10.8, 4.1, -61] },
  { period: "2023", returns: [45.7, 53.4, 25, 6.2, 153] },
  { period: "2024", returns: [39.2, 32.7, 32, -2.7, 133.6] },
  { period: "2025", returns: [38, 23.9, 20.8, 22.1, -3.9] },
  { period: "2026 YTD", returns: [17.9, 18.5, 19.4, -37.6, -25] },
  { period: "CAGR up to 2025", returns: [27.9, 19.3, 18.5, 7.7, 29.3] },
  { period: "CAGR up to 2026 YTD", returns: [26.6, 19.4, 18.9, -1.7, 18.3] },
  { period: "Total up to 2025", returns: [242.8, 141.3, 133.7, 44.6, 260.9] },
  { period: "Total up to 2026 YTD", returns: [304, 185.9, 179, -9.8, 170.5] },
  { period: "Last 6 months", returns: [null, null, null, null, null] },
  { period: "Last 3 months", returns: [null, null, null, null, null] },
  { period: "Last month", returns: [null, null, null, null, null] },
];

export const defaultBenchmarkIndex = Math.max(
  0,
  benchmarkRows.findIndex((row) => row.period === "CAGR up to 2026 YTD"),
);
