import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { getDateRange, getLocalYmd } from "./date";
import {
  applyScenarioEdits,
  calculateScenario,
  FIXED_SAVINGS_TARGET,
  parseNextPaymentDay,
  resolveNextPaymentDate,
  type Scenario,
  type ScenarioEdits,
} from "./planner";
import { buildLedgerCashFlow, getEffectiveBill, normalizeBillKey, periodBoundsFromYmd } from "./plannerLedger";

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
  savingsBalance: 0,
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
      makeTx({ id: "inc-transfer", type: "income", category: "Internal", name: "Transfer from BCA", amount: 5000000, isRecurring: true, date: "2026-12-03T09:00:00" }),
      makeTx({ id: "exp-1", type: "expense", category: "Housing", name: "Kos KS 830", amount: 2000000, isRecurring: true, date: "2026-12-02T09:00:00" }),
      makeTx({ id: "exp-2", type: "expense", category: "Food", name: "Lunch", amount: 500000, date: "2026-12-04T12:00:00" }),
      makeTx({ id: "exp-3", type: "expense", category: "Food", name: "Dinner", amount: 250000, date: "2026-12-05T19:00:00" }),
      makeTx({ id: "exp-debt-nonrec", type: "expense", category: "Debt", name: "Card installment", amount: 1500000, isRecurring: false, date: "2026-12-06T10:00:00" }),
      makeTx({ id: "exp-transfer", type: "expense", category: "Internal", name: "Transfer to Jago", amount: 5000000, isRecurring: true, date: "2026-12-03T09:00:00" }),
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

  it("breaks down this period's income and counts all Transfer-category receipts as refunds", () => {
    const income = { type: "income" as const, category: "Income" };
    const result = buildLedgerCashFlow(
      [
        makeTx({ ...income, name: "Gaji Desember", amount: 1000 }),
        makeTx({ ...income, category: "Salary", name: "Payday", amount: 2000 }),
        makeTx({ ...income, name: " BULANAN  Om Rudi December", amount: 500 }),
        makeTx({ ...income, category: "Transfer", name: "Reimbursement", amount: 200 }),
        makeTx({ ...income, category: " transfer ", name: "Gaji reimbursement", amount: 300 }),
        makeTx({ ...income, category: "Bonus", amount: 75 }),
        makeTx({ ...income, category: "Transfer", date: "2026-12-21T00:00:00" }),
        makeTx({ category: "Transfer", amount: 175 }),
        makeTx({ category: "Internal", amount: 200, isRecurring: true }),
        makeTx({ ...income, category: "Internal", amount: 200 }),
      ],
      { start: "2026-11-21", end: "2026-12-20" },
      defaultScalarSettings,
    );

    expect(result.incomeBreakdown.map(({ label, amount }) => [label, amount])).toEqual([
      ["Gaji", 3000],
      ["Bulanan Om Rudi", 500],
      ["Transfer Refunds", 500],
      ["Other income", 75],
    ]);
    expect(result.inputs.income.reduce((sum, line) => sum + line.amount, 0)).toBe(4075);
    expect(result.inputs.expenses).toMatchObject([{ label: "Transfer", amount: 175 }]);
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

  it("parses day-of-month and legacy ISO nextPayment values", () => {
    expect(parseNextPaymentDay("29")).toBe(29);
    expect(parseNextPaymentDay("05")).toBe(5);
    expect(parseNextPaymentDay(15)).toBe(15);
    expect(parseNextPaymentDay("2026-12-29")).toBe(29);
    expect(parseNextPaymentDay("0")).toBeNull();
    expect(parseNextPaymentDay("32")).toBeNull();
    expect(parseNextPaymentDay("abc")).toBeNull();
    expect(parseNextPaymentDay("")).toBeNull();
    expect(parseNextPaymentDay(null)).toBeNull();
  });

  it("resolves nextPayment day numbers to period and paid-aware dates", () => {
    const crossMonthPeriod = { start: "2026-11-21", end: "2026-12-20" };
    expect(resolveNextPaymentDate("29", crossMonthPeriod, true)).toBe("2026-12-29");
    expect(resolveNextPaymentDate("29", crossMonthPeriod, false)).toBe("2026-11-29");
    expect(resolveNextPaymentDate("2", crossMonthPeriod, true)).toBe("2027-01-02");
    expect(resolveNextPaymentDate("5", crossMonthPeriod, false)).toBe("2026-12-05");

    const calendarPeriod = { start: "2026-12-01", end: "2026-12-31" };
    expect(resolveNextPaymentDate("15", calendarPeriod, false)).toBe("2026-12-15");
    expect(resolveNextPaymentDate("15", calendarPeriod, true)).toBe("2027-01-15");

    const febPeriod = { start: "2027-02-01", end: "2027-02-28" };
    expect(resolveNextPaymentDate("31", febPeriod, false)).toBe("2027-02-28");
    expect(resolveNextPaymentDate("31", febPeriod, true)).toBe("2027-03-31");

    expect(resolveNextPaymentDate("2026-12-29", crossMonthPeriod, true)).toBe("2026-12-29");
    expect(resolveNextPaymentDate(null, crossMonthPeriod, false)).toBeNull();
    expect(resolveNextPaymentDate("", crossMonthPeriod, false)).toBeNull();
    expect(resolveNextPaymentDate("0", crossMonthPeriod, false)).toBeNull();
    expect(resolveNextPaymentDate("32", crossMonthPeriod, false)).toBeNull();
  });

  it("resolves savingsBalance by periodKey and fixes savings target at Rp35.000.000", () => {
    const defaults: Scenario = {
      cashFlow: {
        income: [{ id: "inc", label: "Salary", amount: 12000000 }],
        expenses: [{ id: "exp", label: "Food", amount: 4000000 }],
        bills: [],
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
        savingsBalance: 5000000,
        savingsBalanceByPeriod: {
          "2026-11-21/2026-12-20": 12000000,
          "2026-12-01/2026-12-31": 0,
        },
      },
    };

    const periodOne = applyScenarioEdits(defaults, edits, {
      isLedgerCashFlow: true,
      periodKey: "2026-11-21/2026-12-20",
    });
    expect(periodOne.cashFlow.savingsBalance).toBe(12000000);
    expect(calculateScenario(periodOne).target).toBe(FIXED_SAVINGS_TARGET);

    const periodZero = applyScenarioEdits(defaults, edits, {
      isLedgerCashFlow: true,
      periodKey: "2026-12-01/2026-12-31",
    });
    expect(periodZero.cashFlow.savingsBalance).toBe(0);

    const periodUnedited = applyScenarioEdits(defaults, edits, {
      isLedgerCashFlow: true,
      periodKey: "2027-01-01/2027-01-31",
    });
    expect(periodUnedited.cashFlow.savingsBalance).toBe(5000000);

    const defaultOnly = applyScenarioEdits(
      defaults,
      {},
      { isLedgerCashFlow: true, periodKey: "2026-11-21/2026-12-20" },
    );
    expect(defaultOnly.cashFlow.savingsBalance).toBe(0);
    expect(calculateScenario(defaultOnly).target).toBe(35_000_000);
  });
});

