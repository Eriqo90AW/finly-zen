import { For, Show, type JSX } from "solid-js";
import { cssPercent, currency, numberClass, percent, subsectionHeadingClass } from "./PlannerCharts";

export interface AnnualReturnCardProps {
  editButton?: JSX.Element;
  annualReturn: number;
  totalReturnCapital: number;
  savingsRate: number;
  savingsReturn: number;
  portfolioReturnRate: number;
  portfolioReturn: number;
  balanceReturn: number;
}

export default function AnnualReturnCard(props: AnnualReturnCardProps) {
  const isNegative = () => props.annualReturn < 0;
  const blendedYield = () =>
    props.totalReturnCapital > 0 ? (props.annualReturn / props.totalReturnCapital) * 100 : 0;

  const rows = () => [
    {
      label: `Savings target · ${percent(props.savingsRate)}`,
      value: props.savingsReturn,
      display: currency(props.savingsReturn),
      colorClass: props.savingsReturn < 0 ? "bg-terracotta" : "bg-ochre",
      valueClass: props.savingsReturn < 0 ? "text-terracotta-dark" : "text-near-black",
    },
    {
      label: `Portfolio · ${percent(props.portfolioReturnRate)}`,
      value: props.portfolioReturn,
      display: currency(props.portfolioReturn),
      colorClass: props.portfolioReturn < 0 ? "bg-terracotta" : "bg-slate-indigo",
      valueClass: props.portfolioReturn < 0 ? "text-terracotta-dark" : "text-near-black",
    },
  ];

  const maximum = () => Math.max(1, ...rows().map((row) => row.value));
  const minimum = () => Math.min(0, ...rows().map((row) => row.value));
  const scale = (value: number) => (value / (maximum() - minimum())) * 100;

  return (
    <section
      aria-labelledby="scenario-returns"
      class="relative group/editor flex min-w-0 flex-col justify-between gap-5 rounded-2xl border border-forest/12 bg-cream p-5 shadow-premium sm:p-6"
    >
      {props.editButton}
      <div class="grid gap-4">
        <header class="pr-10">
          <h3 id="scenario-returns" class={subsectionHeadingClass}>
            Illustrative annual return
          </h3>
        </header>

        <div
          data-testid="annual-return-highlight"
          class="relative overflow-hidden rounded-xl border px-4 py-4 transition-colors"
          classList={{
            "border-slate-indigo-dark/25 bg-gradient-to-br from-slate-indigo-dark via-slate-indigo to-forest text-cream shadow-[0_8px_24px_rgba(26,52,64,0.16)]":
              !isNegative(),
            "border-terracotta-dark/25 bg-gradient-to-br from-terracotta-dark to-mulberry-dark text-cream shadow-[0_8px_24px_rgba(130,60,34,0.16)]":
              isNegative(),
          }}
        >
          <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-cream/70">
            Projected yearly yield
          </p>
          <p class="mt-1.5 flex max-w-full flex-wrap items-baseline gap-x-1.5">
            <span class={`${numberClass} wrap-anywhere text-3xl tracking-tight text-cream sm:text-[2.45rem]`}>
              {currency(props.annualReturn)}
            </span>
            <span class="font-outfit text-sm font-medium text-cream/75">/ year</span>
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-cream/15 pt-2.5 text-xs">
            <Show
              when={props.totalReturnCapital > 0}
              fallback={
                <span class="text-cream/75">
                  Set portfolio capital or a savings target to see the annual return percentage.
                </span>
              }
            >
              <span
                class="inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold tabular-nums"
                classList={{
                  "border-ochre/40 bg-ochre/20 text-sand": !isNegative(),
                  "border-cream/25 bg-cream/15 text-cream": isNegative(),
                }}
              >
                {percent(blendedYield())}
              </span>
              <span class="text-cream/80 tabular-nums">
                of {currency(props.totalReturnCapital)}
              </span>
            </Show>
          </div>
        </div>

        <dl class="grid gap-3.5 pt-1">
          <For each={rows()}>
            {(row) => (
              <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm">
                <dt class="flex min-w-0 items-center gap-2 text-earth">
                  <span aria-hidden="true" class={`size-2.5 shrink-0 rounded-full ${row.colorClass}`} />
                  <span class="wrap-anywhere font-medium">{row.label}</span>
                </dt>
                <dd class="contents">
                  <span class={`font-semibold tabular-nums ${row.valueClass}`}>{row.display}</span>
                  <span aria-hidden="true" class="relative col-span-2 h-2.5 overflow-hidden rounded-full bg-forest/8">
                    <span
                      class={`absolute h-2.5 rounded-full transition-all duration-300 ${row.colorClass}`}
                      style={{
                        left: cssPercent(scale(Math.min(row.value, 0) - minimum())),
                        width: cssPercent(scale(Math.abs(row.value))),
                      }}
                    />
                  </span>
                </dd>
              </div>
            )}
          </For>
        </dl>
      </div>

      <div class="rounded-xl border border-ochre/20 bg-sand/75 px-3.5 py-2.5">
        <p class="flex items-center gap-2 text-xs font-medium tabular-nums text-cedar-dark">
          <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full bg-ochre" />
          At current savings balance · {currency(props.balanceReturn)}/year
        </p>
      </div>
    </section>
  );
}
