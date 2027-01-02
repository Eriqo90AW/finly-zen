import { createSignal, For } from "solid-js";
import { preferencesState, updateUserPreferences } from "../../../store/preferencesStore";
import type { DailySpendTargetMode } from "../../../types/preferences";
import { formatRupiah } from "../../../utils/format";

const DRAG_SLOP = 6;
const SWIPE_DISTANCE = 24;

const modes = [
  { value: "fixed-budget", label: "Fixed Budget" },
  { value: "remaining-balance", label: "Remaining Balance" },
] as const;

export function DailySpendTarget(props: {
  fixedRate: number;
  remainingRate: number;
  remainingDays: number;
  onEditBudget: (trigger: HTMLButtonElement) => void;
}) {
  const mode = () => preferencesState.prefs.uiPrefs.dailySpendTargetMode;
  const [dragOffset, setDragOffset] = createSignal(0);
  const [dragging, setDragging] = createSignal(false);
  let gesture: { id: number; x: number; y: number } | undefined;
  let suppressClick = false;

  const currentModeLabel = () => modes.find(item => item.value === mode())?.label ?? modes[0].label;

  function chooseMode(value: DailySpendTargetMode) {
    if (mode() !== value) updateUserPreferences({ uiPrefs: { dailySpendTargetMode: value } });
  }

  function startGesture(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
    suppressClick = false;

    // Keep the original target so browser clicks still reach the edit and dot controls.
    if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
  }

  function moveGesture(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!dragging()) {
      if (Math.abs(dy) >= DRAG_SLOP && Math.abs(dy) >= Math.abs(dx)) {
        gesture = undefined;
        return;
      }
      if (Math.abs(dx) < DRAG_SLOP) return;
      setDragging(true);
      suppressClick = true;
    }
    const towardOtherMode = mode() === "fixed-budget" ? dx < 0 : dx > 0;
    const width = event.currentTarget.clientWidth;
    setDragOffset(towardOtherMode ? Math.max(-width, Math.min(width, dx)) : 0);
  }

  function finishGesture(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return;
    if (event.type === "pointerup") {
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (Math.abs(dx) >= SWIPE_DISTANCE && (dragging() || Math.abs(dx) > Math.abs(dy))) {
        suppressClick = true;
        chooseMode(dx < 0 ? "remaining-balance" : "fixed-budget");
      }
    }
    gesture = undefined;
    setDragging(false);
    setDragOffset(0);
  }

  return (
    <section
      aria-label="Daily Spend Target"
      data-spend-target
      class="grid w-full min-w-0 touch-pan-y select-none grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 rounded-xl border border-forest/15 bg-sage/35 px-3.5 py-2.5 sm:w-64 sm:shrink-0 sm:rounded-2xl sm:bg-forest sm:px-4 sm:text-cream sm:shadow-sm"
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={finishGesture}
      onPointerCancel={finishGesture}
      onLostPointerCapture={finishGesture}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Edit daily spend target"
        class="col-start-1 row-start-1 min-h-11 min-w-0 cursor-pointer rounded text-left text-forest focus-visible:ring-2 focus-visible:ring-spring"
        onClick={event => {
          if (!suppressClick || event.detail === 0) props.onEditBudget(event.currentTarget);
        }}
        onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          chooseMode(event.key === "ArrowRight" ? "remaining-balance" : "fixed-budget");
        }}
      >
        <span class="block text-[10px] font-bold uppercase tracking-wider text-forest/75 sm:text-sage/85">
          Daily Spend Target
        </span>
        <span class="block overflow-clip">
          <span
            class="flex w-full"
            classList={{ "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out": !dragging() }}
            style={{ transform: `translateX(calc(${mode() === "fixed-budget" ? "0%" : "-100%"} + ${dragOffset()}px))` }}
          >
            <For each={modes}>
              {item => (
                <span
                  class="w-full shrink-0 wrap-anywhere font-outfit text-xl font-bold leading-tight text-forest tabular-nums sm:text-white"
                  aria-hidden={mode() !== item.value}
                >
                  {formatRupiah(item.value === "fixed-budget" ? props.fixedRate : props.remainingRate)}
                  <span class="whitespace-nowrap text-xs font-medium text-forest/75 sm:text-sage/80"> /day</span>
                </span>
              )}
            </For>
          </span>
        </span>
      </button>
      <span class="col-start-2 row-start-1 whitespace-nowrap rounded-full bg-forest/10 px-2 py-1 font-outfit text-[11px] font-semibold text-forest tabular-nums sm:bg-white/15 sm:text-cream">
        {props.remainingDays} {props.remainingDays === 1 ? "day" : "days"} left
      </span>
      <div class="col-span-2 flex items-center justify-between gap-2">
        <span class="min-w-0 truncate text-[10px] font-semibold uppercase tracking-wider text-forest/65 sm:text-sage/80">
          {currentModeLabel()}
        </span>
        <div class="flex items-center gap-0.5" role="group" aria-label="Daily spend target mode">
          <For each={modes}>
            {item => (
              <button
                type="button"
                aria-label={item.label}
                aria-pressed={mode() === item.value}
                class="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-spring"
                onClick={event => {
                  if (!suppressClick || event.detail === 0) chooseMode(item.value);
                }}
              >
                <span
                  aria-hidden="true"
                  class="block h-1.5 w-1.5 rounded-full transition-all motion-safe:duration-200"
                  classList={{
                    "scale-125 bg-forest sm:bg-cream": mode() === item.value,
                    "bg-forest/25 sm:bg-white/30": mode() !== item.value,
                  }}
                />
              </button>
            )}
          </For>
        </div>
      </div>
    </section>
  );
}
