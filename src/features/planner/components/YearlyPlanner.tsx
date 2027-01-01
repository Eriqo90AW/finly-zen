import { createMemo, createSignal, For, Show } from "solid-js";
import { DatePeriodSchema } from "../../../lib/preferencesValidation";
import { state } from "../../../store";
import type { DatePeriod } from "../../../types";
import { getLocalYmd, getYearPeriodRanges } from "../../../utils/date";
import type { MoneyLine } from "../../../utils/planner";
import { readPlannerLedger } from "../data/plannerLedgerReaders";
import { aggregateYearlyLedger } from "../model/yearlyLedger";
import { actionClass, currency, focusClass, formatBillDate, sectionClass, subsectionHeadingClass } from "./PlannerCharts";
import { YearlyLedgerCharts } from "./YearlyLedgerCharts";

const dateLabel = (date: Date) => formatBillDate(getLocalYmd(date));
const rate = (value: number | null) =>
  value === null ? "—" : value.toLocaleString("en-GB", { style: "percent", maximumFractionDigits: 1 });

function CategoryTotals(props: { title: string; rows: MoneyLine[] }) {
  return (
    <section class={sectionClass}>
      <h3 class={subsectionHeadingClass}>{props.title}</h3>
      <Show when={props.rows.length > 0} fallback={<p class="text-sm text-earth">No activity</p>}>
        <dl class="divide-y divide-forest/10">
          <For each={props.rows}>
            {row => (
              <div class="flex items-baseline justify-between gap-3 py-2 text-sm">
                <dt class="break-words">{row.label}</dt>
                <dd class="shrink-0 tabular-nums">{currency(row.amount)}</dd>
              </div>
            )}
          </For>
        </dl>
      </Show>
    </section>
  );
}

export default function YearlyPlanner() {
  const [year, setYear] = createSignal(new Date(state.ui.currentMonth).getFullYear());
  const [breakdown, setBreakdown] = createSignal<DatePeriod>(state.ui.datePeriod);
  const ledger = createMemo(readPlannerLedger);
  const availableYears = createMemo(() => {
    const current = new Date().getFullYear();
    let first = Math.min(current, year());
    let last = Math.max(current + 1, year());
    const snapshot = ledger();
    if (snapshot.status === "ready") {
      for (const row of snapshot.transactions) {
        const transactionYear = new Date(row.date).getFullYear();
        if (!Number.isFinite(transactionYear)) continue;
        first = Math.min(first, transactionYear);
        last = Math.max(last, transactionYear + 1);
      }
    }
    return Array.from({ length: last - first + 1 }, (_, index) => last - index);
  });
  const ranges = createMemo(() => getYearPeriodRanges(year(), breakdown()));
  const report = createMemo(() => {
    const snapshot = ledger();
    if (snapshot.status === "ready") return aggregateYearlyLedger(snapshot.transactions, year(), breakdown());
  });
  const message = () => {
    const snapshot = ledger();
    return snapshot.status === "error" ? snapshot.message : snapshot.status === "ready" ? snapshot.warning : undefined;
  };
  const retry = () => {
    const snapshot = ledger();
    if (snapshot.status !== "loading") snapshot.retry?.();
  };
  const fieldClass = `min-h-11 rounded-lg border border-forest/20 bg-white px-3 text-sm font-semibold text-forest ${focusClass}`;

  return (
    <div class="grid gap-4 pb-16 text-forest">
      <section class={sectionClass} aria-label="Yearly reporting range">
        <div class="flex flex-wrap gap-3">
          <label class="grid gap-1 text-sm">Year
            <select class={fieldClass} value={year()} onChange={event => setYear(Number(event.currentTarget.value))}>
              <For each={availableYears()}>{option => <option value={option}>{option}</option>}</For>
            </select>
          </label>
          <label class="grid gap-1 text-sm">Breakdown
            <select class={fieldClass} value={breakdown()} onChange={event => {
              const parsed = DatePeriodSchema.safeParse(event.currentTarget.value);
              if (parsed.success) setBreakdown(parsed.data);
            }}>
              <option value="1-30">Calendar months</option>
              <option value="21-20">21st–20th</option>
              <option value="25-25">26th–25th</option>
            </select>
          </label>
        </div>
        <p class="text-sm text-earth" aria-live="polite">
          {dateLabel(ranges()[0].start)} – {dateLabel(ranges()[11].end)}
        </p>
      </section>

      <Show when={message()}>
        <div role="alert" class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sand p-3 text-sm">
          <span>{message()}</span>
          <button type="button" class={actionClass} onClick={retry}>Retry</button>
        </div>
      </Show>
      <Show when={ledger().status === "loading"}>
        <p role="status" class="rounded-xl bg-sage p-3 text-sm">Loading transactions…</p>
      </Show>

      <Show when={report()}>
        {data => (
          <>
            <dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <For each={[
                { label: "Income", value: currency(data().totals.income) },
                { label: "Expenses", value: currency(data().totals.expenses) },
                { label: "Net savings", value: currency(data().totals.net) },
                { label: "Savings rate", value: rate(data().totals.savingsRate) },
              ]}>
                {metric => (
                  <div class="min-w-0 rounded-xl border border-forest/10 bg-white p-3 sm:p-4">
                    <dt class="text-sm text-earth">{metric.label}</dt>
                    <dd class="break-words font-cormorant text-xl font-bold tabular-nums sm:text-3xl">{metric.value}</dd>
                  </div>
                )}
              </For>
            </dl>
            <YearlyLedgerCharts periods={data().periods} />
            <div class="grid gap-4 sm:grid-cols-2">
              <CategoryTotals title="Expense categories" rows={data().expenseCategories} />
              <CategoryTotals title="Income categories" rows={data().incomeCategories} />
            </div>
            <section class={sectionClass}>
              <h3 id="yearly-periods" class={subsectionHeadingClass}>Period breakdown</h3>
              <div class="overflow-x-auto">
                <table aria-labelledby="yearly-periods" class="w-full whitespace-nowrap text-left text-sm tabular-nums">
                  <thead class="bg-sage">
                    <tr>
                      <For each={["Period", "Income", "Expenses", "Net savings", "Savings rate"]}>
                        {(heading, index) => <th scope="col" class="px-3 py-2" classList={{ "text-right": index() > 0 }}>{heading}</th>}
                      </For>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-forest/10">
                    <For each={data().periods}>
                      {period => (
                        <tr>
                          <th scope="row" class="px-3 py-2 font-medium">{dateLabel(period.start)} – {dateLabel(period.end)}</th>
                          <td class="px-3 py-2 text-right">{currency(period.income)}</td>
                          <td class="px-3 py-2 text-right">{currency(period.expenses)}</td>
                          <td class="px-3 py-2 text-right">{currency(period.net)}</td>
                          <td class="px-3 py-2 text-right">{rate(period.savingsRate)}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                  <tfoot class="bg-sage font-semibold">
                    <tr>
                      <th scope="row" class="px-3 py-2">Annual total</th>
                      <td class="px-3 py-2 text-right">{currency(data().totals.income)}</td>
                      <td class="px-3 py-2 text-right">{currency(data().totals.expenses)}</td>
                      <td class="px-3 py-2 text-right">{currency(data().totals.net)}</td>
                      <td class="px-3 py-2 text-right">{rate(data().totals.savingsRate)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </>
        )}
      </Show>
    </div>
  );
}
