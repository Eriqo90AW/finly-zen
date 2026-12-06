import { Show, type JSX } from "solid-js";
import { cssPercent, currency, numberClass, percent, subsectionHeadingClass } from "./PlannerCharts";

export interface MonthlySurplusCardProps {
  editButton?: JSX.Element;
  available: number;
  emergencyContribution: number;
  contribution: number;
  requestedContribution: number;
  savingsBalance: number;
  target: number;
  fundProgress: number;
}

export default function MonthlySurplusCard(props: MonthlySurplusCardProps) {
  const share = (amount: number) => (props.available > 0 ? (amount / props.available) * 100 : 0);
  const clampedProgress = () =>
    props.target > 0
      ? Math.max(0, Math.min(100, (props.savingsBalance / props.target) * 100))
      : 0;

  return (
    <section
      aria-labelledby="scenario-split"
      class="relative group/editor grid min-w-0 content-start gap-3 self-center rounded-2xl border border-ochre/25 bg-gradient-to-br from-cream via-[#fcf6ec] to-sand p-4 shadow-premium sm:p-5"
    >
      {props.editButton}
      <header class="pr-10">
        <h3 id="scenario-split" class={subsectionHeadingClass}>
          Monthly surplus
        </h3>
      </header>

      <div class="relative overflow-hidden rounded-xl border border-forest/20 bg-gradient-to-br from-forest via-[#1f5a38] to-slate-indigo-dark px-4 py-3 text-cream shadow-[0_8px_24px_rgba(26,77,46,0.16)]">
        <p class="text-xs font-medium text-cream/75">
          Available to save and invest each month
        </p>
        <p
          class={`${numberClass} mt-1 wrap-anywhere text-[clamp(1.9rem,4vw,2.55rem)] tracking-tight text-cream`}
        >
          {currency(props.available)}
        </p>
      </div>

      <div class="grid gap-2.5">
        <div
          aria-hidden="true"
          class="flex h-2 gap-0.5 overflow-hidden rounded-full bg-forest/10"
        >
          <Show when={props.emergencyContribution > 0}>
            <span
              class="h-full rounded-full bg-ochre transition-all duration-300"
              style={{ width: cssPercent(share(props.emergencyContribution)) }}
            />
          </Show>
          <Show when={props.contribution > 0}>
            <span
              class="h-full rounded-full bg-slate-indigo transition-all duration-300"
              style={{ width: cssPercent(share(props.contribution)) }}
            />
          </Show>
        </div>

        <dl class="grid grid-cols-2 gap-2.5 text-sm wrap-anywhere">
          <div class="rounded-xl border border-ochre/25 bg-ochre/12 px-3 py-2">
            <dt class="flex items-center gap-1.5 text-xs font-medium text-cedar-dark">
              <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-ochre" />
              Savings · {Math.round(share(props.emergencyContribution))}%
            </dt>
            <dd class="mt-0.5 font-semibold tabular-nums text-near-black">
              {currency(props.emergencyContribution)}
            </dd>
          </div>
          <div class="rounded-xl border border-slate-indigo/20 bg-slate-indigo/10 px-3 py-2">
            <dt class="flex items-center gap-1.5 text-xs font-medium text-slate-indigo-dark">
              <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-slate-indigo" />
              Portfolio · {Math.round(share(props.contribution))}%
            </dt>
            <dd class="mt-0.5 font-semibold tabular-nums text-near-black">
              {currency(props.contribution)}
            </dd>
          </div>
        </dl>

        <Show when={props.contribution < props.requestedContribution}>
          <p
            role="status"
            class="rounded-xl border border-ochre/25 bg-ochre/12 px-3 py-2 text-xs font-medium text-cedar-dark"
          >
            Available surplus funds {currency(props.contribution)} of your{" "}
            {currency(props.requestedContribution)} portfolio plan.
          </p>
        </Show>
      </div>

      <div class="grid gap-1.5 rounded-xl border border-forest/12 bg-cream/80 px-3 py-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="font-medium text-earth">Savings target</span>
          <strong class="inline-flex items-center rounded-full bg-ochre/20 px-2 py-0.5 font-semibold tabular-nums text-ochre-dark">
            {percent(props.fundProgress)}
          </strong>
        </div>
        <div
          role="progressbar"
          aria-label="Savings progress"
          aria-valuemin={0}
          aria-valuemax={props.target || 1}
          aria-valuenow={Math.max(0, Math.min(props.savingsBalance, props.target))}
          class="h-2 w-full overflow-hidden rounded-full bg-forest/10"
        >
          <div
            class="h-full rounded-full bg-gradient-to-r from-ochre to-forest transition-all duration-300"
            style={{ width: cssPercent(clampedProgress()) }}
          />
        </div>
        <p class="text-xs tabular-nums text-earth">
          <strong class="font-semibold text-near-black">{currency(props.savingsBalance)}</strong>{" "}
          of {currency(props.target)}
        </p>
      </div>
    </section>
  );
}
