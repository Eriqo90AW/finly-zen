import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { getDateRange, getLocalYmd } from "./date";
import { applyScenarioEdits, type Scenario, type ScenarioEdits } from "./planner";
import { buildLedgerCashFlow, normalizeBillKey, periodBoundsFromYmd } from "./plannerLedger";

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: overrides.id ?? "tx-1",
    amount: overrides.amount ?? 100000,
    category: overrides.category ?? "General",
    name: overrides.name ?? "Sample transaction",
    accountName: overrides.accountName ?? "Main",
    type: overrides.type ?? "expense",
    date: overrides.date ?? "2026-12-05T10:00:00",
    note: overrides.note ?? "",
    isRecurring: overrides.isRecurring ?? false,
  };
}

const defaultScalarSettings = {
  reserve: 0,
  requestedContribution: 2800000,
  savingsBalance: 5000000,
  targetMonths: 3,
  savingsRate: 3.25,
};

describe("plannerLedger", () => {
  it("matches getDateRange local boundaries across 1-30, 21-20, and 25-25 periods", () => {
    const monthIso = new Date(2026, 11, 1).toISOString();
    for (const datePeriod of ["1-30", "21-20", "25-25"] as const) {
      const range = getDateRange(monthIso, datePeriod);
      const ymdPeriod = {
        start: getLocalYmd(range.start),
        end: getLocalYmd(range.end),
      };
      const bounds = periodBoundsFromYmd(ymdPeriod);
      expect(bounds.start.getTime()).toBe(range.start.getTime());
      expect(bounds.end.getTime()).toBe(range.end.getTime());
    }
  });

  it("excludes inter-account transfers while keeping non-transfer debt and groups categories descending", () => {
    const txs: Transaction[] = [
      makeTx({ id: "inc-1", type: "income", category: "Salary", name: "Payday", amount: 11000000, date: "2026-11-25T09:00:00" }),
      makeTx({ id: "inc-2", type: "income", category: "Bonus", name: "Bonus", amount: 3000000, date: "2026-12-01T09:00:00" }),
      makeTx({ id: "inc-transfer", type: "income", category: "Debt", name: "Transfer from BCA", amount: 5000000, isRecurring: true, date: "2026-12-03T09:00:00" }),
      makeTx({ id: "exp-1", type: "expense", category: "Housing", name: "Kos KS 830", amount: 2000000, isRecurring: true, date: "2026-12-02T09:00:00" }),
      makeTx({ id: "exp-2", type: "expense", category: "Food", name: "Lunch", amount: 500000, date: "2026-12-04T12:00:00" }),
      makeTx({ id: "exp-3", type: "expense", category: "Food", name: "Dinner", amount: 250000, date: "2026-12-05T19:00:00" }),
      makeTx({ id: "exp-debt-nonrec", type: "expense", category: "Debt", name: "Card installment", amount: 1500000, isRecurring: false, date: "2026-12-06T10:00:00" }),
      makeTx({ id: "exp-transfer", type: "expense", category: "Debt", name: "Transfer to Jago", amount: 5000000, isRecurring: true, date: "2026-12-03T09:00:00" }),
      makeTx({ id: "outside", type: "expense", category: "Food", name: "Outside", amount: 999000, date: "2026-11-20T23:59:59" }),
    ];

    const result = buildLedgerCashFlow(
      txs,
      { start: "2026-11-21", end: "2026-12-20" },
      defaultScalarSettings,
    );

    expect(result.periodTransactionCount).toBe(6);
    expect(result.inputs.income).toEqual([
      { id: "ledger-income:salary", label: "Salary", amount: 11000000 },
      { id: "ledger-income:bonus", label: "Bonus", amount: 3000000 },
    ]);
    expect(result.inputs.expenses).toEqual([
      { id: "ledger-expense:housing", label: "Housing", amount: 2000000 },
      { id: "ledger-expense:debt", label: "Debt", amount: 1500000 },
      { id: "ledger-expense:food", label: "Food", amount: 750000 },
    ]);
    expect(result.inputs.bills.map((bill) => bill.label)).toEqual(["Kos KS 830"]);
    expect(result.inputs.reserve).toBe(0);
  });

  it("derives recurring bill paid status, summed in-period payments, and historical lastPaid across periods", () => {
    const txs: Transaction[] = [
      makeTx({ id: "pln-1", type: "expense", category: "Bills", name: "Token PLN", amount: 200000, isRecurring: true, date: "2026-11-29T08:00:00" }),
      makeTx({ id: "pln-2", type: "expense", category: "Bills", name: " token  pln ", amount: 300000, isRecurring: true, date: "2026-12-10T08:00:00" }),
      makeTx({ id: "gpt-1", type: "expense", category: "Subs", name: "ChatGPT", amount: 330000, isRecurring: true, date: "2026-11-05T08:00:00" }),
      makeTx({ id: "halo-1", type: "expense", category: "Bills", name: "Halo", amount: 150000, isRecurring: true, date: "2026-12-22T08:00:00" }),
    ];

    expect(normalizeBillKey(" token  pln ", "Bills")).toBe("token pln");

    const novDecPeriod = buildLedgerCashFlow(
      txs,
      { start: "2026-11-21", end: "2026-12-20" },
      defaultScalarSettings,
    );
    expect(novDecPeriod.inputs.bills).toHaveLength(3);
    const billsById = Object.fromEntries(novDecPeriod.inputs.bills.map((bill) => [bill.id, bill]));
    expect(billsById["ledger-bill:token pln"]).toMatchObject({
      amount: 500000,
      checked: true,
      lastPaid: "2026-12-10",
      source: "ledger",
    });
    expect(billsById["ledger-bill:chatgpt"]).toMatchObject({
      amount: 330000,
      checked: false,
      lastPaid: "2026-11-05",
      source: "ledger",
    });
    expect(billsById["ledger-bill:halo"]).toMatchObject({
      amount: 150000,
      checked: false,
      lastPaid: null,
      source: "ledger",
    });

    const decPeriod = buildLedgerCashFlow(
      txs,
      { start: "2026-12-01", end: "2026-12-31" },
      defaultScalarSettings,
    );
    const decById = Object.fromEntries(decPeriod.inputs.bills.map((bill) => [bill.id, bill]));
    expect(decById["ledger-bill:token pln"]).toMatchObject({
      amount: 300000,
      checked: true,
      lastPaid: "2026-12-10",
    });
    expect(decById["ledger-bill:halo"]).toMatchObject({
      amount: 150000,
      checked: true,
      lastPaid: "2026-12-22",
    });
    expect(decById["ledger-bill:chatgpt"]).toMatchObject({
      amount: 330000,
      checked: false,
      lastPaid: "2026-11-05",
    });
  });

  it("ignores stale cash-flow income, expenses, and legacy bills in ledger mode while keeping meta, customBills, reserve, and portfolio", () => {
    const defaults: Scenario = {
      cashFlow: {
        income: [{ id: "ledger-income:salary", label: "Salary", amount: 12000000 }],
        expenses: [{ id: "ledger-expense:food", label: "Food", amount: 4000000 }],
        bills: [
          {
            id: "ledger-bill:pln",
            label: "Token PLN",
            amount: 500000,
            note: "",
            cardEligible: false,
            checked: true,
            lastPaid: "2026-12-01",
            nextPayment: null,
            source: "ledger",
          },
        ],
        ...defaultScalarSettings,
      },
      portfolio: {
        capital: 15000000,
        returnRate: 20,
        firstUsd: 745,
        secondUsd: 93,
        adjustmentUsd: 140,
        usdRate: 18000,
        baskets: [{ id: "cash", name: "Cash" }],
        assets: [{ id: "cash", basketId: "cash", symbol: "Cash", weight: 100 }],
      },
    };

    const edits: ScenarioEdits = {
      cashFlow: {
        income: [{ id: "stale-inc", label: "Old income", amount: 99000000 }],
        expenses: [{ id: "stale-exp", label: "Old expense", amount: 88000000 }],
        bills: [{ id: "legacy-bill", label: "Legacy", amount: 123, note: "", cardEligible: true, checked: true }],
        reserve: 250000,
        ledgerBillMeta: {
          "ledger-bill:pln": {
            cardEligible: true,
            nextPayment: "2027-01-01",
            note: "Via credit card",
          },
        },
        customBills: [
          {
            id: "custom-1",
            label: "Internet",
            amount: 300000,
            note: "Manual",
            cardEligible: true,
            checked: false,
            source: "custom",
          },
        ],
      },
      portfolio: { capital: 20000000 },
    };

    const merged = applyScenarioEdits(defaults, edits, { isLedgerCashFlow: true });

    expect(merged.cashFlow.income).toEqual(defaults.cashFlow.income);
    expect(merged.cashFlow.expenses).toEqual(defaults.cashFlow.expenses);
    expect(merged.cashFlow.reserve).toBe(250000);
    expect(merged.cashFlow.bills).toHaveLength(2);
    expect(merged.cashFlow.bills[0]).toMatchObject({
      id: "ledger-bill:pln",
      amount: 500000,
      checked: true,
      cardEligible: true,
      nextPayment: "2027-01-01",
      note: "Via credit card",
      source: "ledger",
    });
    expect(merged.cashFlow.bills[1]).toMatchObject({
      id: "custom-1",
      label: "Internet",
      source: "custom",
    });
    expect(merged.portfolio.capital).toBe(20000000);
  });
});
