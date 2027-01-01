import { For } from "solid-js";
import type { aggregateYearlyLedger } from "../model/yearlyLedger";
import { currency, sectionClass, subsectionHeadingClass } from "./PlannerCharts";

type Periods = ReturnType<typeof aggregateYearlyLedger>["periods"];
const shortMonth = (date: Date) => date.toLocaleDateString("en-GB", { month: "short" });

export function YearlyLedgerCharts(props: { periods: Periods }) {
  const cashPeak = () => Math.max(1, ...props.periods.map(p => Math.max(p.income, p.expenses)));
  const netPeak = () => Math.max(1, ...props.periods.map(p => Math.abs(p.net)));

  return (
    <div class="grid gap-4 lg:grid-cols-2">
      <figure class={sectionClass}>
        <figcaption class={subsectionHeadingClass}>Income versus expenses</figcaption>
        <div class="flex gap-4 text-xs text-earth">
          <span><span class="mr-1 inline-block size-2 rounded-sm bg-forest" />Income</span>
          <span><span class="mr-1 inline-block size-2 rounded-sm bg-terracotta" />Expenses</span>
        </div>
        <div class="grid grid-cols-12 gap-1 text-center" aria-hidden="true">
          <For each={props.periods}>
            {period => (
              <div title={`${shortMonth(period.end)} · ${currency(period.income)} income · ${currency(period.expenses)} expenses`}>
                <div class="flex h-32 items-end justify-center gap-px border-b border-forest/20">
                  <span class="w-2/5 rounded-t-sm bg-forest" style={{ height: `${period.income / cashPeak() * 100}%` }} />
                  <span class="w-2/5 rounded-t-sm bg-terracotta" style={{ height: `${period.expenses / cashPeak() * 100}%` }} />
                </div>
                <div class="mt-1 text-[9px] text-earth sm:text-[11px]">{shortMonth(period.end)}</div>
              </div>
            )}
          </For>
        </div>
      </figure>
      <figure class={sectionClass}>
        <figcaption class={subsectionHeadingClass}>Net savings trend</figcaption>
        <div class="flex gap-4 text-xs text-earth">
          <span>Positive above zero</span><span>Negative below zero</span>
        </div>
        <div class="grid grid-cols-12 gap-1 text-center" aria-hidden="true">
          <For each={props.periods}>
            {period => (
              <div title={`${shortMonth(period.end)} · ${currency(period.net)} net savings`}>
                <div class="relative h-32">
                  <div class="absolute inset-x-0 top-1/2 border-t border-forest/25" />
                  <span
                    class="absolute left-1/4 w-1/2 rounded-sm"
                    classList={{
                      "bottom-1/2 bg-forest": period.net >= 0,
                      "top-1/2 bg-terracotta": period.net < 0,
                    }}
                    style={{ height: `${Math.abs(period.net) / netPeak() * 50}%` }}
                  />
                </div>
                <div class="mt-1 text-[9px] text-earth sm:text-[11px]">{shortMonth(period.end)}</div>
              </div>
            )}
          </For>
        </div>
      </figure>
    </div>
  );
}
