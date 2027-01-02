import { countCalendarDays, getDateRange, isDateInRange } from "../../../utils/date";
import { isTransferTransaction } from "../../../utils/transferUtils";
import type { DatePeriod, Transaction } from "../../../types";

export interface HeroAccountEntry {
  name: string;
  color: string | undefined;
}

export interface HeroAccountStats extends HeroAccountEntry {
  income: number;
  expenses: number;
  nonRecurringExpenses: number;
  firstDateTime: number;
  net: number;
  dailyAvg: number;
  dailyAvgNonRecurring: number;
  remainingDays: number;
  dailySpendToZero: number | null;
}

interface RawAccountAccumulator extends HeroAccountEntry {
  income: number;
  expenses: number;
  nonRecurringExpenses: number;
  firstDateTime: number;
}

export const deriveHeroAccounts = (
  allTransactions: Transaction[],
): HeroAccountEntry[] => {
  const accs = new Map<string, string | undefined>();
  allTransactions.forEach((t) => {
    if (t.accountName && !accs.has(t.accountName)) {
      accs.set(t.accountName, t.accountColor);
    }
  });

  return [
    { name: "All Accounts", color: undefined },
    ...Array.from(accs.entries()).map(([name, color]) => ({ name, color })),
  ];
};

export const computeHeroAccountStats = (
  allTransactions: Transaction[],
  accList: HeroAccountEntry[],
  showAllTime: boolean,
  currentMonth: string,
  datePeriod: DatePeriod,
  now: Date = new Date(),
): HeroAccountStats[] => {
  const { start, end } = getDateRange(currentMonth, datePeriod);
  const activePeriod = now >= start && now <= end;
  const balanceEnd = activePeriod
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
    : end;
  const dataSource = showAllTime
    ? allTransactions
    : (allTransactions || []).filter((t) => isDateInRange(t.date, start, balanceEnd));
  const msPerDay = 1000 * 60 * 60 * 24;

  let monthlyDivisor: number;
  if (activePeriod) {
    monthlyDivisor = Math.ceil(
      Math.abs(now.getTime() - start.getTime()) / msPerDay,
    );
  } else {
    monthlyDivisor = Math.ceil(
      Math.abs(end.getTime() - start.getTime()) / msPerDay,
    );
  }
  monthlyDivisor = Math.max(1, monthlyDivisor || 1);

  let remainingDays = 0;
  if (!showAllTime && now <= end) {
    remainingDays = countCalendarDays(now < start ? start : now, end);
  }

  const statsMap = new Map<string, RawAccountAccumulator>();
  accList.forEach((acc) => {
    statsMap.set(acc.name, {
      ...acc,
      income: 0,
      expenses: 0,
      nonRecurringExpenses: 0,
      firstDateTime: Infinity,
    });
  });

  for (const t of dataSource) {
    const amount = t.amount || 0;
    const type = t.type;
    const accName = t.accountName;
    const isRecurring = t.isRecurring;
    const time = showAllTime ? new Date(t.date).getTime() : 0;

    if (accName) {
      const accountStats = statsMap.get(accName);
      if (accountStats) {
        if (type === "income") accountStats.income += amount;
        else if (type === "expense") {
          accountStats.expenses += amount;
          if (!isRecurring) accountStats.nonRecurringExpenses += amount;
        }
        if (showAllTime && time < accountStats.firstDateTime) {
          accountStats.firstDateTime = time;
        }
      }
    }

    const all = statsMap.get("All Accounts");
    if (all && (showAllTime || !isTransferTransaction(t))) {
      if (type === "income") all.income += amount;
      else if (type === "expense") {
        all.expenses += amount;
        if (!isRecurring) all.nonRecurringExpenses += amount;
      }
      if (showAllTime && time < all.firstDateTime) all.firstDateTime = time;
    }
  }

  return accList.map((acc) => {
    const s = statsMap.get(acc.name) as RawAccountAccumulator;
    const net = s.income - s.expenses;

    let divisor = monthlyDivisor;
    if (showAllTime) {
      if (s.firstDateTime === Infinity) {
        divisor = 1;
      } else {
        divisor = Math.max(
          1,
          Math.ceil(
            (now.getTime() - s.firstDateTime) / (1000 * 60 * 60 * 24),
          ),
        );
      }
    }

    const isAllAccounts = acc.name === "All Accounts";
    const dailySpendToZero =
      isAllAccounts && !showAllTime && remainingDays > 0
        ? net / remainingDays
        : null;

    return {
      ...s,
      net,
      dailyAvg: s.expenses / divisor,
      dailyAvgNonRecurring: s.nonRecurringExpenses / divisor,
      remainingDays: isAllAccounts ? remainingDays : 0,
      dailySpendToZero,
    };
  });
};

export function calculateDailyBudgetAllowance(
  periodBudget: number,
  recordedExpenses: number,
  recurringBillReserve: number,
  remainingDays: number,
): number {
  if (remainingDays <= 0) return 0;
  return Math.max(0, periodBudget - recordedExpenses - recurringBillReserve) / remainingDays;
}
