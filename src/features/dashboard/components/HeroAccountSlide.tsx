import { Show } from "solid-js";
import { formatRupiah } from "../../../utils/format";
import type { HeroAccountStats } from "./heroCardHelpers";

interface HeroAccountSlideProps {
  stats: HeroAccountStats;
  displayValue: number;
  showAllTime: boolean;
}

export const HeroAccountSlide = (props: HeroAccountSlideProps) => {
  return (
    <div class="px-4 py-4 sm:p-6 lg:px-8 lg:py-5 relative z-10 flex flex-col justify-center space-y-4 sm:space-y-4 min-w-full w-full shrink-0">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 sm:gap-4">
        <div class="space-y-0.5 min-w-0 pr-20 sm:pr-0">
          <p class="text-xs sm:text-sm font-bold text-forest/60 uppercase tracking-widest">
            {props.stats.name}
          </p>
          <h3 class="text-5xl sm:text-6xl md:text-6xl lg:text-6xl xl:text-6xl hero-numeral text-forest tabular-nums leading-none tracking-tight">
            {formatRupiah(props.displayValue)}
          </h3>
        </div>

        <Show
          when={
            props.stats.name === "All Accounts" &&
            !props.showAllTime &&
            props.stats.dailySpendToZero !== null
          }
        >
          <div
            class="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 rounded-xl border border-forest/15 bg-sage/35 px-3.5 py-2.5 sm:block sm:w-fit sm:shrink-0 sm:rounded-2xl sm:bg-forest sm:px-4 sm:text-right sm:text-cream sm:shadow-sm"
            title="Average daily spend over the remaining days of this period to bring All Accounts to Rp0"
          >
            <p class="text-[10px] font-bold uppercase tracking-wider text-forest/75 sm:inline sm:text-sage/85">
              Daily Spend Target
            </p>
            <span class="col-start-2 row-span-2 row-start-1 whitespace-nowrap rounded-full bg-forest/10 px-2 py-1 font-outfit text-[11px] font-semibold text-forest tabular-nums sm:ml-2 sm:bg-white/15 sm:text-cream">
              {props.stats.remainingDays} {props.stats.remainingDays === 1 ? "day" : "days"} left
            </span>
            <p class="wrap-anywhere col-start-1 row-start-2 font-outfit text-xl font-bold leading-tight text-forest tabular-nums sm:mt-1 sm:text-2xl sm:text-white">
              {formatRupiah(props.stats.dailySpendToZero)}
              <span class="whitespace-nowrap text-xs font-medium text-forest/75 sm:text-sage/80">
                {" "}
                /day
              </span>
            </p>
          </div>
        </Show>
      </div>

      <div class="h-px bg-forest/10 w-full my-2" />

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 xl:gap-4">
        <div class="min-w-0">
          <p class="text-[9px] sm:text-[10px] font-bold text-earth uppercase tracking-widest truncate">
            {props.showAllTime ? "All Time Income" : "Period Income"}
          </p>
          <p class="text-sm sm:text-lg xl:text-xl font-outfit font-semibold text-forest truncate mt-0.5">
            {formatRupiah(props.stats.income)}
          </p>
        </div>
        <div class="min-w-0">
          <p class="text-[9px] sm:text-[10px] font-bold text-earth uppercase tracking-widest truncate">
            {props.showAllTime ? "All Time Expenses" : "Period Expenses"}
          </p>
          <p class="text-sm sm:text-lg xl:text-xl font-outfit font-semibold text-forest truncate mt-0.5">
            {formatRupiah(props.stats.expenses)}
          </p>
        </div>
        <div class="min-w-0">
          <p
            class="text-[9px] sm:text-[10px] font-bold text-earth uppercase tracking-widest truncate"
            title="Daily Average (All Expenses)"
          >
            {props.showAllTime ? "All Time Daily Avg" : "Daily Average"}
          </p>
          <p class="text-sm sm:text-lg xl:text-xl font-outfit font-semibold text-forest truncate mt-0.5">
            {formatRupiah(props.stats.dailyAvg)}
          </p>
        </div>
        <div class="min-w-0">
          <p
            class="text-[9px] sm:text-[10px] font-bold text-earth uppercase tracking-widest truncate"
            title="Daily Average excluding recurring transactions"
          >
            {props.showAllTime ? "All Time Daily (Ex. Rec)" : "Daily (Ex. Rec)"}
          </p>
          <p class="text-sm sm:text-lg xl:text-xl font-outfit font-semibold text-forest truncate mt-0.5">
            {formatRupiah(props.stats.dailyAvgNonRecurring)}
          </p>
        </div>
      </div>
    </div>
  );
};
