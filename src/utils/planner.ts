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
  lastPaid?: string | null;
  nextPayment?: string | null;
  source?: "ledger" | "custom";
}

export interface LedgerBillMeta {
  cardEligible?: boolean;
  nextPayment?: string | null;
  note?: string;
}

export interface CashFlowPlanEdits extends Partial<CashFlowPlan> {
  ledgerBillMeta?: Record<string, LedgerBillMeta>;
  customBills?: RecurringBill[];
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
  targetMonths: number;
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

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const toBasisPoints = (weight: number) => Math.round(weight * 100);

export function applyScenarioEdits(
  defaults: Scenario,
  edits: ScenarioEdits,
  options?: { isLedgerCashFlow?: boolean },
): Scenario {
  if (options?.isLedgerCashFlow) {
    const ledgerEdits = edits.cashFlow;
    const ledgerBillMeta = ledgerEdits?.ledgerBillMeta;
    const syncedBills = defaults.cashFlow.bills.map((bill) => {
      const meta = ledgerBillMeta?.[bill.id];
      if (!meta) return bill;
      return {
        ...bill,
        cardEligible: meta.cardEligible ?? bill.cardEligible,
        nextPayment: meta.nextPayment !== undefined ? meta.nextPayment : bill.nextPayment,
        note: meta.note !== undefined ? meta.note : bill.note,
      };
    });
    const customBills = (ledgerEdits?.customBills ?? []).map((bill) => ({
      ...bill,
      source: "custom" as const,
    }));

    return {
      cashFlow: {
        income: defaults.cashFlow.income,
        expenses: defaults.cashFlow.expenses,
        bills: [...syncedBills, ...customBills],
        reserve: ledgerEdits?.reserve ?? defaults.cashFlow.reserve,
        requestedContribution:
          ledgerEdits?.requestedContribution ?? defaults.cashFlow.requestedContribution,
        savingsBalance: ledgerEdits?.savingsBalance ?? defaults.cashFlow.savingsBalance,
        targetMonths: ledgerEdits?.targetMonths ?? defaults.cashFlow.targetMonths,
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
  const target = Math.round(envelope * cashFlow.targetMonths);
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
