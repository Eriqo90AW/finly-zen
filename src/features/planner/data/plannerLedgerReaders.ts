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

export const ledgerScenarioReaders: ScenarioReaders = {
  cashFlow: (_userId, period) => {
    const loading = isTransactionsLoading();
    const initialized = isTransactionsInitialized();
    const error = transactionsError();

    if (loading || (!initialized && !error)) {
      return { status: "loading" };
    }

    if (!initialized && error) {
      return {
        status: "error",
        message: error,
        retry: () => {
          void initializeTransactions(true);
        },
      };
    }

    const { inputs, periodTransactionCount, incomeBreakdown } = buildLedgerCashFlow(
      transactions(),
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
        warning: error ?? undefined,
        retry: error
          ? () => {
              void refreshTransactions();
            }
          : undefined,
      },
    };
  },
  portfolio: (userId, portfolioId) => referenceReaders.portfolio(userId, portfolioId),
};