it("keeps a pause local to its exact range and gives summed recorded payments priority", () => {
  const period = { start: "2026-11-21", end: "2026-12-20" };
  const key = `${period.start}/${period.end}`;
  const previous = makeTx({ name: "Netflix", amount: 500_000, isRecurring: true, date: "2026-11-01T12:00:00" });
  const history = [previous];
  const bill = buildLedgerCashFlow(history, period, defaultScalarSettings).inputs.bills[0];
  const pausedByPeriod = { [key]: true };
  expect(getEffectiveBill({ ...bill, pausedByPeriod }, key, bill.checked)).toEqual({ status: "paused", amount: 0 });
  expect(getEffectiveBill({ ...bill, pausedByPeriod }, "2026-11-22/2026-12-20", bill.checked))
    .toEqual({ status: "unpaid", amount: 500_000 });
  expect(bill.lastPaid).toBe("2026-11-01");
  const payments = [
    makeTx({ ...previous, id: "partial-1", amount: 200_000, date: "2026-12-05T15:00:00" }),
    makeTx({ ...previous, id: "partial-2", amount: 300_000, date: "2026-12-09T15:00:00" }),
  ];
  const result = buildLedgerCashFlow([...history, ...payments], period, defaultScalarSettings);
  const paid = result.inputs.bills[0];
  expect(result.periodTransactionCount).toBe(2);
  expect(getEffectiveBill({ ...paid, pausedByPeriod }, key, paid.checked)).toEqual({ status: "paid", amount: 500_000 });
  expect(paid.lastPaid).toBe("2026-12-09");
});
