export interface MoneyLine {
  id: string;
  label: string;
  amount: number;
}

export interface RecurringBill extends MoneyLine {
  note: string;
  cardEligible: boolean;
  checked: boolean;
  paidByPeriod?: Record<string, boolean>;
  pausedByPeriod?: Record<string, boolean>;
  lastPaid?: string | null;
  nextPayment?: string | null;
  source?: "ledger" | "custom";
}

export interface LedgerBillMeta {
  pausedByPeriod?: Record<string, boolean>;
  cardEligible?: boolean;
  nextPayment?: string | null;
  note?: string;
}

export interface CashFlowPlanEdits extends Partial<CashFlowPlan> {
  ledgerBillMeta?: Record<string, LedgerBillMeta>;
  customBills?: RecurringBill[];
  savingsBalanceByPeriod?: Record<string, number>;
}

export interface Basket {
  id: string;
  name: string;
}

export interface PlannedAsset {
  id: string;
  basketId: string;
  symbol: string;
  weight: number;
}

export interface CashFlowPlan {
  income: MoneyLine[];
  expenses: MoneyLine[];
  bills: RecurringBill[];
  reserve: number;
  requestedContribution: number;
  savingsBalance: number;
  savingsRate: number;
}

export interface PortfolioPlan {
  baskets: Basket[];
  assets: PlannedAsset[];
  capital: number;
  returnRate: number;
  firstUsd: number;
  secondUsd: number;
  adjustmentUsd: number;
  usdRate: number;
}

export interface Scenario {
  cashFlow: CashFlowPlan;
  portfolio: PortfolioPlan;
}

export type ScenarioEdits = {
  cashFlow?: CashFlowPlanEdits;
  portfolio?: Partial<PortfolioPlan>;
};

export const FIXED_SAVINGS_TARGET = 35_000_000;

export function parseNextPaymentDay(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 && value <= 31 ? value : null;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{1,2}$/.test(trimmed)) {
    const day = Number(trimmed);
    return day >= 1 && day <= 31 ? day : null;
  }
  const isoMatch = /^\d{4}-\d{2}-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const day = Number(isoMatch[1]);
    return day >= 1 && day <= 31 ? day : null;
  }
  return null;
}

