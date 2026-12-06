import { createMemo, createSignal, For, onMount, Show, type ParentProps } from "solid-js";
import { benchmarkRows } from "../../../data/plannerData";
import { formatRupiah } from "../../../utils/format";
import type { MoneyLine } from "../../../utils/planner";

export const palette = ["#286249", "#4f8a77", "#b48b45", "#526891", "#8a6385", "#607c50"];
export const cryptoColor = "#c76a15";
export const currency = formatRupiah;
export const percent = (value: number) =>
  `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value)}%`;
export const cssPercent = (value: number) => `${value}%`;
export const benchmarkPercent = (value: number) =>
  `${value >= 0 ? "+" : "−"}${Math.abs(value).toLocaleString("id-ID", { minimumFractionDigits: 1 })}%`;
export const focusClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";
export const actionClass =
  `inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-forest hover:bg-sage disabled:cursor-default disabled:text-earth ${focusClass}`;
export const textLinkClass =
  `inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm font-semibold text-forest underline underline-offset-4 hover:bg-sage ${focusClass}`;
export const subsectionHeadingClass =
  "font-cormorant text-[1.75rem] font-bold leading-tight text-forest sm:text-[2rem]";
export const sectionClass =
  "grid min-w-0 content-start gap-4 border-t border-forest/15 px-1 pt-5 sm:pt-6";
export const numberClass = "font-cormorant font-bold tabular-nums leading-none";
const billDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const formatBillDate = (value: string) => billDateFormat.format(new Date(value));

export function SectionGroup(props: ParentProps<{ label: string }>) {
  return (
    <div class="min-w-0 space-y-3 border-t border-forest/15 pt-4">
      <h3 class={subsectionHeadingClass}>{props.label}</h3>
      {props.children}
    </div>
  );
}

