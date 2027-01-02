import ChevronLeftIcon from "@suid/icons-material/ChevronLeft";
import ChevronRightIcon from "@suid/icons-material/ChevronRight";
import CalendarRange from "lucide-solid/icons/calendar-range";
import ChevronDown from "lucide-solid/icons/chevron-down";
import { type Accessor, createMemo, Show } from "solid-js";
import { useTopBarPeriodSlot } from "../../context/topBarPeriodSlot";
import { nextMonth, prevMonth, setDatePeriod, state } from "../../store";
import type { DatePeriod } from "../../types";
import { getDateRange } from "../../utils/date";
import { type SelectOption, SimpleSelect } from "../ui";

interface TopBarDateControlsProps {
  formattedDate: Accessor<string>;
  pickerOpen: boolean;
  onOpenPicker: (trigger: HTMLButtonElement) => void;
  withPeriodSlot?: boolean;
}

const DATE_PERIODS: Array<{ value: DatePeriod; label: string }> = [
  { value: "1-30", label: "1 - 30" },
  { value: "21-20", label: "21 - 20" },
  { value: "25-25", label: "25 - 25" },
];

const formatShortDate = (date: Date): string =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

const usePeriodOptions = () =>
  createMemo<SelectOption[]>(() =>
    DATE_PERIODS.map((period) => {
      const { start, end } = getDateRange(state.ui.currentMonth, period.value);
      return {
        value: period.value,
        label: period.label,
        subtitle: `${formatShortDate(start)} – ${formatShortDate(end)}`,
      };
    }),
  );

interface PeriodSelectProps {
  compact?: boolean;
}

const PeriodSelect = (props: PeriodSelectProps) => {
  const options = usePeriodOptions();

  return (
    <SimpleSelect
      options={options()}
      value={state.ui.datePeriod}
      onChange={(value) => setDatePeriod(value as DatePeriod)}
      ariaLabel="Select date period"
      sameWidth={false}
      placement={props.compact ? "bottom-end" : "bottom-start"}
      contentClass="w-48"
      triggerClass={
        props.compact
          ? "w-auto h-7 rounded-lg bg-sage/35 border-forest/10 px-2 py-0 gap-1.5 text-[11px] font-bold text-forest hover:bg-sage/50"
          : "w-auto h-9 rounded-xl bg-sage/25 border-forest/10 px-3 py-0 gap-2 text-xs font-bold text-forest hover:bg-sage/40"
      }
      renderTriggerValue={(opt) => (
        <span class="flex items-center gap-1.5 whitespace-nowrap">
          <CalendarRange
            class={
              props.compact
                ? "h-3.5 w-3.5 shrink-0 text-white [&_rect]:fill-forest [&_rect]:stroke-forest [&_path:nth-of-type(1)]:stroke-forest [&_path:nth-of-type(3)]:stroke-forest"
                : "h-4 w-4 shrink-0 text-white [&_rect]:fill-forest [&_rect]:stroke-forest [&_path:nth-of-type(1)]:stroke-forest [&_path:nth-of-type(3)]:stroke-forest"
            }
          />
          <span class="tabular-nums">{opt.label}</span>
        </span>
      )}
    />
  );
};

const MonthNavigation = (props: TopBarDateControlsProps & { compact?: boolean }) => {
  const arrowClass = props.compact
    ? "grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-sage/40 text-forest"
    : "grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-forest/5 text-forest hover:bg-sage/50";

  return (
    <div class={`flex items-center ${props.compact ? "gap-1 sm:gap-1.5" : "gap-1.5"}`}>
      <button type="button" aria-label="Previous month" class={arrowClass} onClick={prevMonth}>
        <ChevronLeftIcon fontSize={props.compact ? "small" : "medium"} />
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls="topbar-month-picker"
        aria-expanded={props.pickerOpen}
        onClick={(event) => props.onOpenPicker(event.currentTarget)}
        class={`grid min-h-9 shrink-0 cursor-pointer items-center whitespace-nowrap text-center font-outfit font-bold text-forest hover:bg-sage/40 ${
          props.compact
            ? "w-32 grid-cols-[0.75rem_1fr_0.75rem] rounded-lg px-1 text-xs"
            : "w-48 grid-cols-[1rem_1fr_1rem] rounded-xl px-2 text-lg"
        }`}
      >
        <span class="col-start-2 row-start-1">{props.formattedDate()}</span>
        <ChevronDown
          aria-hidden="true"
          class={`col-start-3 row-start-1 text-forest/70 ${props.compact ? "size-3" : "size-4"}`}
        />
      </button>
      <button type="button" aria-label="Next month" class={arrowClass} onClick={nextMonth}>
        <ChevronRightIcon fontSize={props.compact ? "small" : "medium"} />
      </button>
    </div>
  );
};

export const TopBarDateControlsDesktop = (props: TopBarDateControlsProps) => (
  <>
    <MonthNavigation {...props} />
    <DatePeriodActions withPeriodSlot={props.withPeriodSlot} />
  </>
);

export const TopBarDateControlsMobile = (props: TopBarDateControlsProps) => (
  <div class="flex w-full shrink-0 items-center justify-between gap-2 py-1">
    <MonthNavigation {...props} compact />
    <DatePeriodActions compact withPeriodSlot={props.withPeriodSlot} />
  </div>
);

function DatePeriodActions(props: Pick<TopBarDateControlsProps, "withPeriodSlot"> & PeriodSelectProps) {
  const slot = useTopBarPeriodSlot();
  return (
    <Show when={props.withPeriodSlot && slot} fallback={<PeriodSelect compact={props.compact} />}>
      {(activeSlot) => (
        <div class="flex shrink-0 items-center gap-2">
          <PeriodSelect compact={props.compact} />
          <div ref={props.compact ? activeSlot().setMobile : activeSlot().setDesktop} class="flex empty:hidden" />
        </div>
      )}
    </Show>
  );
}
