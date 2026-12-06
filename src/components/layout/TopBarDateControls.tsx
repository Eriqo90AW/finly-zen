import ChevronLeftIcon from "@suid/icons-material/ChevronLeft";
import ChevronRightIcon from "@suid/icons-material/ChevronRight";
import CalendarRange from "lucide-solid/icons/calendar-range";
import ChevronDown from "lucide-solid/icons/chevron-down";
import { type Accessor, createMemo } from "solid-js";
import { nextMonth, prevMonth, setState, state } from "../../store";
import type { DatePeriod } from "../../types";
import { getDateRange } from "../../utils/date";
import { type SelectOption, SimpleSelect } from "../ui";

interface TopBarDateControlsProps {
  formattedDate: Accessor<string>;
  pickerOpen: boolean;
  onOpenPicker: (trigger: HTMLButtonElement) => void;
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
      onChange={(value) => setState("ui", "datePeriod", value as DatePeriod)}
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
    ? "grid size-9 shrink-0 place-items-center rounded-lg bg-sage/40 text-forest"
    : "grid size-9 shrink-0 place-items-center rounded-xl border border-forest/5 text-forest hover:bg-sage/50";

  return (
    <div class="flex items-center gap-1.5">
      <button type="button" aria-label="Previous month" class={arrowClass} onClick={prevMonth}>
        <ChevronLeftIcon fontSize={props.compact ? "small" : "medium"} />
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls="topbar-month-picker"
        aria-expanded={props.pickerOpen}
        onClick={(event) => props.onOpenPicker(event.currentTarget)}
        class={
          props.compact
            ? "flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg px-1.5 font-outfit text-xs font-bold text-forest hover:bg-sage/40"
            : "flex min-h-9 items-center gap-1 whitespace-nowrap rounded-xl px-2 font-outfit text-lg font-bold text-forest hover:bg-sage/40"
        }
      >
        {props.formattedDate()}
        <ChevronDown aria-hidden="true" class="size-4 shrink-0 text-forest/70" />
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
    <PeriodSelect />
  </>
);

export const TopBarDateControlsMobile = (props: TopBarDateControlsProps) => (
  <div class="flex w-full shrink-0 items-center justify-between gap-2 py-1">
    <MonthNavigation {...props} compact />
    <PeriodSelect compact />
  </div>
);