export function CashFlowAlluvial(props: {
  income: number;
  incomeBreakdown?: readonly MoneyLine[];
  expense: number;
  reserve: number;
  surplus: number;
}) {
  const [hoveredFlow, setHoveredFlow] = createSignal<string>();
  const [focusedFlow, setFocusedFlow] = createSignal<string>();
  const shortfall = () => Math.max(0, -props.surplus);
  const total = () => props.income + shortfall();
  const sources = () => [
    { name: "Income", value: props.income, color: "#286249", offset: 0 },
    { name: "Shortfall", value: shortfall(), color: "#a65049", offset: props.income },
  ];
  const incomeSummary = () => {
    const [income, deficit] = sources();
    return [
      ...(props.incomeBreakdown ?? []).map(({ label, amount }) => ({
        name: label,
        value: amount,
        color: income.color,
      })),
      ...(deficit.value > 0 ? [deficit] : []),
    ];
  };
  const destinations = () => [
    { name: "Expenses", value: props.expense, color: "#b58266", offset: 0 },
    { name: "Reserve", value: props.reserve, color: "#b48b45", offset: props.expense },
    {
      name: "Surplus",
      value: Math.max(0, props.surplus),
      color: "#367958",
      offset: props.expense + props.reserve,
    },
  ];
  const destinationSummary = () => {
    const [expenses, reserve, surplus] = destinations();
    return [expenses, surplus, reserve];
  };
  const outgoing = () => destinations().filter((node) => node.value > 0);
  const scale = (value: number) => (140 * value) / Math.max(1, total());
  const sourceY = (offset: number) => 8 + scale(offset);
  const destinationY = (offset: number, index: number) => sourceY(offset) + index * 12;
  const ribbons = createMemo(() =>
    outgoing().flatMap((destination, index) =>
      sources().flatMap((source) => {
        const start = Math.max(source.offset, destination.offset);
        const end = Math.min(source.offset + source.value, destination.offset + destination.value);
        if (end <= start) return [];
        const left = sourceY(start) + (source.name === "Shortfall" && props.income > 0 ? 6 : 0);
        const right = destinationY(start, index);
        const thickness = scale(end - start);
        return [
          {
            label: `${source.name} → ${destination.name}`,
            amount: end - start,
            centerY: (left + right + thickness) / 2,
            path: `M 12 ${left} C 118 ${left}, 202 ${right}, 308 ${right}
          V ${right + thickness} C 202 ${right + thickness}, 118 ${left + thickness}, 12 ${left + thickness} Z`,
            color: source.name === "Shortfall" ? source.color : destination.color,
          },
        ];
      }),
    ),
  );
  const activeFlow = () =>
    ribbons().find((ribbon) => ribbon.label === (hoveredFlow() ?? focusedFlow()));
  const flowLabels = createMemo(() => {
    const flows = ribbons();
    const gap = 30;
    let previousY = 15 - gap;
    return flows.map((ribbon, index) => {
      const ceiling = 165 - (flows.length - index - 1) * gap;
      const y = Math.min(ceiling, Math.max(ribbon.centerY, previousY + gap));
      previousY = y;
      return { ...ribbon, y };
    });
  });

  return (
    <figure class="min-w-0">
      <figcaption class="sr-only">Monthly cash flow, in rupiah</figcaption>
      <div class="mb-2 flex flex-wrap items-baseline gap-x-2 pl-1">
        <span class="text-sm font-medium text-earth">Total income</span>
        <strong class="wrap-anywhere text-lg font-bold tabular-nums text-forest sm:text-xl">
          {currency(props.income)}
        </strong>
      </div>
      <Show
        when={total() > 0}
        fallback={
          <p class="rounded-lg bg-sage px-4 py-5 text-sm text-forest">
            Add income, expenses, or a reserve to see the cash flow.
          </p>
        }
      >
        <div
          class="relative"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setHoveredFlow(undefined);
              setFocusedFlow(undefined);
            }
          }}
        >
          <div class="relative">
            <svg viewBox="0 0 320 180" preserveAspectRatio="none" class="h-40 w-full sm:h-48">
              <For each={ribbons()}>
                {(ribbon) => (
                  <svg
                    role="img"
                    aria-label={`${ribbon.label}: ${currency(ribbon.amount)}`}
                    tabindex={0}
                    overflow="visible"
                    fill-opacity={activeFlow() === ribbon ? 0.85 : activeFlow() ? 0.22 : 0.44}
                    class="cursor-default focus-visible:outline-2 focus-visible:outline-forest"
                    onPointerEnter={() => setHoveredFlow(ribbon.label)}
                    onPointerLeave={() => setHoveredFlow(undefined)}
                    onFocus={() => setFocusedFlow(ribbon.label)}
                    onBlur={() => setFocusedFlow(undefined)}
                  >
                    <path d={ribbon.path} fill={ribbon.color} />
                  </svg>
                )}
              </For>
              <g>
                <For each={sources().filter((node) => node.value > 0)}>
                  {(node) => (
                    <rect
                      x="3"
                      y={
                        sourceY(node.offset) +
                        (node.name === "Shortfall" && props.income > 0 ? 6 : 0)
                      }
                      width="9"
                      height={scale(node.value)}
                      fill={node.color}
                    />
                  )}
                </For>
                <For each={outgoing()}>
                  {(node, index) => (
                    <rect
                      x="308"
                      y={destinationY(node.offset, index())}
                      width="9"
                      height={scale(node.value)}
                      fill={node.color}
                    />
                  )}
                </For>
                <For each={flowLabels()}>
                  {(label) => (
                    <Show when={Math.abs(label.y - label.centerY) > 8}>
                      <path
                        d={`M 160 ${label.centerY} V ${label.y}`}
                        stroke={label.color}
                        stroke-width="1.5"
                        fill="none"
                      />
                    </Show>
                  )}
                </For>
              </g>
            </svg>
            <div aria-hidden="true" class="pointer-events-none absolute inset-0">
              <For each={flowLabels()}>
                {(label) => (
                  <span
                    class="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md border border-forest/15 bg-white/95 px-2.5 py-0.5 text-base font-bold leading-tight text-forest tabular-nums sm:text-lg"
                    style={{ top: cssPercent((label.y / 180) * 100) }}
                  >
                    {currency(label.amount)}
                  </span>
                )}
              </For>
            </div>
            <Show when={activeFlow()}>
              {(flow) => (
                <div
                  aria-hidden="true"
                  class="pointer-events-none absolute right-2 top-2 max-w-[calc(100%-1rem)] rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm text-forest shadow-md"
                >
                  <p>{flow().label}</p>
                  <p class="font-bold tabular-nums">{currency(flow().amount)}</p>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>
      <div class="mt-3 grid grid-cols-2 gap-3 border-t border-forest/15 pt-3 sm:gap-5">
        <For
          each={[
            {
              label: "Income & shortfall",
              nodes: incomeSummary(),
            },
            { label: "Expenses, surplus & reserve", nodes: destinationSummary() },
          ]}
        >
          {(group) => (
            <dl aria-label={group.label} class="grid content-start gap-2">
              <For each={group.nodes}>
                {(node) => (
                  <div class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                    <dt class="inline-flex items-center gap-1.5 text-sm text-earth">
                      <span
                        aria-hidden="true"
                        class="size-2 shrink-0 rounded-full"
                        style={{ "background-color": node.color }}
                      />
                      {node.name}
                    </dt>
                    <dd class="wrap-anywhere text-sm font-semibold tabular-nums text-forest">
                      {currency(node.value)}
                    </dd>
                  </div>
                )}
              </For>
            </dl>
          )}
        </For>
      </div>
      <Show when={shortfall() > 0}>
        <p class="mt-2 text-sm text-earth">
          Red shows expenses or reserves that income doesn’t cover.
        </p>
      </Show>
    </figure>
  );
}

export type ChartBar = { label: string; value: number; display: string; color?: string };

