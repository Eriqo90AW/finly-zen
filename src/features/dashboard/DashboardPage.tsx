import { createSignal, createMemo, onCleanup, Show } from "solid-js";
import { RecentTransactions } from "../transactions";
import { useRecurringBillReserve } from "../planner";
import { ActivityCalendar } from "./components/ActivityCalendar";
import { ExpenseCategoryCard } from "./components/ExpenseCategoryCard";
import { IncomeCategoryCard } from "./components/IncomeCategoryCard";
import { DailySpendChart } from "./components/DailySpendChart";
import { HeroCard } from "./components/HeroCard";
import { GardenWins } from "./components/GardenWins";
import { TopExpensesAndTargetsCard } from "./components/TopExpensesCard";
import { BudgetPacingChart } from "./components/BudgetPacingChart";
import { state, setMonthlyLimit } from "../../store";
import { flushPendingPreferences, preferencesState } from "../../store/preferencesStore";
import { EditDailyBudgetModal } from "./components/EditDailyBudgetModal";
import {
  transactions,
  isTransactionsLoading,
} from "../../store/transactionStore";
import { countCalendarDays, getDateRange, isDateInRange } from "../../utils/date";
import { isTransferTransaction } from "../../utils/transferUtils";

export const DashboardPage = () => {
  const period = createMemo(() => getDateRange(state.ui.currentMonth, state.ui.datePeriod));
  const periodDays = () => countCalendarDays(period().start, period().end);
  const dailyBudget = () => state.settings.monthlyLimit / periodDays();
  const recurringBillReserve = useRecurringBillReserve(transactions, period);
  const [budgetTrigger, setBudgetTrigger] = createSignal<HTMLButtonElement>();
  const [budgetFeedback, setBudgetFeedback] = createSignal("");
  let budgetFeedbackTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => clearTimeout(budgetFeedbackTimer));

  function editBudget(trigger: HTMLButtonElement) {
    clearTimeout(budgetFeedbackTimer);
    setBudgetFeedback("");
    setBudgetTrigger(trigger);
  }

  async function saveBudget(amount: number): Promise<boolean> {
    setMonthlyLimit(amount);
    await flushPendingPreferences();
    if (preferencesState.error) return false;
    setBudgetFeedback("Period budget saved.");
    budgetFeedbackTimer = setTimeout(() => setBudgetFeedback(""), 4000);
    return true;
  }

  const periodTransactions = createMemo(() => {
    const data = transactions() || [];
    const { start, end } = period();

    return data.filter((t) =>
      isDateInRange(t.date, start, end),
    );
  });

  // Keep manually categorized Internal entries editable in Recent Transactions.
  const monthlyTransactions = createMemo(() =>
    periodTransactions().filter((t) => !isTransferTransaction(t)),
  );

  // All transactions filtered for non-transfers (used for multi-period charts like DailySpendChart)
  const allFilteredTransactions = createMemo(() => {
    const data = transactions() || [];
    return data.filter((t) => !isTransferTransaction(t));
  });

  // Further filter by selected account for RecentTransactions
  const accountFilteredTransactions = createMemo(() => {
    const selected = state.ui.selectedAccount;
    if (!selected) return periodTransactions();
    return periodTransactions().filter((t) => t.accountName === selected);
  });

  return (
    <div class="space-y-6 sm:space-y-8 animate-fade-in-up overflow-x-clip w-full max-w-full">
      <p role="status" class={budgetFeedback()
        ? "pointer-events-none fixed right-4 top-24 z-40 rounded-xl border border-forest/15 bg-white px-4 py-2 text-sm font-semibold text-forest shadow-sm"
        : "sr-only"}>
        {budgetFeedback()}
      </p>
      <Show when={budgetTrigger()} keyed>
        {trigger => (
          <EditDailyBudgetModal
            currentBudget={state.settings.monthlyLimit}
            periodDays={periodDays()}
            onSave={saveBudget}
            onClose={() => {
              setBudgetTrigger(undefined);
              trigger.focus();
            }}
          />
        )}
      </Show>

      <div class="bento-grid w-full">
        <div class="col-span-1 sm:col-span-2 lg:col-span-12 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
          <div class="col-span-1 lg:col-span-8 min-w-0 flex flex-col">
            <HeroCard
              periodBudget={state.settings.monthlyLimit}
              recurringBillReserve={recurringBillReserve()}
              onEditBudget={editBudget}
              allTransactions={transactions() || []}
              monthlyTransactions={monthlyTransactions()}
              loading={isTransactionsLoading()}
            />
          </div>
          <div class="col-span-1 lg:col-span-4 min-w-0 flex flex-col">
            <DailySpendChart
              transactions={allFilteredTransactions()}
              loading={isTransactionsLoading()}
              dailyBudget={dailyBudget}
              onEditBudget={editBudget}
            />
          </div>
        </div>

        <div class="col-span-1 sm:col-span-2 lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 lg:gap-6">
          <div class="col-span-1 sm:col-span-1 lg:col-span-3 min-w-0 min-h-[300px] lg:h-[500px]">
            <ExpenseCategoryCard
              transactions={accountFilteredTransactions()}
              loading={isTransactionsLoading()}
            />
          </div>
          <div class="col-span-1 sm:col-span-1 lg:col-span-3 min-w-0 min-h-[300px] lg:h-[500px]">
            <IncomeCategoryCard
              transactions={accountFilteredTransactions()}
              loading={isTransactionsLoading()}
            />
          </div>
          <div class="col-span-1 sm:col-span-2 lg:col-span-6 min-w-0 min-h-[300px] lg:h-[500px]">
            <ActivityCalendar
              transactions={monthlyTransactions()}
              loading={isTransactionsLoading()}
              dailyBudget={dailyBudget}
            />
          </div>
        </div>

        <div class="col-span-1 sm:col-span-2 lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 lg:gap-6">
          <div class="col-span-1 sm:col-span-2 lg:col-span-6 min-w-0 min-h-[300px] lg:h-[500px]">
            <BudgetPacingChart
              periodBudget={state.settings.monthlyLimit}
              transactions={monthlyTransactions()}
              loading={isTransactionsLoading()}
              dailyBudget={dailyBudget}
              onEditBudget={editBudget}
            />
          </div>
          <div class="col-span-1 sm:col-span-1 lg:col-span-3 min-w-0 lg:h-[500px]">
            <TopExpensesAndTargetsCard
              transactions={accountFilteredTransactions()}
              loading={isTransactionsLoading()}
            />
          </div>
          <div class="col-span-1 sm:col-span-1 lg:col-span-3 min-w-0 min-h-[260px] lg:h-[500px]">
            <GardenWins
              transactions={transactions() || []}
              loading={isTransactionsLoading()}
              dailyBudget={dailyBudget}
            />
          </div>
        </div>

        {/* Recent Transactions Table */}
        <div id="recent-transactions" class="col-span-1 scroll-mt-4 sm:col-span-2 lg:col-span-12">
          <RecentTransactions
            transactions={accountFilteredTransactions()}
            allTransactions={transactions() || []}
            loading={isTransactionsLoading()}
          />
        </div>
      </div>
    </div>
  );
};
