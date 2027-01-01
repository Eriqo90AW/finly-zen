import {
  ledgerCashFlowDefaults,
  referenceReaders,
  type ScenarioReaders,
} from "../../../data/plannerData";
import {
  initializeTransactions,
  isTransactionsInitialized,
  isTransactionsLoading,
  refreshTransactions,
  transactions,
  transactionsError,
} from "../../../store/transactionStore";
import { buildLedgerCashFlow } from "../../../utils/plannerLedger";

export function readPlannerLedger() {
  const loading = isTransactionsLoading();
  const initialized = isTransactionsInitialized();
  const error = transactionsError();

  if (loading || (!initialized && !error)) {
    return { status: "loading" as const };
  }
  if (!initialized && error) {
    return {
      status: "error" as const,
      message: error,
      retry: () => { void initializeTransactions(true); },
    };
  }

  return {
    status: "ready" as const,
    transactions: transactions(),
    warning: error ?? undefined,
    retry: error ? () => { void refreshTransactions(); } : undefined,
  };
}

export const ledgerScenarioReaders: ScenarioReaders = {
  cashFlow: (_userId, period) => {
    const ledger = readPlannerLedger();
    if (ledger.status !== "ready") return ledger;

    const { inputs, periodTransactionCount, incomeBreakdown } = buildLedgerCashFlow(
      ledger.transactions,
      period,
      ledgerCashFlowDefaults,
    );

    return {
      status: "ready",
      source: "ledger",
      currency: "IDR",
      asOf: period.end,
      data: {
        inputs,
        incomeBreakdown,
        periodTransactionCount,
        warning: ledger.warning,
        retry: ledger.retry,
      },
    };
  },
  portfolio: (userId, portfolioId) => referenceReaders.portfolio(userId, portfolioId),
};