function parseYmdParts(ymd: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function resolveNextPaymentDate(
  value: string | number | null | undefined,
  period: { start: string; end: string },
  paid: boolean,
): string | null {
  const day = parseNextPaymentDay(value);
  if (day === null) return null;
  const start = parseYmdParts(period.start);
  const end = parseYmdParts(period.end);
  if (!start || !end) return null;

  let { year, month } =
    start.year === end.year && start.month === end.month
      ? start
      : day >= start.day
        ? start
        : end;

  if (paid) {
    if (month === 12) {
      year += 1;
      month = 1;
    } else {
      month += 1;
    }
  }

  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDay);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const toBasisPoints = (weight: number) => Math.round(weight * 100);

export function applyLedgerBillEdits(ledgerBills: readonly RecurringBill[], ledgerEdits?: CashFlowPlanEdits): RecurringBill[] {
  const ledgerBillMeta = ledgerEdits?.ledgerBillMeta;
  const syncedBills = ledgerBills.map((bill) => {
    const meta = ledgerBillMeta?.[bill.id];
    if (!meta) return bill;
    return {
      ...bill,
      pausedByPeriod: meta.pausedByPeriod,
      cardEligible: meta.cardEligible ?? bill.cardEligible,
      nextPayment: meta.nextPayment !== undefined ? meta.nextPayment : bill.nextPayment,
      note: meta.note !== undefined ? meta.note : bill.note,
    };
  });
  const customBills = (ledgerEdits?.customBills ?? []).map((bill) => ({
    ...bill,
    source: "custom" as const,
  }));
  return [...syncedBills, ...customBills];
}

export function applyScenarioEdits(
  defaults: Scenario,
  edits: ScenarioEdits,
  options?: { isLedgerCashFlow?: boolean; periodKey?: string },
): Scenario {
  const periodBalance =
    options?.periodKey !== undefined
      ? edits.cashFlow?.savingsBalanceByPeriod?.[options.periodKey]
      : undefined;
  const savingsBalance =
    periodBalance ?? edits.cashFlow?.savingsBalance ?? defaults.cashFlow.savingsBalance;

  if (options?.isLedgerCashFlow) {
    const ledgerEdits = edits.cashFlow;

    return {
      cashFlow: {
        income: defaults.cashFlow.income,
        expenses: defaults.cashFlow.expenses,
        bills: applyLedgerBillEdits(defaults.cashFlow.bills, ledgerEdits),
        reserve: ledgerEdits?.reserve ?? defaults.cashFlow.reserve,
        requestedContribution:
          ledgerEdits?.requestedContribution ?? defaults.cashFlow.requestedContribution,
        savingsBalance,
        savingsRate: ledgerEdits?.savingsRate ?? defaults.cashFlow.savingsRate,
      },
      portfolio: { ...defaults.portfolio, ...edits.portfolio },
    };
  }

  const savedBills = edits.cashFlow?.bills;
  return {
    cashFlow: {
      ...defaults.cashFlow,
      ...edits.cashFlow,
      savingsBalance,
      bills: savedBills?.map(bill => ({
        lastPaid: defaults.cashFlow.bills.find(item => item.id === bill.id)?.lastPaid,
        ...bill,
      })) ?? defaults.cashFlow.bills,
    },
    portfolio: { ...defaults.portfolio, ...edits.portfolio },
  };
}

function distribute(amount: number, weights: number[]) {
  const portions = weights.map(weight => (amount * weight) / 10_000);
  const rounded = portions.map(Math.floor);
  const remainder = Math.round(sum(portions)) - sum(rounded);
  const order = portions.map((portion, index) => ({
    index,
    fraction: portion - rounded[index],
  })).sort((a, b) => b.fraction - a.fraction);
  for (const { index } of order.slice(0, remainder)) rounded[index] += 1;
  return rounded;
}

export function calculateScenario({ cashFlow, portfolio }: Scenario) {
  const income = sum(cashFlow.income.map(line => line.amount));
  const expenses = sum(cashFlow.expenses.map(line => line.amount));
  const envelope = expenses + cashFlow.reserve;
  const surplus = income - envelope;
  const available = Math.max(0, surplus);
  const contribution = Math.min(available, cashFlow.requestedContribution);
  const emergencyContribution = available - contribution;
  const target = FIXED_SAVINGS_TARGET;
  const savingsReturn = Math.round(target * cashFlow.savingsRate / 100);
  const balanceReturn = Math.round(cashFlow.savingsBalance * cashFlow.savingsRate / 100);
  const portfolioReturn = Math.round(portfolio.capital * portfolio.returnRate / 100);

  const weights = portfolio.assets.map(asset => toBasisPoints(asset.weight));
  const totalWeight = sum(weights);
  const overallocated = totalWeight > 10_000;
  const capital = distribute(overallocated ? 0 : portfolio.capital, weights);
  const monthly = distribute(overallocated ? 0 : contribution, weights);
  const assets = portfolio.assets.map((asset, index) => ({
    ...asset,
    capital: capital[index],
    monthly: monthly[index],
  }));
  const baskets = portfolio.baskets.map(basket => {
    const members = assets.filter(asset => asset.basketId === basket.id);
    return {
      ...basket,
      weight: sum(members.map(asset => toBasisPoints(asset.weight))) / 100,
      capital: sum(members.map(asset => asset.capital)),
      monthly: sum(members.map(asset => asset.monthly)),
    };
  });
  return {
    income, expenses, envelope, surplus, available, contribution, emergencyContribution, target,
    savingsReturn, balanceReturn, portfolioReturn, annualReturn: savingsReturn + portfolioReturn,
    assets, baskets, totalWeight: totalWeight / 100, overallocated,
    unallocatedMonthly: contribution - sum(monthly),
    unallocatedCapital: portfolio.capital - sum(capital),
  };
}
