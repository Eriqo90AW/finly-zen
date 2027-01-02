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
export const benchmarkPercent = (value: number | null) =>
  value === null
    ? "N/A"
    : `${value >= 0 ? "+" : "−"}${Math.abs(value).toLocaleString("id-ID", { minimumFractionDigits: 1 })}%`;
export const focusClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";
export const actionClass =
  `inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-forest hover:bg-sage disabled:cursor-default disabled:text-earth ${focusClass}`;
export const textLinkClass =
  `inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm font-semibold text-forest underline underline-offset-4 hover:bg-sage ${focusClass}`;
export const subsectionHeadingClass =
  "font-cormorant text-[1.75rem] font-bold leading-tight text-forest sm:text-[2rem]";
export const sectionClass =
  "grid min-w-0 grid-cols-1 content-start gap-4 border-t border-forest/15 pt-5 sm:pt-6";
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
    { name: "Income", value: props.income, color: "#1a4d2e", offset: 0 },
    { name: "Shortfall", value: shortfall(), color: "#d47b5a", offset: props.income },
  ];
  const incomeDotPalette = ["#1a4d2e", "#2d7d46", "#52c278"];
  const incomeSummary = () => {
    const [, deficit] = sources();
    return [
      ...(props.incomeBreakdown ?? []).map(({ label, amount }, index) => ({
        name: label,
        value: amount,
        color: incomeDotPalette[index % incomeDotPalette.length],
      })),
      ...(deficit.value > 0 ? [deficit] : []),
    ];
  };
  const destinations = () => [
    { name: "Expenses", value: props.expense, color: "#d47b5a", offset: 0 },
    { name: "Reserve", value: props.reserve, color: "#c29b38", offset: props.expense },
    {
      name: "Surplus",
      value: Math.max(0, props.surplus),
      color: "#2c5364",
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
    <figure class="flex min-w-0 flex-1 flex-col justify-between gap-3">
      <figcaption class="sr-only">Monthly cash flow, in rupiah</figcaption>
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-indigo-dark/20 bg-gradient-to-r from-slate-indigo-dark to-slate-indigo px-4 py-2.5 text-cream shadow-xs">
        <span class="text-xs font-semibold uppercase tracking-[0.12em] text-cream/80">
          Total income
        </span>
        <strong class="font-cormorant wrap-anywhere text-2xl font-bold leading-none tabular-nums text-cream sm:text-[1.7rem]">
          {currency(props.income)}
        </strong>
      </div>
      <Show
        when={total() > 0}
        fallback={
          <p class="rounded-xl border border-forest/12 bg-cream/75 px-4 py-5 text-sm text-earth">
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
            <svg viewBox="0 0 320 180" preserveAspectRatio="none" class="h-40 w-full sm:h-44">
              <For each={ribbons()}>
                {(ribbon) => (
                  <svg
                    role="img"
                    aria-label={`${ribbon.label}: ${currency(ribbon.amount)}`}
                    tabindex={0}
                    overflow="visible"
                    fill-opacity={activeFlow() === ribbon ? 0.78 : activeFlow() ? 0.16 : 0.4}
                    class="cursor-default transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-forest"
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
                      rx="3"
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
                      rx="3"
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
                    class="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-forest/15 bg-cream/95 px-3 py-1 text-sm font-bold leading-tight text-near-black shadow-sm tabular-nums sm:text-base"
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
                  class="pointer-events-none absolute right-2 top-2 max-w-[calc(100%-1rem)] rounded-lg border border-forest/15 bg-cream px-3 py-2 text-sm text-near-black shadow-md"
                >
                  <p class="text-xs font-medium text-earth">{flow().label}</p>
                  <p class="font-bold tabular-nums text-forest">{currency(flow().amount)}</p>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>
      <div class="grid gap-2.5 sm:grid-cols-2">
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
            <dl
              aria-label={group.label}
              class="grid content-start gap-1.5 rounded-xl border border-ochre/20 bg-cream px-3.5 py-2.5"
            >
              <For each={group.nodes}>
                {(node) => (
                  <div class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                    <dt class="inline-flex items-center gap-2 text-xs font-medium text-earth sm:text-sm">
                      <span
                        aria-hidden="true"
                        class="size-2 shrink-0 rounded-full"
                        style={{ "background-color": node.color }}
                      />
                      {node.name}
                    </dt>
                    <dd class="wrap-anywhere text-xs font-semibold tabular-nums text-near-black sm:text-sm">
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
        <p class="rounded-xl border border-terracotta/25 bg-terracotta/12 px-3.5 py-2 text-xs font-medium text-terracotta-dark">
          Terracotta shows expenses or reserves that income doesn’t cover.
        </p>
      </Show>
    </figure>
  );
}

export type ChartBar = { label: string; value: number; display: string; color?: string };

export function BarRows(props: { rows: ChartBar[]; cumulative?: boolean; scaleMax?: number }) {
  const maximum = () => Math.max(1, ...props.rows.map((row) => row.value));
  const minimum = () => Math.min(0, ...props.rows.map((row) => row.value));
  const scale = (value: number) => (value / (maximum() - minimum())) * 100;

  const cumulativeMetrics = createMemo(() => {
    let offset = 0;
    const rows = props.rows.map((row) => {
      const positiveValue = Math.max(0, row.value);
      const resolvedColor = row.color ?? (row.value < 0 ? "#a65049" : palette[0]);
      const item = { ...row, offset, positiveValue, resolvedColor };
      offset += positiveValue;
      return item;
    });
    const denominator = Math.max(props.scaleMax ?? 100, offset, 1);
    return { rows, denominator };
  });

  const displayRows = createMemo(() => {
    if (props.cumulative) {
      const { rows, denominator } = cumulativeMetrics();
      return rows.map((row, index) => ({
        ...row,
        color: row.resolvedColor,
        leftPercent: (row.offset / denominator) * 100,
        widthPercent: (row.positiveValue / denominator) * 100,
        carriedSegments: rows
          .slice(0, index)
          .filter((prev) => prev.positiveValue > 0)
          .map((prev) => ({
            leftPercent: (prev.offset / denominator) * 100,
            widthPercent: (prev.positiveValue / denominator) * 100,
            color: prev.resolvedColor,
          })),
      }));
    }
    return props.rows.map((row) => ({
      ...row,
      color: row.color ?? (row.value < 0 ? "#a65049" : palette[0]),
      leftPercent: scale(Math.min(row.value, 0) - minimum()),
      widthPercent: scale(Math.abs(row.value)),
      carriedSegments: [] as Array<{ leftPercent: number; widthPercent: number; color: string }>,
    }));
  });

  return (
    <dl class="grid gap-2.5">
      <For each={displayRows()}>
        {(row) => (
          <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
            <dt class="min-w-0 wrap-anywhere text-earth">{row.label}</dt>
            <dd class="contents">
              <span class="font-semibold tabular-nums text-forest">{row.display}</span>
              <span
                aria-hidden="true"
                class="relative col-span-2 h-2 overflow-hidden rounded-full bg-forest/10"
              >
                <For each={row.carriedSegments}>
                  {(segment) => (
                    <span
                      data-bar-carried=""
                      class="absolute top-0 h-2 border-r border-page-bg/60 opacity-60"
                      style={{
                        left: cssPercent(segment.leftPercent),
                        width: cssPercent(segment.widthPercent),
                        "background-color": segment.color,
                      }}
                    />
                  )}
                </For>
                <span
                  data-bar-segment=""
                  class="absolute top-0 h-2"
                  classList={{
                    "rounded-full": !props.cumulative,
                    "rounded-r-full": !!props.cumulative,
                  }}
                  style={{
                    left: cssPercent(row.leftPercent),
                    width: cssPercent(row.widthPercent),
                    "background-color": row.color,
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

type BenchmarkBar = { label: string; value: number | null; display: string; color?: string };

export function BenchmarkColumns(props: { rows: BenchmarkBar[]; period: string }) {
  const numericValues = () =>
    props.rows.map((row) => row.value).filter((value): value is number => value !== null);
  const hasData = () => numericValues().length > 0;
  const highestReturn = () => (hasData() ? Math.max(...numericValues()) : null);
  const maximum = () => (hasData() ? Math.max(0, ...numericValues()) : 0);
  const minimum = () => (hasData() ? Math.min(0, ...numericValues()) : 0);
  const isHighest = (value: number | null) =>
    value !== null && highestReturn() !== null && value === highestReturn();
  const scale = (value: number) => cssPercent((value / (maximum() - minimum() || 1)) * 100);
  const zero = () => scale(-minimum());
  const columns = () => `repeat(${props.rows.length}, minmax(0, 1fr))`;

  return (
    <figure id="historical-benchmark-chart" class="min-w-0 px-3 py-4 sm:px-4">
      <figcaption class="mb-4 text-sm font-semibold text-forest">{props.period}</figcaption>
      <Show
        when={hasData()}
        fallback={
          <div class="flex h-40 items-center justify-center rounded-lg border border-dashed border-forest/20 bg-sage/20 px-4 text-center sm:h-48">
            <p class="text-sm font-medium text-earth">
              Return data for {props.period} is not available yet.
            </p>
          </div>
        }
      >
        <div aria-hidden="true" class="relative ml-7">
          <div class="absolute inset-x-0 z-10 border-t border-forest/40" style={{ bottom: zero() }}>
            <span class="absolute right-full -translate-y-1/2 pr-1.5 text-xs text-earth">0%</span>
          </div>
          <div class="grid h-40 gap-2 sm:h-48" style={{ "grid-template-columns": columns() }}>
            <For each={props.rows}>
              {(row) => (
                <div class="relative">
                  <Show when={row.value !== null ? { value: row.value } : undefined}>
                    {(bar) => (
                      <div
                        class="absolute inset-x-0 mx-auto w-3/4 max-w-12"
                        classList={{
                          "rounded-t-md": bar().value >= 0,
                          "rounded-b-md": bar().value < 0,
                        }}
                        style={{
                          bottom: scale(Math.min(bar().value, 0) - minimum()),
                          height: scale(Math.abs(bar().value)),
                          "background-color":
                            row.color ?? (bar().value < 0 ? "#a65049" : palette[0]),
                        }}
                      />
                    )}
                  </Show>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
      <dl
        class="mt-3 grid gap-2 text-center"
        classList={{ "ml-7": hasData() }}
        style={{ "grid-template-columns": columns() }}
      >
        <For each={props.rows}>
          {(row) => (
            <div
              class="min-w-0 rounded-md px-0.5 py-1"
              classList={{
                "bg-[#ccdfd1] ring-1 ring-inset ring-forest/15": isHighest(row.value),
              }}
            >
              <dt class="wrap-anywhere text-xs font-medium text-earth">{row.label}</dt>
              <dd
                class="wrap-anywhere text-xs font-semibold tabular-nums sm:text-sm"
                classList={{
                  "text-forest": row.value !== null,
                  "text-earth": row.value === null,
                }}
              >
                {row.display}
                <Show when={isHighest(row.value)}>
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
