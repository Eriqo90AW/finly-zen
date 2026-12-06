import { For } from "solid-js";
import { formatRupiah } from "../../../utils/format";
import type { MoneyLine } from "../../../utils/planner";

function BreakdownSection(props: {
  title: string;
  emptyText: string;
  rows: readonly MoneyLine[];
}) {
  const total = () => props.rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <section class="grid min-w-0 gap-2">
      <header class="flex flex-wrap items-baseline justify-between gap-2">
        <h3 class="font-semibold text-forest">{props.title}</h3>
        <span class="text-sm font-semibold tabular-nums text-earth">
          {formatRupiah(total())}
        </span>
      </header>
      <ul class="min-w-0 rounded-xl border border-forest/15">
        <For
          each={props.rows}
          fallback={
            <li class="px-3 py-2 text-sm text-earth">{props.emptyText}</li>
          }
        >
          {(row) => (
            <li class="flex min-w-0 items-center justify-between gap-3 border-b border-forest/10 px-3 py-2 text-sm last:border-b-0">
              <span class="min-w-0 wrap-anywhere font-medium text-forest">
                {row.label}
              </span>
              <span class="shrink-0 tabular-nums text-earth">
                {formatRupiah(row.amount)}
              </span>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

export default function CashFlowBreakdownList(props: {
  income: readonly MoneyLine[];
  expenses: readonly MoneyLine[];
}) {
  return (
    <div class="grid min-w-0 gap-4">
      <BreakdownSection
        title="Income"
        emptyText="No income transactions in this period."
        rows={props.income}
      />
      <BreakdownSection
        title="Expenses"
        emptyText="No expense transactions in this period."
        rows={props.expenses}
      />
      <p class="text-xs leading-relaxed text-earth">
        Income and expenses sync from your transactions for this period. Manage them from Transactions on the Dashboard.
      </p>
    </div>
  );
}