export function BarRows(props: { rows: ChartBar[] }) {
  const maximum = () => Math.max(1, ...props.rows.map((row) => row.value));
  const minimum = () => Math.min(0, ...props.rows.map((row) => row.value));
  const scale = (value: number) => (value / (maximum() - minimum())) * 100;
  return (
    <dl class="grid gap-2.5">
      <For each={props.rows}>
        {(row) => (
          <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
            <dt class="min-w-0 wrap-anywhere text-earth">{row.label}</dt>
            <dd class="contents">
              <span class="font-semibold tabular-nums text-forest">{row.display}</span>
              <span aria-hidden="true" class="relative col-span-2 h-2 rounded-full bg-sage">
                <span
                  class="absolute h-2 rounded-full"
                  style={{
                    left: cssPercent(scale(Math.min(row.value, 0) - minimum())),
                    width: cssPercent(scale(Math.abs(row.value))),
                    "background-color": row.color ?? (row.value < 0 ? "#a65049" : palette[0]),
                  }}
                />
              </span>
            </dd>
          </div>
        )}
      </For>
    </dl>
  );
}

export function BenchmarkColumns(props: { rows: ChartBar[]; period: string }) {
  const highestReturn = () => Math.max(...props.rows.map((row) => row.value));
  const maximum = () => Math.max(0, highestReturn());
  const minimum = () => Math.min(0, ...props.rows.map((row) => row.value));
  const scale = (value: number) => cssPercent((value / (maximum() - minimum() || 1)) * 100);
  const zero = () => scale(-minimum());
  const columns = () => `repeat(${props.rows.length}, minmax(0, 1fr))`;

  return (
    <figure id="historical-benchmark-chart" class="min-w-0 px-3 py-4 sm:px-4">
      <figcaption class="mb-4 text-sm font-semibold text-forest">{props.period}</figcaption>
      <div aria-hidden="true" class="relative ml-7">
        <div class="absolute inset-x-0 z-10 border-t border-forest/40" style={{ bottom: zero() }}>
          <span class="absolute right-full -translate-y-1/2 pr-1.5 text-xs text-earth">0%</span>
        </div>
        <div class="grid h-40 gap-2 sm:h-48" style={{ "grid-template-columns": columns() }}>
          <For each={props.rows}>
            {(row) => (
              <div class="relative">
                <div
                  class="absolute inset-x-0 mx-auto w-3/4 max-w-12"
                  classList={{
                    "rounded-t-md": row.value >= 0,
                    "rounded-b-md": row.value < 0,
                  }}
                  style={{
                    bottom: scale(Math.min(row.value, 0) - minimum()),
                    height: scale(Math.abs(row.value)),
                    "background-color": row.color ?? (row.value < 0 ? "#a65049" : palette[0]),
                  }}
                />
              </div>
            )}
          </For>
        </div>
      </div>
      <dl
        class="ml-7 mt-3 grid gap-2 text-center"
        style={{ "grid-template-columns": columns() }}
      >
        <For each={props.rows}>
          {(row) => (
            <div
              class="min-w-0 rounded-md px-0.5 py-1"
              classList={{
                "bg-[#ccdfd1] ring-1 ring-inset ring-forest/15": row.value === highestReturn(),
              }}
            >
              <dt class="wrap-anywhere text-xs font-medium text-earth">{row.label}</dt>
              <dd class="wrap-anywhere text-xs font-semibold tabular-nums text-forest sm:text-sm">
                {row.display}
                <Show when={row.value === highestReturn()}>
                  <span class="sr-only"> Highest return</span>
                </Show>
              </dd>
            </div>
          )}
        </For>
      </dl>
    </figure>
  );
}

export function BenchmarkPeriodList(props: {
  selected: number;
  onSelect: (index: number) => void;
}) {
  let list!: HTMLUListElement;
  onMount(() => {
    const selected = list.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (selected)
      list.scrollTop = selected.offsetTop - (list.clientHeight - selected.clientHeight) / 2;
  });

  return (
    <div
      role="group"
      aria-label="Benchmark period"
      class="min-w-0 border-b border-[#233c31] bg-[#344f42] @min-[30rem]:border-b-0 @min-[30rem]:border-r"
    >
      <p class="border-b border-white/10 bg-[#263f34] px-3 py-2 text-xs font-semibold text-[#dfebe1]">
        Period
      </p>
      <ul
        ref={list}
        class="relative max-h-36 space-y-1 overflow-y-auto overscroll-y-contain p-2 [scrollbar-color:#819d8c_transparent] [scrollbar-width:thin] @min-[30rem]:max-h-60"
      >
        <For each={benchmarkRows}>
          {(row, index) => (
            <li>
              <button
                type="button"
                aria-pressed={props.selected === index()}
                aria-controls="historical-benchmark-chart"
                class="min-h-11 w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-sm font-medium leading-snug text-[#f0f6f1] hover:bg-white/10 aria-pressed:bg-[#c9dfcf] aria-pressed:font-semibold aria-pressed:text-[#203a2d] aria-pressed:hover:bg-[#c9dfcf] focus-visible:outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-[#b1cabc] aria-pressed:focus-visible:outline-forest"
                onClick={() => props.onSelect(index())}
              >
                {row.period}
              </button>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
